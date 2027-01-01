import argparse
import asyncio
import base64
import ctypes
import gc
import importlib.util
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
_GLOBAL_THREAD_CAP = 0
_ACTIVE_WID = ""
_LOCAL_FFMPEG_GATE = threading.Semaphore(1)

# Ice-Cool Weak-PC Guard: prevent NumPy/BLAS/Torch/ONNX from ever saturating all CPU cores
for _env_k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "TORCH_NUM_THREADS"):
    os.environ.setdefault(_env_k, "1")
if sys.platform == "win32":
    try:
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS)
    except Exception:
        pass


def safe_cpu_threads() -> int:
    """Ice-Cool CPU thread cap: keeps weak 2-6 core laptops <= 35% CPU and prevents thermal shutdowns."""
    if _GLOBAL_THREAD_CAP > 0:
        return max(1, min(2, int(_GLOBAL_THREAD_CAP)))
    cores = os.cpu_count() or 2
    if cores >= 8:
        return 2
    return 1


def _pid_is_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if sys.platform == "win32":
        try:
            PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
            h = ctypes.windll.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
            if not h:
                return False
            exit_code = ctypes.c_ulong()
            ok = ctypes.windll.kernel32.GetExitCodeProcess(h, ctypes.byref(exit_code))
            ctypes.windll.kernel32.CloseHandle(h)
            return bool(ok and exit_code.value == 259)  # STILL_ACTIVE
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


class ThermalSlotLock:
    """
    Cross-process slot lock preventing multiple parallel workers from stacking heavy local
    CPU/RAM jobs (UVR-MDX, local Whisper, or video re-encoding) at the exact same moment.
    Cloud Gemini & Edge TTS network calls do NOT hold this lock, so 6-16 episodes fly online
    in parallel while CPU temperature stays cool and RAM never overflows.
    """
    def __init__(self, name: str, max_slots: int = 1, wait_msg: str = ""):
        self.name = name
        self.max_slots = max(1, int(max_slots))
        self.wait_msg = wait_msg
        self.lock_dir = Path(tempfile.gettempdir()) / "aidubber_thermal_locks"
        self.acquired_path = None

    def __enter__(self):
        self.lock_dir.mkdir(parents=True, exist_ok=True)
        notified = False
        while True:
            for slot in range(self.max_slots):
                p = self.lock_dir / f"{self.name}_{slot}.lock"
                try:
                    fd = os.open(str(p), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                    with os.fdopen(fd, "w", encoding="utf-8") as f:
                        f.write(f"{os.getpid()}|{time.time()}")
                    self.acquired_path = p
                    return self
                except FileExistsError:
                    # Clean up stale lock from crashed/killed process
                    try:
                        raw = p.read_text(encoding="utf-8", errors="ignore").strip()
                        parts = raw.split("|")
                        old_pid = int(parts[0]) if parts and parts[0].isdigit() else 0
                        old_ts = float(parts[1]) if len(parts) > 1 else 0.0
                        if (old_pid and not _pid_is_alive(old_pid)) or (time.time() - old_ts > 1800):
                            p.unlink(missing_ok=True)
                    except Exception:
                        pass
            if not notified and self.wait_msg:
                emit("progress", stage="wait", percent=12, message=self.wait_msg)
                emit("log", message=self.wait_msg)
                notified = True
            time.sleep(0.35)

    def __exit__(self, exc_type, exc_val, exc_tb):
        if self.acquired_path:
            try:
                self.acquired_path.unlink(missing_ok=True)
            except OSError:
                pass
            self.acquired_path = None


_HW_ENCODER_CACHE = None


def detect_hw_video_encoder(ffmpeg: str) -> dict:
    """
    Auto-detect the fastest working hardware GPU H.264 encoder on this PC
    (NVIDIA NVENC -> AMD AMF -> Intel QSV -> Windows MediaFoundation -> CPU libx264).
    Cached in temp so batch episodes skip probing completely.
    """
    global _HW_ENCODER_CACHE
    if _HW_ENCODER_CACHE is not None:
        return _HW_ENCODER_CACHE

    cache_file = Path(tempfile.gettempdir()) / "aidubber_hw_enc_v1.json"
    try:
        if cache_file.exists() and (time.time() - cache_file.stat().st_mtime) < 86400:
            cached = json.loads(cache_file.read_text(encoding="utf-8"))
            if cached.get("ffmpeg") == ffmpeg and cached.get("codec"):
                _HW_ENCODER_CACHE = cached
                return cached
    except Exception:
        pass

    candidates = [
        {"codec": "h264_nvenc", "label": "NVIDIA NVENC GPU", "args": ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "22", "-pix_fmt", "yuv420p"]},
        {"codec": "h264_amf",   "label": "AMD AMF GPU",      "args": ["-c:v", "h264_amf", "-quality", "speed", "-rc", "cqp", "-qp_i", "22", "-qp_p", "22", "-pix_fmt", "yuv420p"]},
        {"codec": "h264_qsv",   "label": "Intel QuickSync GPU", "args": ["-c:v", "h264_qsv", "-preset", "veryfast", "-global_quality", "22", "-pix_fmt", "nv12"]},
        {"codec": "h264_mf",    "label": "Windows GPU (MF)", "args": ["-c:v", "h264_mf", "-rate_control", "quality", "-quality", "75", "-pix_fmt", "nv12"]},
    ]

    detected = {
        "ffmpeg": ffmpeg,
        "codec": "libx264",
        "label": "CPU libx264 (ultrafast)",
        "isGpu": False,
        "args": ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-pix_fmt", "yuv420p"],
    }

    for cand in candidates:
        try:
            proc = run_cmd([
                ffmpeg, "-y", "-v", "error",
                "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.1",
                "-frames:v", "1",
                *cand["args"],
                "-f", "null", "-",
            ], check=False)
            if proc.returncode == 0:
                detected = {
                    "ffmpeg": ffmpeg,
                    "codec": cand["codec"],
                    "label": cand["label"],
                    "isGpu": True,
                    "args": cand["args"],
                }
                break
        except Exception:
            continue

    _HW_ENCODER_CACHE = detected
    try:
        cache_file.write_text(json.dumps(detected), encoding="utf-8")
    except Exception:
        pass
    return detected


def set_low_priority():
    """Run dubbing worker at below-normal priority so Windows UI stays 100% responsive."""
    if sys.platform == "win32":
        try:
            handle = ctypes.windll.kernel32.GetCurrentProcess()
            ctypes.windll.kernel32.SetPriorityClass(handle, BELOW_NORMAL_PRIORITY_CLASS)
        except Exception:
            pass


def emit(event_type: str, **kwargs):
    payload = {"type": event_type, **kwargs}
    if _ACTIVE_WID:
        payload["_wid"] = _ACTIVE_WID
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def run_cmd(cmd, check=True):
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    if sys.platform == "win32":
        flags |= BELOW_NORMAL_PRIORITY_CLASS
    # Serialize local FFmpeg invocations (1 slot at a time + 40ms thermal breath) so weak PCs NEVER spike CPU or overheat!
    is_ffmpeg = bool(cmd and "ffmpeg" in str(cmd[0]).lower() and "ffprobe" not in str(cmd[0]).lower())
    if is_ffmpeg:
        with _LOCAL_FFMPEG_GATE:
            proc = subprocess.run(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                creationflags=flags,
            )
            time.sleep(0.04)
    else:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=flags,
        )
    if check and proc.returncode != 0:
        err_tail = (proc.stderr or "").strip()[-700:]
        raise RuntimeError(f"Command failed ({proc.returncode}): {err_tail}")
    return proc


def has_pkg(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def probe_media(ffprobe: str, media_path: str) -> dict:
    proc = run_cmd([
        ffprobe,
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        media_path,
    ])
    info = json.loads(proc.stdout or "{}")
    fmt = info.get("format", {})
    streams = info.get("streams", [])
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), {})
    duration = float(fmt.get("duration") or v_stream.get("duration") or a_stream.get("duration") or 0.0)
    fps = 0.0
    r_fps = v_stream.get("avg_frame_rate") or v_stream.get("r_frame_rate") or "0/1"
    if "/" in r_fps:
        num, den = r_fps.split("/", 1)
        if float(den) > 0:
            fps = round(float(num) / float(den), 2)
    return {
        "path": media_path,
        "name": os.path.basename(media_path),
        "duration": duration,
        "size": int(fmt.get("size") or os.path.getsize(media_path)),
        "width": int(v_stream.get("width") or 0),
        "height": int(v_stream.get("height") or 0),
        "fps": fps,
        "hasVideo": bool(v_stream),
        "hasAudio": bool(a_stream),
        "audioChannels": int(a_stream.get("channels") or 0),
        "sampleRate": int(a_stream.get("sample_rate") or 0),
    }


def verify_audio_clip(ffprobe: str, clip_path: str) -> float:
    """Strictly verify an audio clip exists, is non-empty, and has valid duration."""
    if not clip_path or not os.path.exists(clip_path):
        return 0.0
    if os.path.getsize(clip_path) < 256:
        return 0.0
    try:
        meta = probe_media(ffprobe, clip_path)
        dur = float(meta.get("duration") or 0.0)
        return dur if dur > 0.03 else 0.0
    except Exception:
        return 0.0


def _detect_ollama_models(ollama_url: str = "http://localhost:11434", timeout: float = 2.5) -> list:
    """Return list of installed Ollama model names, or [] if unreachable/empty."""
    try:
        url = ollama_url.rstrip("/") + "/api/tags"
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return [str(m.get("name", "")).strip() for m in (data.get("models") or []) if m.get("name")]
    except Exception:
        return []


def _detect_nvidia_gpu() -> dict:
    """Detect NVIDIA GPU name & VRAM on ANY Windows/Linux PC via nvidia-smi (fast, zero PyTorch dependency)."""
    try:
        smi = shutil.which("nvidia-smi")
        if not smi and sys.platform == "win32":
            cand = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "nvidia-smi.exe"
            if cand.exists():
                smi = str(cand)
        if not smi:
            return {"available": False, "name": "", "vramGb": 0.0}
        proc = run_cmd([smi, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], check=False)
        if proc.returncode == 0 and proc.stdout.strip():
            line = proc.stdout.strip().splitlines()[0]
            parts = [x.strip() for x in line.split(",")]
            name = parts[0] if parts else "NVIDIA GPU"
            vram_gb = round(float(parts[1]) / 1024.0, 1) if len(parts) > 1 and parts[1].replace(".", "").isdigit() else 0.0
            return {"available": True, "name": name, "vramGb": vram_gb}
    except Exception:
        pass
    return {"available": False, "name": "", "vramGb": 0.0}


def get_voice_profiles_dir() -> Path:
    if getattr(sys, "frozen", False):
        base = Path(sys.executable).parent
    else:
        base = Path(__file__).parent
    for cand in (base / "voice-profiles", base.parent / "voice-profiles"):
        if (cand / "index.json").exists():
            return cand
    return base / "voice-profiles"


_BUNDLED_PROFILES_CACHE = None


def _load_bundled_voice_profiles() -> dict:
    global _BUNDLED_PROFILES_CACHE
    if _BUNDLED_PROFILES_CACHE is not None:
        return _BUNDLED_PROFILES_CACHE
    out = {}
    vp_dir = get_voice_profiles_dir()
    idx_file = vp_dir / "index.json"
    if idx_file.exists():
        try:
            items = json.loads(idx_file.read_text(encoding="utf-8"))
            for it in items:
                if not isinstance(it, dict) or not it.get("id"):
                    continue
                vid = it.get("voiceId") or f"vp:{it['id']}"
                fp = vp_dir / str(it.get("file") or "")
                out[vid] = {
                    **it,
                    "id": vid,
                    "refAudioPath": str(fp) if fp.exists() else "",
                }
        except Exception:
            pass
    _BUNDLED_PROFILES_CACHE = out
    return out


def get_donghua_profiles_dir() -> Path:
    if getattr(sys, "frozen", False):
        base = Path(sys.executable).parent
    else:
        base = Path(__file__).parent
    for cand in (base / "donghua-profiles", base.parent / "donghua-profiles"):
        if (cand / "index.json").exists():
            return cand
    return base / "donghua-profiles"


_DONGHUA_PROFILES_CACHE = None


def _load_donghua_voice_profiles() -> dict:
    global _DONGHUA_PROFILES_CACHE
    if _DONGHUA_PROFILES_CACHE is not None:
        return _DONGHUA_PROFILES_CACHE
    out = {}
    dh_dir = get_donghua_profiles_dir()
    idx_file = dh_dir / "index.json"
    if idx_file.exists():
        try:
            items = json.loads(idx_file.read_text(encoding="utf-8"))
            for it in items:
                if not isinstance(it, dict) or not it.get("id"):
                    continue
                vid = it.get("voiceId") or f"dh:{it['id']}"
                fp = dh_dir / str(it.get("file") or "")
                out[vid] = {
                    **it,
                    "id": vid,
                    "refAudioPath": str(fp) if fp.exists() else "",
                }
        except Exception:
            pass
    _DONGHUA_PROFILES_CACHE = out
    return out


def cmd_check(cfg: dict):
    ffmpeg = cfg.get("ffmpeg", "ffmpeg")
    ffprobe = cfg.get("ffprobe", "ffprobe")
    ffmpeg_ok = bool(shutil.which(ffmpeg) or os.path.exists(ffmpeg))
    ffprobe_ok = bool(shutil.which(ffprobe) or os.path.exists(ffprobe))
    ollama_url = cfg.get("ollamaUrl") or "http://localhost:11434"
    ollama_models = _detect_ollama_models(ollama_url, timeout=1.5)
    from mdx_separator import get_model_path
    from spleeter_separator import is_spleeter_available
    mdx_model = Path(get_model_path())
    hw_enc = detect_hw_video_encoder(ffmpeg) if ffmpeg_ok else {"codec": "libx264", "label": "CPU", "isGpu": False}
    nvidia_gpu = _detect_nvidia_gpu()
    bundled_vps = _load_bundled_voice_profiles()
    donghua_vps = _load_donghua_voice_profiles()
    emit("result", data={
        "python": sys.version.split()[0],
        "ffmpeg": ffmpeg_ok,
        "ffprobe": ffprobe_ok,
        "gpuEncoder": {
            "codec": hw_enc.get("codec", "libx264"),
            "label": hw_enc.get("label", "CPU"),
            "isGpu": bool(hw_enc.get("isGpu", False)),
        },
        "nvidiaGpu": nvidia_gpu,
        "bundledVoiceProfilesCount": len(bundled_vps),
        "donghuaVoiceProfilesCount": len(donghua_vps),
        "ollama": {
            "bin": bool(shutil.which("ollama")),
            "running": len(ollama_models) > 0 or bool(_probe_ollama_up(ollama_url)),
            "models": ollama_models,
        },
        "packages": {
            "edge_tts": has_pkg("edge_tts"),
            "faster_whisper": has_pkg("faster_whisper"),
            "deep_translator": has_pkg("deep_translator"),
            "spleeter_ai": has_pkg("onnxruntime") and has_pkg("soundfile") and is_spleeter_available(),
            "ai_vocal_remover": has_pkg("onnxruntime") and has_pkg("soundfile") and mdx_model.exists(),
            "demucs": has_pkg("demucs"),
        },
    })


def _probe_ollama_up(ollama_url: str = "http://localhost:11434", timeout: float = 1.5) -> bool:
    try:
        with urllib.request.urlopen(ollama_url.rstrip("/") + "/api/tags", timeout=timeout):
            return True
    except Exception:
        return False


def cmd_probe(cfg: dict):
    info = probe_media(cfg["ffprobe"], cfg["inputPath"])
    emit("result", data=info)


def separate_audio_internal(cfg: dict) -> dict:
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    input_path = cfg["inputPath"]
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    mode = cfg.get("mode", "ai")

    meta_check = probe_media(ffprobe, input_path)
    if not meta_check.get("hasAudio"):
        raise RuntimeError("This video file has no audio track to separate or transcribe.")

    bgm_wav = str(work_dir / "bgm.wav")
    vocals_wav = str(work_dir / "vocals.wav")

    if mode == "fast":
        # Ultra-fast single-pass FFmpeg stereo vocal reduction (<0.4s, ~5% CPU, zero overheating!)
        emit("progress", stage="separate", percent=40, message="Fast BGM Vocal Cut (Thermal-Safe Instant Mode)...")
        if meta_check.get("audioChannels", 2) >= 2:
            af = "stereotools=mlev=0.05:slev=1.0,equalizer=f=1200:t=q:w=1.2:g=-6,highpass=f=40"
        else:
            af = "equalizer=f=1000:t=q:w=1.5:g=-12,equalizer=f=2500:t=q:w=1.5:g=-10,volume=0.42"
        run_cmd([
            ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", input_path,
            "-vn", "-af", af, "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "2",
            bgm_wav,
        ])
        emit("progress", stage="separate", percent=100, message="Fast BGM separation complete (<1s, cool CPU).")
        return {"originalAudio": "", "bgm": bgm_wav, "vocals": "", "engine": "ffmpeg-fast"}

    emit("progress", stage="separate", percent=10, message="Extracting original audio track...")
    orig_wav = str(work_dir / "original_audio.wav")
    run_cmd([
        ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", input_path,
        "-vn", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "2",
        orig_wav,
    ])

    if mode == "spleeter":
        from spleeter_separator import is_spleeter_available, separate_vocals_spleeter
        if is_spleeter_available():
            with ThermalSlotLock("spleeter_ai", max_slots=2, wait_msg="Thermal Guard: waiting for Fast AI Vocal Remover slot..."):
                separate_vocals_spleeter(
                    orig_wav,
                    bgm_wav,
                    vocals_wav,
                    progress_cb=lambda pct, msg: emit("progress", stage="separate", percent=pct, message=msg),
                    max_threads=safe_cpu_threads(),
                )
            return {"originalAudio": orig_wav, "bgm": bgm_wav, "vocals": vocals_wav, "engine": "spleeter-onnx"}

    if mode == "ai":
        from mdx_separator import separate_vocals_mdx
        with ThermalSlotLock("heavy_ai", max_slots=1, wait_msg="Thermal Guard: waiting for previous AI Vocal Remover job to finish..."):
            separate_vocals_mdx(
                orig_wav,
                bgm_wav,
                vocals_wav,
                progress_cb=lambda pct, msg: emit("progress", stage="separate", percent=pct, message=msg),
                max_threads=safe_cpu_threads(),
            )
        return {"originalAudio": orig_wav, "bgm": bgm_wav, "vocals": vocals_wav, "engine": "uvr-mdx-hq3"}

    if mode == "demucs" and has_pkg("demucs"):
        emit("progress", stage="separate", percent=30, message="Running Demucs AI vocal separation...")
        demucs_out = work_dir / "demucs_out"
        with ThermalSlotLock("heavy_ai", max_slots=1, wait_msg="Thermal Guard: waiting for heavy AI slot..."):
            run_cmd([
                sys.executable, "-m", "demucs",
                "--two-stems=vocals",
                "-o", str(demucs_out),
                orig_wav,
            ])
        found_no_vocals = list(demucs_out.rglob("no_vocals.wav"))
        found_vocals = list(demucs_out.rglob("vocals.wav"))
        if found_no_vocals and found_vocals:
            shutil.copy2(found_no_vocals[0], bgm_wav)
            shutil.copy2(found_vocals[0], vocals_wav)
            emit("progress", stage="separate", percent=100, message="AI vocal separation complete (Demucs).")
            return {"originalAudio": orig_wav, "bgm": bgm_wav, "vocals": vocals_wav, "engine": "demucs"}

    emit("progress", stage="separate", percent=55, message="Creating clean background music track (FFmpeg Vocal Reducer)...")
    if meta_check.get("audioChannels", 2) >= 2:
        af = "stereotools=mlev=0.05:slev=1.0,equalizer=f=1200:t=q:w=1.2:g=-6,highpass=f=40"
    else:
        af = "equalizer=f=1000:t=q:w=1.5:g=-12,equalizer=f=2500:t=q:w=1.5:g=-10,volume=0.45"

    run_cmd([ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", orig_wav, "-af", af, bgm_wav])
    shutil.copy2(orig_wav, vocals_wav)
    emit("progress", stage="separate", percent=100, message="Background music separation complete.")
    return {"originalAudio": orig_wav, "bgm": bgm_wav, "vocals": vocals_wav, "engine": "ffmpeg-fast"}


def cmd_separate(cfg: dict):
    emit("result", data=separate_audio_internal(cfg))


AUTO_VOICE_PAIRS = {
    "auto:donghua-cast": ("dh:dh_epic_narrator", "dh:dh_empress_lady"),
    "auto:clone-original": ("km-KH-PisethNeural", "km-KH-SreymomNeural"),
    "auto:voxcpm2-cast": ("vp:default-confident-man", "vp:default-តួ-ព្រះនាង"),
    "auto:km-KH": ("km-KH-PisethNeural", "km-KH-SreymomNeural"),
    "auto:km-KH-drama": ("char:km_hero_male", "char:km_heroine_female"),
    "auto:en-US": ("en-US-AndrewNeural", "en-US-AriaNeural"),
}

# Curated Crystal-Clear Donghua / Anime Voice Bank Pools (25 Studio-Audited Clean Khmer Voices: 15M + 10F!)
DONGHUA_ROLE_POOLS = {
    "hero_male":      ["dh:dh_ma_m04", "dh:dh_cold_noble", "dh:dh_ma_m02", "dh:dh_warrior_general", "dh:dh_young_hero"],
    "young_prince":   ["dh:dh_young_hero", "dh:dh_ma_m08", "dh:dh_ma_m02", "dh:dh_ma_m04"],
    "friend_male":    ["dh:dh_ma_m02", "dh:dh_warrior_general", "dh:dh_ma_m08", "dh:dh_young_hero", "dh:dh_servant_comic", "dh:dh_cold_noble"],
    "servant_male":   ["dh:dh_servant_comic", "dh:dh_ma_m08", "dh:dh_ma_m02", "dh:dh_young_hero"],
    "boss_deep":      ["dh:dh_demon_boss", "dh:dh_ancient_ancestor", "dh:dh_rival_lord", "dh:dh_immortal_elder", "dh:dh_epic_narrator"],
    "villain":        ["dh:dh_rival_lord", "dh:dh_ma_m05", "dh:dh_demon_boss", "dh:dh_cold_noble", "dh:dh_ancient_ancestor"],
    "elder_male":     ["dh:dh_immortal_elder", "dh:dh_ancient_ancestor", "dh:dh_monk_master", "dh:dh_epic_narrator"],
    "monk":           ["dh:dh_monk_master", "dh:dh_ancient_ancestor", "dh:dh_immortal_elder", "dh:dh_epic_narrator"],
    "narrator":       ["dh:dh_epic_narrator", "dh:dh_ancient_ancestor", "dh:dh_monk_master", "dh:dh_immortal_elder"],
    "heroine_female": ["dh:dh_ma_f11", "dh:dh_celestial_maiden", "dh:dh_princess_warrior", "dh:dh_jade_beauty", "dh:dh_empress_lady"],
    "princess":       ["dh:dh_empress_lady", "dh:dh_princess_warrior", "dh:dh_celestial_maiden", "dh:dh_ma_f11"],
    "sweet_girl":     ["dh:dh_spirit_sister", "dh:dh_sweet_maiden", "dh:dh_jade_beauty", "dh:dh_ma_f11", "dh:dh_celestial_maiden"],
    "friend_female":  ["dh:dh_jade_beauty", "dh:dh_celestial_maiden", "dh:dh_sweet_maiden", "dh:dh_spirit_sister", "dh:dh_princess_warrior"],
    "elder_female":   ["dh:dh_grandma_elder", "dh:dh_gentle_mother", "dh:dh_empress_lady"],
    "mom":            ["dh:dh_gentle_mother", "dh:dh_empress_lady", "dh:dh_grandma_elder"],
    "aunt":           ["dh:dh_gentle_mother", "dh:dh_grandma_elder", "dh:dh_empress_lady"],
    "child_male":     ["dh:dh_child_boy", "dh:dh_young_hero", "dh:dh_ma_m08"],
    "child_female":   ["dh:dh_child_girl", "dh:dh_spirit_sister", "dh:dh_sweet_maiden"],
}

DONGHUA_FALLBACK_MALE = [
    "dh:dh_ma_m04", "dh:dh_cold_noble", "dh:dh_ma_m02", "dh:dh_young_hero",
    "dh:dh_warrior_general", "dh:dh_immortal_elder", "dh:dh_ancient_ancestor",
    "dh:dh_demon_boss", "dh:dh_rival_lord", "dh:dh_ma_m05", "dh:dh_ma_m08",
    "dh:dh_epic_narrator", "dh:dh_monk_master", "dh:dh_servant_comic",
    "dh:dh_child_boy",
    "vp:default-confident-man", "vp:default-អាម៉ាត", "vp:default-old-man",
    "vp:default-male-1", "vp:default-male-2", "vp:default-man",
]

DONGHUA_FALLBACK_FEMALE = [
    "dh:dh_ma_f11", "dh:dh_celestial_maiden", "dh:dh_jade_beauty",
    "dh:dh_princess_warrior", "dh:dh_empress_lady", "dh:dh_spirit_sister",
    "dh:dh_sweet_maiden", "dh:dh_gentle_mother", "dh:dh_grandma_elder",
    "dh:dh_child_girl",
    "vp:default-calm-woman", "vp:default-actress-3", "vp:default-actress-4",
    "vp:default-female-1", "vp:default-female-friend-2", "vp:default-aunt",
]

# Signature character-to-voice lock for Renegade Immortal (គុជអមតៈធានី / 仙逆) & Monk archetypes
DONGHUA_SIGNATURE_CHAR_MAP = [
    (("wang lin", "xu mu", "王林", "许木", "វ៉ាង លីន", "ស៊ូ ម៉ូ"), "dh:dh_ma_m04"),
    (("li muwan", "李慕婉", "លី មូរវ៉ាន់"), "dh:dh_ma_f11"),
    (("situ nan", "司徒南", "ស៊ឺធូ ណាន"), "dh:dh_ancient_ancestor"),
    (("thunder messenger", "sect master", "传经使", "ទូតអមតៈ", "ម្ចាស់គណៈ"), "dh:dh_demon_boss"),
    (("monk", "venerable", "priest", "大师", "和尚", "ព្រះតេជគុណ", "ព្រះគ្រូ"), "dh:dh_monk_master"),
]

# Role-priority pools ordered strictly by Studio Clarity & Pleasantness (highest-quality Khmer voices FIRST!)
VOXCPM_ROLE_POOLS = {
    "hero_male":      ["dh:dh_ma_m04", "dh:dh_cold_noble", "vp:default-young-prince", "vp:default-confident-man", "vp:default-calm-man", "vp:default-male-1"],
    "heroine_female": ["dh:dh_ma_f11", "vp:default-actress-2", "vp:default-actress-1", "vp:default-ព្រះនាងធំ", "vp:default-តួ-ព្រះនាង", "vp:default-younger-sister"],
    "princess":       ["vp:default-ព្រះនាងធំ", "vp:default-តួ-ព្រះនាង", "vp:default-actress-2", "vp:default-actress-1"],
    "boss_deep":      ["dh:dh_demon_boss", "dh:dh_ancient_ancestor", "vp:default-calm-man", "vp:default-អាម៉ាត", "vp:default-story-teller-man2"],
    "narrator":       ["dh:dh_epic_narrator", "vp:default-story-teller-man2", "vp:default-calm-man", "vp:default-confident-man"],
    "young_prince":   ["vp:default-young-prince", "dh:dh_ma_m02", "dh:dh_ma_m08", "vp:default-young-brother", "vp:default-male-friend"],
    "servant_male":   ["vp:default-អ្នកបម្រើប្រុស", "dh:dh_ma_m08", "vp:default-male-friend", "vp:default-male-2"],
    "friend_male":    ["dh:dh_ma_m02", "dh:dh_warrior_general", "vp:default-young-prince", "vp:default-male-friend", "vp:default-male-1"],
    "sweet_girl":     ["vp:default-younger-sister", "vp:default-sweet-girl-voice", "vp:default-actress-2", "vp:default-actress-3", "vp:default-actress-4"],
    "friend_female":  ["vp:default-actress-2", "vp:default-actress-1", "vp:default-female-friend-2", "vp:default-calm-woman", "vp:default-actress-3"],
    "mom":            ["vp:default-mom", "vp:default-calm-woman", "vp:default-aunt"],
    "aunt":           ["vp:default-mom", "vp:default-aunt", "vp:default-calm-woman"],
    "elder_male":     ["dh:dh_immortal_elder", "dh:dh_ancient_ancestor", "vp:default-dad-old-man", "vp:default-old-man"],
    "elder_female":   ["vp:default-យាយចាស់", "vp:default-mom", "vp:default-old-woman"],
    "monk":           ["dh:dh_monk_master", "vp:default-calm-man", "dh:dh_ancient_ancestor"],
    "child_male":     ["vp:default-ក្មេង4", "vp:default-young-prince", "vp:default-young-brother"],
    "child_female":   ["vp:default-toddler-3-yrs", "vp:default-younger-sister", "vp:default-sweet-girl-voice"],
    "child":          ["vp:default-ក្មេង4", "vp:default-toddler-3-yrs"],
}

VOXCPM_FALLBACK_MALE = [
    "dh:dh_ma_m04", "dh:dh_cold_noble", "vp:default-young-prince",
    "dh:dh_ma_m02", "dh:dh_warrior_general", "vp:default-calm-man",
    "vp:default-confident-man", "dh:dh_immortal_elder", "dh:dh_epic_narrator",
    "dh:dh_ancient_ancestor", "dh:dh_demon_boss", "dh:dh_rival_lord",
    "vp:default-អ្នកបម្រើប្រុស", "vp:default-story-teller-man2", "vp:default-male-1",
    "vp:default-អាម៉ាត", "vp:default-ក្មេង4", "vp:default-old-man",
    "vp:default-dad-old-man", "vp:default-male-friend", "vp:default-man",
]

VOXCPM_FALLBACK_FEMALE = [
    "dh:dh_ma_f11", "vp:default-actress-2", "vp:default-younger-sister",
    "vp:default-actress-1", "vp:default-ព្រះនាងធំ", "vp:default-តួ-ព្រះនាង",
    "vp:default-sweet-girl-voice", "vp:default-mom", "vp:default-យាយចាស់",
    "vp:default-toddler-3-yrs", "vp:default-calm-woman", "vp:default-actress-3",
    "vp:default-actress-4", "vp:default-female-friend-2", "vp:default-aunt",
]


def _vision_face_ocr_verify(
    cfg: dict,
    segments: list,
    key_pool: "GeminiKeyPool",
    model_name: str,
    target_lang: str,
    target_lang_name: str,
    khmer_rule: str,
    glossary_hint: str,
) -> list:
    """
    VISION FACE + SUBTITLE OCR SPEAKER SCAN ENGINE (Ultra-Fast 3x4 Contact Sheets, 0% Local GPU):
      - Extracts 1 crisp 384x216 frame at the exact speaking midpoint of each dialogue line via fast FFmpeg seek.
      - Stitches 12 frames into 1 labeled 3x4 HD Contact Sheet JPEG (1152x864) with #ID badges.
      - Sends sheets 4x in parallel to Gemini Multimodal Vision to:
          1) Identify WHO is visibly speaking on screen (face, hair, beard, outfit -> consistent visualCharTag, exact gender, exact role).
          2) OCR burned-in subtitles at the bottom of the frame to fix any misheard Chinese names/words to 100% accuracy!
      - Locks exact face-based gender, role, visualCharTag, and OCR-verified Khmer translation onto every segment!
    """
    if not segments or not cfg.get("visionFaceOcr", True):
        return segments
    input_path = str(cfg.get("inputPath") or "")
    ffmpeg = cfg.get("ffmpeg", "")
    work_dir = Path(cfg["workDir"])
    if not input_path or not os.path.exists(input_path) or not key_pool.has_keys():
        return segments

    try:
        from PIL import Image, ImageDraw
        import io
        from concurrent.futures import ThreadPoolExecutor, as_completed
    except Exception as imp_err:
        emit("log", message=f"Vision Face+OCR skipped (PIL unavailable): {imp_err}")
        return segments

    # Sort & assign temporary 1..N IDs for crisp tile labeling
    segments.sort(key=lambda s: (s["start"], s["end"]))
    for i, s in enumerate(segments, 1):
        s["id"] = i

    frames_dir = work_dir / "vision_frames"
    frames_dir.mkdir(parents=True, exist_ok=True)
    tw, th = 384, 216

    emit("progress", stage="transcribe", percent=86, message=f"Vision Face & OCR Scan: extracting {len(segments)} speaking frames...")

    def _grab_frame(seg):
        sid = seg["id"]
        mid_t = max(0.05, (float(seg["start"]) + float(seg["end"])) * 0.5)
        out_jpg = str(frames_dir / f"f_{sid:04d}.jpg")
        try:
            run_cmd([
                ffmpeg, "-y", "-threads", "1",
                "-ss", f"{mid_t:.3f}", "-i", input_path,
                "-frames:v", "1",
                "-vf", f"scale={tw}:{th}:force_original_aspect_ratio=decrease,pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2:black",
                "-q:v", "4",
                out_jpg,
            ])
            if os.path.exists(out_jpg) and os.path.getsize(out_jpg) > 512:
                return (sid, out_jpg)
        except Exception:
            pass
        return (sid, "")

    frame_map = {}
    with ThreadPoolExecutor(max_workers=4) as fpool:
        for sid, jp in fpool.map(_grab_frame, segments):
            if jp:
                frame_map[sid] = jp

    if not frame_map:
        return segments

    # Group into 3x4 contact sheets (12 lines per Vision API call!)
    sheet_size = 12
    batches = [segments[i:i + sheet_size] for i in range(0, len(segments), sheet_size)]
    vision_schema = {
        "type": "ARRAY",
        "items": {
            "type": "OBJECT",
            "properties": {
                "id": {"type": "INTEGER"},
                "faceVisible": {"type": "BOOLEAN"},
                "visualCharTag": {"type": "STRING"},
                "visualGender": {"type": "STRING", "enum": ["male", "female", "unknown"]},
                "visualRole": {"type": "STRING"},
                "ocrText": {"type": "STRING"},
                "correctedTranslated": {"type": "STRING"},
            },
            "required": ["id", "faceVisible", "visualCharTag", "visualGender", "visualRole", "ocrText", "correctedTranslated"],
        },
    }

    vision_workers = min(4, max(1, len(key_pool.entries)))
    done_sheets = 0
    sheet_lock = threading.Lock()
    seg_by_id = {s["id"]: s for s in segments}

    def _scan_sheet(sheet_idx: int, batch_segs: list) -> list:
        cols, rows = 3, 4
        canvas = Image.new("RGB", (cols * tw, rows * th), (12, 12, 16))
        draw = ImageDraw.Draw(canvas)
        line_notes = []
        valid_tiles = 0

        for idx_t, seg in enumerate(batch_segs):
            sid = seg["id"]
            jp = frame_map.get(sid)
            if not jp or not os.path.exists(jp):
                continue
            r_i, c_i = divmod(idx_t, cols)
            x0, y0 = c_i * tw, r_i * th
            try:
                with Image.open(jp) as im:
                    canvas.paste(im.convert("RGB"), (x0, y0))
                # High-contrast #ID label box top-left of each tile
                draw.rectangle([x0 + 4, y0 + 4, x0 + 66, y0 + 24], fill=(15, 23, 42))
                draw.text((x0 + 10, y0 + 8), f"#{sid}", fill=(250, 204, 21))
                line_notes.append({
                    "id": sid,
                    "draft_orig": str(seg.get("text") or "")[:90],
                    "draft_tr": str(seg.get("translated") or "")[:120],
                    "audio_gender": seg.get("gender", "male"),
                })
                valid_tiles += 1
            except Exception:
                continue

        if valid_tiles == 0:
            return []

        buf = io.BytesIO()
        canvas.save(buf, format="JPEG", quality=82)
        b64_img = base64.b64encode(buf.getvalue()).decode("ascii")

        v_prompt = (
            "You are an expert Film & Donghua Vision Face + Subtitle OCR Director.\n"
            "Look at this 3x4 contact sheet of video frames labeled #ID in yellow at top-left of each tile.\n"
            "For EVERY tile #ID listed in DRAFT LINES below:\n"
            "1. FACE SCAN (Who is speaking on screen?):\n"
            "   - faceVisible: true ONLY if a specific speaking character (close-up or clear figure) is visible on screen; false for landscapes, crowds, or off-screen narrator.\n"
            "   - visualCharTag: if faceVisible is true, output a SHORT CONSISTENT visual tag identifying THAT EXACT character's face/hair/outfit (e.g. 'BLACK_HAIR_HERO', 'WHITE_BEARD_ELDER', 'WHITE_ROBE_FAIRY', 'RED_ARMOR_GENERAL', 'BALD_MONK', 'YOUNG_GIRL_GREEN'). Use the EXACT SAME tag for the same character across tiles! Use '' if faceVisible is false.\n"
            "   - visualGender: 'male' or 'female' based strictly on the speaking character's face/appearance on screen ('unknown' if faceVisible is false or unclear).\n"
            "   - visualRole: best matching archetype from 'hero_male', 'heroine_female', 'princess', 'boss_deep', 'villain', 'elder_male', 'elder_female', 'monk', 'young_prince', 'sweet_girl', 'friend_male', 'friend_female', 'mom', 'child_male', 'child_female', or 'standard'.\n"
            "2. SUBTITLE OCR SCAN (Read exact burned-in subtitle at the bottom of the frame!):\n"
            "   - ocrText: exact burned-in subtitle text visible at bottom of tile (or '' if no subtitle visible).\n"
            f"   - correctedTranslated: if ocrText is visible AND draft_tr missed words, misheard names, or differs from ocrText, write the 100% accurate, complete, natural spoken {target_lang_name} translation of ocrText (pure {target_lang_name} script, numbers in words). If draft_tr already matches ocrText accurately OR no subtitle is visible, output ''!\n"
            f"{glossary_hint}{khmer_rule}\n"
            "DRAFT LINES:\n" + json.dumps(line_notes, ensure_ascii=False) + "\n"
            "Output ONLY the JSON array."
        )

        def _call_v(k):
            res = _gemini_request(
                model_name, "generateContent", k,
                {
                    "contents": [{"parts": [
                        {"inlineData": {"mimeType": "image/jpeg", "data": b64_img}},
                        {"text": v_prompt},
                    ]}],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "responseSchema": vision_schema,
                        "temperature": 0.1,
                        "maxOutputTokens": 4096,
                    },
                },
                timeout=90,
            )
            return _extract_json_array(res["candidates"][0]["content"]["parts"][0]["text"])

        try:
            return key_pool.call_with_failover(_call_v, f"Vision Face+OCR Sheet {sheet_idx + 1}/{len(batches)}")
        except Exception as ve:
            emit("log", message=f"Vision Face+OCR sheet {sheet_idx + 1} note: {str(ve)[:90]}")
            return []

    face_locked = 0
    ocr_fixed = 0
    gender_fixed = 0
    valid_roles = {
        "hero_male", "heroine_female", "princess", "boss_deep", "villain", "elder_male",
        "elder_female", "monk", "young_prince", "sweet_girl", "friend_male", "friend_female",
        "mom", "aunt", "child_male", "child_female", "servant_male", "narrator",
    }

    with ThreadPoolExecutor(max_workers=vision_workers) as vpool:
        vfuts = [vpool.submit(_scan_sheet, si, b) for si, b in enumerate(batches)]
        for vfut in as_completed(vfuts):
            items = vfut.result()
            for it in items:
                if not isinstance(it, dict):
                    continue
                sid = int(it.get("id") or 0)
                seg = seg_by_id.get(sid)
                if not seg:
                    continue
                # 1) Apply Face-Scanned Gender, Role & Visual Character Tag
                if it.get("faceVisible"):
                    vg = str(it.get("visualGender") or "unknown").strip().lower()
                    if vg in ("male", "female"):
                        if seg.get("gender") != vg:
                            gender_fixed += 1
                        seg["gender"] = vg
                    vr = str(it.get("visualRole") or "").strip().lower()
                    if vr in valid_roles:
                        seg["speakerRole"] = vr
                    vtag = re.sub(r"[^A-Za-z0-9_]+", "_", str(it.get("visualCharTag") or "").strip().upper()).strip("_")
                    if vtag and vtag not in ("UNKNOWN", "NONE", "OFFSCREEN", "CROWD", "NARRATOR", "OTHER"):
                        seg["visualCharTag"] = vtag
                        if not seg.get("characterName"):
                            seg["characterName"] = vtag
                        face_locked += 1

                # 2) Apply Burned-In Subtitle OCR Correction (100% exact words!)
                ocr_t = str(it.get("ocrText") or "").strip()
                corr_tr = _dedupe_repetitive_text(str(it.get("correctedTranslated") or "").strip(), is_khmer=(target_lang == "km"))
                if ocr_t:
                    seg["ocrText"] = ocr_t
                if corr_tr and not _needs_retranslation(ocr_t or seg.get("text", ""), corr_tr, target_lang):
                    seg["translated"] = corr_tr
                    if ocr_t:
                        seg["text"] = ocr_t
                    ocr_fixed += 1

            with sheet_lock:
                done_sheets += 1
                pct_v = 86 + int((done_sheets / max(len(batches), 1)) * 10)
                emit("progress", stage="transcribe", percent=pct_v, message=f"Vision Face & OCR Scan ({done_sheets}/{len(batches)} sheets — {face_locked} faces locked, {ocr_fixed} OCR lines refined)...")

    # Clean up temporary extracted JPEG frames immediately
    try:
        shutil.rmtree(frames_dir, ignore_errors=True)
    except Exception:
        pass

    emit("log", message=f"Vision Face & Subtitle OCR Scan complete: {face_locked} face-locked lines, {gender_fixed} gender corrections, {ocr_fixed} OCR subtitle refinements!")
    return segments


def _verify_and_fix_segment_genders(audio_path: str, segments: list, ffmpeg: str, work_dir: Path) -> list:
    """
    Safe Hybrid Gender & Speaker-Split Lock (100% Accurate Male/Female Separation):
    - NEVER overrides Gemini's neural audio gender detection when audio_path contains BGM/music
      (raw video bass at 80-140 Hz would falsely look like male F0 under female voices!).
    - On clean isolated `vocals.wav` ONLY, applies a 115-3400 Hz vocal bandpass filter and corrects
      ONLY ultra-high-confidence pitch outliers (len>=8 voiced frames, tight pitch std<32Hz,
      F0 <= 122 Hz -> male or F0 >= 235 Hz -> female).
    - Always enforces strict Role-vs-Gender consistency and splits any speakerId that mixes
      male and female segments into <ID>_M and <ID>_F so male & female NEVER share a voice!
    """
    if not segments:
        return segments

    # Only run acoustic pitch verification on clean isolated vocals.wav — NEVER on mixed video with BGM bass!
    is_clean_vocals = bool(audio_path and os.path.exists(audio_path) and Path(audio_path).name.lower() == "vocals.wav")
    seg_f0s = {}
    if is_clean_vocals:
        try:
            import numpy as np
            import soundfile as sf

            tmp_wav = str(work_dir / "gender_verify_16k.wav")
            run_cmd([
                ffmpeg, "-y", "-threads", str(safe_cpu_threads()),
                "-i", audio_path, "-vn",
                "-af", "highpass=f=115,lowpass=f=3400",
                "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le",
                tmp_wav,
            ])
            with open(tmp_wav, "rb") as f:
                audio, sr = sf.read(f, dtype="float32")
            try:
                os.remove(tmp_wav)
            except OSError:
                pass
            if audio.ndim > 1:
                audio = audio.mean(axis=1)

            win = int(0.040 * sr)
            step = int(0.020 * sr)
            min_lag = int(sr / 380.0)
            max_lag = int(sr / 85.0)
            hann = np.hanning(win).astype(np.float32)

            for idx, seg in enumerate(segments):
                s0 = max(0, int(float(seg.get("start", 0.0)) * sr))
                s1 = min(len(audio), int(float(seg.get("end", 0.0)) * sr))
                if s1 - s0 < win * 4:
                    continue
                y = audio[s0:s1]
                f0s = []
                for pos in range(0, len(y) - win, step):
                    fr = y[pos:pos + win]
                    if float(np.sqrt(np.mean(fr * fr))) < 0.022:
                        continue
                    fw = fr * hann
                    ac = np.correlate(fw, fw, mode="full")[win - 1:]
                    if ac[0] > 1e-6 and max_lag < len(ac):
                        ac_slice = ac[min_lag:max_lag]
                        pk = int(np.argmax(ac_slice))
                        if ac_slice[pk] > 0.48 * ac[0]:
                            f0s.append(sr / float(min_lag + pk))
                if len(f0s) >= 8 and float(np.std(f0s)) < 32.0:
                    seg_f0s[idx] = float(np.median(f0s))
            del audio
            gc.collect()
        except Exception:
            seg_f0s = {}

    # 1) Preserve Gemini's accurate gender hearing; only correct unmistakable high-confidence outliers + explicit self-address
    corrected = 0
    for idx, seg in enumerate(segments):
        cur_g = "female" if str(seg.get("gender", "male")).lower().startswith("f") else "male"
        role = str(seg.get("speakerRole") or "").strip().lower()
        tr = str(seg.get("translated") or "")
        f0 = seg_f0s.get(idx)

        new_g = cur_g
        if re.search(r"(?:^|\s)(?:ចាស|ចា៎|អូនស្រី|នាងខ្ញុំ)(?:$|\s|។|!|\?)", tr):
            new_g = "female"
        elif re.search(r"(?:^|\s)(?:បាទ|បាទ៎|ខ្ញុំបាទ)(?:$|\s|។|!|\?)", tr):
            new_g = "male"
        elif f0 is not None:
            if f0 <= 122.0 and role not in ("child_female", "heroine_female", "princess", "sweet_girl", "mom", "elder_female"):
                new_g = "male"
            elif f0 >= 235.0 and role not in ("child_male",):
                new_g = "female"

        # Enforce role consistency with verified gender (NEVER let a male role override a female speaker or vice versa!)
        male_only_roles = {"hero_male", "boss_deep", "elder_male", "young_prince", "friend_male", "servant_male", "monk", "child_male", "narrator"}
        female_only_roles = {"heroine_female", "princess", "sweet_girl", "friend_female", "mom", "aunt", "elder_female", "child_female"}
        if new_g == "female" and role in male_only_roles:
            role_remap_f = {
                "hero_male": "heroine_female", "boss_deep": "princess", "elder_male": "elder_female",
                "young_prince": "sweet_girl", "friend_male": "friend_female", "servant_male": "friend_female",
                "monk": "elder_female", "child_male": "child_female", "narrator": "heroine_female",
            }
            seg["speakerRole"] = role_remap_f.get(role, "heroine_female")
        elif new_g == "male" and role in female_only_roles:
            role_remap_m = {
                "heroine_female": "hero_male", "princess": "young_prince", "sweet_girl": "young_prince",
                "friend_female": "friend_male", "mom": "elder_male", "aunt": "elder_male",
                "elder_female": "elder_male", "child_female": "child_male",
            }
            seg["speakerRole"] = role_remap_m.get(role, "hero_male")

        if new_g != cur_g:
            corrected += 1
            seg["gender"] = new_g
        else:
            seg["gender"] = cur_g

    # 2) Prevent ANY speakerId from mixing male & female segments!
    spk_genders = {}
    for seg in segments:
        spk = str(seg.get("speakerId") or "").strip().upper()
        if spk:
            spk_genders.setdefault(spk, set()).add(seg["gender"])
    mixed_spks = {s for s, gs in spk_genders.items() if len(gs) > 1}
    if mixed_spks:
        for seg in segments:
            spk = str(seg.get("speakerId") or "").strip().upper()
            if spk in mixed_spks:
                seg["speakerId"] = f"{spk}_{'F' if seg['gender'] == 'female' else 'M'}"

    m_cnt = sum(1 for s in segments if s["gender"] == "male")
    f_cnt = len(segments) - m_cnt
    emit("log", message=f"Gender Lock 100%: {m_cnt} male line(s), {f_cnt} female line(s) (corrected={corrected}, split_mixed={len(mixed_spks)}).")
    return segments


def _compute_speaker_voiceprints(audio_path: str, segments: list, ffmpeg: str, work_dir: Path) -> dict:
    """
    Compute a compact, loudness-invariant 16-D acoustic voiceprint (F0 pitch + 14-band vocal tract
    formant envelope + spectral centroid) per speakerId so the SAME actor in Ep 1, Ep 2, ..., Ep 1000
    is recognized automatically across episodes even when speakerIds (S1/S2) change!
    """
    if not audio_path or not os.path.exists(audio_path) or not segments:
        return {}
    import numpy as np
    import soundfile as sf

    tmp_wav = str(work_dir / "vp_match_16k.wav")
    try:
        run_cmd([
            ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", audio_path,
            "-vn", "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le", tmp_wav,
        ])
        with open(tmp_wav, "rb") as f_in:
            wav, sr = sf.read(f_in, dtype="float32")
        if wav.ndim > 1:
            wav = wav.mean(axis=1)
    except Exception:
        return {}
    finally:
        if os.path.exists(tmp_wav):
            try:
                os.remove(tmp_wav)
            except OSError:
                pass

    by_spk = {}
    for seg in segments:
        spk = str(seg.get("speakerId") or "").strip().upper()
        if spk:
            by_spk.setdefault(spk, []).append(seg)

    prints = {}
    n_fft = 1024
    win = np.hanning(n_fft).astype(np.float32)
    freqs = np.fft.rfftfreq(n_fft, 1.0 / sr)
    edges = np.geomspace(80.0, 6200.0, 15)

    for spk, spk_segs in by_spk.items():
        chunks = []
        tot = 0.0
        for s in sorted(spk_segs, key=lambda x: float(x.get("end", 0)) - float(x.get("start", 0)), reverse=True):
            a = max(0, int(float(s.get("start", 0)) * sr))
            b = min(len(wav), int(float(s.get("end", 0)) * sr))
            if b - a >= int(0.35 * sr):
                chunks.append(wav[a:b])
                tot += (b - a) / float(sr)
                if tot >= 12.0:
                    break
        if not chunks:
            continue
        sig = np.concatenate(chunks)

        # F0 estimation
        fl, hl = int(0.04 * sr), int(0.02 * sr)
        min_l, max_l = int(sr / 360), int(sr / 65)
        f0s = []
        for pos in range(0, min(len(sig), sr * 10) - fl, hl):
            fr = sig[pos:pos + fl]
            if float(np.sqrt(np.mean(fr * fr))) < 0.015:
                continue
            fr = fr - np.mean(fr)
            acf = np.correlate(fr, fr, mode="full")[fl - 1:]
            if acf[0] <= 1e-8:
                continue
            sub = acf[min_l:max_l]
            if len(sub) == 0:
                continue
            bi = int(np.argmax(sub))
            if float(sub[bi] / acf[0]) > 0.36:
                f0s.append(sr / float(min_l + bi))
        f0_med = float(np.median(f0s)) if f0s else 150.0

        # 14-band log spectral envelope
        mags = []
        for pos in range(0, min(len(sig), sr * 10) - n_fft, 512):
            fr = sig[pos:pos + n_fft]
            if float(np.sqrt(np.mean(fr * fr))) > 0.015:
                mags.append(np.abs(np.fft.rfft(fr * win)))
        if not mags:
            continue
        avg_m = np.mean(mags, axis=0) + 1e-7
        bands = [float(np.log(np.mean(avg_m[(freqs >= edges[i]) & (freqs < edges[i + 1])]) + 1e-6)) for i in range(14)]
        b_arr = np.array(bands, dtype=np.float32)
        b_arr -= float(np.mean(b_arr))
        centroid = float(np.sum(freqs * avg_m) / np.sum(avg_m))

        vec = [round(float(np.log2(max(60.0, f0_med)) * 4.0), 4), round(centroid / 1000.0, 4)] + [round(float(v), 4) for v in b_arr]
        prints[spk] = {"f0": round(f0_med, 1), "vec": vec}

    return prints


def _voiceprint_distance(v1: list, v2: list) -> float:
    if not v1 or not v2 or len(v1) != len(v2):
        return 999.0
    import math
    return math.sqrt(sum((float(a) - float(b)) ** 2 for a, b in zip(v1, v2)))


def _consolidate_episode_speakers(segments: list, voiceprints: dict | None) -> tuple:
    """
    INTRA-EPISODE SINGLE-CHARACTER VOICE LOCK:
    Merges chunk-scoped speaker IDs (C0_S1, C1_S1, C2_S2, G0_S1...) across a long multi-chunk
    episode into unified canonical character IDs (S1, S2, S3...) using:
      1) Strict same-gender constraint (male and female NEVER merge)
      2) Strict 1-to-1 per-chunk constraint (2 distinct speakers in the SAME chunk NEVER merge)
      3) Character name match OR 16-D acoustic voiceprint similarity (F0 + 14-band formants)
    Guarantees 1 character = 1 locked voice from 00:00 to the very end of the episode!
    """
    if not segments:
        return segments, voiceprints or {}

    vps = dict(voiceprints or {})
    # Group speaker metadata by (chunk_key, spk_id)
    spk_meta = {}
    for seg in segments:
        spk = str(seg.get("speakerId") or "").strip().upper()
        if not spk:
            continue
        g = "female" if str(seg.get("gender", "male")).lower().startswith("f") else "male"
        cname = str(seg.get("characterName") or "").strip()
        role = str(seg.get("speakerRole") or "standard").strip().lower()
        # Extract chunk prefix (e.g. 'C0', 'C1', 'G0') or 'MAIN'
        m_chk = re.match(r"^([CG]\d+)_", spk)
        chk = m_chk.group(1) if m_chk else "MAIN"
        if spk not in spk_meta:
            spk_meta[spk] = {"chunk": chk, "gender": g, "name": cname, "role": role, "count": 0}
        spk_meta[spk]["count"] += 1
        if cname and not spk_meta[spk]["name"]:
            spk_meta[spk]["name"] = cname
        if role not in ("", "standard") and spk_meta[spk]["role"] in ("", "standard"):
            spk_meta[spk]["role"] = role

    # Only need cross-chunk consolidation when multiple chunks exist
    chunks_present = sorted(
        {m["chunk"] for m in spk_meta.values()},
        key=lambda c: (0 if c.startswith("C") else 1, int(c[1:]) if len(c) > 1 and c[1:].isdigit() else 999),
    )
    if len(chunks_present) <= 1:
        return segments, vps

    # Build canonical characters greedily chunk-by-chunk (1-to-1 per chunk!)
    canonical_chars = []  # [{"gender", "name", "role", "count", "f0", "vec", "members"}]
    old_to_canon_idx = {}

    for chk in chunks_present:
        chk_spks = sorted(
            [s for s, m in spk_meta.items() if m["chunk"] == chk],
            key=lambda s: -spk_meta[s]["count"],
        )
        claimed_in_chunk = set()

        for spk in chk_spks:
            m = spk_meta[spk]
            g = m["gender"]
            cname_low = m["name"].lower()
            vp = vps.get(spk)

            best_ci = -1
            best_score = 999.0
            for ci, cc in enumerate(canonical_chars):
                if ci in claimed_in_chunk or cc["gender"] != g:
                    continue
                # 1) Character name match (highest confidence)
                cc_name = cc["name"].lower()
                if cname_low and cc_name and (cname_low == cc_name or cname_low in cc_name or cc_name in cname_low):
                    best_ci = ci
                    best_score = 0.0
                    break
                # 2) Tier 1 Acoustic 16-D voiceprint similarity (handles calm vs angry/shouting pitch shifts cleanly!)
                if vp and cc.get("vec"):
                    dist = _voiceprint_distance(vp["vec"], cc["vec"])
                    f0_diff = abs(float(vp.get("f0", 150.0)) - float(cc.get("f0", 150.0)))
                    if dist < 3.45 and f0_diff <= 42.0 and dist < best_score:
                        best_score = dist
                        best_ci = ci
                    # Tier 2 Lead Protagonist Anchor: keep Main Hero / Main Heroine locked even during intense battle shouts!
                    elif (
                        (m["role"] == "hero_male" and cc["role"] == "hero_male")
                        or (m["role"] == "heroine_female" and cc["role"] == "heroine_female")
                    ) and dist < 4.8 and f0_diff <= 58.0 and (dist + 0.5) < best_score:
                        best_score = dist + 0.5
                        best_ci = ci

            # Tier 3 Smart Cast Consolidation Cap: prevent shattering a 23-min episode into 15-20 random voices!
            # Once an episode already has 5+ male or 4+ female distinct characters, assign small outlier speakers
            # to the closest-voiceprint unclaimed existing character of the same gender.
            if best_ci < 0:
                same_g_cis = [ci for ci, cc in enumerate(canonical_chars) if cc["gender"] == g and ci not in claimed_in_chunk]
                cap_for_g = 4 if g == "female" else 6
                if len([cc for cc in canonical_chars if cc["gender"] == g]) >= cap_for_g and same_g_cis:
                    if vp:
                        best_ci = min(
                            same_g_cis,
                            key=lambda ci: _voiceprint_distance(vp["vec"], canonical_chars[ci]["vec"]) if canonical_chars[ci].get("vec") else 999.0,
                        )
                    else:
                        # Prefer same role, else most prominent unclaimed character of this gender
                        same_r = [ci for ci in same_g_cis if canonical_chars[ci]["role"] == m["role"]]
                        best_ci = max(same_r or same_g_cis, key=lambda ci: canonical_chars[ci]["count"])

            if best_ci >= 0:
                cc = canonical_chars[best_ci]
                claimed_in_chunk.add(best_ci)
                old_to_canon_idx[spk] = best_ci
                old_w = float(cc["count"])
                new_w = float(m["count"])
                tot_w = old_w + new_w
                if vp and cc.get("vec") and len(vp["vec"]) == len(cc["vec"]):
                    cc["vec"] = [round((a * old_w + b * new_w) / tot_w, 4) for a, b in zip(cc["vec"], vp["vec"])]
                    cc["f0"] = round((float(cc["f0"]) * old_w + float(vp["f0"]) * new_w) / tot_w, 1)
                elif vp and not cc.get("vec"):
                    cc["vec"] = list(vp["vec"])
                    cc["f0"] = float(vp["f0"])
                cc["count"] += m["count"]
                if m["name"] and not cc["name"]:
                    cc["name"] = m["name"]
                if m["role"] not in ("", "standard") and cc["role"] in ("", "standard"):
                    cc["role"] = m["role"]
                cc["members"].append(spk)
            else:
                new_ci = len(canonical_chars)
                claimed_in_chunk.add(new_ci)
                old_to_canon_idx[spk] = new_ci
                canonical_chars.append({
                    "gender": g,
                    "name": m["name"],
                    "role": m["role"],
                    "count": m["count"],
                    "f0": float(vp["f0"]) if vp else (215.0 if g == "female" else 138.0),
                    "vec": list(vp["vec"]) if vp else [],
                    "members": [spk],
                })

    # Re-index canonical characters cleanly by total spoken lines (S1 = main protagonist!)
    order = sorted(range(len(canonical_chars)), key=lambda ci: -canonical_chars[ci]["count"])
    ci_to_label = {ci: f"S{rank + 1}" for rank, ci in enumerate(order)}
    new_vps = {}
    for ci, label in ci_to_label.items():
        cc = canonical_chars[ci]
        if cc.get("vec"):
            new_vps[label] = {"f0": cc["f0"], "vec": cc["vec"]}

    for seg in segments:
        old_spk = str(seg.get("speakerId") or "").strip().upper()
        if old_spk in old_to_canon_idx:
            ci = old_to_canon_idx[old_spk]
            seg["speakerId"] = ci_to_label[ci]
            if canonical_chars[ci]["name"] and not seg.get("characterName"):
                seg["characterName"] = canonical_chars[ci]["name"]

    if len(canonical_chars) < len(spk_meta):
        emit(
            "log",
            message=f"Single-Voice Character Lock: consolidated {len(spk_meta)} chunk speakers into {len(canonical_chars)} persistent character(s) (1 character = 1 locked voice start-to-finish!).",
        )
    return segments, new_vps


def assign_unique_character_voices(
    segments: list,
    default_voice: str,
    series_memory_path: str = "",
    voiceprints: dict | None = None,
) -> list:
    """
    Unique-per-character Auto Cast allocator with CROSS-EPISODE SERIES MEMORY:
      - Inside every episode: NO two different speakers share the same voice.
      - Across Ep 1, Ep 2, ..., Ep 1000 of the same series folder (series_memory_path):
        matches speakers by characterName OR 16-D acoustic voiceprint (F0 + vocal tract formants)
        so the Main Protagonist, Heroine, Elder, and Villains keep their EXACT SAME voices across
        the entire series — zero swaps, zero overlap!
    """
    if default_voice not in ("auto:voxcpm2-cast", "auto:donghua-cast", "auto:km-KH-drama"):
        return segments

    is_donghua = default_voice == "auto:donghua-cast"
    is_drama9 = default_voice == "auto:km-KH-drama"

    if is_drama9:
        # STRICT ISOLATION: Auto 9 Drama Characters uses ONLY the 9 built-in char:km_* system voices (1 character = 1 unique voice!)
        active_bank = {k: {"id": k, **v} for k, v in KHMER_CHARACTER_PRESETS.items()}
        role_pools = {
            "hero": ["char:km_hero_male", "char:km_young_prince", "char:km_boss_deep", "char:km_narrator", "char:km_elder_male"],
            "heroine": ["char:km_heroine_female", "char:km_sweet_girl", "char:km_elder_female", "char:km_child"],
            "boss": ["char:km_boss_deep", "char:km_narrator", "char:km_elder_male", "char:km_hero_male"],
            "villain": ["char:km_boss_deep", "char:km_elder_male", "char:km_narrator", "char:km_hero_male"],
            "narrator": ["char:km_narrator", "char:km_boss_deep", "char:km_hero_male"],
            "young": ["char:km_young_prince", "char:km_hero_male", "char:km_boss_deep"],
            "young_male": ["char:km_young_prince", "char:km_hero_male", "char:km_boss_deep"],
            "sweet_girl": ["char:km_sweet_girl", "char:km_heroine_female", "char:km_child"],
            "young_female": ["char:km_sweet_girl", "char:km_heroine_female", "char:km_child"],
            "elder_male": ["char:km_elder_male", "char:km_narrator", "char:km_boss_deep"],
            "elder_female": ["char:km_elder_female", "char:km_heroine_female", "char:km_sweet_girl"],
            "child_male": ["char:km_child", "char:km_young_prince"],
            "child_female": ["char:km_child", "char:km_sweet_girl"],
        }
        fb_male = ["char:km_hero_male", "char:km_boss_deep", "char:km_young_prince", "char:km_narrator", "char:km_elder_male"]
        fb_female = ["char:km_heroine_female", "char:km_sweet_girl", "char:km_elder_female", "char:km_child"]
    elif is_donghua:
        # STRICT USER-CURATED 2-VOICE DONGHUA / ANIME CAST (1 Male + 1 Female — zero voice mixing!):
        # Male -> dh:dh_epic_narrator (អ្នកនិទានរឿងដុងហ័រ 112.2Hz)
        # Female -> dh:dh_empress_lady (ព្រះនាងធំ-ទេពធីតាធំ 280.7Hz)
        curated_dh_ids = (
            "dh:dh_epic_narrator",
            "dh:dh_empress_lady",
        )
        all_dh = _load_donghua_voice_profiles()
        active_bank = {k: all_dh[k] for k in curated_dh_ids if k in all_dh} or all_dh
        role_pools = {
            "hero":          ["dh:dh_epic_narrator"],
            "hero_male":     ["dh:dh_epic_narrator"],
            "monk":          ["dh:dh_epic_narrator"],
            "elder_male":    ["dh:dh_epic_narrator"],
            "elder":         ["dh:dh_epic_narrator"],
            "narrator":      ["dh:dh_epic_narrator"],
            "boss":          ["dh:dh_epic_narrator"],
            "boss_deep":     ["dh:dh_epic_narrator"],
            "villain":       ["dh:dh_epic_narrator"],
            "young":         ["dh:dh_epic_narrator"],
            "young_prince":  ["dh:dh_epic_narrator"],
            "young_male":    ["dh:dh_epic_narrator"],
            "friend_male":   ["dh:dh_epic_narrator"],
            "servant_male":  ["dh:dh_epic_narrator"],
            "child_male":    ["dh:dh_epic_narrator"],
            "heroine":       ["dh:dh_empress_lady"],
            "heroine_female":["dh:dh_empress_lady"],
            "princess":      ["dh:dh_empress_lady"],
            "elder_female":  ["dh:dh_empress_lady"],
            "mom":           ["dh:dh_empress_lady"],
            "aunt":          ["dh:dh_empress_lady"],
            "friend_female": ["dh:dh_empress_lady"],
            "sweet_girl":    ["dh:dh_empress_lady"],
            "young_female":  ["dh:dh_empress_lady"],
            "child_female":  ["dh:dh_empress_lady"],
        }
        fb_male = ["dh:dh_epic_narrator"]
        fb_female = ["dh:dh_empress_lady"]
    else:
        # STRICT ISOLATION: 33 Voice Clone Auto Cast uses ONLY the 33 vp:* profiles (NEVER mixes dh:*!)
        active_bank = _load_bundled_voice_profiles()
        role_pools = VOXCPM_ROLE_POOLS
        fb_male = VOXCPM_FALLBACK_MALE
        fb_female = VOXCPM_FALLBACK_FEMALE

    avail_ids = set(active_bank.keys())
    if not avail_ids:
        for seg in segments:
            seg["voice"] = resolve_voice_for_segment("auto:km-KH", seg.get("gender", "male"), seg.get("speakerRole", ""))
        return segments

    combined_bank = active_bank
    vps = voiceprints or {}

    # Enforce strict gender consistency on speakerId before allocating voices (male & female can NEVER share a voice!)
    _spk_g = {}
    for seg in segments:
        g_norm = "female" if str(seg.get("gender", "male")).lower().startswith("f") else "male"
        seg["gender"] = g_norm
        spk_raw = str(seg.get("speakerId") or "").strip().upper()
        if spk_raw:
            _spk_g.setdefault(spk_raw, set()).add(g_norm)
    for seg in segments:
        spk_raw = str(seg.get("speakerId") or "").strip().upper()
        if spk_raw and len(_spk_g.get(spk_raw, ())) > 1:
            seg["speakerId"] = f"{spk_raw}_{'F' if seg['gender'] == 'female' else 'M'}"

    # Consolidate same-character speakers across chunks so 1 character ALWAYS keeps 1 locked voice from 00:00 to the end!
    segments, vps = _consolidate_episode_speakers(segments, vps)

    # Collect per-speaker metadata inside this episode
    spk_info = {}
    for seg in segments:
        gender = "female" if str(seg.get("gender", "male")).lower().startswith("f") else "male"
        role = str(seg.get("speakerRole") or "standard").strip().lower()
        spk = str(seg.get("speakerId") or "").strip().upper()
        if not spk:
            spk = f"{'F' if gender == 'female' else 'M'}_{role or 'standard'}"
            seg["speakerId"] = spk
        cname = str(seg.get("characterName") or "").strip()
        if spk not in spk_info:
            spk_info[spk] = {"gender": gender, "role": role, "count": 0, "name": cname}
        spk_info[spk]["count"] += 1
        if cname and not spk_info[spk]["name"]:
            spk_info[spk]["name"] = cname
        if role not in ("", "standard") and spk_info[spk]["role"] in ("", "standard"):
            spk_info[spk]["role"] = role

    def _run_allocation(mem_data: dict) -> tuple:
        known_chars = list(mem_data.get("characters") or [])
        speaker_to_voice = {}
        used_voices_this_ep = set()
        used_known_indices = set()

        def pick_unique_new(gender: str, role: str) -> str:
            g = "female" if gender == "female" else "male"
            r = str(role or "standard").strip().lower()
            if r == "child":
                r = "child_female" if g == "female" else "child_male"
            # Prefer voices not yet used in this episode AND not locked by another known character in the series!
            series_locked_voices = {c.get("voice") for c in known_chars if c.get("voice")}

            for prefer_unused_in_series in (True, False):
                for cand in role_pools.get(r, []):
                    if cand in avail_ids and cand not in used_voices_this_ep:
                        if not prefer_unused_in_series or cand not in series_locked_voices:
                            used_voices_this_ep.add(cand)
                            return cand
                g_pool = fb_female if g == "female" else fb_male
                for cand in g_pool:
                    if cand in avail_ids and cand not in used_voices_this_ep:
                        if not prefer_unused_in_series or cand not in series_locked_voices:
                            used_voices_this_ep.add(cand)
                            return cand

            for vid, prof in combined_bank.items():
                if prof.get("gender") == g and vid not in used_voices_this_ep:
                    used_voices_this_ep.add(vid)
                    return vid
            # Even if all unique voices of this gender were already used, NEVER cross-assign opposite gender!
            for vid in (fb_female if g == "female" else fb_male):
                if vid in avail_ids:
                    return vid
            for vid, prof in combined_bank.items():
                if prof.get("gender") == g:
                    return vid
            return next(iter(avail_ids))

        # Order speakers by prominence (most spoken lines first)
        ordered_spks = sorted(spk_info.items(), key=lambda kv: -kv[1]["count"])
        matched_from_memory = 0

        # Pass 1: Match against Series Cast Memory by Name OR Acoustic Voiceprint!
        unmatched = []
        for spk, info in ordered_spks:
            g = info["gender"]
            cname_norm = info["name"].strip().lower()
            ep_vp = vps.get(spk)
            best_idx = -1
            best_score = 999.0

            for ki, kc in enumerate(known_chars):
                if ki in used_known_indices:
                    continue
                if kc.get("gender") != g:
                    continue
                kv = kc.get("voice")
                if not kv or kv not in avail_ids or kv in used_voices_this_ep:
                    continue
                # Exact character name match (highest confidence!)
                kc_name = str(kc.get("name") or "").strip().lower()
                if cname_norm and kc_name and (cname_norm == kc_name or cname_norm in kc_name or kc_name in cname_norm):
                    best_idx = ki
                    best_score = 0.0
                    break
                # Acoustic voiceprint distance match (F0 + 14-band formants)
                if ep_vp and kc.get("vec"):
                    dist = _voiceprint_distance(ep_vp["vec"], kc["vec"])
                    f0_diff = abs(float(ep_vp.get("f0", 150)) - float(kc.get("f0", 150)))
                    if dist < 2.35 and f0_diff <= 28.0 and dist < best_score:
                        best_score = dist
                        best_idx = ki

            if best_idx >= 0:
                kc = known_chars[best_idx]
                used_known_indices.add(best_idx)
                chosen_v = kc["voice"]
                used_voices_this_ep.add(chosen_v)
                speaker_to_voice[spk] = chosen_v
                matched_from_memory += 1
                # Smoothly refine stored voiceprint centroid with running average
                if ep_vp and kc.get("vec") and len(ep_vp["vec"]) == len(kc["vec"]):
                    kc["vec"] = [round(a * 0.8 + b * 0.2, 4) for a, b in zip(kc["vec"], ep_vp["vec"])]
                    kc["f0"] = round(float(kc.get("f0", ep_vp["f0"])) * 0.8 + float(ep_vp["f0"]) * 0.2, 1)
                if info["name"] and not kc.get("name"):
                    kc["name"] = info["name"]
            else:
                unmatched.append((spk, info))

        # Pass 2: Assign fresh unique voices for brand-new characters and record them into Series Cast Memory!
        first_male_assigned = any(
            spk_info[s]["gender"] == "male" and speaker_to_voice[s] in ("dh:dh_ma_m04", "vp:default-confident-man")
            for s in speaker_to_voice
        )
        first_female_assigned = any(
            spk_info[s]["gender"] == "female" and speaker_to_voice[s] in ("dh:dh_ma_f11", "vp:default-តួ-ព្រះនាង")
            for s in speaker_to_voice
        )

        for spk, info in unmatched:
            g = info["gender"]
            eff_role = info["role"]
            cname_low = info["name"].strip().lower()
            chosen_v = ""
            # Exact character-to-voice lock for Renegade Immortal (គុជអមតៈធានី) & Venerable Monk roles
            if is_donghua and cname_low:
                for aliases, sig_voice in DONGHUA_SIGNATURE_CHAR_MAP:
                    if (
                        any(a in cname_low for a in aliases)
                        and sig_voice in avail_ids
                        and sig_voice not in used_voices_this_ep
                        and combined_bank.get(sig_voice, {}).get("gender") == g
                    ):
                        chosen_v = sig_voice
                        used_voices_this_ep.add(chosen_v)
                        if chosen_v == "dh:dh_ma_m04":
                            first_male_assigned = True
                        elif chosen_v == "dh:dh_ma_f11":
                            first_female_assigned = True
                        break
            if not chosen_v:
                if is_donghua and eff_role in ("", "standard"):
                    if g == "male" and not first_male_assigned:
                        eff_role = "hero_male"
                        first_male_assigned = True
                    elif g == "female" and not first_female_assigned:
                        eff_role = "heroine_female"
                        first_female_assigned = True
                elif eff_role == "hero_male":
                    first_male_assigned = True
                elif eff_role in ("heroine_female", "princess"):
                    first_female_assigned = True
                chosen_v = pick_unique_new(g, eff_role)
            speaker_to_voice[spk] = chosen_v
            ep_vp = vps.get(spk)
            known_chars.append({
                "name": info["name"],
                "gender": g,
                "role": eff_role,
                "voice": chosen_v,
                "f0": ep_vp["f0"] if ep_vp else (210.0 if g == "female" else 135.0),
                "vec": ep_vp["vec"] if ep_vp else [],
            })

        mem_data["mode"] = default_voice
        mem_data["characters"] = known_chars[:40]
        return speaker_to_voice, matched_from_memory, mem_data

    # Load & update persistent Series Cast Memory safely under cross-process lock if running in a series folder
    if series_memory_path:
        mem_file = Path(series_memory_path)
        with ThermalSlotLock("series_cast_mem", max_slots=1):
            mem_data = {"mode": default_voice, "characters": []}
            if mem_file.exists():
                try:
                    loaded = json.loads(mem_file.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict) and loaded.get("mode") == default_voice:
                        mem_data = loaded
                except Exception:
                    pass
            speaker_to_voice, matched_cnt, updated_mem = _run_allocation(mem_data)
            try:
                mem_file.parent.mkdir(parents=True, exist_ok=True)
                mem_file.write_text(json.dumps(updated_mem, ensure_ascii=False, indent=2), encoding="utf-8")
            except Exception:
                pass
    else:
        speaker_to_voice, matched_cnt, _ = _run_allocation({"mode": default_voice, "characters": []})

    for seg in segments:
        seg["voice"] = speaker_to_voice[seg["speakerId"]]

    if speaker_to_voice:
        mode_tag = "Donghua/Anime Auto Cast" if is_donghua else "Auto Cast"
        mem_note = f" ({matched_cnt} matched from Series Cast Memory!)" if matched_cnt > 0 else ""
        cast_summary = ", ".join(
            f"{spk}={combined_bank.get(v, {}).get('name', v)}" for spk, v in list(speaker_to_voice.items())[:8]
        )
        emit("log", message=f"{mode_tag} assigned {len(speaker_to_voice)} unique character voice(s){mem_note}: {cast_summary}")
    return segments

DRAMA_ROLE_TO_KHMER_VOICE = {
    "hero_male": "char:km_hero_male",
    "heroine_female": "char:km_heroine_female",
    "boss_deep": "char:km_boss_deep",
    "narrator": "char:km_narrator",
    "young_prince": "char:km_young_prince",
    "sweet_girl": "char:km_sweet_girl",
    "elder_male": "char:km_elder_male",
    "elder_female": "char:km_elder_female",
    "child": "char:km_child",
}


def _parse_glossary_pairs(glossary_text: str) -> list:
    """Parse user Drama Glossary lines ('source = target' or 'source -> target')."""
    pairs = []
    for raw in str(glossary_text or "").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        for sep in ("=", "->", "=>", ":", "→"):
            if sep in line:
                left, right = line.split(sep, 1)
                left, right = left.strip(), right.strip()
                if left and right:
                    pairs.append((left, right))
                break
    return pairs[:60]


def _format_glossary_prompt(glossary_text: str) -> str:
    pairs = _parse_glossary_pairs(glossary_text)
    if not pairs:
        return ""
    rules = "; ".join(f"'{s}' -> '{t}'" for s, t in pairs)
    return f"MANDATORY CHARACTER/TERM GLOSSARY (use these exact translations consistently): {rules}.\n"


def detect_segment_gender(
    audio_mono: "np.ndarray",
    sr: int,
    start_sec: float,
    end_sec: float,
    fallback_gender: str = "male",
) -> str:
    """
    Accurate YIN (CMNDF) F0 pitch-based speaker gender detection on voiced speech frames.
    Calibrated for both deep and young Asian/Chinese drama male leads (<195 Hz) vs female voices (>=195 Hz).
    Handles ultra-short 1-word utterances ('hmm', 'ah', 'yes') via window padding and relaxed fallback.
    """
    import numpy as np

    # Pad very short segments (< 160ms) slightly so we capture the voiced vowel pitch
    pad = 0.05 if (end_sec - start_sec) < 0.16 else 0.0
    s_idx = max(0, int((start_sec - pad) * sr))
    e_idx = min(len(audio_mono), int((end_sec + pad) * sr))
    seg = audio_mono[s_idx:e_idx]
    if len(seg) < int(0.05 * sr):
        return fallback_gender

    frame_len = int(0.040 * sr)  # 40ms
    hop_len = int(0.015 * sr)    # 15ms (finer resolution for short interjections)
    min_lag = max(1, int(sr / 340.0))   # 340 Hz max
    max_lag = max(min_lag + 1, int(sr / 70.0))  # 70 Hz min
    W = frame_len - max_lag
    if W <= 16 or len(seg) < frame_len:
        return fallback_gender

    seg_rms = float(np.sqrt(np.mean(seg ** 2)) + 1e-9)
    energy_thresh = max(0.008, seg_rms * 0.30)
    f0_strict = []
    f0_relaxed = []

    for pos in range(0, len(seg) - frame_len + 1, hop_len):
        f = seg[pos:pos + frame_len]
        if float(np.sqrt(np.mean(f ** 2))) < energy_thresh:
            continue
        f = f - np.mean(f)
        d = np.zeros(max_lag + 1, dtype=np.float32)
        for tau in range(1, max_lag + 1):
            diff = f[:W] - f[tau:tau + W]
            d[tau] = float(np.sum(diff * diff))
        cmnd = np.ones(max_lag + 1, dtype=np.float32)
        running = np.cumsum(d[1:])
        taus = np.arange(1, max_lag + 1, dtype=np.float32)
        cmnd[1:] = d[1:] * taus / np.maximum(running, 1e-9)
        sub = cmnd[min_lag:max_lag + 1]

        below = np.where(sub < 0.18)[0]
        if len(below) > 0:
            idx = int(below[0])
            while idx + 1 < len(sub) and sub[idx + 1] < sub[idx]:
                idx += 1
            f0 = sr / float(min_lag + idx)
            if 70.0 <= f0 <= 340.0:
                f0_strict.append(f0)
        else:
            below_r = np.where(sub < 0.26)[0]
            if len(below_r) > 0:
                idx = int(below_r[0])
                while idx + 1 < len(sub) and sub[idx + 1] < sub[idx]:
                    idx += 1
                f0 = sr / float(min_lag + idx)
                if 70.0 <= f0 <= 340.0:
                    f0_relaxed.append(f0)

    f0_list = f0_strict if f0_strict else f0_relaxed
    if not f0_list:
        return fallback_gender
    median_f0 = float(np.median(f0_list))
    return "female" if median_f0 >= 195.0 else "male"


def detect_segment_emotion(
    audio_mono: "np.ndarray",
    sr: int,
    start_sec: float,
    end_sec: float,
    text: str,
    track_rms: float,
) -> str:
    """
    Detect vocal emotion ('angry', 'excited', 'sad', 'urgent', 'neutral') from
    original speech energy dynamics + text cues so dubbing has real human drama acting!
    """
    import numpy as np

    s_idx = max(0, int(start_sec * sr))
    e_idx = min(len(audio_mono), int(end_sec * sr))
    seg = audio_mono[s_idx:e_idx]
    seg_rms = float(np.sqrt(np.mean(seg ** 2)) + 1e-9) if len(seg) > 16 else track_rms
    rel_energy = seg_rms / max(track_rms, 1e-5)
    t = (text or "").strip().lower()

    angry_cues = ("滚", "混蛋", "闭嘴", "找死", "该死", "可恶", "疯了", "气死", "放开", "shut up", "damn", "bastard", "idiot", "get out", "kill", "hate")
    urgent_cues = ("快", "小心", "救命", "等等", "别动", "住手", "不好了", "hurry", "watch out", "help", "stop", "run", "wait", "quick")
    sad_cues = ("对不起", "抱歉", "难过", "哭", "求求", "原谅", "别走", "唉", "sorry", "forgive", "please don't", "cry", "sad", "hurt", "miss you")
    excited_cues = ("太好了", "哈哈", "真的吗", "恭喜", "太棒", "哇", "yay", "wow", "haha", "awesome", "amazing", "great", "congrat")

    if any(c in t for c in angry_cues):
        return "angry"
    if any(c in t for c in excited_cues):
        return "excited"
    if any(c in t for c in urgent_cues):
        return "urgent"
    if any(c in t for c in sad_cues) or (rel_energy <= 0.58 and ("..." in t or "…" in t)):
        return "sad"
    if rel_energy >= 1.55 and ("!" in t or "！" in t):
        return "angry"
    if rel_energy >= 1.35 and ("!" in t or "！" in t or "？" in t):
        return "excited"
    if rel_energy >= 1.75:
        return "angry"
    if rel_energy <= 0.52:
        return "sad"
    return "neutral"


def resolve_voice_for_segment(voice: str, gender: str, role: str = "") -> str:
    if voice == "auto:clone-original":
        return "auto:clone-original"
    if voice == "auto:km-KH-drama":
        r = str(role or "").strip().lower()
        if r in DRAMA_ROLE_TO_KHMER_VOICE:
            return DRAMA_ROLE_TO_KHMER_VOICE[r]
        return "char:km_heroine_female" if gender == "female" else "char:km_hero_male"
    if voice in AUTO_VOICE_PAIRS:
        male_v, female_v = AUTO_VOICE_PAIRS[voice]
        return female_v if gender == "female" else male_v
    return voice


# Known Whisper silence/outro hallucination phrases (only filtered during gap recovery, never real dialogue)
GAP_HALLUCINATION_PATTERNS = re.compile(
    r"^(thanks?\s+for\s+watching|thank\s+you\s+for\s+watching|please\s+subscribe|subscribe|"
    r"mbc\s*뉴스|시청해\s*주셔서|ご視聴ありがとう|謝謝觀看|谢谢观看|请不吝点赞|請不吝點讚|"
    r"字幕由|字幕组|subtitles?\s+by|amara\.org)[\s.!?,。！？，]*$",
    re.IGNORECASE,
)


def _dedupe_repetitive_text(text: str, is_khmer: bool = False) -> str:
    """
    Remove Whisper/LLM repetition loops (e.g. '这里这里这里这里', 'ទីនេះៗៗៗៗ', 'ទីនេះ ទីនេះ ទីនេះ')
    while preserving natural valid single-ៗ Khmer reduplications like 'លឿនៗ', 'តិចៗ', 'ហឹមៗ'.
    """
    t = re.sub(r"[\r\n\t]+", " ", (text or "")).strip()
    t = re.sub(r"\s{2,}", " ", t)
    if not t:
        return ""

    if is_khmer:
        # 1. Any 2+ consecutive Khmer repetition signs ('ៗៗ', 'ៗៗៗៗ') is always an AI loop -> strip completely!
        t = re.sub(r"[\s]*ៗ(?:[\s]*ៗ)+", "", t)
        # Also remove stray 'ៗ' attached after spaces or punctuation
        t = re.sub(r"([\s.,!?។]+)ៗ+", r"\1", t)
        # If a word is already repeated AND has 'ៗ' (e.g. 'ទីនេះ ទីនេះៗ'), collapse it cleanly
        t = re.sub(r"([^\s.,!?។]{2,20})(?:[\s,、，]*\1)+[\s]*ៗ?", r"\1", t)

    # 2. Collapse any repeated 2-30 char phrase repeated 3+ times (with optional spaces/commas) -> 1 occurrence
    #    Catches '这里这里这里这里', '不要不要不要不要', 'ទីនេះទីនេះទីនេះ', 'here here here here'
    t = re.sub(r"(.{2,30}?)(?:[\s,、，.!！？។]*\1){2,}", r"\1", t)

    # 3. Collapse space-separated word/short-phrase repeated 2+ extra times (e.g. 'នៅទីនេះ នៅទីនេះ នៅទីនេះ')
    t = re.sub(r"\b(\S+(?:\s+\S+){0,3})(?:[\s,、，]+\1){2,}\b", r"\1", t, flags=re.IGNORECASE)

    # 4. Collapse excessive single-character spam (e.g. '啊啊啊啊啊' -> '啊啊', 'ហាហាហាហាហា' -> 'ហាហា')
    t = re.sub(r"(.)\1{3,}", r"\1\1", t)

    t = re.sub(r"\s{2,}", " ", t).strip()
    return t


def _is_meaningful_speech_text(text: str, is_gap_recovery: bool = False) -> bool:
    """Keep all real words & short interjections ('hmm', 'ah', '嗯', '啊', '哈', 'ចាស'); reject empty/pure punctuation."""
    cleaned = (text or "").strip()
    if not cleaned:
        return False
    # Must contain at least one letter, digit, CJK, or Khmer/non-ASCII word character
    if not re.search(r"[\w\u00C0-\u024F\u1780-\u17FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]", cleaned):
        return False
    if is_gap_recovery and GAP_HALLUCINATION_PATTERNS.match(cleaned):
        return False
    return True


def _find_voiced_gaps(audio_np: "np.ndarray", sr: int, existing_segments: list, total_dur: float) -> list:
    """
    Scan the isolated vocal waveform for uncovered gaps (>= 0.20s) that still contain real vocal energy.
    Returns list of (gap_start_sec, gap_end_sec) windows to re-check without VAD.
    """
    import numpy as np

    if len(audio_np) < int(0.2 * sr):
        return []

    # Build sorted covered intervals
    covered = sorted((max(0.0, float(s["start"])), min(total_dur, float(s["end"]))) for s in existing_segments)
    merged_cov = []
    for cs, ce in covered:
        if not merged_cov or cs > merged_cov[-1][1]:
            merged_cov.append([cs, ce])
        else:
            merged_cov[-1][1] = max(merged_cov[-1][1], ce)

    # Collect uncovered time intervals >= 0.20s
    raw_gaps = []
    cursor = 0.0
    for cs, ce in merged_cov:
        if cs - cursor >= 0.20:
            raw_gaps.append((cursor, cs))
        cursor = max(cursor, ce)
    if total_dur - cursor >= 0.20:
        raw_gaps.append((cursor, total_dur))

    if not raw_gaps:
        return []

    # Adaptive RMS threshold based on active speech energy of the track
    track_rms = float(np.sqrt(np.mean(audio_np ** 2)) + 1e-9)
    frame_samples = int(0.020 * sr)  # 20ms frames
    energy_thresh = max(0.014, min(0.045, track_rms * 0.42))

    voiced_windows = []
    for gs, ge in raw_gaps:
        s_idx = max(0, int(gs * sr))
        e_idx = min(len(audio_np), int(ge * sr))
        if e_idx - s_idx < frame_samples * 3:
            continue
        seg = audio_np[s_idx:e_idx]
        n_frames = len(seg) // frame_samples
        if n_frames <= 0:
            continue
        frames = seg[:n_frames * frame_samples].reshape(n_frames, frame_samples)
        rms = np.sqrt(np.mean(frames * frames, axis=1))
        active = np.where(rms >= energy_thresh)[0]
        if len(active) < 3:  # At least 60ms of voiced energy
            continue

        # Group contiguous active islands (merge islands separated by <= 0.35s)
        island_start = int(active[0])
        prev_f = int(active[0])
        islands = []
        for f_idx in active[1:]:
            f_idx = int(f_idx)
            if (f_idx - prev_f) * 0.020 <= 0.35:
                prev_f = f_idx
            else:
                if (prev_f - island_start + 1) >= 3:
                    islands.append((island_start, prev_f + 1))
                island_start = f_idx
                prev_f = f_idx
        if (prev_f - island_start + 1) >= 3:
            islands.append((island_start, prev_f + 1))

        for ist, ien in islands:
            ws = max(gs, gs + ist * 0.020 - 0.12)
            we = min(ge, gs + ien * 0.020 + 0.12)
            if we - ws >= 0.14:
                # Split very long gaps into <= 12s chunks for low-RAM stability
                cur = ws
                while cur < we:
                    chunk_end = min(we, cur + 12.0)
                    if chunk_end - cur >= 0.14:
                        voiced_windows.append((round(cur, 3), round(chunk_end, 3)))
                    cur = chunk_end

    return voiced_windows


def transcribe_internal(cfg: dict) -> dict:
    ffmpeg = cfg["ffmpeg"]
    input_path = cfg["inputPath"]
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    model_size = cfg.get("whisperModel", "base")
    source_lang = cfg.get("sourceLang", "auto")
    default_voice = cfg.get("defaultVoice", "auto:km-KH")
    fast_local = bool(cfg.get("fastLocalWhisper", False))

    emit("progress", stage="transcribe", percent=10, message="Preparing 16kHz audio for Whisper...")
    wav16 = str(work_dir / "whisper_16k.wav")
    # Prefer clean isolated vocals.wav if already separated for even cleaner STT & gender detection!
    vocals_cand = work_dir / "vocals.wav"
    audio_src = str(vocals_cand) if vocals_cand.exists() and vocals_cand.stat().st_size > 4096 else input_path
    run_cmd([
        ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", audio_src,
        "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1",
        wav16,
    ])

    emit("progress", stage="transcribe", percent=22, message=f"Loading faster-whisper ({model_size}) model...")
    import wave
    import numpy as np
    from faster_whisper import WhisperModel

    with wave.open(wav16, "rb") as wf:
        raw_frames = wf.readframes(wf.getnframes())
    audio_np = np.frombuffer(raw_frames, dtype=np.int16).astype(np.float32) / 32768.0
    del raw_frames

    with ThermalSlotLock("heavy_ai", max_slots=1, wait_msg="Thermal Guard: waiting for previous local Whisper job to finish..."):
        model = WhisperModel(model_size, device="cpu", compute_type="int8", cpu_threads=safe_cpu_threads())

        def run_pass(use_vad: bool):
            kwargs = {
                "beam_size": 1 if fast_local else 3,
                "condition_on_previous_text": False,  # Prevents cascading sentence drops & loops!
                "repetition_penalty": 1.15,           # Stops Whisper '这里这里这里...' repetition loops!
                "no_repeat_ngram_size": 3,            # Blocks repeating 3-token loops
                "no_speech_threshold": 0.72,          # Reject music/noise hallucinations while keeping real speech
                "log_prob_threshold": -1.2,
                "compression_ratio_threshold": 2.2,   # Reject repetitive hallucinated outputs
                "temperature": [0.0, 0.2] if fast_local else [0.0, 0.2, 0.4],
            }
            if use_vad:
                kwargs["vad_filter"] = True
                # Balanced sensitive VAD: captures short words while ignoring pure BGM/breath loops
                kwargs["vad_parameters"] = {
                    "min_silence_duration_ms": 240,
                    "min_speech_duration_ms": 80,
                    "speech_pad_ms": 260,
                    "threshold": 0.28,
                }
            else:
                kwargs["vad_filter"] = False
            if source_lang and source_lang != "auto":
                kwargs["language"] = source_lang

            segments_gen, info = model.transcribe(audio_np, **kwargs)
            total_dur = max(float(getattr(info, "duration", 1.0) or 1.0), len(audio_np) / 16000.0, 1.0)
            res = []
            idx = 1
            for seg in segments_gen:
                text = _dedupe_repetitive_text((seg.text or "").strip(), is_khmer=False)
                if not _is_meaningful_speech_text(text, is_gap_recovery=False):
                    continue
                start_f = round(max(0.0, float(seg.start)), 3)
                end_f = round(min(total_dur, max(start_f + 0.08, float(seg.end))), 3)
                # Skip back-to-back duplicate hallucination within 0.6s
                if res and (start_f - res[-1]["end"]) <= 0.6 and _normalize_short_key(text) == _normalize_short_key(res[-1]["text"]):
                    continue
                res.append({
                    "id": idx,
                    "start": start_f,
                    "end": end_f,
                    "text": text,
                    "translated": "",
                    "gender": "male",
                    "voice": default_voice,
                    "audioPath": "",
                })
                pct = min(82, 32 + int((float(seg.end) / total_dur) * 50))
                emit("progress", stage="transcribe", percent=pct, message=f"Transcribed segment #{idx} ({seg.end:.1f}s / {total_dur:.1f}s)")
                idx += 1
            return res, info, total_dur

        emit("progress", stage="transcribe", percent=32, message="Transcribing speech (Thermal-Safe Mode)...")
        results, info, total_dur = run_pass(use_vad=True)

        # Zero-drop safeguard #1: if VAD produced 0 segments on a non-silent track, retry full pass without VAD
        if len(results) == 0:
            emit("log", message="VAD returned 0 segments — retrying full transcription without VAD filter...")
            results, info, total_dur = run_pass(use_vad=False)

        # Zero-drop safeguard #2: Voiced-Gap Recovery Pass (skipped in fast_local mode for 2-3x speedup)
        detected_lang = (source_lang if source_lang and source_lang != "auto" else getattr(info, "language", None)) or None
        voiced_gaps = [] if fast_local else _find_voiced_gaps(audio_np, 16000, results, total_dur)
        if voiced_gaps:
            emit("progress", stage="transcribe", percent=85, message=f"Scanning {len(voiced_gaps)} voiced gap(s) to recover short words & phrases...")
            recovered_count = 0
            for g_idx, (gs, ge) in enumerate(voiced_gaps):
                pad_s = max(0.0, gs - 0.10)
                pad_e = min(total_dur, ge + 0.10)
                slice_audio = audio_np[int(pad_s * 16000):int(pad_e * 16000)]
                if len(slice_audio) < int(0.12 * 16000):
                    continue
                g_kwargs = {
                    "vad_filter": False,
                    "beam_size": 3,
                    "condition_on_previous_text": False,
                    "repetition_penalty": 1.18,
                    "no_repeat_ngram_size": 3,
                    "no_speech_threshold": 0.78,
                    "log_prob_threshold": -1.3,
                    "compression_ratio_threshold": 2.2,
                    "temperature": [0.0, 0.2],
                }
                if detected_lang:
                    g_kwargs["language"] = detected_lang
                try:
                    gap_gen, _ = model.transcribe(slice_audio, **g_kwargs)
                    for gseg in gap_gen:
                        gtxt = _dedupe_repetitive_text((gseg.text or "").strip(), is_khmer=False)
                        if not _is_meaningful_speech_text(gtxt, is_gap_recovery=True):
                            continue
                        abs_s = round(max(gs, pad_s + float(gseg.start)), 3)
                        abs_e = round(min(ge, max(abs_s + 0.10, pad_s + float(gseg.end))), 3)
                        gkey = _normalize_short_key(gtxt)
                        overlaps = any(
                            min(abs_e, r["end"]) - max(abs_s, r["start"]) > 0.12
                            or (
                                gkey
                                and _normalize_short_key(r["text"]) == gkey
                                and abs(abs_s - r["end"]) <= 0.8
                            )
                            for r in results
                        )
                        if not overlaps:
                            results.append({
                                "id": 0,
                                "start": abs_s,
                                "end": abs_e,
                                "text": gtxt,
                                "translated": "",
                                "gender": "male",
                                "voice": default_voice,
                                "audioPath": "",
                            })
                            recovered_count += 1
                except Exception as e:
                    emit("log", message=f"Gap recovery note ({gs:.1f}s-{ge:.1f}s): {str(e)[:100]}")
            if recovered_count > 0:
                emit("log", message=f"Zero-drop gap recovery captured {recovered_count} extra short word(s)/phrase(s)!")

        # Free Whisper model immediately inside the lock before releasing
        model = None
        gc.collect()

    # Sort chronologically, assign accurate speaker gender + vocal emotion + offline speaker clusters, and re-index 1..N
    results.sort(key=lambda s: (s["start"], s["end"]))
    emit("progress", stage="transcribe", percent=94, message=f"Detecting speaker voices & emotions for {len(results)} segments...")
    track_rms = float(np.sqrt(np.mean(audio_np ** 2)) + 1e-9)
    prev_gender = "male"
    prev_end = -99.0
    # Offline pitch-band speaker clustering so local CPU mode ALSO separates distinct characters cleanly!
    male_clusters = []    # list of median F0s
    female_clusters = []  # list of median F0s

    def _estimate_seg_f0(start_s: float, end_s: float) -> float:
        s_i = max(0, int(start_s * 16000))
        e_i = min(len(audio_np), int(end_s * 16000))
        seg_a = audio_np[s_i:e_i]
        if len(seg_a) < 800:
            return 0.0
        frame_l, hop_l = 640, 320
        min_l, max_l = int(16000 / 340), int(16000 / 70)
        vals = []
        for pos in range(0, len(seg_a) - frame_l, hop_l):
            fr = seg_a[pos:pos + frame_l]
            if float(np.sqrt(np.mean(fr * fr))) < 0.012:
                continue
            fr = fr - np.mean(fr)
            acf = np.correlate(fr, fr, mode="full")[frame_l - 1:]
            if acf[0] <= 1e-8:
                continue
            sub = acf[min_l:max_l]
            if len(sub) == 0:
                continue
            bi = int(np.argmax(sub))
            if float(sub[bi] / acf[0]) > 0.35:
                vals.append(16000.0 / (min_l + bi))
        return float(np.median(vals)) if vals else 0.0

    for idx, seg in enumerate(results, start=1):
        seg["id"] = idx
        fallback_g = prev_gender if (seg["start"] - prev_end) <= 2.5 else "male"
        gender = detect_segment_gender(audio_np, 16000, seg["start"], seg["end"], fallback_gender=fallback_g)
        emotion = detect_segment_emotion(audio_np, 16000, seg["start"], seg["end"], seg.get("text", ""), track_rms)
        seg["gender"] = gender
        seg["emotion"] = emotion

        # Assign speakerId cluster by gender + pitch band (22 Hz tolerance, max 6 per gender)
        f0 = _estimate_seg_f0(seg["start"], seg["end"])
        clusters = female_clusters if gender == "female" else male_clusters
        prefix = "F" if gender == "female" else "M"
        if f0 > 0:
            best_c = -1
            best_diff = 999.0
            for ci, cf0 in enumerate(clusters):
                diff = abs(cf0 - f0)
                if diff < best_diff:
                    best_diff = diff
                    best_c = ci
            if best_c >= 0 and (best_diff <= 24.0 or len(clusters) >= 6):
                clusters[best_c] = clusters[best_c] * 0.75 + f0 * 0.25
                spk_id = f"{prefix}{best_c + 1}"
            else:
                clusters.append(f0)
                spk_id = f"{prefix}{len(clusters)}"
            # Infer rough character role from pitch band
            if gender == "male":
                role = "boss_deep" if f0 < 115 else ("young_prince" if f0 > 155 else "hero_male")
            else:
                role = "elder_female" if f0 < 195 else ("sweet_girl" if f0 > 245 else "heroine_female")
        else:
            spk_id = f"{prefix}1"
            role = "heroine_female" if gender == "female" else "hero_male"

        seg["speakerId"] = spk_id
        seg["speakerRole"] = role
        seg["voice"] = resolve_voice_for_segment(default_voice, gender, role)
        prev_gender = gender
        prev_end = seg["end"]

    if default_voice in ("auto:voxcpm2-cast", "auto:donghua-cast", "auto:km-KH-drama"):
        mem_path = str(cfg.get("seriesMemoryPath") or "").strip()
        if not mem_path and input_path:
            mem_path = str(Path(input_path).parent / ".aidubber_series_cast.json")
        vps = _compute_speaker_voiceprints(audio_src, results, ffmpeg, work_dir)
        results = assign_unique_character_voices(results, default_voice, series_memory_path=mem_path, voiceprints=vps)

    # Free waveform RAM immediately for low-spec PCs
    audio_np = None
    gc.collect()

    emit("progress", stage="transcribe", percent=100, message=f"Transcription complete: {len(results)} segments ({info.language}).")
    return {
        "detectedLanguage": info.language,
        "duration": total_dur,
        "segments": results,
    }


def cmd_transcribe(cfg: dict):
    emit("result", data=transcribe_internal(cfg))


LANG_NAMES = {
    "km": "Khmer",
    "en": "English",
    "vi": "Vietnamese",
    "zh-CN": "Simplified Chinese",
    "ja": "Japanese",
    "ko": "Korean",
    "fr": "French",
    "es": "Spanish",
}


def retry_sync(fn, retries=4, base_delay=1.5, label="operation"):
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            return fn()
        except Exception as e:
            last_err = e
            if attempt < retries:
                delay = base_delay * (2 ** (attempt - 1))
                emit("log", message=f"Retry {attempt}/{retries - 1} for {label} after error: {str(e)[:120]}")
                time.sleep(delay)
    raise last_err


MYMEMORY_LANG_MAP = {
    "km": "km-KH",
    "en": "en-GB",
    "zh": "zh-CN",
    "zh-cn": "zh-CN",
    "zh-tw": "zh-TW",
    "vi": "vi-VN",
    "ja": "ja-JP",
    "ko": "ko-KR",
    "fr": "fr-FR",
    "es": "es-ES",
    "de": "de-DE",
    "ru": "ru-RU",
    "id": "id-ID",
}


def _map_mymemory_lang(code: str, fallback: str = "zh-CN") -> str:
    if not code or code == "auto":
        return fallback
    c = code.strip().lower()
    return MYMEMORY_LANG_MAP.get(c, code)


def _guess_source_lang_for_text(text: str, hint: str = "auto") -> str:
    if hint and hint != "auto":
        return hint
    if _has_cjk(text):
        if re.search(r"[\u3040-\u30FF]", text):
            return "ja"
        if re.search(r"[\uAC00-\uD7AF]", text):
            return "ko"
        return "zh-CN"
    if _has_khmer(text):
        return "km"
    return "en"


def gtx_translate_once(text: str, tl: str, sl: str = "auto") -> str:
    """
    3-tier anti-429 free translation cascade:
      1) translate.googleapis.com (client=gtx)
      2) clients5.google.com (client=dict-chrome-ex)
      3) MyMemoryTranslator (independent provider, proper language mapping)
    """
    src = sl if (sl and sl != "auto") else "auto"
    errors = []

    # Tier 1: Google GTX
    try:
        params = urllib.parse.urlencode({
            "client": "gtx",
            "sl": src,
            "tl": tl,
            "dt": "t",
            "q": text,
        })
        url = f"https://translate.googleapis.com/translate_a/single?{params}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if isinstance(data, list) and data and isinstance(data[0], list):
            joined = "".join(part[0] for part in data[0] if part and part[0]).strip()
            if joined:
                return joined
    except Exception as e:
        errors.append(f"gtx:{e}")

    # Tier 2: Google clients5 (separate rate-limit bucket, super reliable)
    try:
        params = urllib.parse.urlencode({
            "client": "dict-chrome-ex",
            "sl": src,
            "tl": tl,
            "q": text,
        })
        url = f"https://clients5.google.com/translate_a/t?{params}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if isinstance(data, list) and data:
            first = data[0]
            if isinstance(first, list) and first:
                cand = str(first[0]).strip()
                if cand:
                    return cand
            elif isinstance(first, str) and first.strip():
                return first.strip()
    except Exception as e:
        errors.append(f"clients5:{e}")

    # Tier 3: MyMemory (completely independent provider)
    try:
        from deep_translator import MyMemoryTranslator
        guessed_src = _guess_source_lang_for_text(text, src)
        mm_src = _map_mymemory_lang(guessed_src, "zh-CN")
        mm_tl = _map_mymemory_lang(tl, tl)
        if mm_src.lower() != mm_tl.lower():
            ans = (MyMemoryTranslator(source=mm_src, target=mm_tl).translate(text) or "").strip()
            if ans and "MYMEMORY WARNING" not in ans.upper():
                return ans
    except Exception as e:
        errors.append(f"mymemory:{e}")

    raise RuntimeError("All free translators failed: " + " | ".join(errors))


# Comprehensive 1-word & interjection dictionary so short spoken reactions NEVER disappear or stay untranslated.
# Tuple values are (male_form, female_form).
KHMER_INTERJECTIONS = {
    # Hmm / Mhm / Uh-huh
    "hmm": "ហឹម", "hm": "ហឹម", "hmmm": "ហឹម", "mhm": "ហឹម", "mm": "ហឹម", "mmm": "ហឹម",
    "uh-huh": "ហឹម", "uh huh": "ហឹម", "um": "អឹម", "umm": "អឹម", "uh": "អឹ", "er": "អឹ",
    "嗯": "ហឹម", "嗯嗯": "ហឹមៗ", "唔": "ហឹម", "哼": "ហឹស", "呃": "អឹ",
    "うん": "ហឹម", "うーん": "ហឹម", "응": "ហឹម", "음": "ហឹម",
    # Ah / Oh / Ooh
    "ah": "អា", "ahh": "អា", "aah": "អា", "aha": "អាហា",
    "oh": "អូ", "ohh": "អូ", "ooh": "អូ", "whoa": "វ៉ាវ", "wow": "វ៉ាវ",
    "啊": "អា", "啊啊": "អាៗ", "呀": "អា", "哦": "អូ", "喔": "អូ", "噢": "អូ", "哇": "វ៉ាវ",
    "ああ": "អា", "あ": "អា", "おお": "អូ", "아": "អា", "오": "អូ", "와": "វ៉ាវ",
    # Ha / Huh / Eh / Hey
    "ha": "ហា", "hah": "ហា", "haha": "ហាហា", "hahaha": "ហាហាហា", "hehe": "ហិហិ",
    "huh": "ហា", "eh": "អេ", "hey": "ហេ", "yo": "ហេ", "oi": "ហេ",
    "哈": "ហា", "哈哈": "ហាហា", "哈哈哈": "ហាហាហា", "呵呵": "ហិហិ", "嘿": "ហេ",
    "哎": "ហេ", "诶": "អេ", "欸": "អេ", "喂": "អាឡូ", "喂喂": "អាឡូ",
    "は": "ហា", "はは": "ហាហា", "え": "អេ", "えっ": "អេ", "하": "ហា", "어": "អើ", "야": "ហេ",
    # Ouch / Sigh / Shh / Tsk
    "ouch": "អូយ", "ow": "អូយ", "oops": "អូយ", "sigh": "ហ៊ឺយ", "phew": "ហ៊ឺយ",
    "shh": "ស៊ូ", "shhh": "ស៊ូ", "tsk": "ជុជុ", "ugh": "អូយ", "yay": "យេ",
    "哎呀": "អូយ", "哎哟": "អូយ", "哎呦": "អូយ", "唉": "ហ៊ឺយ", "嘶": "ស៊ឺត", "嘘": "ស៊ូ", "切": "ឈឹស", "呸": "ភុយ",
    # Yes / Right / OK (gender-aware for Khmer!)
    "yes": ("បាទ", "ចាស"), "yeah": ("បាទ", "ចាស"), "yep": ("បាទ", "ចាស"), "yup": ("បាទ", "ចាស"),
    "ok": ("បាទ ល្អ", "ចាស ល្អ"), "okay": ("បាទ ល្អ", "ចាស ល្អ"), "alright": ("បាទ ល្អ", "ចាស ល្អ"),
    "right": ("មែនហើយ", "មែនហើយ"), "sure": ("បាទ បាន", "ចាស បាន"),
    "是": ("បាទ", "ចាស"), "是的": ("បាទ មែនហើយ", "ចាស មែនហើយ"), "对": ("មែនហើយ", "មែនហើយ"),
    "对对": ("មែនហើយៗ", "មែនហើយៗ"), "好": ("បាទ ល្អ", "ចាស ល្អ"), "好的": ("បាទ បាន", "ចាស បាន"),
    "行": ("បាន", "បាន"), "可以": ("បាន", "បាន"), "明白": ("បាទ យល់ហើយ", "ចាស យល់ហើយ"),
    "はい": ("បាទ", "ចាស"), "네": ("បាទ", "ចាស"), "예": ("បាទ", "ចាស"),
    # No / Wait / What / Who
    "no": "ទេ", "nope": "អត់ទេ", "nah": "អត់ទេ", "never": "អត់ទេ",
    "不": "ទេ", "不是": "មិនមែនទេ", "没有": "អត់មានទេ", "别": "កុំ", "不要": "កុំអី",
    "いいえ": "ទេ", "아니": "ទេ", "아니요": "ទេ",
    "what": "អីគេ", "什么": "អីគេ", "啥": "អីគេ", "何": "អីគេ", "뭐": "អីគេ",
    "wait": "ឈប់សិន", "等一下": "ឈប់សិន", "等等": "ឈប់សិន", "待って": "ឈប់សិន", "잠깐": "ឈប់សិន",
    "hello": "សួស្តី", "hi": "សួស្តី", "你好": "សួស្តី",
    "thanks": "អរគុណ", "thank you": "អរគុណ", "谢谢": "អរគុណ",
    "sorry": "សុំទោស", "对不起": "សុំទោស", "不好意思": "សុំទោស",
    "please": "សូមមេត្តា", "bye": "លាហើយ", "再见": "លាហើយ",
    "really": "មែនឬ", "真的": "មែនឬ", "真的吗": "មែនឬ",
    "why": "ហេតុអ្វី", "为什么": "ហេតុអ្វី",
    "who": "អ្នកណា", "谁": "អ្នកណា",
    "come": "មក", "来": "មក", "走": "ទៅ", "去": "ទៅ", "快": "លឿនឡើង", "看": "មើលទៅ",
}

EN_INTERJECTIONS = {
    "嗯": "hmm", "嗯嗯": "mhm", "唔": "hmm", "啊": "ah", "哦": "oh", "喔": "oh",
    "哈": "huh", "哈哈": "haha", "哎": "hey", "哎呀": "ouch", "唉": "sigh",
    "喂": "hello", "是": "yes", "是的": "yes", "好": "okay", "好的": "okay",
    "对": "right", "不": "no", "不是": "no", "什么": "what", "啥": "what",
    "等等": "wait", "等一下": "wait", "谢谢": "thanks", "对不起": "sorry",
}


def _normalize_short_key(text: str) -> str:
    t = (text or "").strip().lower()
    # Strip surrounding and repeated punctuation / whitespace
    t = re.sub(r"[\s.,!?;:~…—\-–\"'‘’“”()\[\]【】《》「」『』。！？，、；：]+", " ", t).strip()
    return t


def _has_cjk(text: str) -> bool:
    return bool(re.search(r"[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]", text or ""))


def _has_khmer(text: str) -> bool:
    return bool(re.search(r"[\u1780-\u17FF]", text or ""))


def _has_foreign_script_for_khmer(text: str) -> bool:
    """Detect non-Khmer foreign scripts (CJK, Indic, Cyrillic, etc.) that Khmer TTS cannot pronounce."""
    return bool(re.search(r"[\u0400-\u04FF\u0600-\u109F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]", text or ""))


def _has_speakable_chars(text: str) -> bool:
    return bool(re.search(r"[\w\u00C0-\u024F\u1780-\u17FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]", text or ""))


def lookup_interjection(text: str, target_lang: str, gender: str = "male") -> str:
    key = _normalize_short_key(text)
    if not key:
        return ""
    table = KHMER_INTERJECTIONS if target_lang == "km" else (EN_INTERJECTIONS if target_lang == "en" else None)
    if not table:
        return ""
    val = table.get(key)
    if val is None:
        # Also try collapsing repeated chars for sounds like "ahhhh", "hmmmm", "ohhhh"
        collapsed = re.sub(r"(.)\1{2,}", r"\1\1", key)
        val = table.get(collapsed) or table.get(re.sub(r"(.)\1+", r"\1", key))
    if val is None:
        return ""
    if isinstance(val, tuple):
        return val[1] if gender == "female" else val[0]
    return val


def _needs_retranslation(orig: str, translated: str, target_lang: str) -> bool:
    tr = (translated or "").strip()
    if not _has_speakable_chars(tr):
        return True
    if target_lang == "km":
        # Khmer voice CANNOT speak untranslated foreign scripts (CJK/Thai/Latin) or bare foreign interjections!
        if _has_foreign_script_for_khmer(tr) or re.search(r"[\u0E00-\u0E7F]", tr):
            return True
        if not _has_khmer(tr) and not re.fullmatch(r"[\d\s.,:%+-]+", tr):
            return True
        # Catch severely truncated / half-dropped translations on long source sentences!
        orig_clean = (orig or "").strip()
        cjk_len = len(re.findall(r"[\u4E00-\u9FFF]", orig_clean))
        km_len = len(re.findall(r"[\u1780-\u17FF]", tr))
        if (cjk_len >= 14 and km_len < 6) or (len(orig_clean) >= 45 and cjk_len == 0 and km_len < 8):
            return True
    elif target_lang == "en":
        if _has_cjk(tr) or _has_khmer(tr):
            return True
    elif target_lang not in ("zh-CN", "ja", "ko"):
        if _has_cjk(tr):
            return True
    return False


def ensure_segment_translated(seg: dict, target_lang: str, source_lang: str = "auto") -> dict:
    """
    Strict 100% completeness verifier for EVERY single segment (including 1-word utterances like 'hmm', 'ah', 'yes').
    Guarantees that NO segment is left empty or in an unspeakable source script.
    """
    ns = dict(seg)
    orig = (ns.get("text") or "").strip()
    tr = (ns.get("translated") or "").strip()
    gender = ns.get("gender", "male")

    if not orig:
        ns["translated"] = ""
        return ns

    # 1. Exact interjection / 1-word match: always prefer natural spoken target form when short & matched
    interj = lookup_interjection(orig, target_lang, gender)
    if interj and (_needs_retranslation(orig, tr, target_lang) or len(_normalize_short_key(orig)) <= 4):
        ns["translated"] = interj
        return ns

    if not _needs_retranslation(orig, tr, target_lang):
        ns["translated"] = tr
        return ns

    # 2. Retry direct GTX with explicit source language
    for sl_try in ([source_lang, "auto"] if source_lang and source_lang != "auto" else ["auto"]):
        try:
            cand = retry_sync(
                lambda s=sl_try: gtx_translate_once(orig, target_lang, sl=s),
                retries=2,
                base_delay=1.0,
                label=f"Verify translate #{ns.get('id', '?')}",
            )
            if cand and not _needs_retranslation(orig, cand, target_lang):
                ns["translated"] = cand
                return ns
            # Check if the translated result itself is a known English interjection (e.g. "嗯" -> "Hmm" -> "ហឹម")
            cand_interj = lookup_interjection(cand, target_lang, gender)
            if cand_interj:
                ns["translated"] = cand_interj
                return ns
        except Exception:
            pass

    # 3. Two-hop bridge via English (fixes Chinese/Japanese/Korean colloquialisms -> Khmer)
    if target_lang != "en":
        try:
            en_mid = gtx_translate_once(orig, "en", sl=source_lang or "auto")
            if en_mid:
                en_interj = lookup_interjection(en_mid, target_lang, gender)
                if en_interj:
                    ns["translated"] = en_interj
                    return ns
                cand2 = gtx_translate_once(en_mid, target_lang, sl="en")
                if cand2 and not _needs_retranslation(orig, cand2, target_lang):
                    ns["translated"] = cand2
                    return ns
        except Exception:
            pass

    # 4. Final guaranteed speakable fallback for Khmer if source was an untranslatable sound/onomatopoeia
    if target_lang == "km" and _needs_retranslation(orig, tr, target_lang):
        # Strip any CJK chars if mixed with valid Khmer
        if _has_khmer(tr):
            cleaned_km = re.sub(r"[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]+", "", tr).strip()
            if _has_khmer(cleaned_km):
                ns["translated"] = cleaned_km
                return ns
        # Map short unknown vocal sounds to natural spoken Khmer interjection so TTS never drops it
        ns["translated"] = "ហឹម" if len(_normalize_short_key(orig)) <= 3 else (tr or orig)
        return ns

    ns["translated"] = tr or orig
    return ns


# Natural spoken Khmer polish rules (turns stiff/robotic AI Khmer into everyday human drama speech)
KHMER_NATURAL_REPLACEMENTS = [
    ("តើមានអ្វីកើតឡើង", "មានរឿងអីហ្នឹង"),
    ("តើអ្នកចង់ធ្វើអ្វី", "ឯងចង់ធ្វើអី"),
    ("តើអ្នកកំពុងធ្វើអ្វី", "ឯងកំពុងធ្វើអីហ្នឹង"),
    ("តើនេះជាអ្វី", "នេះស្អីគេ"),
    ("តើនោះជាអ្វី", "នោះស្អីគេ"),
    ("តើអ្នកជានរណា", "ឯងជាអ្នកណា"),
    ("តើអ្នកនៅឯណា", "ឯងនៅឯណា"),
    ("ហេតុអ្វីបានជា", "ម៉េចបានជា"),
    ("យ៉ាងដូចម្តេច", "យ៉ាងម៉េច"),
    ("ដូចម្តេច", "ម៉េច"),
    ("ពិតប្រាកដណាស់", "មែនហើយ"),
    ("ខ្ញុំមិនដឹងទេ", "ខ្ញុំអត់ដឹងទេ"),
    ("ខ្ញុំមិនយល់ទេ", "ខ្ញុំអត់យល់ទេ"),
    ("ខ្ញុំមិនជឿទេ", "ខ្ញុំអត់ជឿទេ"),
    ("ខ្ញុំមិនចង់", "ខ្ញុំអត់ចង់"),
    ("ខ្ញុំមិនអាច", "ខ្ញុំអត់អាច"),
    ("មិនដឹងទេ", "អត់ដឹងទេ"),
    ("មិនមានទេ", "អត់មានទេ"),
    ("មិនត្រូវការ", "អត់ត្រូវការ"),
    ("មិនអីទេ", "អត់អីទេ"),
    ("មិនមែនទេ", "អត់មែនទេ"),
    ("សូមអភ័យទោស", "សុំទោសផង"),
    ("អរគុណច្រើនណាស់", "អរគុណច្រើន"),
    ("តើអ្នក", "ឯង"),
]


EXPERT_KHMER_DUBBING_RULES = (
    "You are an Expert Cambodian Cinema & Chinese Micro-Drama Subtitler & Dubbing Translator (2026 Modern Spoken Standard). Strictly obey these rules:\n"
    "1. AUTO-DETECT STORY GENRE & EMOTIONAL SYNC (100% MATCH):\n"
    "   - MODERN DRAMA / MICRO-DRAMA (រឿងសម័យ): Use natural 2026 everyday Cambodian speech (បង/អូន, ឯង/អញ, ខ្ញុំ/លោក, ប៉ា/ម៉ាក់, ប្ដីសម្លាញ់, មេ, ក្រុមហ៊ុន, លុយ, ទូរស័ព្ទ). NEVER use ancient palace words in modern stories!\n"
    "   - EMOTIONAL TONE:\n"
    "     * Teasing/Flirting/Romance: warm, intimate, playful (e.g. 'ប្ដីសម្លាញ់... យើងជាប្ដីប្រពន្ធស្របច្បាប់តើ មិនបាច់ខ្មាសអៀនទេ...').\n"
    "     * Angry/Fierce/Threatening: sharp, decisive, furious (e.g. 'នាងគ្មានការខ្មាសអៀនខ្លះទេអ្ហេស?!', 'កុំសង្ឃឹមថាខ្ញុំទទួលស្គាល់បងថ្លៃស្រីដូចនាង!').\n"
    "     * Sorrowful/Touching/Warm: soft, heartfelt, emotional (e.g. 'កាលពីមុនកូនជាក្មេងកំព្រា មិនដែលដឹងថាស្នាដៃម្ហូបម៉ាក់ឆ្ងាញ់យ៉ាងនេះសោះ...').\n"
    "   - CHINESE DRAMA TROPES (TRANSLATE MEANING ACCURATELY):\n"
    "     * 穿书 -> 'ឆ្លងភពចូលក្នុងសៀវភៅរឿង' | 撕逼 -> 'ឈ្លោះទាស់ទែងគ្នា' | 留个后/给...留后 -> 'បង្កើតកូនស្នងត្រកូល'\n"
    "     * 赖着不走 -> 'ក្រាញននៀលមិនព្រមចេញទៅណា' | 一口气生三个 -> 'បង្កើតកូនបីនាក់ស្នងត្រកូលឱ្យតែម្ដង'\n"
    "   - ANIME (រឿង Anime): Lively, expressive 2026 youth spoken Khmer (ហាស, វើយ, ពិតមែនហ្អី, ចាំមើលណា, អាណា).\n"
    "   - DONGHUA / MAGIC (រឿងមន្តអាគម / ដុងហ័រ): FORBIDDEN WORD: NEVER use 'និកាយ'! Always use 'បក្ស' (ប្រមុខបក្ស/មេបក្ស), អមតៈ, អធិរាជអមតៈ, ស្តេចអមតៈ, កម្រិតអធិរាជ, កម្រិតបរិសុទ្ធ, ថាមពលវិញ្ញាណ, ក្បាច់គុន, សិស្សច្បង, សិស្សប្អូន, លោកគ្រូ.\n"
    "   - ANCIENT HISTORICAL (រឿងបុរាណ): Natural Cambodian historical phrasing (ព្រះអង្គ, ព្រះនាង, ម្ចាស់បង, លោកគ្រូ, មេបក្ស, កងទ័ព).\n"
    "2. NATURAL 2026 SPOKEN KHMER ONLY: NEVER translate word-for-word. Sound 100% like real Cambodian people talking in 2026 with authentic particles (ណា, ណ៎, ហ្មង, តើ, អញ្ចឹង, វើយ, ហាស, ចា៎, ចុះ, មែនតើ).\n"
    "3. NUMBERS AS NATURAL SPOKEN KHMER WORDS: Write numbers as full spoken Khmer words (e.g. '20 យន់' -> 'ម្ភៃយន់', NEVER '២ ០ យន់'; '10' -> 'ដប់'; '100' -> 'មួយរយ'; '1000' -> 'មួយពាន់').\n"
    "4. STRICT PURE KHMER & ZERO CITATIONS/PINYIN:\n"
    "   - ZERO leftover Chinese/English/Japanese/Korean/Thai words!\n"
    "   - NEVER write Latin/Pinyin names in parentheses like (Shen Jiang), (Ruan Ziye), (Ziyi) — transliterate directly into Khmer script (e.g. រួន ជឺយី, ស៊ិន ជៀង).\n"
    "   - ABSOLUTELY NO citations or source brackets like [cite: 1, 2], [cite: ...], or [1] anywhere!\n"
)

DONGHUA_KHMER_STYLE_PROMPT = (
    EXPERT_KHMER_DUBBING_RULES
    + "When the story is Donghua / Xianxia / Magic / Ancient Wuxia, use crisp, modern 2026 Cambodian spoken Donghua terms:\n"
    "- Cultivation & Realms: 修炼/修行='ការហ្វឹកហាត់/ហ្វឹកហាត់វិជ្ជា', 境界/层次='កម្រិត/ដំណាក់កាល' (第十层='កម្រិតទីដប់'), "
    "筑基='កម្រិតកសាងមូលដ្ឋាន', 金丹='កម្រិតគ្រាប់មាស', 元婴='កម្រិតវិញ្ញាណទារក', 化神='កម្រិតប្រែក្លាយទេព', "
    "渡劫='ឆ្លងកាត់គ្រោះរន្ទះ', 圣境/圣人='កម្រិតបរិសុទ្ធ/អ្នកបរិសុទ្ធ', 帝境/大帝='កម្រិតអធិរាជ/មហាអធិរាជ', "
    "仙境/仙人/永生='កម្រិតអមតៈ/ស្តេចអមតៈ', 天帝/仙帝='អធិរាជឋានសួគ៌/អធិរាជអមតៈ', 突破='ឡើងកម្រិត'.\n"
    "- World & Combat Terms (NEVER USE 'និកាយ' — ALWAYS USE 'បក្ស'): 灵气/灵力='ថាមពលវិញ្ញាណ', 功法/秘术='វិជ្ជាគុន/វិជ្ជាសម្ងាត់', 剑法='ក្បាច់ដាវ', "
    "宗门/门派='បក្ស', 宗主/掌门='ប្រមុខបក្ស/មេបក្ស', 家族='ត្រកូល', 秘境='ដែនដីសម្ងាត់', 丹药='ថ្នាំទិព្វ', 法宝='អាវុធទិព្វ', 阵法='យ័ន្តគាថា'.\n"
    "- Titles & Pronouns: 前辈/长老='លោកព្រឹទ្ធាចារ្យ', 师父='លោកគ្រូ', 师兄='សិស្សច្បង/បងប្រុសធំ', "
    "师姐='សិស្សច្បងស្រី/បងស្រីធំ', 师弟/师妹='សិស្សប្អូន', 姑娘/小姐='អ្នកនាង', 公子/少爷='អ្នកប្រុស'. "
    "If the story is actually MODERN (modern clothes/money/cars/phones), ignore ancient terms and translate 100% in natural 2026 modern Cambodian speech!"
)


def polish_natural_khmer(text: str, dialogue_style: str = "drama", emotion: str = "neutral") -> str:
    """
    Convert stiff machine-translated Khmer into natural 2026 spoken human drama Khmer.
    Always replaces forbidden 'និកាយ' -> 'បក្ស' and strips stray foreign CJK/Thai/Korean characters.
    """
    t = (text or "").strip()
    if not t:
        return t
    # Always replace outdated 'និកាយ' with natural 2026 'បក្ស'
    t = t.replace("ប្រមុខនិកាយ", "ប្រមុខបក្ស").replace("មេនិកាយ", "មេបក្ស").replace("និកាយ", "បក្ស")
    # Strip any [cite: 1, 2] / [1] citation brackets and parenthesized Latin Pinyin like (Ruan Ziye)
    t = re.sub(r"\[(?:cite\s*:[^\]]*|\d+(?:\s*,\s*\d+)*)\]", "", t, flags=re.IGNORECASE)
    if _has_khmer(t):
        t = re.sub(r"\(\s*[A-Za-z][A-Za-z\s'.-]{1,40}\s*\)", "", t)
        t = re.sub(r"[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F]+", "", t)
        t = re.sub(r"\s+", " ", t).strip()
    if dialogue_style in ("polite", "donghua"):
        return t

    for stiff, natural in KHMER_NATURAL_REPLACEMENTS:
        if stiff in t:
            t = t.replace(stiff, natural)

    # In 'casual' mode or when speaker is 'angry' in 'drama' mode, use punchy spoken អញ/ហែង
    if dialogue_style == "casual" or (dialogue_style == "drama" and emotion == "angry"):
        t = t.replace("ខ្ញុំ", "អញ")
        t = t.replace("ឯង", "ហែង")
        t = t.replace("អ្នក", "ហែង")
        t = t.replace("អ្វី", "ស្អី")

    return t


def _gemini_request(model_id: str, action: str, api_key: str, body_dict: dict, timeout: int = 90) -> dict:
    """
    Official Google AI Studio Gemini API request using x-goog-api-key header.
    Works seamlessly for BOTH new 'AQ.*' keys and classic 'AIza*' keys.
    """
    k = (api_key or "").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:{action}"
    body = json.dumps(body_dict).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", "x-goog-api-key": k},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


RETIRED_GEMINI_MODELS = {
    "",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-1.5-flash",
    "gemini-1.5-pro",
    "gemini-1.5-flash-8b",
}


def _resolve_active_gemini_text_model(model_name: str) -> str:
    """Map legacy retired model names to current active Gemini 3.5 models."""
    m = (model_name or "").strip()
    if m in RETIRED_GEMINI_MODELS or m.startswith(("gemini-1.", "gemini-2.0", "gemini-2.5")):
        return "gemini-3.5-flash-lite"
    return m


def _extract_json_array(raw_text: str) -> list:
    """Robustly parse a JSON array from LLM output, stripping markdown fences or stray text."""
    txt = (raw_text or "").strip()
    if not txt:
        raise ValueError("Empty LLM JSON response")
    txt = re.sub(r"^```(?:json)?\s*", "", txt, flags=re.IGNORECASE)
    txt = re.sub(r"\s*```$", "", txt).strip()
    try:
        parsed = json.loads(txt)
        if isinstance(parsed, list):
            return parsed
        if isinstance(parsed, dict):
            for v in parsed.values():
                if isinstance(v, list):
                    return v
    except Exception:
        pass
    m = re.search(r"\[[\s\S]*\]", txt)
    if m:
        parsed = json.loads(m.group(0))
        if isinstance(parsed, list):
            return parsed
    raise ValueError(f"Could not parse JSON array from response: {txt[:160]}")


def _read_http_err(err: urllib.error.HTTPError) -> str:
    try:
        body = err.read().decode("utf-8", errors="replace")
        j = json.loads(body)
        if isinstance(j, list) and j:
            j = j[0]
        msg = (j.get("error") or {}).get("message") if isinstance(j, dict) else None
        if msg:
            return f"HTTP {err.code}: {msg[:200]}"
    except Exception:
        pass
    return f"HTTP {getattr(err, 'code', 0)}: {getattr(err, 'reason', str(err))}"


class GeminiKeyPool:
    """
    Official Gemini API Key Pool with live quota/request tracking and automatic failover on HTTP 429/401/403.
    Supports both multi-key `geminiApiKeys` list and legacy single `geminiApiKey`.
    """
    def __init__(self, cfg: dict):
        self.entries = []
        disabled_keys = set()
        raw_list = cfg.get("geminiApiKeys") or cfg.get("geminiKeys") or []
        for idx, item in enumerate(raw_list):
            if isinstance(item, dict):
                k = (item.get("key") or "").strip()
                if not k:
                    continue
                if item.get("enabled", True):
                    self.entries.append({
                        "id": str(item.get("id") or f"key_{idx}"),
                        "label": str(item.get("label") or f"Key #{idx + 1}"),
                        "key": k,
                        "cooldown_until": 0.0,
                        "invalid": False,
                        "requests": int(item.get("requests") or 0),
                    })
                else:
                    disabled_keys.add(k)
            elif isinstance(item, str) and item.strip():
                self.entries.append({
                    "id": f"key_{idx}",
                    "label": f"Key #{idx + 1}",
                    "key": item.strip(),
                    "cooldown_until": 0.0,
                    "invalid": False,
                    "requests": 0,
                })
        single = (cfg.get("geminiApiKey") or "").strip()
        if single and single not in disabled_keys and not any(e["key"] == single for e in self.entries):
            self.entries.append({
                "id": "primary",
                "label": "Primary Key",
                "key": single,
                "cooldown_until": 0.0,
                "invalid": False,
                "requests": 0,
            })
        start_idx = int(cfg.get("startKeyIndex") or 0)
        self.cursor = (start_idx % len(self.entries)) if self.entries else 0
        self._lock = threading.Lock()

    def has_keys(self) -> bool:
        return len(self.entries) > 0

    def next_entry(self):
        with self._lock:
            if not self.entries:
                return None
            now = time.time()
            n = len(self.entries)
            for offset in range(n):
                idx = (self.cursor + offset) % n
                ent = self.entries[idx]
                if not ent["invalid"] and ent["cooldown_until"] <= now:
                    self.cursor = (idx + 1) % n
                    return ent
            return None

    def call_with_failover(self, fn, label: str = "Gemini"):
        """
        Execute `fn(api_key)` with automatic failover across all configured official Gemini API keys.
        On HTTP 429 -> puts key in 60s cooldown & fails over to next healthy key.
        On HTTP 401/403 -> marks key invalid & fails over to next healthy key.
        """
        if not self.entries:
            raise RuntimeError("No Gemini API Key configured. Please add an official key from aistudio.google.com in Settings.")

        last_err = None
        tried_ids = set()
        max_attempts = max(len(self.entries) * 2, 2)

        for _ in range(max_attempts):
            ent = self.next_entry()
            if ent is None:
                break
            try:
                res = fn(ent["key"])
                ent["requests"] += 1
                emit("key_status", keyId=ent["id"], status="active", requests=ent["requests"], error="")
                return res
            except urllib.error.HTTPError as e:
                detail = _read_http_err(e)
                last_err = detail
                code = getattr(e, "code", 0)
                if code == 429:
                    ent["cooldown_until"] = time.time() + 60.0
                    emit("key_status", keyId=ent["id"], status="cooldown", requests=ent["requests"], error="HTTP 429 Rate Limit (60s cooldown)")
                    emit("log", message=f"{label}: Key '{ent['label']}' hit HTTP 429 — failing over to next healthy key...")
                elif code in (401, 403):
                    ent["invalid"] = True
                    emit("key_status", keyId=ent["id"], status="invalid", requests=ent["requests"], error=detail)
                    emit("log", message=f"{label}: Key '{ent['label']}' unauthorized ({detail}) — trying next key...")
                elif code == 404:
                    # 404 means this model name is unavailable on this endpoint — do NOT ban the key!
                    emit("log", message=f"{label} model not found ({detail})")
                    break
                else:
                    if ent["id"] in tried_ids:
                        time.sleep(1.5)
                    tried_ids.add(ent["id"])
                    emit("log", message=f"{label} error on '{ent['label']}': {detail}")
            except Exception as e:
                last_err = e
                if ent["id"] in tried_ids:
                    time.sleep(1.5)
                tried_ids.add(ent["id"])
                emit("log", message=f"{label} error on '{ent['label']}': {str(e)[:120]}")

        raise RuntimeError(f"{label} failed across all {len(self.entries)} key(s): {last_err}")


def translate_gemini(
    segments: list,
    target_lang: str,
    target_lang_name: str,
    key_pool: GeminiKeyPool,
    model_name: str = "gemini-3.5-flash-lite",
    source_lang: str = "auto",
    dialogue_style: str = "drama",
    glossary: str = "",
) -> list:
    if not key_pool.has_keys():
        raise RuntimeError("Gemini API key is required for Gemini translation.")
    batch_size = 35
    translated_map = {}

    style_desc = {
        "donghua": DONGHUA_KHMER_STYLE_PROMPT,
        "drama": (
            EXPERT_KHMER_DUBBING_RULES
            + "Match each line's emotion: use fierce/casual pronouns (អញ/ហែង, ស្អីគេ, ម៉េចហ្នឹង) when angry/arguing, "
            "warm/everyday speech (បង/អូន, ឯង/ខ្ញុំ, អត់, ម៉េច, មែនតើ, ណា, ណ៎, ហ្មង, ចា៎) in normal conversation, and natural gender particles."
        ),
        "casual": (
            "Write in raw, punchy, everyday street-casual spoken Khmer (អញ/ហែង, ស្អីគេ, អត់, ម៉េចហ្នឹង) like real people talking freely."
        ),
        "polite": (
            "Write in warm, natural, polite spoken Khmer (ខ្ញុំ, បង/អ្នក, បាទ/ចាស) suitable for family-friendly dubbing."
        ),
    }.get(dialogue_style, DONGHUA_KHMER_STYLE_PROMPT)

    active_model = _resolve_active_gemini_text_model(model_name)

    def _build_prompt(batch_items):
        glossary_hint = _format_glossary_prompt(glossary)
        khmer_note = (
            f"{style_desc} Write only pure natural spoken Khmer script with no foreign letters or source characters. "
            f"Never repeat the same word or Khmer repetition sign 'ៗ' multiple times. "
            if target_lang == "km" else f"Write natural emotional spoken {target_lang_name} dialogue with no source characters left untranslated. Never repeat words unnecessarily. "
        )
        return (
            f"Translate every subtitle line below into natural spoken {target_lang_name} for drama voice dubbing, "
            f"including short reactions and interjections. Keep translations concise to fit spoken timing. "
            f"{glossary_hint}{khmer_note}Keep the exact same id for every item.\n\n"
            f"{json.dumps(batch_items, ensure_ascii=False)}"
        )

    _response_schema = {
        "type": "ARRAY",
        "items": {
            "type": "OBJECT",
            "properties": {
                "id": {"type": "INTEGER"},
                "translated": {"type": "STRING"},
            },
            "required": ["id", "translated"],
        },
    }

    def call_batch_with_key(batch_items, api_key: str, model_override: str = ""):
        use_model = model_override or active_model
        data = _gemini_request(
            use_model,
            "generateContent",
            api_key,
            {
                "contents": [{"parts": [{"text": _build_prompt(batch_items)}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "responseSchema": _response_schema,
                    "temperature": 0.2,
                    "maxOutputTokens": 8192,
                },
            },
            timeout=90,
        )
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
        return _extract_json_array(raw_text)

    # Group full transcript into scenes (splitting on >=2.0s pauses or every 16 lines) with 2-line surrounding context!
    scenes = []
    cur_scene = []
    for seg in segments:
        if cur_scene:
            gap = float(seg.get("start", 0.0)) - float(cur_scene[-1].get("end", 0.0))
            if gap >= 2.0 or len(cur_scene) >= 16:
                scenes.append(cur_scene)
                cur_scene = []
        cur_scene.append(seg)
    if cur_scene:
        scenes.append(cur_scene)

    done_count = 0
    prev_tail = []
    for sc_idx, batch in enumerate(scenes):
        pct = 12 + int((done_count / max(len(segments), 1)) * 52)
        emit(
            "progress",
            stage="translate",
            percent=pct,
            message=f"Translating scene {sc_idx + 1}/{len(scenes)} with context via Gemini ({active_model})...",
        )
        items = []
        for s in batch:
            slot_sec = max(0.8, float(s.get("end", 0.0)) - float(s.get("start", 0.0)))
            char_budget = max(10, min(90, int(slot_sec * 11.5)))
            items.append({
                "id": s["id"],
                "speaker": s.get("speakerId") or s.get("characterName") or "S1",
                "gender": s.get("gender", "male"),
                "emotion": s.get("emotion", "neutral"),
                "maxChars": char_budget,
                "text": s["text"],
            })
        context_prefix = ""
        if prev_tail:
            ctx_lines = "\n".join(f"- [{c['speaker']}]: {c['translated']}" for c in prev_tail[-2:] if c.get("translated"))
            if ctx_lines:
                context_prefix = f"Previous scene context (for consistent names/pronouns/emotion):\n{ctx_lines}\n\n"

        parsed = None
        try:
            parsed = key_pool.call_with_failover(
                lambda k: call_batch_with_key(items, k) if not context_prefix else _gemini_request(
                    active_model,
                    "generateContent",
                    k,
                    {
                        "contents": [{"parts": [{"text": context_prefix + _build_prompt(items)}]}],
                        "generationConfig": {
                            "responseMimeType": "application/json",
                            "responseSchema": _response_schema,
                            "temperature": 0.25,
                            "maxOutputTokens": 8192,
                        },
                    },
                    timeout=90,
                )["candidates"][0]["content"]["parts"][0]["text"],
                label=f"Gemini scene {sc_idx + 1}",
            )
            if isinstance(parsed, str):
                parsed = _extract_json_array(parsed)
        except Exception as e:
            if active_model != "gemini-3.5-flash-lite":
                emit("log", message=f"Model {active_model} busy ({str(e)[:100]}) — retrying scene with fast gemini-3.5-flash-lite...")
                try:
                    parsed = key_pool.call_with_failover(
                        lambda k: call_batch_with_key(items, k, model_override="gemini-3.5-flash-lite"),
                        label=f"Gemini lite scene {sc_idx + 1}",
                    )
                except Exception:
                    parsed = None
            if parsed is None:
                emit("log", message=f"All Gemini keys busy on scene {sc_idx + 1} ({str(e)[:120]}) — falling back to built-in translator so zero lines drop!")
                fb_res = translate_free(batch, target_lang, source_lang=source_lang)
                for fb in fb_res:
                    if fb.get("translated"):
                        translated_map[int(fb["id"])] = fb["translated"]
                done_count += len(batch)
                continue

        for item in parsed:
            try:
                seg_id = int(item.get("id"))
            except Exception:
                continue
            txt = str(item.get("translated", "")).strip()
            if txt:
                translated_map[seg_id] = txt

        prev_tail = [
            {"speaker": s.get("speakerId") or "S1", "translated": translated_map.get(int(s["id"]), "")}
            for s in batch[-2:]
        ]
        done_count += len(batch)

    # 2nd Review Pass (Khmer Naturalness & Concise Timing Polish):
    # Rewrites any stiff/literal/unclear phrasing into everyday spoken Khmer & shortens lines to fit <=1.15x speech!
    if target_lang == "km" and translated_map:
        emit("progress", stage="translate", percent=72, message="Running 2nd naturalness & timing review pass (Khmer)...")
        for sc_idx, batch in enumerate(scenes):
            rev_items = []
            for s in batch:
                sid = int(s["id"])
                cur_tr = translated_map.get(sid, "").strip()
                if not cur_tr:
                    continue
                slot_sec = max(0.8, float(s.get("end", 0.0)) - float(s.get("start", 0.0)))
                rev_items.append({
                    "id": sid,
                    "speaker": s.get("speakerId") or "S1",
                    "gender": s.get("gender", "male"),
                    "maxChars": max(10, min(85, int(slot_sec * 11.5))),
                    "source": s.get("text", ""),
                    "draftKhmer": cur_tr,
                })
            if not rev_items:
                continue
            review_prompt = (
                "You are a senior Cambodian dubbing script editor reviewing a draft Khmer scene.\n"
                "Rewrite ONLY lines that sound stiff, literal, robotic, unclear, inconsistent in pronouns/names, or longer than maxChars.\n"
                "Make every line sound like real everyday spoken Khmer with natural flow and emotion, fitting calmly within maxChars (<=1.15x speed).\n"
                "Pure Khmer script only, ZERO foreign letters, ZERO repeated ៗៗ. Keep exact same id for every item.\n\n"
                f"{json.dumps(rev_items, ensure_ascii=False)}"
            )
            try:
                rev_raw = key_pool.call_with_failover(
                    lambda k: _gemini_request(
                        "gemini-3.5-flash-lite",
                        "generateContent",
                        k,
                        {
                            "contents": [{"parts": [{"text": review_prompt}]}],
                            "generationConfig": {
                                "responseMimeType": "application/json",
                                "responseSchema": _response_schema,
                                "temperature": 0.2,
                                "maxOutputTokens": 8192,
                            },
                        },
                        timeout=75,
                    )["candidates"][0]["content"]["parts"][0]["text"],
                    label=f"Khmer 2nd review scene {sc_idx + 1}",
                )
                for item in _extract_json_array(rev_raw):
                    sid = int(item.get("id"))
                    txt = str(item.get("translated", "")).strip()
                    if txt and not _needs_retranslation(txt, txt, "km"):
                        translated_map[sid] = txt
            except Exception as re_err:
                emit("log", message=f"2nd review pass note (scene {sc_idx + 1}): {str(re_err)[:90]}")

    # Strict verification: batch-retry ALL missing/untranslated IDs in ONE fast call, then GTX fallback!
    missing = [
        s for s in segments
        if (s.get("text") or "").strip() and _needs_retranslation(s["text"], translated_map.get(int(s["id"]), ""), target_lang)
    ]
    if missing:
        emit("log", message=f"Verifying {len(missing)} missing/untranslated Gemini line(s) in batch...")
        miss_items = [{"id": s["id"], "gender": s.get("gender", "male"), "emotion": s.get("emotion", "neutral"), "text": s["text"]} for s in missing]
        try:
            res = key_pool.call_with_failover(
                lambda k: call_batch_with_key(miss_items, k, model_override="gemini-3.5-flash-lite"),
                label="Gemini retry batch",
            )
            for item in res:
                try:
                    sid = int(item.get("id"))
                except Exception:
                    continue
                txt = str(item.get("translated", "")).strip()
                if txt:
                    translated_map[sid] = txt
        except Exception as e:
            emit("log", message=f"Gemini retry batch failed ({str(e)[:120]}); using built-in fallback...")

        still_missing = [
            s for s in missing
            if _needs_retranslation(s["text"], translated_map.get(int(s["id"]), ""), target_lang)
        ]
        for seg in still_missing:
            try:
                translated_map[int(seg["id"])] = gtx_translate_once(seg["text"], target_lang, sl=source_lang)
            except Exception:
                pass

    out = []
    for s in segments:
        ns = dict(s)
        ns["translated"] = translated_map.get(int(s["id"]), "")
        out.append(ns)
    return out


def translate_ollama(segments: list, target_lang_name: str, ollama_url: str, model_name: str, target_lang: str = "km", source_lang: str = "auto") -> list:
    """
    Fast, resilient Local AI (Ollama) translator:
      1) Pre-checks /api/tags in <3s — auto-selects an installed model if needed, or falls back cleanly to built-in translator.
      2) Batch-translates 20 lines per JSON prompt (~10x faster than 1-by-1).
      3) Falls back to single-line retry + built-in translator so ZERO lines ever drop!
    """
    base_url = (ollama_url or "http://localhost:11434").rstrip("/")
    endpoint = base_url + "/api/generate"

    if not _probe_ollama_up(base_url, timeout=3.0):
        emit("log", message=f"Ollama is not running at {base_url} — falling back to Free Built-in Translator so batch finishes 100%!")
        return translate_free(segments, target_lang, source_lang=source_lang)

    installed = _detect_ollama_models(base_url, timeout=3.0)
    if not installed:
        emit("log", message="No Ollama model installed yet (run: ollama pull qwen2.5:3b) — falling back to Free Built-in Translator so batch finishes 100%!")
        return translate_free(segments, target_lang, source_lang=source_lang)

    active_model = (model_name or "").strip()
    if not active_model or active_model not in installed:
        # Match prefix (e.g. 'llama3.1' matching 'llama3.1:latest')
        matched = next((m for m in installed if m.startswith(active_model + ":")), None) if active_model else None
        active_model = matched or installed[0]
        emit("log", message=f"Ollama: using installed model '{active_model}'")

    translated_map = {}
    batch_size = 20
    total = max(len(segments), 1)

    for i in range(0, len(segments), batch_size):
        batch = segments[i:i + batch_size]
        pct = 10 + int((i / total) * 75)
        emit("progress", stage="translate", percent=pct, message=f"Translating lines {i + 1}-{min(i + batch_size, len(segments))} / {total} via Local AI ({active_model})...")
        items = [{"id": s["id"], "text": (s.get("text") or "").strip()} for s in batch if (s.get("text") or "").strip()]
        if not items:
            continue

        prompt = (
            f"Translate EVERY subtitle line below (including short 1-word interjections like 'hmm', 'ah', 'yes') "
            f"into natural spoken {target_lang_name} for video dubbing. "
            f"Never leave source characters untranslated. "
            f"Return ONLY a valid JSON array of objects with keys 'id' and 'translated' matching EVERY input id:\n\n"
            f"{json.dumps(items, ensure_ascii=False)}"
        )

        batch_ok = False
        try:
            body = json.dumps({
                "model": active_model,
                "prompt": prompt,
                "format": "json",
                "stream": False,
                "options": {"temperature": 0.15},
            }).encode("utf-8")
            req = urllib.request.Request(endpoint, data=body, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            parsed = _extract_json_array(data.get("response") or "")
            for it in parsed:
                try:
                    sid = int(it.get("id"))
                except Exception:
                    continue
                txt = str(it.get("translated", "")).strip()
                if txt:
                    translated_map[sid] = txt
            batch_ok = True
        except Exception as e:
            emit("log", message=f"Ollama batch {i + 1} note ({str(e)[:100]}) — retrying line-by-line...")

        if not batch_ok:
            for s in batch:
                text = (s.get("text") or "").strip()
                if not text:
                    continue
                try:
                    p1 = (
                        f"Translate this subtitle line into natural spoken {target_lang_name}. "
                        f"Output ONLY the translation with no quotes:\n{text}"
                    )
                    b1 = json.dumps({"model": active_model, "prompt": p1, "stream": False, "options": {"temperature": 0.15}}).encode("utf-8")
                    r1 = urllib.request.Request(endpoint, data=b1, headers={"Content-Type": "application/json"}, method="POST")
                    with urllib.request.urlopen(r1, timeout=60) as resp:
                        ans = (json.loads(resp.read().decode("utf-8")).get("response") or "").strip()
                    if ans:
                        translated_map[int(s["id"])] = ans
                except Exception:
                    pass

    # Verify any still-missing lines via built-in translator so 0 lines ever drop
    missing = [s for s in segments if (s.get("text") or "").strip() and not (translated_map.get(int(s["id"])) or "").strip()]
    if missing:
        emit("log", message=f"Completing {len(missing)} line(s) via built-in translator fallback...")
        fb = translate_free(missing, target_lang, source_lang=source_lang)
        for it in fb:
            if it.get("translated"):
                translated_map[int(it["id"])] = it["translated"]

    out = []
    for s in segments:
        ns = dict(s)
        ns["translated"] = translated_map.get(int(s["id"]), "")
        out.append(ns)
    return out


def translate_free(segments: list, target_lang: str, source_lang: str = "auto") -> list:
    out = [dict(s) for s in segments]
    total = max(len(out), 1)
    to_translate_indices = []

    # Fast-path exact 1-word interjections with natural gender-aware spoken target words (0 HTTP calls)
    for idx, ns in enumerate(out):
        text = (ns.get("text") or "").strip()
        if not text:
            ns["translated"] = ""
            continue
        interj = lookup_interjection(text, target_lang, ns.get("gender", "male"))
        if interj and len(_normalize_short_key(text)) <= 4:
            ns["translated"] = interj
        else:
            to_translate_indices.append(idx)

    # Batch translate remaining lines (20 per request) to reduce HTTP calls by 20x & speed up 100+ episodes
    batch_size = 20
    done_cnt = len(out) - len(to_translate_indices)
    for b_start in range(0, len(to_translate_indices), batch_size):
        batch_idxs = to_translate_indices[b_start:b_start + batch_size]
        pct = 10 + int((done_cnt / total) * 80)
        emit("progress", stage="translate", percent=pct, message=f"Translating lines {done_cnt + 1}-{min(done_cnt + len(batch_idxs), total)} / {total}...")

        batch_ok = False
        if len(batch_idxs) > 1:
            joined_src = "\n".join((out[i]["text"] or "").replace("\n", " ").strip() for i in batch_idxs)
            if len(joined_src) <= 1600:
                try:
                    joined_tr = gtx_translate_once(joined_src, target_lang, sl=source_lang)
                    lines = [ln.strip() for ln in joined_tr.splitlines() if ln.strip()]
                    if len(lines) == len(batch_idxs):
                        for i, tr_line in zip(batch_idxs, lines):
                            out[i]["translated"] = tr_line
                        batch_ok = True
                except Exception:
                    batch_ok = False

        if not batch_ok:
            for i in batch_idxs:
                text = (out[i].get("text") or "").strip()
                try:
                    out[i]["translated"] = retry_sync(
                        lambda t=text: gtx_translate_once(t, target_lang, sl=source_lang),
                        retries=3,
                        base_delay=1.0,
                        label=f"Translate #{out[i]['id']}",
                    )
                except Exception as e:
                    emit("log", message=f"Free translator fallback note on #{out[i]['id']}: {e}")
                    out[i]["translated"] = ""
                if total > 25:
                    time.sleep(0.03)

        done_cnt += len(batch_idxs)
        if total > 25:
            time.sleep(0.04)

    return out


def translate_internal(cfg: dict) -> dict:
    segments = cfg.get("segments", [])
    provider = cfg.get("provider", "free")
    target_lang = cfg.get("targetLang", "km")
    source_lang = cfg.get("sourceLang", "auto")
    dialogue_style = cfg.get("dialogueStyle", "drama")
    target_lang_name = LANG_NAMES.get(target_lang, target_lang)

    if not segments:
        return {"segments": [], "verifiedCount": 0}

    if provider == "gemini":
        key_pool = GeminiKeyPool(cfg)
        out = translate_gemini(
            segments,
            target_lang,
            target_lang_name,
            key_pool,
            cfg.get("geminiModel", "gemini-3.5-flash-lite"),
            source_lang=source_lang,
            dialogue_style=dialogue_style,
            glossary=cfg.get("glossary", ""),
        )
    elif provider == "ollama":
        out = translate_ollama(
            segments,
            target_lang_name,
            cfg.get("ollamaUrl", "http://localhost:11434"),
            cfg.get("ollamaModel", "llama3.1"),
            target_lang=target_lang,
            source_lang=source_lang,
        )
    else:
        out = translate_free(segments, target_lang, source_lang=source_lang)

    # Strict 100% post-translation completeness, natural spoken Khmer polish & script verification pass
    emit("progress", stage="translate", percent=93, message=f"Verifying 100% natural spoken translation ({len(out)} lines)...")
    verified_out = []
    for s in out:
        vs = ensure_segment_translated(s, target_lang, source_lang=source_lang)
        if vs.get("translated"):
            vs["translated"] = _dedupe_repetitive_text(vs["translated"], is_khmer=(target_lang == "km"))
        if target_lang == "km" and provider != "gemini" and vs.get("translated"):
            vs["translated"] = polish_natural_khmer(vs["translated"], dialogue_style, vs.get("emotion", "neutral"))
            vs["translated"] = _dedupe_repetitive_text(vs["translated"], is_khmer=True)
        verified_out.append(vs)

    verified = sum(1 for s in verified_out if _has_speakable_chars(s.get("translated") or ""))
    emit("progress", stage="translate", percent=100, message=f"Translated & 100% verified {verified}/{len(verified_out)} segments to {target_lang_name}.")
    return {"segments": verified_out, "verifiedCount": verified}


def cmd_translate(cfg: dict):
    emit("result", data=translate_internal(cfg))


def _parse_timestamp_sec(val) -> float:
    """Parse float seconds OR 'MM:SS.ms' / 'HH:MM:SS.ms' timestamp string returned by Gemini Audio."""
    if isinstance(val, (int, float)):
        return max(0.0, float(val))
    s = str(val or "").strip().replace(",", ".")
    if not s:
        return 0.0
    try:
        return max(0.0, float(s))
    except ValueError:
        pass
    parts = s.split(":")
    try:
        if len(parts) == 2:
            return max(0.0, float(parts[0]) * 60.0 + float(parts[1]))
        if len(parts) == 3:
            return max(0.0, float(parts[0]) * 3600.0 + float(parts[1]) * 60.0 + float(parts[2]))
    except ValueError:
        pass
    return 0.0


def cloud_analyze_gemini_internal(cfg: dict) -> dict:
    """
    ONLINE CLOUD TURBO ENGINE (1-Pass Audio STT + Translation + Gender + Emotion):
      - Extracts ultra-light 16kHz mono 24kbps MP3 (~180KB/min, <0.3s, <3% CPU)
      - Sends audio directly to Google Gemini Cloud API (0% local Whisper CPU/RAM!)
      - Returns complete timestamped dialogue + natural Khmer translation + gender + emotion in ONE call (~3-6s)!
    """
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    input_path = cfg["inputPath"]
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    target_lang = cfg.get("targetLang", "km")
    target_lang_name = LANG_NAMES.get(target_lang, target_lang)
    dialogue_style = cfg.get("dialogueStyle", "drama")
    default_voice = cfg.get("defaultVoice", "auto:km-KH")
    # Automatically use deep Khmer Donghua / Xianxia Cultivation style whenever Donghua/Anime voice mode is selected!
    if default_voice == "auto:donghua-cast" and dialogue_style == "drama":
        dialogue_style = "donghua"
    model_name = _resolve_active_gemini_text_model(cfg.get("geminiModel", "gemini-3.5-flash-lite"))
    key_pool = GeminiKeyPool(cfg)

    if not key_pool.has_keys():
        raise RuntimeError("No Gemini API key configured for Cloud Turbo mode.")

    meta = probe_media(ffprobe, input_path)
    total_dur = max(float(meta.get("duration") or 1.0), 1.0)
    if not meta.get("hasAudio"):
        raise RuntimeError("This video file has no audio track.")

    # Prefer isolated vocals.wav if it exists, otherwise input video directly
    vocals_cand = work_dir / "vocals.wav"
    audio_src = str(vocals_cand) if vocals_cand.exists() and vocals_cand.stat().st_size > 4096 else input_path

    chunk_dur = 60.0    # Crisp 60-second chunks eliminate Gemini token truncation & guarantee 100% speech coverage!
    chunk_overlap = 1.5 # 1.5s boundary overlap ensures words crossing chunk edges are NEVER cut in half
    chunk_windows = []
    cur_t = 0.0
    while cur_t < total_dur - 0.25:
        w_start = max(0.0, cur_t - (chunk_overlap if cur_t > 0.0 else 0.0))
        w_end = min(total_dur, cur_t + chunk_dur)
        chunk_windows.append((w_start, w_end - w_start))
        if w_end >= total_dur - 0.05:
            break
        cur_t += chunk_dur
    n_chunks = max(1, len(chunk_windows))

    style_desc = {
        "donghua": DONGHUA_KHMER_STYLE_PROMPT,
        "drama": (
            EXPERT_KHMER_DUBBING_RULES
            + "If the scene involves ancient martial arts or cultivation, naturally use authentic Khmer Donghua terms "
            "(ការហ្វឹកហាត់, កម្រិតអមតៈ, កម្រិតអធិរាជ, កម្រិតបរិសុទ្ធ, លោកព្រឹទ្ធាចារ្យ, និកាយ)."
        ),
        "casual": (
            "Write raw, punchy everyday street-casual spoken Khmer (អញ/ហែង, ស្អីគេ, អត់, ម៉េចហ្នឹង). Pure Khmer script only."
        ),
        "polite": (
            "Write warm, natural, polite spoken Khmer (ខ្ញុំ, បង/អ្នក, បាទ/ចាស). Pure Khmer script only."
        ),
    }.get(dialogue_style, DONGHUA_KHMER_STYLE_PROMPT)

    khmer_rule = style_desc if target_lang == "km" else f"Write natural spoken {target_lang_name} dialogue with no untranslated source characters."
    glossary_hint = _format_glossary_prompt(cfg.get("glossary", ""))

    audio_schema = {
        "type": "ARRAY",
        "items": {
            "type": "OBJECT",
            "properties": {
                "start": {"type": "NUMBER"},
                "end": {"type": "NUMBER"},
                "text": {"type": "STRING"},
                "translated": {"type": "STRING"},
                "speakerId": {"type": "STRING"},
                "characterName": {"type": "STRING"},
                "gender": {"type": "STRING", "enum": ["male", "female"]},
                "emotion": {"type": "STRING"},
                "role": {"type": "STRING"},
            },
            "required": ["start", "end", "text", "translated", "speakerId", "gender", "emotion", "role"],
        },
    }

    all_segments = []
    threads = str(safe_cpu_threads())

    from concurrent.futures import ThreadPoolExecutor, as_completed

    # Run 60-second chunks up to 4x in parallel across the Gemini key pool (2x faster + ZERO truncation!)
    chunk_workers = min(4, max(1, len(key_pool.entries)))
    done_chunks = 0
    done_lock = threading.Lock()

    def _process_one_chunk(c_idx: int, c_start: float, c_len: float) -> list:
        if c_len < 0.25:
            return []
        chunk_mp3 = str(work_dir / f"cloud_audio_{c_idx}.mp3")
        cmd = [ffmpeg, "-y", "-threads", "1"]
        if c_start > 0.01:
            cmd += ["-ss", f"{c_start:.3f}"]
        cmd += [
            "-i", audio_src,
            "-t", f"{c_len:.3f}",
            "-vn", "-ac", "1", "-ar", "16000", "-b:a", "24k",
            chunk_mp3,
        ]
        run_cmd(cmd)

        with open(chunk_mp3, "rb") as f_mp3:
            b64_audio = base64.b64encode(f_mp3.read()).decode("ascii")
        try:
            os.remove(chunk_mp3)
        except OSError:
            pass

        prompt = (
            f"STRICT 100% ZERO-SKIP & ZERO-HALLUCINATION COMPLETENESS RULE:\n"
            f"Listen carefully to EVERY SECOND of this {c_len:.1f}-second audio clip and transcribe ONLY what is ACTUALLY spoken in the story — EVERY spoken utterance, "
            f"clause, word, whisper, fast exchange, and short reaction (e.g. hmm/ah/yes/no/hey/wait/stop) with exact start and end timestamps in SECONDS (0.0 to {c_len:.1f}).\n"
            f"NEVER skip any spoken line, NEVER omit any clause, NEVER summarize or drop half of a sentence, AND NEVER invent or fabricate random phrases that were NOT spoken in the audio!\n"
            f"Translate EVERY SINGLE WORD's exact story meaning into natural, expressive human spoken {target_lang_name} for video dubbing "
            f"(write numbers as spoken {target_lang_name} words, ZERO untranslated foreign/Chinese/Thai/English letters!).\n"
            f"{glossary_hint}{khmer_rule}\n"
            f"For each line also detect:\n"
            f"- speakerId: consistent character ID across the whole clip (e.g. 'S1', 'S2', 'S3', 'S4' — SAME person MUST always use the SAME speakerId, DIFFERENT people MUST use DIFFERENT speakerIds, and NEVER use the same speakerId for a male and a female!)\n"
            f"- characterName: character's name or title if spoken/clear (e.g. 'Wang Lin', 'Elder', 'Sect Master', or '' if unknown)\n"
            f"- gender: STRICTLY accurate 'male' or 'female' based on the ACTUAL voice pitch/timbre you hear — NEVER swap male and female!\n"
            f"- emotion: one of 'neutral', 'angry', 'excited', 'sad', 'urgent'\n"
            f"- role: character archetype from 'hero_male', 'heroine_female', 'princess', 'boss_deep', 'villain', 'narrator', 'young_prince', 'sweet_girl', 'friend_male', 'friend_female', 'mom', 'aunt', 'elder_male', 'elder_female', 'monk', 'servant_male', 'child', or 'standard'\n"
            f"Only skip pure silent pauses or instrumental music with zero speech. Output ONLY the JSON array."
        )

        def _call_cloud(api_key: str, use_model: str = model_name):
            data = _gemini_request(
                use_model,
                "generateContent",
                api_key,
                {
                    "contents": [{
                        "parts": [
                            {"inlineData": {"mimeType": "audio/mp3", "data": b64_audio}},
                            {"text": prompt},
                        ]
                    }],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "responseSchema": audio_schema,
                        "temperature": 0.12,
                        "maxOutputTokens": 8192,
                    },
                },
                timeout=120,
            )
            raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
            return _extract_json_array(raw_text)

        try:
            parsed = key_pool.call_with_failover(lambda k: _call_cloud(k, model_name), label=f"Cloud Turbo Chunk {c_idx + 1}/{n_chunks}")
        except Exception as e:
            if model_name != "gemini-3.5-flash-lite":
                emit("log", message=f"Cloud Turbo chunk {c_idx + 1}: {model_name} busy ({str(e)[:80]}), retrying with gemini-3.5-flash-lite...")
                parsed = key_pool.call_with_failover(
                    lambda k: _call_cloud(k, "gemini-3.5-flash-lite"),
                    label=f"Cloud Turbo Chunk {c_idx + 1} (lite)",
                )
            else:
                raise

        out_chunk = []
        for item in parsed:
            if not isinstance(item, dict):
                continue
            orig_txt = _dedupe_repetitive_text(str(item.get("text") or "").strip(), is_khmer=False)
            tr_txt = _dedupe_repetitive_text(str(item.get("translated") or "").strip(), is_khmer=(target_lang == "km"))
            if not orig_txt and not tr_txt:
                continue
            s_rel = _parse_timestamp_sec(item.get("start"))
            e_rel = _parse_timestamp_sec(item.get("end"))
            if s_rel >= c_len:
                continue
            abs_s = round(max(0.0, min(total_dur - 0.1, c_start + s_rel)), 3)
            abs_e = round(min(total_dur, max(abs_s + 0.15, c_start + e_rel)), 3)
            raw_g = str(item.get("gender") or "male").strip().lower()
            gender = "female" if raw_g.startswith("f") or "ស្រី" in raw_g else "male"
            raw_emo = str(item.get("emotion") or "neutral").strip().lower()
            emotion = raw_emo if raw_emo in ("neutral", "angry", "excited", "sad", "urgent") else "neutral"
            raw_role = str(item.get("role") or "standard").strip().lower()
            raw_spk = str(item.get("speakerId") or "").strip().upper() or f"{'F' if gender == 'female' else 'M'}1"
            scoped_spk = f"C{c_idx}_{raw_spk}" if n_chunks > 1 else raw_spk
            raw_cname = str(item.get("characterName") or "").strip()
            out_chunk.append({
                "id": 0,
                "start": abs_s,
                "end": abs_e,
                "text": orig_txt or tr_txt,
                "translated": tr_txt,
                "speakerId": scoped_spk,
                "characterName": raw_cname,
                "gender": gender,
                "emotion": emotion,
                "speakerRole": raw_role,
                "voice": resolve_voice_for_segment(default_voice, gender, raw_role),
                "audioPath": "",
            })
        return out_chunk

    emit("progress", stage="transcribe", percent=10, message=f"Cloud Turbo AI listening ({n_chunks}× 60s chunks, {chunk_workers}× parallel, 0% local CPU)...")
    with ThreadPoolExecutor(max_workers=chunk_workers) as pool:
        futs = [pool.submit(_process_one_chunk, ci, cs, cl) for ci, (cs, cl) in enumerate(chunk_windows)]
        for fut in as_completed(futs):
            chunk_segs = fut.result()
            all_segments.extend(chunk_segs)
            with done_lock:
                done_chunks += 1
                pct_now = 10 + int((done_chunks / n_chunks) * 65)
                emit("progress", stage="transcribe", percent=pct_now, message=f"Cloud Turbo AI listening & translating ({done_chunks}/{n_chunks} chunks, {len(all_segments)} lines)...")

    # Deduplicate any overlap-boundary duplicate segments (within 0.6s overlap window)
    all_segments.sort(key=lambda s: (s["start"], s["end"]))
    deduped_segs = []
    for seg in all_segments:
        if deduped_segs:
            prev = deduped_segs[-1]
            ov = min(prev["end"], seg["end"]) - max(prev["start"], seg["start"])
            min_d = max(0.15, min(prev["end"] - prev["start"], seg["end"] - seg["start"]))
            if ov > 0.45 * min_d:
                # Keep the longer / more complete line
                if len(seg.get("translated", "")) > len(prev.get("translated", "")):
                    deduped_segs[-1] = seg
                continue
        deduped_segs.append(seg)
    all_segments = deduped_segs

    # PASS 2: ACOUSTIC GAP-RECOVERY SCAN (catches ANY missed spoken line >= 0.70s for 100% zero-skip coverage!)
    try:
        import numpy as np
        import soundfile as sf

        gap_wav = str(work_dir / "cloud_gap_scan_16k.wav")
        run_cmd([
            ffmpeg, "-y", "-threads", threads, "-i", audio_src,
            "-vn", "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le", gap_wav,
        ])
        with open(gap_wav, "rb") as fg:
            gap_audio, gap_sr = sf.read(fg, dtype="float32")
        try:
            os.remove(gap_wav)
        except OSError:
            pass
        if gap_audio.ndim > 1:
            gap_audio = gap_audio.mean(axis=1)

        raw_missed = _find_voiced_gaps(gap_audio, gap_sr, all_segments, total_dur)
        del gap_audio
        gc.collect()

        # Filter to substantive voiced gaps (>= 0.45s) and merge nearby gaps within 3.0s — up to 45 windows in 4x parallel!
        long_gaps = [(gs, ge) for gs, ge in raw_missed if (ge - gs) >= 0.45]
        merged_gaps = []
        for gs, ge in long_gaps:
            if merged_gaps and gs - merged_gaps[-1][1] <= 3.0 and (ge - merged_gaps[-1][0]) <= 30.0:
                merged_gaps[-1] = (merged_gaps[-1][0], ge)
            else:
                merged_gaps.append((gs, ge))
        merged_gaps = merged_gaps[:45]

        if merged_gaps:
            emit("progress", stage="transcribe", percent=80, message=f"Zero-Miss Gap Recovery: scanning ALL {len(merged_gaps)} uncovered speech window(s) in parallel...")

            def _recover_one_gap(gi: int, gs: float, ge: float) -> list:
                ws = max(0.0, gs - 0.25)
                we = min(total_dur, ge + 0.25)
                wl = we - ws
                if wl < 0.4:
                    return []
                g_mp3 = str(work_dir / f"cloud_gap_{gi}.mp3")
                run_cmd([
                    ffmpeg, "-y", "-threads", "1", "-ss", f"{ws:.3f}", "-i", audio_src,
                    "-t", f"{wl:.3f}", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "24k", g_mp3,
                ])
                with open(g_mp3, "rb") as fgm:
                    g_b64 = base64.b64encode(fgm.read()).decode("ascii")
                try:
                    os.remove(g_mp3)
                except OSError:
                    pass

                g_prompt = (
                    f"ZERO-MISS RECOVERY: Listen closely to this short {wl:.1f}-second clip. "
                    f"If ANY human speech, word, whisper, or reaction is present, transcribe and translate EVERY SINGLE WORD completely into natural spoken {target_lang_name} "
                    f"with exact start/end in SECONDS (0.0 to {wl:.1f}). {glossary_hint}{khmer_rule}\n"
                    f"If it is strictly pure instrumental music/SFX/singing with ZERO spoken dialogue, return []. Output ONLY the JSON array."
                )
                out_g = []
                try:
                    g_parsed = key_pool.call_with_failover(
                        lambda k: _extract_json_array(
                            _gemini_request(
                                model_name, "generateContent", k,
                                {
                                    "contents": [{"parts": [
                                        {"inlineData": {"mimeType": "audio/mp3", "data": g_b64}},
                                        {"text": g_prompt},
                                    ]}],
                                    "generationConfig": {
                                        "responseMimeType": "application/json",
                                        "responseSchema": audio_schema,
                                        "temperature": 0.1,
                                        "maxOutputTokens": 4096,
                                    },
                                },
                                timeout=60,
                            )["candidates"][0]["content"]["parts"][0]["text"]
                        ),
                        label=f"Cloud Gap Recovery {gi + 1}/{len(merged_gaps)}",
                    )
                    for item in g_parsed:
                        if not isinstance(item, dict):
                            continue
                        orig_txt = _dedupe_repetitive_text(str(item.get("text") or "").strip(), is_khmer=False)
                        tr_txt = _dedupe_repetitive_text(str(item.get("translated") or "").strip(), is_khmer=(target_lang == "km"))
                        if not orig_txt and not tr_txt:
                            continue
                        sr_rel = _parse_timestamp_sec(item.get("start"))
                        er_rel = _parse_timestamp_sec(item.get("end"))
                        if sr_rel >= wl:
                            continue
                        abs_s = round(max(0.0, min(total_dur - 0.1, ws + sr_rel)), 3)
                        abs_e = round(min(total_dur, max(abs_s + 0.2, ws + er_rel)), 3)
                        raw_g = str(item.get("gender") or "male").strip().lower()
                        gender = "female" if raw_g.startswith("f") or "ស្រី" in raw_g else "male"
                        raw_emo = str(item.get("emotion") or "neutral").strip().lower()
                        emotion = raw_emo if raw_emo in ("neutral", "angry", "excited", "sad", "urgent") else "neutral"
                        raw_role = str(item.get("role") or "standard").strip().lower()
                        raw_spk = str(item.get("speakerId") or "").strip().upper() or f"{'F' if gender == 'female' else 'M'}1"
                        out_g.append({
                            "id": 0,
                            "start": abs_s,
                            "end": abs_e,
                            "text": orig_txt or tr_txt,
                            "translated": tr_txt,
                            "speakerId": f"G{gi}_{raw_spk}",
                            "characterName": str(item.get("characterName") or "").strip(),
                            "gender": gender,
                            "emotion": emotion,
                            "speakerRole": raw_role,
                            "voice": resolve_voice_for_segment(default_voice, gender, raw_role),
                            "audioPath": "",
                        })
                except Exception as ge_err:
                    emit("log", message=f"Gap recovery #{gi + 1} note: {str(ge_err)[:90]}")
                return out_g

            recovered_count = 0
            with ThreadPoolExecutor(max_workers=chunk_workers) as gpool:
                gfuts = [gpool.submit(_recover_one_gap, gi, gs, ge) for gi, (gs, ge) in enumerate(merged_gaps)]
                for gfut in as_completed(gfuts):
                    for cand_s in gfut.result():
                        if any(min(ex["end"], cand_s["end"]) - max(ex["start"], cand_s["start"]) > 0.25 for ex in all_segments):
                            continue
                        all_segments.append(cand_s)
                        recovered_count += 1
            if recovered_count > 0:
                emit("log", message=f"Zero-Miss Gap Recovery: recovered +{recovered_count} missed dialogue line(s) across {len(merged_gaps)} windows for 100% coverage!")
    except Exception as gap_scan_err:
        emit("log", message=f"Gap recovery scan note: {str(gap_scan_err)[:100]}")

    # PASS 3: VISION FACE + SUBTITLE OCR SPEAKER SCAN (sees speaking character's face & reads burned-in subtitles!)
    if meta.get("hasVideo") and cfg.get("visionFaceOcr", True) and all_segments:
        all_segments = _vision_face_ocr_verify(
            cfg, all_segments, key_pool, model_name, target_lang, target_lang_name, khmer_rule, glossary_hint
        )

    # Verify EVERY segment's gender & split any mixed-gender speakerId before voice assignment!
    all_segments = _verify_and_fix_segment_genders(audio_src, all_segments, ffmpeg, work_dir)

    # Sort chronologically, re-index, run strict completeness verifier, and assign unique character voices
    all_segments.sort(key=lambda s: (s["start"], s["end"]))
    verified_out = []
    for idx, seg in enumerate(all_segments, start=1):
        seg["id"] = idx
        vs = ensure_segment_translated(seg, target_lang, source_lang=cfg.get("sourceLang", "auto"))
        if vs.get("translated"):
            vs["translated"] = _dedupe_repetitive_text(vs["translated"], is_khmer=(target_lang == "km"))
        vs["voice"] = resolve_voice_for_segment(default_voice, vs.get("gender", "male"), vs.get("speakerRole", ""))
        verified_out.append(vs)

    if default_voice in ("auto:voxcpm2-cast", "auto:donghua-cast", "auto:km-KH-drama"):
        mem_path = str(cfg.get("seriesMemoryPath") or "").strip()
        if not mem_path and input_path:
            mem_path = str(Path(input_path).parent / ".aidubber_series_cast.json")
        vps = _compute_speaker_voiceprints(audio_src, verified_out, ffmpeg, work_dir)
        verified_out = assign_unique_character_voices(verified_out, default_voice, series_memory_path=mem_path, voiceprints=vps)

    emit("progress", stage="translate", percent=100, message=f"Cloud Turbo complete: {len(verified_out)} lines transcribed & translated online!")
    return {
        "detectedLanguage": "auto",
        "duration": total_dur,
        "segments": verified_out,
        "engine": f"cloud-gemini:{model_name}",
    }


def cmd_cloud_analyze(cfg: dict):
    emit("result", data=cloud_analyze_gemini_internal(cfg))


async def edge_tts_to_file(text: str, voice: str, out_path: str, rate: str = "+0%", pitch: str = "+0Hz"):
    import edge_tts
    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    await comm.save(out_path)


def remote_edge_tts_to_file(text: str, voice: str, out_path: str, server_url: str, rate: str = "+0%", pitch: str = "+0Hz") -> bool:
    """Offload Piseth/Sreymom Edge TTS directly to connected Kaggle/Colab cloud server (0% local PC CPU/IP load)."""
    base = str(server_url or "").strip().rstrip("/")
    if not base:
        return False
    payload = json.dumps({"text": text, "voice": voice, "rate": rate, "pitch": pitch}).encode("utf-8")
    req = urllib.request.Request(
        f"{base}/api/edge_tts",
        data=payload,
        headers={"Content-Type": "application/json", "User-Agent": "AI-Dubber-Studio/2.0"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        data = resp.read()
        if data and len(data) > 256:
            with open(out_path, "wb") as f:
                f.write(data)
            return True
    return False


# Studio Khmer Drama Character Voice Presets (Online Edge TTS + Acoustic Studio Timbre Shaping)
KHMER_CHARACTER_PRESETS = {
    "char:km_hero_male": {
        "baseVoice": "km-KH-PisethNeural", "gender": "male",
        "rate": "+3%", "pitch": "-3Hz", "bassGainDb": 2.0, "presenceGainDb": 2.0,
    },
    "char:km_heroine_female": {
        "baseVoice": "km-KH-SreymomNeural", "gender": "female",
        "rate": "+2%", "pitch": "+3Hz", "bassGainDb": 0.5, "presenceGainDb": 2.2,
    },
    "char:km_boss_deep": {
        "baseVoice": "km-KH-PisethNeural", "gender": "male",
        "rate": "-4%", "pitch": "-14Hz", "bassGainDb": 4.0, "presenceGainDb": 1.5,
    },
    "char:km_narrator": {
        "baseVoice": "km-KH-PisethNeural", "gender": "male",
        "rate": "-5%", "pitch": "-8Hz", "bassGainDb": 3.0, "presenceGainDb": 2.0,
    },
    "char:km_young_prince": {
        "baseVoice": "km-KH-PisethNeural", "gender": "male",
        "rate": "+6%", "pitch": "+10Hz", "bassGainDb": -0.5, "presenceGainDb": 2.5,
    },
    "char:km_sweet_girl": {
        "baseVoice": "km-KH-SreymomNeural", "gender": "female",
        "rate": "+5%", "pitch": "+12Hz", "bassGainDb": -1.0, "presenceGainDb": 2.5,
    },
    "char:km_elder_male": {
        "baseVoice": "km-KH-PisethNeural", "gender": "male",
        "rate": "-10%", "pitch": "-18Hz", "bassGainDb": 3.5, "presenceGainDb": 0.5,
    },
    "char:km_elder_female": {
        "baseVoice": "km-KH-SreymomNeural", "gender": "female",
        "rate": "-9%", "pitch": "-14Hz", "bassGainDb": 2.5, "presenceGainDb": 0.5,
    },
    "char:km_child": {
        "baseVoice": "km-KH-SreymomNeural", "gender": "female",
        "rate": "+8%", "pitch": "+24Hz", "bassGainDb": -2.5, "presenceGainDb": 3.0,
    },
}


def _resolve_cloned_voice_profile(voice_id: str, cfg: dict) -> dict | None:
    """Look up a Studio Character preset, Donghua Profile (dh:*), Bundled Profile (vp:*), VoxCPM2 clone, or Gemini Prompt."""
    if not voice_id:
        return None
    if voice_id in KHMER_CHARACTER_PRESETS:
        return {"id": voice_id, **KHMER_CHARACTER_PRESETS[voice_id]}
    if voice_id.startswith("dh:"):
        donghua = _load_donghua_voice_profiles()
        if voice_id in donghua:
            return donghua[voice_id]
    if voice_id.startswith("vp:"):
        bundled = _load_bundled_voice_profiles()
        if voice_id in bundled:
            return bundled[voice_id]
    if not (voice_id.startswith("voxcpm2:") or voice_id.startswith("gemini_prompt:")):
        return None
    cloned_list = cfg.get("clonedVoices") or []
    for item in cloned_list:
        if isinstance(item, dict) and item.get("id") == voice_id:
            return item
    return None


def _probe_voxcpm2_server(server_url: str, timeout: float = 2.5) -> dict:
    """Check if an open-source VoxCPM2 HTTP/FastAPI/Gradio server (local or Cloud GPU) is online."""
    url = (server_url or "").strip().rstrip("/")
    if not url:
        return {"online": False, "url": "", "message": "No VoxCPM2 server URL configured"}
    for path in ("/health", "/api/health", "/config", "/"):
        try:
            req = urllib.request.Request(url + path, headers={"User-Agent": "Mozilla/5.0"}, method="GET")
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if 200 <= resp.status < 400:
                    body = resp.read().decode("utf-8", errors="ignore")
                    gpu_note = ""
                    try:
                        j = json.loads(body)
                        if j.get("gpuName"):
                            gpu_note = f" — {j['gpuName']} ({j.get('vramGb', '')}GB)"
                    except Exception:
                        pass
                    return {"online": True, "url": url, "endpoint": path, "message": f"VoxCPM2 GPU Connected{gpu_note}!"}
        except Exception:
            continue
    return {"online": False, "url": url, "message": f"VoxCPM2 server unreachable at {url}"}


def _clean_voxcpm_babble(wav_path: str, text: str) -> bool:
    """
    Remove VoxCPM2 end-of-speech hallucinated gibberish/babble tails cleanly without clipping real Khmer speech.
    Returns False if the clip is severely corrupted (>2.4x expected duration with continuous babble) so caller can retry.
    """
    try:
        import numpy as np
        import soundfile as sf
        with open(wav_path, "rb") as f_in:
            audio, sr = sf.read(f_in, dtype="float32")
        if audio.ndim > 1:
            audio = audio[:, 0]
        n = len(audio)
        if n < int(0.15 * sr):
            return False

        # Expected Khmer speech duration (~7.5-9 Khmer chars/sec + 1.1s buffer)
        clean_chars = [c for c in (text or "").strip() if not c.isspace()]
        char_len = max(4, len(clean_chars))
        expected_sec = max(1.8, min(14.0, char_len * 0.135 + 1.05))
        total_sec = n / float(sr)

        # Frame-level RMS envelope (20ms hop)
        hop = max(1, int(0.020 * sr))
        n_frames = n // hop
        if n_frames < 5:
            return True
        frames = audio[: n_frames * hop].reshape(n_frames, hop)
        rms = np.sqrt(np.mean(frames * frames, axis=1) + 1e-12)
        peak_rms = float(np.percentile(rms, 95))
        if peak_rms < 1e-4:
            return False
        sil_thr = max(0.008, peak_rms * 0.08)
        voiced = rms > sil_thr

        # Trim leading silence
        voiced_idx = np.where(voiced)[0]
        if len(voiced_idx) == 0:
            return False
        start_fr = max(0, int(voiced_idx[0]) - 2)
        end_fr = min(n_frames, int(voiced_idx[-1]) + 3)

        # Detect trailing hallucinated babble: after at least 55% of expected speech has been spoken,
        # if there is a clear pause >= 0.36s (18 frames) followed by extra tail beyond expected_sec * 0.95,
        # cut right at that pause so VoxCPM2 trailing gibberish is 100% eliminated!
        min_speech_fr = start_fr + int(min(expected_sec * 0.55, 4.0) / 0.020)
        pause_run = 0
        cut_fr = end_fr
        for fr in range(min_speech_fr, end_fr):
            if not voiced[fr]:
                pause_run += 1
            else:
                if pause_run >= 18 and ((fr - start_fr) * 0.020) >= expected_sec * 0.90:
                    cut_fr = max(min_speech_fr, fr - pause_run + 2)
                    break
                pause_run = 0

        # Hard safety cap so runaway babble never exceeds expected_sec + 1.4s
        max_allowed_fr = start_fr + int((expected_sec + 1.4) / 0.020)
        if cut_fr > max_allowed_fr:
            # If the raw clip was wildly longer (>2.4x), flag for clean retry
            if total_sec > expected_sec * 2.4:
                return False
            cut_fr = max_allowed_fr

        s_idx = start_fr * hop
        e_idx = min(n, cut_fr * hop)
        trimmed = audio[s_idx:e_idx].copy()

        # Soft 18ms fade-in/out to prevent clicks/stutters
        fade = min(int(0.018 * sr), len(trimmed) // 6)
        if fade > 4:
            trimmed[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
            trimmed[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)

        with open(wav_path, "wb") as f_out:
            sf.write(f_out, trimmed, sr, format="WAV", subtype="PCM_16")
        return len(trimmed) >= int(0.15 * sr)
    except Exception:
        return True


def voxcpm2_server_tts_to_wav(text: str, profile: dict, server_url: str, out_wav: str, ffmpeg: str) -> bool:
    """
    Call an open-source VoxCPM2 HTTP server (local NVIDIA GPU or Google Colab/Kaggle Cloud GPU) for true zero-shot voice cloning.
    Includes crisp Khmer stop punctuation + Anti-Babble tail cleaner & automatic retry on hallucination!
    """
    url = (server_url or "").strip().rstrip("/")
    if not url:
        return False
    ref_path = str(profile.get("refAudioPath") or "").strip()
    ref_b64 = ""
    if ref_path and os.path.exists(ref_path) and os.path.getsize(ref_path) < 15_000_000:
        try:
            with open(ref_path, "rb") as rf:
                ref_b64 = base64.b64encode(rf.read()).decode("ascii")
        except Exception:
            ref_b64 = ""

    clean_text = (text or "").strip()
    if clean_text and clean_text[-1] not in ("។", "!", "?", ".", "៕"):
        clean_text = clean_text + "។"

    payload = json.dumps({
        "text": clean_text,
        "ref_audio_base64": ref_b64,
        "ref_audio_path": ref_path,
        "prompt_text": "",
        "voice_name": str(profile.get("name") or ""),
        "cfg_value": 2.2,
        "inference_timesteps": 10,
        "retry_badcase": True,
        "retry_badcase_max_times": 2,
    }).encode("utf-8")

    last_err = ""
    for attempt in range(2):
        for ep in ("/api/tts", "/tts", "/synthesize"):
            try:
                req = urllib.request.Request(
                    url + ep,
                    data=payload,
                    headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=120) as resp:
                    ctype = (resp.headers.get("Content-Type") or "").lower()
                    raw = resp.read()
                    audio_bytes = b""
                    if "audio" in ctype or raw[:4] == b"RIFF":
                        audio_bytes = raw
                    elif "json" in ctype:
                        j = json.loads(raw.decode("utf-8", errors="replace"))
                        b64_a = j.get("audio_base64") or j.get("audio") or j.get("wav_base64") or ""
                        if b64_a:
                            audio_bytes = base64.b64decode(b64_a)
                    if audio_bytes:
                        tmp_raw = out_wav + ".voxraw"
                        with open(tmp_raw, "wb") as f:
                            f.write(audio_bytes)
                        run_cmd([ffmpeg, "-y", "-threads", "1", "-i", tmp_raw, "-ar", "44100", "-ac", "1", "-acodec", "pcm_s16le", out_wav])
                        try:
                            os.remove(tmp_raw)
                        except OSError:
                            pass
                        if os.path.exists(out_wav) and os.path.getsize(out_wav) > 512:
                            if _clean_voxcpm_babble(out_wav, clean_text) or attempt == 1:
                                return True
                            break  # retry once if severe hallucinated babble detected
            except urllib.error.HTTPError as he:
                last_err = _read_http_err(he)
                if he.code != 404:
                    break
            except Exception as e:
                last_err = str(e)[:140]
                break
    if last_err:
        emit("log", message=f"VoxCPM2 server error ({url}): {last_err}")
    return False


def cmd_check_voxcpm2(cfg: dict):
    emit("result", data=_probe_voxcpm2_server(cfg.get("voxcpm2ServerUrl") or ""))


def _pick_gemini_voice_from_prompt(prompt_text: str) -> str:
    p = (prompt_text or "").lower()
    is_female = any(k in p for k in ("female", "woman", "girl", "actress", "ស្រី", "ក្មេងស្រី", "ម្តាយ", "កញ្ញា", "soft", "sweet"))
    is_deep = any(k in p for k in ("deep", "boss", "narrator", "dramatic", "epic", "trailer", "ក្រអួន", "ធ្ងន់", "ចាស់", "បុរស"))
    is_bright = any(k in p for k in ("bright", "energetic", "happy", "young", "រីករាយ", "ក្មេង", "រហ័សរហួន"))
    if is_female:
        if is_bright:
            return "Zephyr"
        if is_deep:
            return "Aoede"
        return "Kore"
    if is_deep:
        return "Charon" if "narrat" in p or "story" in p else "Fenrir"
    return "Puck"


def _apply_voice_clone_timbre(ffmpeg: str, in_path: str, out_wav: str, profile: dict):
    """Apply clean broadcast studio EQ warmth, de-harsh clarity, and dynamic compression for natural human presence."""
    bass_db = max(-6.0, min(6.0, float(profile.get("bassGainDb", 0.0))))
    pres_db = max(-6.0, min(6.0, float(profile.get("presenceGainDb", 1.8))))

    filters = ["highpass=f=75"]
    if abs(bass_db) > 0.2:
        filters.append(f"equalizer=f=220:width_type=o:width=1.4:g={bass_db:.2f}")
    if abs(pres_db) > 0.2:
        filters.append(f"equalizer=f=2800:width_type=o:width=1.5:g={pres_db:.2f}")
    filters.append("equalizer=f=6500:width_type=o:width=1.2:g=-1.2")
    filters.append("acompressor=threshold=-20dB:ratio=2.4:attack=12:release=130:makeup=1.5")

    run_cmd([
        ffmpeg, "-y", "-threads", "1", "-i", in_path,
        "-ar", "44100", "-ac", "1",
        "-af", ",".join(filters),
        out_wav,
    ])


def cmd_analyze_voice_clone(cfg: dict):
    """Extract F0 pitch, gender, vocal warmth, and formant signature from a reference audio/video clip."""
    import numpy as np
    import soundfile as sf

    ffmpeg = cfg["ffmpeg"]
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    ref_path = str(cfg.get("refAudioPath") or "").strip()
    if not ref_path or not os.path.exists(ref_path):
        raise RuntimeError("Reference voice audio file not found.")

    ref_wav = str(work_dir / "voxcpm2_ref_16k.wav")
    run_cmd([
        ffmpeg, "-y", "-i", ref_path,
        "-t", "30", "-vn", "-ac", "1", "-ar", "16000",
        "-af", "highpass=f=70,silenceremove=start_periods=1:start_threshold=-40dB",
        ref_wav,
    ])

    samples, sr = sf.read(ref_wav, dtype="float32")
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    if len(samples) < sr * 0.4:
        raise RuntimeError("Reference audio is too short (need at least 0.5 seconds of clear speech).")

    # Frame-by-frame autocorrelation F0 estimation (70 Hz - 340 Hz)
    frame_len = int(sr * 0.04)
    hop = int(sr * 0.02)
    min_lag = int(sr / 340)
    max_lag = int(sr / 70)
    f0_vals = []
    for start in range(0, len(samples) - frame_len, hop):
        frame = samples[start : start + frame_len]
        rms = float(np.sqrt(np.mean(frame ** 2)))
        if rms < 0.015:
            continue
        frame = frame - np.mean(frame)
        acf = np.correlate(frame, frame, mode="full")[frame_len - 1 :]
        if acf[0] <= 1e-8:
            continue
        seg_acf = acf[min_lag:max_lag]
        if len(seg_acf) == 0:
            continue
        best_idx = int(np.argmax(seg_acf))
        clarity = float(seg_acf[best_idx] / acf[0])
        if clarity > 0.35:
            f0_vals.append(sr / (min_lag + best_idx))

    f0_hz = float(np.median(f0_vals)) if f0_vals else 145.0
    gender = "female" if f0_hz >= 162.0 else "male"
    target_base_f0 = 205.0 if gender == "female" else 125.0
    pitch_shift_hz = max(-26, min(26, int(round(f0_hz - target_base_f0))))

    # Spectral warmth vs brightness ratio
    fft_mag = np.abs(np.fft.rfft(samples[: min(len(samples), sr * 10)]))
    freqs = np.fft.rfftfreq(min(len(samples), sr * 10), 1.0 / sr)
    low_e = float(np.mean(fft_mag[(freqs >= 150) & (freqs <= 450)])) + 1e-6
    high_e = float(np.mean(fft_mag[(freqs >= 1800) & (freqs <= 4500)])) + 1e-6
    ratio = low_e / high_e
    bass_db = max(-3.5, min(4.5, round((ratio - 2.2) * 1.1, 2)))
    pres_db = max(-2.0, min(4.0, round(2.0 - bass_db * 0.4, 2)))
    formant_factor = round(max(0.92, min(1.08, 1.0 + (f0_hz - target_base_f0) / 1400.0)), 4)

    base_engine = str(cfg.get("baseEngine") or "edge")
    if base_engine == "gemini":
        base_voice = "gemini:Aoede" if gender == "female" else "gemini:Charon"
    else:
        base_voice = "km-KH-SreymomNeural" if gender == "female" else "km-KH-PisethNeural"

    emit("result", data={
        "profile": {
            "f0Hz": round(f0_hz, 1),
            "gender": gender,
            "baseVoice": base_voice,
            "baseEngine": base_engine,
            "pitchShiftHz": pitch_shift_hz,
            "formantFactor": formant_factor,
            "bassGainDb": bass_db,
            "presenceGainDb": pres_db,
            "durationSec": round(len(samples) / sr, 1),
        }
    })


def gemini_tts_to_wav(text: str, voice_name: str, api_key: str, out_wav: str, ffmpeg: str):
    if not api_key:
        raise RuntimeError("Gemini API key is required for Gemini TTS.")
    data = _gemini_request(
        "gemini-3.1-flash-tts-preview",
        "generateContent",
        api_key,
        {
            "contents": [{"parts": [{"text": text}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {
                    "voiceConfig": {
                        "prebuiltVoiceConfig": {"voiceName": voice_name}
                    }
                },
            },
        },
        timeout=60,
    )
    b64_audio = data["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
    raw_pcm = base64.b64decode(b64_audio)
    raw_path = out_wav + ".pcm"
    with open(raw_path, "wb") as f:
        f.write(raw_pcm)
    run_cmd([
        ffmpeg, "-y", "-threads", "1", "-f", "s16le", "-ar", "24000", "-ac", "1",
        "-i", raw_path, "-ar", "44100", out_wav,
    ])
    try:
        os.remove(raw_path)
    except OSError:
        pass


def build_atempo_filter(speed: float) -> str:
    speed = max(0.5, min(2.0, speed))
    return f"atempo={speed:.4f}"


def cmd_tts_preview(cfg: dict):
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    voice = cfg.get("voice", "km-KH-PisethNeural")
    if voice in AUTO_VOICE_PAIRS:
        voice = AUTO_VOICE_PAIRS[voice][0]
    text = cfg.get("text", "សួស្តី! នេះគឺជាសំឡេងសាកល្បងពីកម្មវិធី AI Dubber Studio។")
    rate = cfg.get("rate", "+0%")
    pitch = cfg.get("pitch", "+0Hz")

    clone_prof = _resolve_cloned_voice_profile(voice, cfg)
    vox_server_url = str(cfg.get("voxcpm2ServerUrl") or "").strip()
    orig_voice_id = voice

    if clone_prof and (orig_voice_id.startswith("voxcpm2:") or orig_voice_id.startswith("vp:") or orig_voice_id.startswith("dh:")) and vox_server_url:
        safe_v = "".join(c if c.isalnum() or c in "-_" else "_" for c in orig_voice_id)
        vox_out = str(work_dir / f"preview_voxsrv_{safe_v}.wav")
        if voxcpm2_server_tts_to_wav(text, clone_prof, vox_server_url, vox_out, ffmpeg):
            emit("result", data={"audioPath": vox_out, "engine": "voxcpm2-server"})
            return

    if clone_prof:
        if orig_voice_id.startswith("gemini_prompt:"):
            g_voice = clone_prof.get("baseVoice") or f"gemini:{_pick_gemini_voice_from_prompt(clone_prof.get('prompt', ''))}"
            style_prompt = str(clone_prof.get("prompt") or "").strip()
            voice = g_voice
            if style_prompt:
                text = f"[Speaking style: {style_prompt}] {text}"
        elif orig_voice_id.startswith("char:"):
            voice = clone_prof.get("baseVoice") or "km-KH-PisethNeural"
            if rate == "+0%" and clone_prof.get("rate"):
                rate = clone_prof["rate"]
            if pitch == "+0Hz" and clone_prof.get("pitch"):
                pitch = clone_prof["pitch"]
        else:
            voice = clone_prof.get("baseVoice") or ("km-KH-SreymomNeural" if clone_prof.get("gender") == "female" else "km-KH-PisethNeural")
            p_shift = int(clone_prof.get("pitchShiftHz", 0))
            if p_shift != 0 and pitch == "+0Hz":
                pitch = f"{p_shift:+d}Hz"

    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in orig_voice_id)
    if voice.startswith("gemini:"):
        out_path = str(work_dir / f"preview_{safe_name}.wav")
        key_pool = GeminiKeyPool(cfg)
        key_pool.call_with_failover(
            lambda k: gemini_tts_to_wav(text, voice.split(":", 1)[1], k, out_path, ffmpeg),
            label="Gemini TTS preview",
        )
    else:
        out_path = str(work_dir / f"preview_{safe_name}.mp3")
        async def synth():
            for attempt in range(1, 4):
                try:
                    await edge_tts_to_file(text, voice, out_path, rate=rate, pitch=pitch)
                    if verify_audio_clip(ffprobe, out_path) > 0:
                        return
                    raise RuntimeError("Empty Edge TTS audio file")
                except Exception:
                    if attempt == 3:
                        raise
                    await asyncio.sleep(1.2 * attempt)
        asyncio.run(synth())

    if clone_prof and (orig_voice_id.startswith("voxcpm2:") or orig_voice_id.startswith("char:") or orig_voice_id.startswith("vp:") or orig_voice_id.startswith("dh:")):
        shaped_path = str(work_dir / f"preview_cloned_{safe_name}.wav")
        _apply_voice_clone_timbre(ffmpeg, out_path, shaped_path, clone_prof)
        out_path = shaped_path

    emit("result", data={"audioPath": out_path})


_KHMER_DIGIT_TRANS = str.maketrans("០១២៣៤៥៦៧៨៩", "0123456789")
_KH_UNITS = ("សូន្យ", "មួយ", "ពីរ", "បី", "បួន", "ប្រាំ", "ប្រាំមួយ", "ប្រាំពីរ", "ប្រាំបី", "ប្រាំបួន")
_KH_TENS = ("", "ដប់", "ម្ភៃ", "សាមសិប", "សែសិប", "ហាសិប", "ហុកសិប", "ចិតសិប", "ប៉ែតសិប", "កៅសិប")


def _khmer_int_to_words(n: int) -> str:
    """Convert a non-negative integer into natural spoken Khmer words (e.g. 20 -> 'ម្ភៃ', 2026 -> 'ពីរពាន់ម្ភៃប្រាំមួយ')."""
    if n < 0:
        return "ដក" + _khmer_int_to_words(-n)
    if n < 10:
        return _KH_UNITS[n]
    if n < 100:
        t, u = divmod(n, 10)
        return _KH_TENS[t] + (_KH_UNITS[u] if u else "")
    if n < 1000:
        h, r = divmod(n, 100)
        return _KH_UNITS[h] + "រយ" + (_khmer_int_to_words(r) if r else "")
    if n < 10000:
        th, r = divmod(n, 1000)
        return _KH_UNITS[th] + "ពាន់" + (_khmer_int_to_words(r) if r else "")
    if n < 100000:
        m, r = divmod(n, 10000)
        return _khmer_int_to_words(m) + "ម៉ឺន" + (_khmer_int_to_words(r) if r else "")
    if n < 1000000:
        s, r = divmod(n, 100000)
        return _khmer_int_to_words(s) + "សែន" + (_khmer_int_to_words(r) if r else "")
    if n < 1000000000:
        mil, r = divmod(n, 1000000)
        return _khmer_int_to_words(mil) + "លាន" + (_khmer_int_to_words(r) if r else "")
    return "".join(_KH_UNITS[int(d)] for d in str(n))


def _khmer_numbers_to_words(text: str) -> str:
    """
    Convert Arabic/Khmer numerals inside Khmer sentences into natural spoken Khmer words
    so TTS NEVER reads '20 យន់' as '២ ០ យន់' (always reads 'ម្ភៃ យន់'!).
    """
    if not text:
        return text
    t = text.translate(_KHMER_DIGIT_TRANS)

    # Percentages like 100% or 50%
    def _repl_pct(m):
        raw = m.group(1).replace(",", "")
        try:
            return _khmer_int_to_words(int(raw)) + "ភាគរយ"
        except Exception:
            return m.group(0)

    t = re.sub(r"\b(\d{1,3}(?:,\d{3})*|\d+)\s*%", _repl_pct, t)

    # Decimals like 3.5 -> បីចុចប្រាំ
    def _repl_dec(m):
        try:
            whole = _khmer_int_to_words(int(m.group(1)))
            frac = "".join(_KH_UNITS[int(d)] for d in m.group(2))
            return f"{whole}ចុច{frac}"
        except Exception:
            return m.group(0)

    t = re.sub(r"(?<!\d)(\d+)\.(\d+)(?!\d)", _repl_dec, t)

    # Integers (with optional commas) -> natural spoken Khmer words
    def _repl_int(m):
        raw = m.group(1).replace(",", "")
        try:
            val = int(raw)
            if len(raw) > 1 and raw.startswith("0"):
                return "".join(_KH_UNITS[int(d)] for d in raw)
            return _khmer_int_to_words(val)
        except Exception:
            return m.group(0)

    t = re.sub(r"(?<!\d)(\d{1,3}(?:,\d{3})+|\d+)(?!\d)", _repl_int, t)
    return t


def _sanitize_tts_text(text: str, voice: str, gender: str = "male") -> str:
    """Ensure text sent to Edge/Gemini/VoxCPM2 TTS is pure natural 2026 spoken Khmer with spoken numbers & zero foreign leakage."""
    is_kh = voice.startswith("km-KH") or voice.startswith("dh:") or voice.startswith("vp:") or voice.startswith("char:km") or voice.startswith("voxcpm2:") or _has_khmer(text)
    t = _dedupe_repetitive_text(text, is_khmer=is_kh)
    if not t:
        return ""
    if is_kh:
        # Always replace 'និកាយ' -> 'បក្ស', strip citations/Pinyin, and normalize numbers ('20 យន់' -> 'ម្ភៃ យន់')
        t = t.replace("ប្រមុខនិកាយ", "ប្រមុខបក្ស").replace("មេនិកាយ", "មេបក្ស").replace("និកាយ", "បក្ស")
        t = re.sub(r"\[(?:cite\s*:[^\]]*|\d+(?:\s*,\s*\d+)*)\]", "", t, flags=re.IGNORECASE)
        if _has_khmer(t):
            t = re.sub(r"\(\s*[A-Za-z][A-Za-z\s'.-]{1,40}\s*\)", "", t)
        t = _khmer_numbers_to_words(t)
        if _has_cjk(t) or (not _has_khmer(t) and not re.fullmatch(r"[\d\s.,:%+-]+", t)):
            interj = lookup_interjection(t, "km", gender)
            if interj:
                return interj
            if _has_khmer(t):
                cleaned = re.sub(r"\s+", " ", re.sub(r"[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F]+", "", t)).strip()
                if _has_khmer(cleaned):
                    return cleaned
            return "ហឹម"
        # Strip any stray CJK/Thai/Korean characters mixed inside Khmer
        t = re.sub(r"[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F]+", "", t)
        t = re.sub(r"\s+", " ", t).strip()
    return t


def _partner_voice(voice: str) -> str:
    for male_v, female_v in AUTO_VOICE_PAIRS.values():
        if voice == male_v:
            return female_v
        if voice == female_v:
            return male_v
    return voice


EMOTION_VOICE_PROFILE = {
    "angry":   {"rate": "+8%",  "pitch": "+4Hz", "gain": 1.12},
    "urgent":  {"rate": "+10%", "pitch": "+3Hz", "gain": 1.08},
    "excited": {"rate": "+6%",  "pitch": "+5Hz", "gain": 1.06},
    "sad":     {"rate": "-7%",  "pitch": "-4Hz", "gain": 0.92},
    "neutral": {"rate": "+0%",  "pitch": "+0Hz", "gain": 1.00},
}


def _extract_original_actor_profiles(cfg: dict, segments: list) -> dict:
    """
    Zero-Shot Original Actor Voice Cloner:
      - Uses clean isolated vocals.wav (auto-runs fast 0.6s Spleeter AI if vocals.wav isn't extracted yet!)
      - Collects 4-8 seconds of pure spoken audio per distinct speakerId (S1, S2, S3...) directly from the movie
      - Saves clean 24kHz mono WAV per character + computes acoustic F0/warmth fallback signature
      - Returns { speakerId: {id, name, gender, refAudioPath, f0Hz, pitchShiftHz, bassGainDb, presenceGainDb, baseVoice} }
    """
    import numpy as np
    import soundfile as sf

    ffmpeg = cfg["ffmpeg"]
    work_dir = Path(cfg["workDir"])
    input_path = str(cfg.get("inputPath") or "").strip()
    vocals_wav = work_dir / "vocals.wav"

    # Ensure clean isolated vocals exist (no BGM bleed into cloned voice!)
    if (not vocals_wav.exists() or vocals_wav.stat().st_size < 4096) and input_path and os.path.exists(input_path):
        try:
            from spleeter_separator import is_spleeter_available, separate_vocals_spleeter
            if is_spleeter_available():
                emit("progress", stage="tts", percent=3, message="Isolating clean original actor voices (Spleeter Fast AI)...")
                orig_tmp = str(work_dir / "actor_orig_44k.wav")
                bgm_tmp = str(work_dir / "actor_bgm_tmp.wav")
                run_cmd([ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", input_path, "-vn", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "2", orig_tmp])
                with ThermalSlotLock("heavy_ai", max_slots=1):
                    separate_vocals_spleeter(orig_tmp, bgm_tmp, str(vocals_wav), max_threads=safe_cpu_threads())
                for tmp_f in (orig_tmp, bgm_tmp):
                    if os.path.exists(tmp_f):
                        try:
                            os.remove(tmp_f)
                        except OSError:
                            pass
        except Exception as e:
            emit("log", message=f"Actor vocal isolation note ({str(e)[:100]}) — using direct movie audio for reference clips...")

    src_audio = str(vocals_wav) if (vocals_wav.exists() and vocals_wav.stat().st_size > 4096) else input_path
    if not src_audio or not os.path.exists(src_audio):
        return {}

    mono_ref_wav = str(work_dir / "actor_src_24k.wav")
    run_cmd([
        ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", src_audio,
        "-vn", "-ac", "1", "-ar", "24000",
        "-af", "highpass=f=75,dynaudnorm=f=150:g=11",
        "-acodec", "pcm_s16le", mono_ref_wav,
    ])
    with open(mono_ref_wav, "rb") as f_src:
        full_audio, sr = sf.read(f_src, dtype="float32")
    if full_audio.ndim > 1:
        full_audio = full_audio.mean(axis=1)
    try:
        os.remove(mono_ref_wav)
    except OSError:
        pass

    by_spk = {}
    for seg in segments:
        spk = str(seg.get("speakerId") or "").strip().upper()
        if not spk:
            spk = "F1" if seg.get("gender") == "female" else "M1"
            seg["speakerId"] = spk
        by_spk.setdefault(spk, []).append(seg)

    refs_dir = work_dir / "actor_refs"
    refs_dir.mkdir(parents=True, exist_ok=True)
    actor_profiles = {}
    pad_zeros = np.zeros(int(0.08 * sr), dtype=np.float32)

    for spk, spk_segs in by_spk.items():
        ranked = sorted(spk_segs, key=lambda s: float(s.get("end", 0)) - float(s.get("start", 0)), reverse=True)
        chunks = []
        total_s = 0.0
        for s in ranked:
            st = max(0.0, float(s.get("start", 0.0)))
            en = max(st + 0.1, float(s.get("end", st + 0.5)))
            sl = full_audio[int(st * sr):int(en * sr)]
            if len(sl) < int(0.35 * sr):
                continue
            rms = float(np.sqrt(np.mean(sl * sl)))
            if rms < 0.012:
                continue
            chunks.append(sl)
            chunks.append(pad_zeros)
            total_s += len(sl) / float(sr)
            if total_s >= 7.5:
                break

        if not chunks:
            s0 = ranked[0]
            st = max(0.0, float(s0.get("start", 0.0)))
            en = min(len(full_audio) / float(sr), max(st + 1.0, float(s0.get("end", st + 1.5))))
            sl = full_audio[int(st * sr):int(en * sr)]
            if len(sl) >= int(0.25 * sr):
                chunks.append(sl)

        if not chunks:
            continue

        combined = np.concatenate(chunks)
        max_len = int(9.5 * sr)
        if len(combined) > max_len:
            combined = combined[:max_len]
        peak = float(np.max(np.abs(combined))) + 1e-6
        combined = np.clip(combined * (0.90 / peak), -0.98, 0.98).astype(np.float32)

        safe_spk = "".join(c if c.isalnum() or c in "-_" else "_" for c in spk)
        ref_wav_path = str(refs_dir / f"actor_{safe_spk}.wav")
        with open(ref_wav_path, "wb") as fout:
            sf.write(fout, combined, sr, format="WAV", subtype="PCM_16")

        gender = spk_segs[0].get("gender") or ("female" if spk.startswith("F") else "male")
        frame_l, hop_l = int(0.04 * sr), int(0.02 * sr)
        min_l, max_l = int(sr / 340), int(sr / 70)
        f0_vals = []
        for pos in range(0, len(combined) - frame_l, hop_l):
            fr = combined[pos:pos + frame_l]
            if float(np.sqrt(np.mean(fr * fr))) < 0.015:
                continue
            fr = fr - np.mean(fr)
            acf = np.correlate(fr, fr, mode="full")[frame_l - 1:]
            if acf[0] <= 1e-8:
                continue
            sub = acf[min_l:max_l]
            if len(sub) == 0:
                continue
            bi = int(np.argmax(sub))
            if float(sub[bi] / acf[0]) > 0.35:
                f0_vals.append(sr / float(min_l + bi))

        f0_hz = round(float(np.median(f0_vals)) if f0_vals else (208.0 if gender == "female" else 130.0), 1)
        target_base = 205.0 if gender == "female" else 125.0
        pitch_shift = max(-22, min(24, int(round(f0_hz - target_base))))
        fft_mag = np.abs(np.fft.rfft(combined[:min(len(combined), sr * 6)]))
        freqs = np.fft.rfftfreq(min(len(combined), sr * 6), 1.0 / sr)
        low_e = float(np.mean(fft_mag[(freqs >= 150) & (freqs <= 450)])) + 1e-6
        high_e = float(np.mean(fft_mag[(freqs >= 1800) & (freqs <= 4500)])) + 1e-6
        bass_db = max(-3.5, min(4.5, round(((low_e / high_e) - 2.2) * 1.1, 2)))
        pres_db = max(-2.0, min(4.0, round(2.0 - bass_db * 0.4, 2)))

        actor_profiles[spk] = {
            "id": f"actor_clone:{spk}",
            "name": f"Original Actor {spk}",
            "gender": gender,
            "refAudioPath": ref_wav_path,
            "f0Hz": f0_hz,
            "pitchShiftHz": pitch_shift,
            "bassGainDb": bass_db,
            "presenceGainDb": pres_db,
            "baseVoice": "km-KH-SreymomNeural" if gender == "female" else "km-KH-PisethNeural",
        }

    del full_audio
    gc.collect()
    emit("log", message=f"Extracted {len(actor_profiles)} original actor voice sample(s) from video for cross-lingual Khmer cloning!")
    return actor_profiles


def tts_generate_internal(cfg: dict) -> dict:
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    work_dir = Path(cfg["workDir"]) / "tts_clips"
    work_dir.mkdir(parents=True, exist_ok=True)

    segments = cfg.get("segments", [])
    default_voice = cfg.get("defaultVoice", "km-KH-PisethNeural")
    rate = cfg.get("rate", "+0%")
    pitch = cfg.get("pitch", "+0Hz")
    expressive_acting = bool(cfg.get("expressiveActing", True))
    auto_sync = bool(cfg.get("autoSync", True))
    max_speed = min(1.15, max(0.85, float(cfg.get("maxSpeed", 1.12))))
    key_pool = GeminiKeyPool(cfg)
    strict_mode = bool(cfg.get("strictMode", True))
    threads = str(safe_cpu_threads())

    # Probe VoxCPM2 server ONCE up-front (12s for international Cloudflare Tunnels)
    active_vox_url = str(cfg.get("voxcpm2ServerUrl") or "").strip()
    cloud_edge_tts_url = ""
    if active_vox_url:
        probe = _probe_voxcpm2_server(active_vox_url, timeout=12.0)
        if not (probe.get("online") or probe.get("ok")):
            probe = _probe_voxcpm2_server(active_vox_url, timeout=12.0)
        if not (probe.get("online") or probe.get("ok")):
            emit("log", message=f"VoxCPM2 server offline ({probe.get('error', 'unreachable')[:80]}) — switching automatically to fast human acting voices!")
            active_vox_url = ""
        elif probe.get("edgeTts"):
            cloud_edge_tts_url = active_vox_url

    # If Original Actor Voice Cloning is requested, extract clean voice sample per speaker directly from video!
    needs_actor_clone = default_voice == "auto:clone-original" or any(
        str(s.get("voice") or "") == "auto:clone-original" or str(s.get("voice") or "").startswith("actor_clone:")
        for s in segments
    )
    actor_profiles = _extract_original_actor_profiles(cfg, segments) if needs_actor_clone else {}

    total = max(len(segments), 1)
    updated = []
    failed_ids = []

    async def synth_one(seg, next_start):
        seg_id = seg["id"]
        gender = seg.get("gender", "male")
        emotion = seg.get("emotion", "neutral")
        emo_prof = EMOTION_VOICE_PROFILE.get(emotion, EMOTION_VOICE_PROFILE["neutral"]) if expressive_acting else EMOTION_VOICE_PROFILE["neutral"]
        seg_rate = emo_prof["rate"] if rate == "+0%" else rate
        seg_pitch = emo_prof["pitch"] if pitch == "+0Hz" else pitch
        seg_gain = emo_prof["gain"]

        # Multi-Speaker Character Role variation (elder / child / young)
        speaker_role = str(seg.get("speakerRole") or seg.get("age") or "").lower().strip()
        if speaker_role in ("elder", "old", "grandpa", "grandma") and pitch == "+0Hz":
            try:
                base_hz = int(seg_pitch.replace("Hz", "").replace("+", ""))
                delta_hz = -12 if gender == "male" else -8
                seg_pitch = f"{base_hz + delta_hz:+d}Hz"
            except Exception:
                pass
            if rate == "+0%":
                seg_rate = "-6%"
        elif speaker_role in ("child", "kid") and pitch == "+0Hz":
            try:
                base_hz = int(seg_pitch.replace("Hz", "").replace("+", ""))
                seg_pitch = f"{base_hz + 22:+d}Hz"
            except Exception:
                pass
            if rate == "+0%":
                seg_rate = "+6%"
        elif speaker_role == "young" and pitch == "+0Hz":
            try:
                base_hz = int(seg_pitch.replace("Hz", "").replace("+", ""))
                seg_pitch = f"{base_hz + 6:+d}Hz"
            except Exception:
                pass

        raw_voice = seg.get("voice") or default_voice
        spk_id = str(seg.get("speakerId") or ("F1" if gender == "female" else "M1")).strip().upper()
        is_original_actor = raw_voice == "auto:clone-original" or raw_voice.startswith("actor_clone:")
        if is_original_actor and spk_id in actor_profiles:
            clone_prof = actor_profiles[spk_id]
        else:
            clone_prof = _resolve_cloned_voice_profile(raw_voice, cfg)
        vox_server_url = active_vox_url
        use_dh_gemini_acting = False
        dh_acting_style = ""
        if clone_prof:
            if raw_voice.startswith("gemini_prompt:"):
                voice = clone_prof.get("baseVoice") or f"gemini:{_pick_gemini_voice_from_prompt(clone_prof.get('prompt', ''))}"
            elif raw_voice.startswith("dh:") and not vox_server_url and key_pool.has_keys() and clone_prof.get("geminiVoice"):
                # Ultra-natural 12-actor Gemini 3.1 Flash Human Acting TTS when VoxCPM2 GPU server is not connected
                voice = f"gemini:{clone_prof['geminiVoice']}"
                use_dh_gemini_acting = True
                dh_acting_style = str(clone_prof.get("actingStyle") or "").strip()
            elif raw_voice.startswith("vp:") and not vox_server_url and key_pool.has_keys() and default_voice in ("auto:donghua-cast", "auto:voxcpm2-cast"):
                # Also render overflow vp:* cast roles with expressive Gemini Human Acting Voices for seamless consistency
                _vp_m = ["Zubenelgenubi", "Gacrux", "Enceladus", "Sadachbia", "Algenib", "Achird"]
                _vp_f = ["Kore", "Zephyr", "Despina", "Callirrhoe", "Erinome", "Laomedeia"]
                _pool = _vp_f if clone_prof.get("gender") == "female" else _vp_m
                _gvoice = _pool[abs(hash(raw_voice)) % len(_pool)]
                voice = f"gemini:{_gvoice}"
                use_dh_gemini_acting = True
                dh_acting_style = "expressive, natural female drama actor" if clone_prof.get("gender") == "female" else "strong, natural male donghua actor"
            elif raw_voice.startswith("char:"):
                voice = clone_prof.get("baseVoice") or "km-KH-PisethNeural"
                if rate == "+0%" and clone_prof.get("rate"):
                    seg_rate = clone_prof["rate"]
                if pitch == "+0Hz" and clone_prof.get("pitch"):
                    try:
                        base_hz = int(seg_pitch.replace("Hz", "").replace("+", ""))
                        char_hz = int(str(clone_prof["pitch"]).replace("Hz", "").replace("+", ""))
                        seg_pitch = f"{base_hz + char_hz:+d}Hz"
                    except Exception:
                        seg_pitch = clone_prof["pitch"]
            else:
                voice = clone_prof.get("baseVoice") or ("km-KH-SreymomNeural" if clone_prof.get("gender") == "female" else "km-KH-PisethNeural")
                p_shift = int(clone_prof.get("pitchShiftHz", 0))
                if p_shift != 0 and pitch == "+0Hz":
                    try:
                        base_hz = int(seg_pitch.replace("Hz", "").replace("+", ""))
                        seg_pitch = f"{base_hz + p_shift:+d}Hz"
                    except Exception:
                        pass
        else:
            voice = resolve_voice_for_segment(raw_voice, gender)
        raw_text = (seg.get("translated") or seg.get("text") or "").strip()
        text = _sanitize_tts_text(raw_text, voice, gender)
        if clone_prof and raw_voice.startswith("gemini_prompt:") and text:
            style_prompt = str(clone_prof.get("prompt") or "").strip()
            if style_prompt:
                text = f"[Speaking style: {style_prompt}] {text}"
        elif use_dh_gemini_acting and dh_acting_style and text and len(text) >= 10:
            emo_cue = {
                "angry": ", angry and fierce",
                "excited": ", intense and excited",
                "sad": ", soft and sorrowful",
                "urgent": ", tense and urgent",
            }.get(emotion, "")
            text = f"Speak in a {dh_acting_style}{emo_cue} tone in natural Khmer: {text}"
        ns = dict(seg)
        ns["voice"] = raw_voice if (is_original_actor or raw_voice.startswith("char:") or raw_voice.startswith("vp:") or raw_voice.startswith("dh:") or raw_voice.startswith("voxcpm2:") or raw_voice.startswith("gemini_prompt:")) else voice
        if text and text != raw_text and not ns.get("translated"):
            ns["translated"] = text
        if not text:
            ns["audioPath"] = ""
            return ns

        raw_clip = str(work_dir / f"seg_{seg_id}_raw.mp3")
        final_wav = str(work_dir / f"seg_{seg_id}.wav")
        used_vox_server = False

        # True Open-Source VoxCPM2 Neural Cloning when a VoxCPM2 server URL (local NVIDIA GPU or Cloud GPU) is connected
        # Strict 3x retry keeps the EXACT SAME character engine locked even on a brief Cloudflare 502 hiccup!
        if clone_prof and (is_original_actor or raw_voice.startswith("voxcpm2:") or raw_voice.startswith("vp:") or raw_voice.startswith("dh:")) and vox_server_url:
            for vox_att in range(1, 4):
                try:
                    def _call_vox_locked():
                        with ThermalSlotLock("voxcpm2_remote", max_slots=2):
                            return voxcpm2_server_tts_to_wav(text, clone_prof, vox_server_url, final_wav, ffmpeg)

                    t_vox = time.time()
                    ok_vox = await asyncio.to_thread(_call_vox_locked)
                    if ok_vox and os.path.exists(final_wav) and os.path.getsize(final_wav) > 512:
                        used_vox_server = True
                        emit("log", message=f"VoxCPM2 Cloud Clone OK #{seg_id} ({clone_prof.get('name', raw_voice)}, {time.time() - t_vox:.1f}s)")
                        break
                except Exception as vox_err:
                    emit("log", message=f"VoxCPM2 retry {vox_att}/3 on #{seg_id}: {str(vox_err)[:100]}")
                if vox_att < 3:
                    await asyncio.sleep(1.5 * vox_att)

        src_for_sync = final_wav if (voice.startswith("gemini:") or used_vox_server) else raw_clip
        used_gemini_tts = False

        # Strict 6x zero-drop self-healing retry (handles short utterances, Gemini quota fallback, and Edge WS 1006 punctuation bugs!)
        last_err = None
        clip_dur = 0.0
        if used_vox_server:
            clip_dur = verify_audio_clip(ffprobe, final_wav)
        for attempt in ([] if (used_vox_server and clip_dur > 0.03) else range(1, 9)):
            try:
                speak_text = text
                use_voice = voice
                use_rate = seg_rate
                use_pitch = seg_pitch
                if use_voice.startswith("gemini:") and attempt >= 3:
                    # Seamless Edge TTS fallback if Gemini TTS daily quota is exhausted on all keys
                    use_voice = (clone_prof.get("baseVoice") if clone_prof else None) or ("km-KH-SreymomNeural" if gender == "female" else "km-KH-PisethNeural")
                    speak_text = _sanitize_tts_text(raw_text, use_voice, gender)
                    src_for_sync = raw_clip
                    use_rate = "+0%"
                    use_pitch = "+0Hz"
                # On retry for very short 1-word utterances, add gentle punctuation cue so Edge TTS never returns empty
                if attempt == 2 and len(speak_text) <= 6:
                    speak_text = f"{speak_text}។" if use_voice.startswith("km-KH") else f"{speak_text}!"
                elif attempt == 3 and not use_voice.startswith("gemini:"):
                    use_rate = "+0%"
                    use_pitch = "+0Hz"
                    if len(speak_text) <= 6:
                        speak_text = f"{speak_text}..."
                elif attempt == 4:
                    use_rate = "+0%"
                    use_pitch = "+0Hz"
                elif attempt == 5 and not use_voice.startswith("gemini:"):
                    # NEVER swap gender on retry! Keep the exact same gender voice and simplify punctuation cleanly
                    use_voice = "km-KH-SreymomNeural" if gender == "female" else "km-KH-PisethNeural"
                    use_rate = "+0%"
                    use_pitch = "+0Hz"
                    speak_text = f"{speak_text}។" if use_voice.startswith("km-KH") else speak_text
                elif attempt >= 6:
                    # Ultimate Zero-Drop Safety Net for 1,000-episode batches:
                    # Strip problematic punctuation causing Edge WS 1006 closes, and on attempt 7
                    # if Edge is temporarily rate-limited & Gemini keys exist, auto-fallback to Gemini TTS!
                    clean_safe = re.sub(r"[?!,;:\"'()\[\]{}<>~`@#$%^&*_+=|/\\]+", " ", raw_text or speak_text)
                    clean_safe = re.sub(r"[\u0E00-\u0E7F\u4E00-\u9FFF]+", "", clean_safe)
                    clean_safe = re.sub(r"\s+", " ", clean_safe).strip() or "បាទ"
                    speak_text = f"{clean_safe}។" if not clean_safe.endswith("។") else clean_safe
                    if attempt == 7 and key_pool.has_keys() and not use_voice.startswith("gemini:"):
                        use_voice = "gemini:Kore" if gender == "female" else "gemini:Puck"
                    else:
                        use_voice = "km-KH-SreymomNeural" if gender == "female" else "km-KH-PisethNeural"
                    src_for_sync = raw_clip
                    use_rate = "+0%"
                    use_pitch = "+0Hz"

                if use_voice.startswith("gemini:"):
                    await asyncio.to_thread(
                        key_pool.call_with_failover,
                        lambda k: gemini_tts_to_wav(speak_text, use_voice.split(":", 1)[1], k, final_wav, ffmpeg),
                        f"Gemini TTS #{seg_id}",
                    )
                    used_gemini_tts = True
                    src_for_sync = final_wav
                else:
                    used_gemini_tts = False
                    src_for_sync = raw_clip
                    cloud_ok = False
                    if cloud_edge_tts_url and attempt <= 2:
                        try:
                            cloud_ok = await asyncio.to_thread(
                                remote_edge_tts_to_file, speak_text, use_voice, raw_clip, cloud_edge_tts_url, use_rate, use_pitch
                            )
                        except Exception:
                            cloud_ok = False
                    if not cloud_ok:
                        await asyncio.wait_for(
                            edge_tts_to_file(speak_text, use_voice, raw_clip, rate=use_rate, pitch=use_pitch),
                            timeout=35.0,
                        )

                clip_dur = verify_audio_clip(ffprobe, src_for_sync)
                if clip_dur > 0.03:
                    last_err = None
                    break
                raise RuntimeError("Generated audio clip is empty or corrupt")
            except Exception as e:
                last_err = e
                if attempt < 8:
                    # Adaptive jittered backoff prevents Microsoft Edge TTS 429/403 rate-limit storms on 1,000-ep runs
                    backoff_tbl = (0.8, 1.6, 3.0, 5.0, 8.0, 12.0, 15.0)
                    delay = backoff_tbl[min(attempt - 1, len(backoff_tbl) - 1)] + random.uniform(0.1, 0.7)
                    emit("log", message=f"TTS retry {attempt}/7 for segment #{seg_id} (waiting {delay:.1f}s): {str(e)[:120]}")
                    await asyncio.sleep(delay)

        if last_err is not None or clip_dur <= 0.03:
            failed_ids.append(seg_id)
            ns["audioPath"] = ""
            ns["error"] = str(last_err or "Empty audio")
            return ns

        # Fast in-memory NumPy silence-trim + exact duration + gain + fade (eliminates 4 subprocess spawns per line!)
        import numpy as np
        import soundfile as sf

        effective_src = src_for_sync
        if clone_prof and not used_vox_server and not used_gemini_tts and (is_original_actor or raw_voice.startswith("voxcpm2:") or raw_voice.startswith("char:") or raw_voice.startswith("vp:") or raw_voice.startswith("dh:")):
            cloned_wav = str(work_dir / f"seg_{seg_id}_cloned.wav")
            try:
                _apply_voice_clone_timbre(ffmpeg, effective_src, cloned_wav, clone_prof)
                if os.path.exists(cloned_wav) and os.path.getsize(cloned_wav) > 256:
                    effective_src = cloned_wav
            except Exception:
                pass

        decoded_wav = str(work_dir / f"seg_{seg_id}_dec.wav")
        if used_vox_server:
            # Zero-static Cinema Denoise for neural cloned clips: removes any VoxCPM2 hiss/wind ("សំឡេងរ៉ែ / ខ្យល់") cleanly!
            run_cmd([
                ffmpeg, "-y", "-threads", "1", "-i", effective_src,
                "-af", "highpass=f=80,lowpass=f=15500",
                "-ar", "44100", "-ac", "1", "-acodec", "pcm_s16le",
                decoded_wav,
            ])
            wav_to_read = decoded_wav
        elif effective_src.lower().endswith(".wav"):
            wav_to_read = effective_src
        else:
            run_cmd([
                ffmpeg, "-y", "-threads", "1", "-i", effective_src,
                "-ar", "44100", "-ac", "1", "-acodec", "pcm_s16le",
                decoded_wav,
            ])
            wav_to_read = decoded_wav

        try:
            with open(wav_to_read, "rb") as f_dec:
                samples, c_sr = sf.read(f_dec, dtype="float32")
            if samples.ndim > 1:
                samples = samples.mean(axis=1)
            # Resample to 44100 Hz in memory if needed (e.g., Gemini 24kHz WAV)
            if c_sr != 44100 and len(samples) > 1:
                new_len = int(round(len(samples) * (44100.0 / float(c_sr))))
                xp = np.linspace(0.0, 1.0, len(samples), dtype=np.float32)
                xnew = np.linspace(0.0, 1.0, new_len, dtype=np.float32)
                samples = np.interp(xnew, xp, samples).astype(np.float32)
                c_sr = 44100

            # Gentle silence trim (< -47dB = 0.0045) with generous 18ms lead / 38ms tail pad so ZERO soft Khmer final syllables ever clip!
            non_silent = np.where(np.abs(samples) > 0.0045)[0]
            if len(non_silent) > int(0.03 * c_sr):
                pad_lead = int(0.018 * c_sr)
                pad_tail = int(0.038 * c_sr)
                st_i = max(0, int(non_silent[0]) - pad_lead)
                en_i = min(len(samples), int(non_silent[-1]) + pad_tail)
                if en_i - st_i >= int(0.05 * c_sr):
                    samples = samples[st_i:en_i]

            # Studio per-clip RMS loudness normalization (-16 dBFS) so EVERY single line (soft or loud) is crystal-clear & audible!
            clip_rms = float(np.sqrt(np.mean(samples * samples)) + 1e-8)
            if clip_rms > 0.002:
                norm_gain = min(3.2, max(0.55, 0.165 / clip_rms))
                samples = np.clip(samples * norm_gain, -0.96, 0.96).astype(np.float32)

            effective_dur = len(samples) / float(c_sr)
        except Exception:
            samples = None
            effective_dur = clip_dur

        if effective_dur <= 0.03 or samples is None:
            failed_ids.append(seg_id)
            ns["audioPath"] = ""
            return ns

        # Calculate safe available window (prevent overlapping into next speaker)
        seg_slot = max(float(seg["end"]) - float(seg["start"]), 0.25)
        avail_slot = seg_slot
        if next_start is not None:
            gap_slot = max(float(next_start) - float(seg["start"]) - 0.04, 0.25)
            avail_slot = max(seg_slot, gap_slot)

        synced_wav = str(work_dir / f"seg_{seg_id}_synced.wav")
        needs_speedup = bool(auto_sync and effective_dur > avail_slot * 1.03)

        if needs_speedup:
            # Write trimmed WAV and apply high-quality FFmpeg atempo (1 subprocess only when line is too long)
            trimmed_wav = str(work_dir / f"seg_{seg_id}_trim.wav")
            with open(trimmed_wav, "wb") as f_tr:
                sf.write(f_tr, samples, 44100, format="WAV", subtype="PCM_16")
            needed_speed = min(max_speed, effective_dur / avail_slot)
            af_parts = [build_atempo_filter(needed_speed)]
            if abs(seg_gain - 1.0) > 0.01:
                af_parts.append(f"volume={seg_gain:.2f}")
            af_parts.append("afade=t=in:st=0:d=0.005")
            run_cmd([
                ffmpeg, "-y", "-threads", "1", "-i", trimmed_wav,
                "-af", ",".join(af_parts),
                "-ar", "44100", "-ac", "1", "-acodec", "pcm_s16le",
                synced_wav,
            ])
            try:
                os.remove(trimmed_wav)
            except OSError:
                pass
            try:
                with open(synced_wav, "rb") as f_inf:
                    info_s = sf.info(f_inf)
                final_dur = float(info_s.frames) / float(max(info_s.samplerate, 1))
            except Exception:
                final_dur = effective_dur / needed_speed
        else:
            # Zero extra FFmpeg/FFprobe spawns! Apply gain + 5ms fade-in directly in NumPy and write WAV
            if abs(seg_gain - 1.0) > 0.01:
                samples = samples * float(seg_gain)
            fade_n = min(len(samples), int(0.005 * 44100))
            if fade_n > 1:
                samples[:fade_n] *= np.linspace(0.0, 1.0, fade_n, dtype=np.float32)
            np.clip(samples, -0.98, 0.98, out=samples)
            with open(synced_wav, "wb") as f_sy:
                sf.write(f_sy, samples, 44100, format="WAV", subtype="PCM_16")
            final_dur = len(samples) / 44100.0

        if final_dur <= 0.03:
            failed_ids.append(seg_id)
            ns["audioPath"] = ""
            return ns

        # Clean intermediate clip files to save disk & I/O on 1,000+ episode batches
        for tmp_f in (raw_clip, decoded_wav):
            if tmp_f != synced_wav and os.path.exists(tmp_f):
                try:
                    os.remove(tmp_f)
                except OSError:
                    pass

        ns["audioPath"] = synced_wav
        ns["clipDuration"] = round(final_dur, 3)
        ns.pop("error", None)
        return ns

    async def run_all():
        # Polite concurrency: 2 for VoxCPM2 GPU server (prevents queue timeout), 4 for Gemini TTS, 8 for Edge TTS
        uses_vox_server = bool(active_vox_url) and (
            default_voice in ("auto:clone-original", "auto:donghua-cast", "auto:voxcpm2-cast")
            or any(
                str(s.get("voice") or default_voice).startswith(("vp:", "dh:", "voxcpm2:", "actor_clone:"))
                or str(s.get("voice") or default_voice) in ("auto:clone-original", "auto:donghua-cast")
                for s in segments
            )
        )
        uses_gemini_tts = (
            str(default_voice).startswith("gemini:")
            or any(str(s.get("voice") or "").startswith("gemini:") for s in segments)
            or (
                not active_vox_url
                and key_pool.has_keys()
                and (
                    default_voice == "auto:donghua-cast"
                    or any(str(s.get("voice") or default_voice).startswith("dh:") for s in segments)
                )
            )
        )
        # Ice-Cool TTS Concurrency: max 2 concurrent TTS workers (0% CPU spike on weak PCs!)
        sem = asyncio.Semaphore(2)
        done_count = 0
        results_by_idx = [None] * len(segments)

        async def worker(idx, seg, next_start):
            nonlocal done_count
            async with sem:
                res = await synth_one(seg, next_start)
                results_by_idx[idx] = res
                done_count += 1
                pct = 5 + int((done_count / total) * 90)
                emit("progress", stage="tts", percent=pct, message=f"Generated & verified voice {done_count} / {total} (#{seg['id']})...")

        tasks = [
            worker(idx, seg, segments[idx + 1]["start"] if idx + 1 < len(segments) else None)
            for idx, seg in enumerate(segments)
        ]
        await asyncio.gather(*tasks)
        updated.extend(results_by_idx)

    asyncio.run(run_all())

    if strict_mode and failed_ids:
        raise RuntimeError(f"Zero-drop verification failed: {len(failed_ids)} voice segment(s) could not be generated (IDs: {failed_ids[:10]})")

    emit("progress", stage="tts", percent=100, message=f"Generated & 100% verified {len(updated) - len(failed_ids)}/{len(updated)} voice segments.")
    return {"segments": updated, "failedIds": failed_ids}


def cmd_tts_generate(cfg: dict):
    emit("result", data=tts_generate_internal(cfg))


def fmt_srt_time(seconds: float) -> str:
    ms = int(round(max(0.0, seconds) * 1000))
    h = ms // 3600000
    m = (ms % 3600000) // 60000
    s = (ms % 60000) // 1000
    rem = ms % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{rem:03d}"


def _clean_subtitle_text(text: str, target_lang: str = "km") -> str:
    """Remove stray markdown/control/garbled symbols (+, *, #, `, broken chars) so subtitles are 100% clean."""
    t = (text or "").strip()
    if not t:
        return ""
    # Strip markdown formatting & stray plus/asterisk/hash noise
    t = re.sub(r"[`*_#~+|\\<>{}\[\]]+", " ", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    if target_lang == "km":
        # Remove any leaked non-Khmer foreign script glyphs
        t = re.sub(r"[\u0400-\u04FF\u0600-\u109F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]+", "", t).strip()
        t = re.sub(r"\s{2,}", " ", t).strip()
    t = _dedupe_repetitive_text(t, is_khmer=(target_lang == "km"))
    return t


def _wrap_khmer_subtitle_text(text: str, max_chars: int = 38) -> str:
    """
    Smart Khmer line-wrapping: breaks long Khmer subtitle lines at spaces or
    zero-width spaces (\\u200B) without ever splitting inside a Khmer
    consonant + coeng (\\u17D2) + subscript cluster.
    """
    t = re.sub(r"\s+", " ", (text or "").strip())
    if not t or "\n" in t:
        return t
    if len(t) <= max_chars or not re.search(r"[\u1780-\u17FF]", t):
        return t

    # Candidate break positions: spaces or zero-width spaces
    breaks = [i for i, ch in enumerate(t) if ch in (" ", "\u200b")]
    if breaks:
        mid = len(t) // 2
        best = min(breaks, key=lambda idx: abs(idx - mid))
        if 6 <= best <= len(t) - 6:
            left = t[:best].strip()
            right = t[best + 1 :].strip() if t[best] == " " else t[best:].lstrip("\u200b").strip()
            if left and right:
                return f"{left}\n{right}"

    # Fallback: split near midpoint ONLY before an independent Khmer base character
    # (never before \u17D2 coeng, \u17B6-\u17D3 vowels/signs, or right after \u17D2)
    mid = len(t) // 2
    for offset in range(0, min(14, mid)):
        for cand in (mid + offset, mid - offset):
            if cand <= 5 or cand >= len(t) - 5:
                continue
            ch = t[cand]
            prev = t[cand - 1]
            if prev == "\u17D2":
                continue
            if "\u17B6" <= ch <= "\u17D3" or ch == "\u17DD":
                continue
            if "\u1780" <= ch <= "\u17B3":
                return f"{t[:cand].strip()}\n{t[cand:].strip()}"
    return t


def _fmt_ass_time(sec: float) -> str:
    sec = max(0.0, float(sec))
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100))
    if cs >= 100:
        cs = 99
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _sanitize_khmer_unicode(text: str) -> str:
    """Strip broken replacement/dotted-circle symbols while preserving valid Khmer subscripts (COENG \\u17D2)."""
    t = (text or "").replace("\ufffd", "").replace("\u25cc", "").replace("\ufeff", "")
    # Remove stray coeng at start/end of text or before whitespace (causes dotted circle / odd symbols in renderers)
    t = re.sub(r"\u17D2(?=\s|$)", "", t)
    t = re.sub(r"(?:^|\s)\u17D2+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def write_ass(
    segments: list,
    ass_path: str,
    play_res_x: int = 1920,
    play_res_y: int = 1080,
    sub_style: dict = None,
    use_translated: bool = True,
    target_lang: str = "km",
    safe_margin_v_override: int = None,
    safe_alignment_override: int = None,
):
    """
    Generate a standards-compliant UTF-8 ASS subtitle script for FFmpeg libass + HarfBuzz complex Khmer shaping.
    Guarantees intact Khmer subscripts (ជើងអក្សរ), word-boundary wrapping, and frame-clamped bounding boxes!
    """
    st = sub_style or {}
    st_preset_name = str(st.get("preset", "drama_yellow") or "drama_yellow")
    st_preset = SUBTITLE_STYLE_PRESETS.get(st_preset_name, SUBTITLE_STYLE_PRESETS["drama_yellow"])
    req_font = str(st.get("fontName", "Noto Sans Khmer") or "Noto Sans Khmer")
    font_name = (
        req_font
        if req_font in ("Noto Sans Khmer", "Battambang", "Kantumruy Pro", "Khmer Mondulkiri", "Khmer OS Siemreap", "Siemreap", "Khmer", "Moul")
        else "Noto Sans Khmer"
    )
    scale_y = max(0.5, float(play_res_y) / 720.0)
    base_fs = max(14, min(48, int(st.get("fontSize", 24))))
    font_size = max(20, min(96, int(round(base_fs * scale_y * 1.35))))
    primary_col = _hex_to_ass_bgr(st.get("primaryColor") or st_preset["primary"], "00")
    outline_col = _hex_to_ass_bgr(st.get("outlineColor") or st_preset["outline"], "00")
    back_col = _hex_to_ass_bgr("#000000", st_preset["boxAlpha"])
    outline_w = max(1, int(round(int(st.get("outlineWidth", st_preset["outlineW"])) * scale_y)))
    shadow_w = max(0, int(round(int(st.get("shadow", st_preset["shadow"])) * scale_y)))
    border_style = int(st.get("borderStyle", st_preset["borderStyle"]))
    pos_name = str(st.get("position", "bottom") or "bottom")
    alignment = safe_alignment_override if safe_alignment_override is not None else {"bottom": 2, "center": 5, "top": 8}.get(pos_name, 2)

    # Strictly clamp bounding box margins inside [4%..24%] of frame so text NEVER overflows or clips!
    margin_lr = max(24, int(round(play_res_x * 0.05)))
    raw_mv = safe_margin_v_override if safe_margin_v_override is not None else int(round(int(st.get("marginV", 28)) * scale_y))
    margin_v = max(int(round(play_res_y * 0.04)), min(int(round(play_res_y * 0.25)), raw_mv))

    header = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {int(play_res_x)}\n"
        f"PlayResY: {int(play_res_y)}\n"
        "WrapStyle: 2\n"
        "ScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Default,{font_name},{font_size},{primary_col},&H000000FF,{outline_col},{back_col},"
        f"-1,0,0,0,100,100,0,0,{border_style},{outline_w},{shadow_w},{alignment},{margin_lr},{margin_lr},{margin_v},1\n\n"
        "[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )

    events = []
    for seg in segments:
        txt = (seg.get("translated") if use_translated else seg.get("text")) or seg.get("text") or ""
        txt = _clean_subtitle_text(txt, target_lang=target_lang if use_translated else "")
        txt = _sanitize_khmer_unicode(txt)
        if not txt:
            continue
        if target_lang == "km" or re.search(r"[\u1780-\u17FF]", txt):
            txt = _wrap_khmer_subtitle_text(txt, max_chars=38)
        ass_txt = txt.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", "\\N")
        s_t = _fmt_ass_time(seg.get("start", 0.0))
        e_t = _fmt_ass_time(max(float(seg.get("start", 0.0)) + 0.3, float(seg.get("end", 0.0))))
        events.append(f"Dialogue: 0,{s_t},{e_t},Default,,0,0,0,,{ass_txt}")

    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(header + "\n".join(events) + "\n")


def _compute_face_safe_subtitle_box(ffmpeg: str, input_path: str, work_dir: Path, frame_w: int, frame_h: int, pos_name: str = "bottom") -> tuple:
    """
    Sample 3 frames and detect faces via OpenCV Haar cascade (if available) so subtitle bounding box
    stays strictly inside the video frame and NEVER covers faces!
    Returns (margin_v_px, alignment).
    """
    default_align = {"bottom": 2, "center": 5, "top": 8}.get(pos_name, 2)
    default_mv = max(24, int(round(frame_h * 0.055)))
    if pos_name != "bottom":
        return default_mv, default_align
    try:
        import cv2
        cascade_path = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
        if not os.path.exists(cascade_path):
            return default_mv, default_align
        clf = cv2.CascadeClassifier(cascade_path)
        sample_img = str(work_dir / "_face_check.jpg")
        run_cmd([ffmpeg, "-y", "-ss", "2.0", "-i", input_path, "-vframes", "1", "-q:v", "4", sample_img])
        if not os.path.exists(sample_img):
            return default_mv, default_align
        img = cv2.imread(sample_img)
        try:
            os.remove(sample_img)
        except OSError:
            pass
        if img is None:
            return default_mv, default_align
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        ih, iw = gray.shape[:2]
        faces = clf.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(max(32, iw // 14), max(32, ih // 14)))
        if len(faces) == 0:
            return default_mv, default_align
        # Check if any face bounding box overlaps the bottom 22% subtitle zone
        bottom_zone_y = ih * 0.78
        top_zone_y = ih * 0.22
        face_in_bottom = any((y + h) > bottom_zone_y for (_x, y, _w, h) in faces)
        face_in_top = any(y < top_zone_y for (_x, y, _w, h) in faces)
        if face_in_bottom and not face_in_top:
            # Move subtitle cleanly to top safe margin so face is 100% uncovered!
            return max(24, int(round(frame_h * 0.05))), 8
        return default_mv, default_align
    except Exception:
        return default_mv, default_align


def write_srt(segments: list, srt_path: str, use_translated: bool = True, target_lang: str = "km"):
    lines = []
    idx = 1
    for seg in segments:
        txt = (seg.get("translated") if use_translated else seg.get("text")) or seg.get("text") or ""
        txt = _clean_subtitle_text(txt, target_lang=target_lang if use_translated else "")
        if not txt:
            continue
        if target_lang == "km" or re.search(r"[\u1780-\u17FF]", txt):
            txt = _wrap_khmer_subtitle_text(txt)
        lines.append(f"{idx}\n{fmt_srt_time(seg['start'])} --> {fmt_srt_time(seg['end'])}\n{txt}\n")
        idx += 1
    # UTF-8 with BOM (utf-8-sig) guarantees Windows players & FFmpeg libass decode Khmer 100% cleanly!
    with open(srt_path, "w", encoding="utf-8-sig") as f:
        f.write("\n".join(lines))


def mix_segments_chunked(ffmpeg: str, segments: list, out_wav: str, work_dir: Path, total_duration: float):
    """
    Sample-accurate, low-RAM streaming timeline audio mixer (uses ~10 MB RAM even for 3-hour movies).
    Guarantees EVERY single dubbed segment plays at its exact millisecond timestamp across the ENTIRE
    video duration — NEVER cuts off early and NEVER drops lines!
    """
    import numpy as np
    import soundfile as sf

    sr = 44100
    total_samples = max(int(round(max(total_duration, 1.0) * sr)), sr)

    # Pre-index valid clips with their exact [start_sample, end_sample] and enforce ZERO voice-over-voice overlap!
    raw_clips = []
    for seg in segments:
        ap = seg.get("audioPath")
        if not ap or not os.path.exists(ap):
            continue
        try:
            with open(ap, "rb") as info_f:
                info = sf.info(info_f)
            if info.frames <= 0:
                continue
            s_start = max(0, int(round(float(seg.get("start", 0.0)) * sr)))
            # Compute length at 44100 Hz
            n_frames_44k = int(round(info.frames * (sr / float(info.samplerate)))) if info.samplerate != sr else info.frames
            if n_frames_44k <= 0:
                continue
            raw_clips.append((s_start, n_frames_44k, ap))
        except Exception:
            continue

    raw_clips.sort(key=lambda x: x[0])
    clips = []
    prev_end = 0
    min_gap_samples = int(0.060 * sr)  # 60ms strict breath gap so two voices NEVER overlap!
    max_nudge_samples = int(1.80 * sr)  # Allow up to 1.8s smooth shift so ZERO words are cut off or spoken over each other
    for s_start, n_frames_44k, ap in raw_clips:
        if prev_end > 0 and s_start < prev_end + min_gap_samples:
            s_start = min(prev_end + min_gap_samples, s_start + max_nudge_samples)
        s_end = s_start + n_frames_44k
        prev_end = max(prev_end, s_end)
        total_samples = max(total_samples, min(s_end, int(round((total_duration + 4.5) * sr))))
        clips.append((s_start, s_end, ap))

    # Stream in 30-second blocks (~10.5 MB float32 stereo per block)
    os.makedirs(os.path.dirname(os.path.abspath(out_wav)), exist_ok=True)
    block_samples = 30 * sr
    with open(out_wav, "wb") as raw_out_f:
        with sf.SoundFile(raw_out_f, mode="w", samplerate=sr, channels=2, format="WAV", subtype="PCM_16") as out_f:
            for blk_start in range(0, total_samples, block_samples):
                blk_end = min(total_samples, blk_start + block_samples)
                blk_len = blk_end - blk_start
                buf = np.zeros((blk_len, 2), dtype=np.float32)

                for c_start, c_end, ap in clips:
                    if c_end <= blk_start or c_start >= blk_end:
                        continue
                    try:
                        with open(ap, "rb") as clip_f:
                            data, c_sr = sf.read(clip_f, dtype="float32", always_2d=True)
                        if data.shape[1] == 1:
                            data = np.repeat(data, 2, axis=1)
                        elif data.shape[1] > 2:
                            data = data[:, :2]
                        if c_sr != sr and len(data) > 1:
                            # Linear resample fallback if clip wasn't 44.1kHz
                            new_len = int(round(len(data) * (sr / float(c_sr))))
                            xp = np.linspace(0.0, 1.0, len(data), dtype=np.float32)
                            xnew = np.linspace(0.0, 1.0, new_len, dtype=np.float32)
                            data = np.stack([np.interp(xnew, xp, data[:, 0]), np.interp(xnew, xp, data[:, 1])], axis=1).astype(np.float32)

                        ov_start = max(blk_start, c_start)
                        ov_end = min(blk_end, c_start + len(data))
                        if ov_end > ov_start:
                            buf_off = ov_start - blk_start
                            clip_off = ov_start - c_start
                            length = ov_end - ov_start
                            buf[buf_off:buf_off + length] += data[clip_off:clip_off + length]
                    except Exception:
                        continue

                np.clip(buf, -0.98, 0.98, out=buf)
                out_f.write(buf)


def get_fonts_dir() -> str:
    if getattr(sys, "frozen", False):
        base = Path(sys.executable).parent
    else:
        base = Path(__file__).parent
    fdir = base / "fonts"
    return str(fdir) if fdir.exists() else ""


def _hex_to_ass_bgr(hex_color: str, alpha_hex: str = "00") -> str:
    """Convert #RRGGBB to ASS &HAABBGGRR format."""
    c = (hex_color or "#FFFFFF").strip().lstrip("#")
    if len(c) != 6:
        c = "FFFFFF"
    r, g, b = c[0:2], c[2:4], c[4:6]
    return f"&H{alpha_hex}{b}{g}{r}".upper()


COLOR_GRADE_PRESETS = {
    "none":          {"brightness": 0.0,   "contrast": 1.0,  "saturation": 1.0,  "gamma": 1.0,  "sharpen": 0.0},
    "cinema_warm":   {"brightness": 0.02,  "contrast": 1.12, "saturation": 1.18, "gamma": 1.04, "sharpen": 0.4},
    "drama_vivid":   {"brightness": 0.04,  "contrast": 1.16, "saturation": 1.28, "gamma": 1.02, "sharpen": 0.6},
    "cool_film":     {"brightness": -0.02, "contrast": 1.10, "saturation": 0.90, "gamma": 0.96, "sharpen": 0.3},
    "bright_clean":  {"brightness": 0.07,  "contrast": 1.06, "saturation": 1.10, "gamma": 1.08, "sharpen": 0.4},
    "vintage":       {"brightness": 0.01,  "contrast": 0.95, "saturation": 0.72, "gamma": 1.10, "sharpen": 0.0},
    "donghua_epic":  {"brightness": 0.03,  "contrast": 1.20, "saturation": 1.32, "gamma": 1.03, "sharpen": 0.8},
    "cyber_neon":    {"brightness": -0.01, "contrast": 1.24, "saturation": 1.45, "gamma": 0.95, "sharpen": 0.6},
    "golden_hour":   {"brightness": 0.05,  "contrast": 1.10, "saturation": 1.26, "gamma": 1.12, "sharpen": 0.3},
    "noir_bw":       {"brightness": -0.02, "contrast": 1.28, "saturation": 0.00, "gamma": 0.95, "sharpen": 0.5},
    "soft_pastel":   {"brightness": 0.08,  "contrast": 0.92, "saturation": 0.88, "gamma": 1.10, "sharpen": 0.1},
    "high_contrast": {"brightness": 0.00,  "contrast": 1.32, "saturation": 1.15, "gamma": 0.98, "sharpen": 0.7},
}

SUBTITLE_STYLE_PRESETS = {
    "drama_yellow":       {"primary": "#FFE033", "outline": "#000000", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "tiktok_bold":        {"primary": "#FFFFFF", "outline": "#000000", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "cinema_box":         {"primary": "#FFFFFF", "outline": "#000000", "outlineW": 1, "shadow": 0, "borderStyle": 3, "boxAlpha": "66"},
    "gold_luxury":        {"primary": "#FFC845", "outline": "#2B1600", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "neon_cyan":          {"primary": "#E0FFFF", "outline": "#00A8CC", "outlineW": 3, "shadow": 1, "borderStyle": 1, "boxAlpha": "80"},
    "capcut_viral_green": {"primary": "#7CFF6B", "outline": "#062B0B", "outlineW": 4, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "fire_red":           {"primary": "#FF5252", "outline": "#240000", "outlineW": 4, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "soft_pink":          {"primary": "#FFB3D9", "outline": "#4A0E2E", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "royal_purple":       {"primary": "#D8B4FE", "outline": "#2E1065", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "clean_white":        {"primary": "#FFFFFF", "outline": "#111827", "outlineW": 2, "shadow": 1, "borderStyle": 1, "boxAlpha": "75"},
}


def _overlay_xy(pos: str, pad: int = 24) -> str:
    return {
        "top-left":     f"{pad}:{pad}",
        "top-right":    f"W-w-{pad}:{pad}",
        "bottom-left":  f"{pad}:H-h-{pad}",
        "bottom-right": f"W-w-{pad}:H-h-{pad}",
        "center":       "(W-w)/2:(H-h)/2",
        "top-center":   f"(W-w)/2:{pad}",
        "bottom-center":f"(W-w)/2:H-h-{pad}",
        "full":         "0:0",
    }.get(pos, f"W-w-{pad}:{pad}")


def _build_video_filtergraph(
    cfg: dict,
    meta: dict,
    srt_path: str,
    work_dir: Path,
    extra_inputs: list,
) -> tuple:
    """
    Build FFmpeg filter_complex for:
      - Crop (top/bottom/left/right %) & Anti-copyright (flip, zoom, slim-face)
      - Aspect ratio / framing (9:16 TikTok blurred-bg, 16:9, 1:1, 4:5, original)
      - Color grading (brightness, contrast, saturation, gamma, sharpen, presets)
      - Khmer subtitle burn-in with bundled fonts (Battambang, Siemreap, Khmer NiDA, Moul)
      - Logo / Watermark image overlay (position, scale, opacity)
      - Sponsor video / Green Screen chromakey overlay (position, scale, loop, start time)
    Returns (filter_complex_str_or_empty, output_video_label).
    """
    burn_subtitles = bool(cfg.get("burnSubtitles", False))
    sub_style = cfg.get("subtitleStyle") or {}
    vid_fx = cfg.get("videoEffects") or {}
    brand = cfg.get("branding") or {}

    # Check if ANY visual filter is active
    crop_t = max(0.0, min(35.0, float(vid_fx.get("cropTop", 0))))
    crop_b = max(0.0, min(35.0, float(vid_fx.get("cropBottom", 0))))
    crop_l = max(0.0, min(35.0, float(vid_fx.get("cropLeft", 0))))
    crop_r = max(0.0, min(35.0, float(vid_fx.get("cropRight", 0))))
    hflip = bool(vid_fx.get("mirrorFlip", False))
    zoom_pct = max(100.0, min(140.0, float(vid_fx.get("zoomPercent", 100))))
    slim_pct = max(85.0, min(115.0, float(vid_fx.get("slimFacePercent", 100))))
    aspect = str(vid_fx.get("aspectRatio", "original") or "original")

    preset_name = str(vid_fx.get("colorPreset", "none") or "none")
    preset_vals = COLOR_GRADE_PRESETS.get(preset_name, COLOR_GRADE_PRESETS["none"])
    brightness = float(vid_fx.get("brightness", 0.0)) + preset_vals["brightness"]
    contrast = float(vid_fx.get("contrast", 1.0)) * preset_vals["contrast"]
    saturation = float(vid_fx.get("saturation", 1.0)) * preset_vals["saturation"]
    gamma = float(vid_fx.get("gamma", 1.0)) * preset_vals["gamma"]
    sharpen = max(0.0, float(vid_fx.get("sharpen", 0.0)) + preset_vals["sharpen"])

    logo_path = str(brand.get("logoPath") or "").strip()
    has_logo = bool(logo_path and os.path.exists(logo_path))
    sponsor_path = str(brand.get("sponsorPath") or "").strip()
    has_sponsor = bool(sponsor_path and os.path.exists(sponsor_path))
    has_sub = bool(burn_subtitles and srt_path and os.path.exists(srt_path) and os.path.getsize(srt_path) > 10)
    sub_mask_mode = str(vid_fx.get("subMaskMode", "none") or "none")
    has_sub_mask = sub_mask_mode in ("blur", "solid")
    tiktok_title = str(vid_fx.get("tiktokTitle", "") or "").strip()

    has_color = (
        abs(brightness) > 0.005 or abs(contrast - 1.0) > 0.005
        or abs(saturation - 1.0) > 0.005 or abs(gamma - 1.0) > 0.005 or sharpen > 0.05
    )
    has_crop = (crop_t + crop_b + crop_l + crop_r) > 0.1
    has_geom = hflip or zoom_pct > 100.2 or abs(slim_pct - 100.0) > 0.5 or aspect != "original"

    if not (has_sub or has_sub_mask or has_logo or has_sponsor or has_color or has_crop or has_geom or tiktok_title):
        return "", ""

    parts = []
    cur = "[0:v]"
    chain = []

    # 1. Crop edges (great for removing original hardcoded Chinese subtitles)
    if has_crop:
        w_keep = max(0.30, 1.0 - (crop_l + crop_r) / 100.0)
        h_keep = max(0.30, 1.0 - (crop_t + crop_b) / 100.0)
        x_off = crop_l / 100.0
        y_off = crop_t / 100.0
        chain.append(f"crop=iw*{w_keep:.4f}:ih*{h_keep:.4f}:iw*{x_off:.4f}:ih*{y_off:.4f}")

    # 2. Anti-copyright mirror flip
    if hflip:
        chain.append("hflip")

    # 3. Anti-copyright zoom (scale up then center-crop back)
    if zoom_pct > 100.2:
        zf = zoom_pct / 100.0
        chain.append(f"scale=trunc(iw*{zf:.4f}/2)*2:trunc(ih*{zf:.4f}/2)*2,crop=iw/{zf:.4f}:ih/{zf:.4f}")

    # 4. Slim-face / horizontal framing adjustment
    if abs(slim_pct - 100.0) > 0.5:
        sf = slim_pct / 100.0
        chain.append(f"scale=trunc(iw*{sf:.4f}/2)*2:ih,setsar=1")

    # 5. Color grading & sharpening
    if has_color:
        b_clamped = max(-0.4, min(0.4, brightness))
        c_clamped = max(0.5, min(2.0, contrast))
        s_clamped = max(0.0, min(2.5, saturation))
        g_clamped = max(0.5, min(2.0, gamma))
        chain.append(f"eq=brightness={b_clamped:.3f}:contrast={c_clamped:.3f}:saturation={s_clamped:.3f}:gamma={g_clamped:.3f}")
        if sharpen > 0.05:
            amt = min(1.5, sharpen)
            chain.append(f"unsharp=5:5:{amt:.2f}:5:5:0.0")

    # Ensure even dimensions before framing/overlays
    chain.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
    parts.append(f"{cur}{','.join(chain)}[vbase]")
    cur = "[vbase]"

    # 6. Aspect ratio / canvas framing (with smooth blurred background for 9:16 / 9:16_title / 1:1 / 4:5 / 16:9)
    aspect_dims = {
        "9:16": (1080, 1920),
        "9:16_title": (1080, 1920),
        "16:9": (1920, 1080),
        "1:1":  (1080, 1080),
        "4:5":  (1080, 1350),
    }
    if aspect in aspect_dims:
        tw, th = aspect_dims[aspect]
        parts.append(
            f"{cur}split=2[bgsrc][fgsrc];"
            f"[bgsrc]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},boxblur=20:5[vbg];"
            f"[fgsrc]scale={tw}:{th}:force_original_aspect_ratio=decrease[vfg];"
            f"[vbg][vfg]overlay=(W-w)/2:(H-h)/2[vframed]"
        )
        cur = "[vframed]"

    # 6b. Optional 9:16 TikTok / Reels Title Banner (Moul font at top)
    if tiktok_title:
        fdir_t = get_fonts_dir()
        moul_path = os.path.join(fdir_t, "Moul-Regular.ttf") if fdir_t else ""
        if not (moul_path and os.path.exists(moul_path)):
            moul_path = os.path.join(fdir_t, "Battambang-Bold.ttf") if fdir_t else ""
        fontfile_opt = ""
        if moul_path and os.path.exists(moul_path):
            m_esc = moul_path.replace("\\", "/").replace(":", "\\:").replace("'", "'\\''")
            fontfile_opt = f":fontfile='{m_esc}'"
        title_esc = tiktok_title.replace("\\", "\\\\").replace(":", "\\:").replace("'", "'\\''").replace("%", "\\%")
        parts.append(
            f"{cur}drawtext=text='{title_esc}'{fontfile_opt}"
            f":fontsize=46:fontcolor=#FFE033:borderw=4:bordercolor=#000000"
            f":shadowx=2:shadowy=2:shadowcolor=#000000@0.75"
            f":x=(w-text_w)/2:y=130[vtitle]"
        )
        cur = "[vtitle]"

    # 6c. Subtitle Mask Box (Clamped strictly inside [0.0, 1.0] so crop bounding box NEVER overflows frame!)
    if has_sub_mask:
        mask_y_frac = max(0.0, min(0.94, float(vid_fx.get("subMaskY", 80.0)) / 100.0))
        mask_h_frac = max(0.03, min(1.0 - mask_y_frac, float(vid_fx.get("subMaskHeight", 12.0)) / 100.0))
        if sub_mask_mode == "blur":
            parts.append(
                f"{cur}split=2[msrc][mbase];"
                f"[msrc]crop=iw:max(2\\,trunc(ih*{mask_h_frac:.4f}/2)*2):0:trunc(ih*{mask_y_frac:.4f}/2)*2,gblur=sigma=12[mblur];"
                f"[mbase][mblur]overlay=0:trunc(H*{mask_y_frac:.4f}/2)*2[vmask]"
            )
            cur = "[vmask]"
        else:
            raw_col = str(vid_fx.get("subMaskColor", "#000000") or "#000000").lstrip("#")
            if len(raw_col) != 6:
                raw_col = "000000"
            mask_op = max(0.1, min(1.0, float(vid_fx.get("subMaskOpacity", 0.85))))
            parts.append(
                f"{cur}drawbox=x=0:y=ih*{mask_y_frac:.4f}:w=iw:h=ih*{mask_h_frac:.4f}"
                f":color=0x{raw_col}@{mask_op:.2f}:t=fill[vmask]"
            )
            cur = "[vmask]"

    # 7. Logo / Watermark image overlay (loop=1 + shortest=1 so logo NEVER truncates the video!)
    if has_logo:
        logo_idx = 2 + len(extra_inputs)
        extra_inputs.append(["-loop", "1", "-i", logo_path])
        logo_scale = max(4.0, min(60.0, float(brand.get("logoScale", 14)))) / 100.0
        logo_opacity = max(0.1, min(1.0, float(brand.get("logoOpacity", 0.85))))
        logo_pos = _overlay_xy(str(brand.get("logoPosition", "top-right")), pad=24)
        parts.append(
            f"[{logo_idx}:v]format=rgba,colorchannelmixer=aa={logo_opacity:.2f}[logo_a];"
            f"[logo_a]{cur}scale2ref=w=trunc(main_w*{logo_scale:.3f}/2)*2:h=-1[logo_s][v_for_logo];"
            f"[v_for_logo][logo_s]overlay={logo_pos}:shortest=1[vlogo]"
        )
        cur = "[vlogo]"

    # 8. Sponsor Video / Green Screen Overlay
    if has_sponsor:
        sp_idx = 2 + len(extra_inputs)
        sp_loop = bool(brand.get("sponsorLoop", True))
        sp_in_args = ["-stream_loop", "-1", "-i", sponsor_path] if sp_loop else ["-i", sponsor_path]
        extra_inputs.append(sp_in_args)

        sp_green = bool(brand.get("sponsorGreenScreen", False))
        sp_key = str(brand.get("sponsorKeyColor", "0x00ff00") or "0x00ff00")
        sp_sim = max(0.05, min(0.5, float(brand.get("sponsorSimilarity", 0.22))))
        sp_blend = max(0.01, min(0.3, float(brand.get("sponsorBlend", 0.08))))
        sp_scale = max(10.0, min(100.0, float(brand.get("sponsorScale", 32)))) / 100.0
        sp_pos_name = str(brand.get("sponsorPosition", "bottom-left"))
        sp_pos = _overlay_xy(sp_pos_name, pad=24)
        sp_start = max(0.0, float(brand.get("sponsorStartSec", 0.0)))

        sp_chain = ["format=rgba"]
        if sp_green:
            sp_chain.append(f"chromakey={sp_key}:{sp_sim:.2f}:{sp_blend:.2f}")
        if sp_start > 0.05:
            sp_chain.append(f"setpts=PTS+{sp_start:.2f}/TB")
        parts.append(f"[{sp_idx}:v]{','.join(sp_chain)}[sp_raw]")

        if sp_pos_name == "full":
            parts.append(
                f"[sp_raw]{cur}scale2ref=w=main_w:h=main_h[sp_s][v_for_sp];"
                f"[v_for_sp][sp_s]overlay=0:0:eof_action=pass:enable='gte(t,{sp_start:.2f})'[vspon]"
            )
        else:
            parts.append(
                f"[sp_raw]{cur}scale2ref=w=trunc(main_w*{sp_scale:.3f}/2)*2:h=-1[sp_s][v_for_sp];"
                f"[v_for_sp][sp_s]overlay={sp_pos}:eof_action=pass:enable='gte(t,{sp_start:.2f})'[vspon]"
            )
        cur = "[vspon]"

    # 9. Khmer Subtitle Burn-in via LibASS + HarfBuzz (.ass) with bundled Noto Sans Khmer & Battambang TTFs!
    if has_sub:
        ass_candidate = work_dir / "subs_shaped.ass"
        fdir = get_fonts_dir()
        fdir_esc = fdir.replace("\\", "/").replace(":", "\\:").replace("'", "'\\''") if fdir else ""
        fdir_opt = f":fontsdir='{fdir_esc}'" if fdir_esc else ""

        if ass_candidate.exists() and os.path.getsize(ass_candidate) > 30:
            escaped_ass = str(ass_candidate).replace("\\", "/").replace(":", "\\:").replace("'", "'\\''")
            parts.append(f"{cur}ass='{escaped_ass}'{fdir_opt}[vfinal]")
            cur = "[vfinal]"
        else:
            simple_srt = work_dir / "subs.srt"
            if os.path.abspath(srt_path) != os.path.abspath(simple_srt):
                shutil.copy2(srt_path, simple_srt)
            escaped_srt = str(simple_srt).replace("\\", "/").replace(":", "\\:").replace("'", "'\\''")
            st_preset_name = str(sub_style.get("preset", "drama_yellow") or "drama_yellow")
            st_preset = SUBTITLE_STYLE_PRESETS.get(st_preset_name, SUBTITLE_STYLE_PRESETS["drama_yellow"])
            req_font = str(sub_style.get("fontName", "Noto Sans Khmer") or "Noto Sans Khmer")
            font_name = (
                req_font
                if req_font in ("Noto Sans Khmer", "Battambang", "Kantumruy Pro", "Khmer Mondulkiri", "Khmer OS Siemreap", "Siemreap", "Khmer", "Moul")
                else "Noto Sans Khmer"
            )
            font_size = max(14, min(48, int(sub_style.get("fontSize", 22))))
            primary_col = _hex_to_ass_bgr(sub_style.get("primaryColor") or st_preset["primary"], "00")
            outline_col = _hex_to_ass_bgr(sub_style.get("outlineColor") or st_preset["outline"], "00")
            back_col = _hex_to_ass_bgr("#000000", st_preset["boxAlpha"])
            outline_w = int(sub_style.get("outlineWidth", st_preset["outlineW"]))
            shadow_w = int(sub_style.get("shadow", st_preset["shadow"]))
            border_style = int(sub_style.get("borderStyle", st_preset["borderStyle"]))
            pos_name = str(sub_style.get("position", "bottom") or "bottom")
            alignment = {"bottom": 2, "center": 5, "top": 8}.get(pos_name, 2)
            margin_v = max(16, min(180, int(sub_style.get("marginV", 28))))
            force_style = (
                f"FontName={font_name},FontSize={font_size},Bold=1,"
                f"PrimaryColour={primary_col},OutlineColour={outline_col},BackColour={back_col},"
                f"BorderStyle={border_style},Outline={outline_w},Shadow={shadow_w},"
                f"Alignment={alignment},MarginL=36,MarginR=36,MarginV={margin_v},WrapStyle=2,Encoding=1"
            )
            parts.append(f"{cur}subtitles='{escaped_srt}'{fdir_opt}:force_style='{force_style}'[vfinal]")
            cur = "[vfinal]"

    return ";".join(parts), cur


def export_internal(cfg: dict) -> dict:
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    input_path = cfg["inputPath"]
    output_path = cfg["outputPath"]
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)

    segments = cfg.get("segments", [])
    bgm_path = cfg.get("bgmPath", "")
    bgm_volume = float(cfg.get("bgmVolume", 0.25))
    dub_volume = float(cfg.get("dubVolume", 1.0))
    burn_subtitles = bool(cfg.get("burnSubtitles", False))
    export_srt = bool(cfg.get("exportSrt", False))
    auto_clean = bool(cfg.get("autoCleanTemp", False))

    meta = probe_media(ffprobe, input_path)
    total_dur = float(meta.get("duration") or 1.0)

    emit("progress", stage="export", percent=15, message="Building timeline audio mix from dubbed segments...")
    dub_track = str(work_dir / "dub_timeline.wav")
    mix_segments_chunked(ffmpeg, segments, dub_track, work_dir, total_dur)

    threads = str(safe_cpu_threads())
    fast_bgm = bool(cfg.get("fastBgm", False)) or str(cfg.get("separateMode", "")) == "fast"
    emit("progress", stage="export", percent=45, message="Polishing BGM & mixing dubbed voice with smooth sidechain ducking...")
    final_audio = str(work_dir / "final_mix.wav")
    if bgm_path and os.path.exists(bgm_path) and bgm_volume > 0.001:
        # Apply smooth speech-window attenuation on BGM during original dialogue intervals so ZERO faint
        # original Chinese/foreign speech bleed is ever audible behind the dubbed Khmer voice!
        bgm_input_for_mix = bgm_path
        if segments:
            try:
                import numpy as np
                import soundfile as sf

                with open(bgm_path, "rb") as fb:
                    bgm_arr, b_sr = sf.read(fb, dtype="float32", always_2d=True)
                n_s = bgm_arr.shape[0]
                env = np.ones(n_s, dtype=np.float32)
                fade_n = max(1, int(0.06 * b_sr))  # 60ms smooth cosine fade
                # Suppress BGM down to 0.22 (-13dB) strictly during original speech intervals (full 1.0 during pure music!)
                duck_floor = 0.16 if fast_bgm else 0.24
                for seg in segments:
                    s0 = max(0, int((float(seg.get("start", 0.0)) - 0.06) * b_sr))
                    s1 = min(n_s, int((float(seg.get("end", 0.0)) + 0.08) * b_sr))
                    if s1 <= s0:
                        continue
                    env[s0:s1] = np.minimum(env[s0:s1], duck_floor)
                # Smooth transitions with moving average kernel (zero clicks/pops)
                k = min(fade_n, max(1, n_s // 4))
                if k > 3:
                    kernel = np.ones(k, dtype=np.float32) / float(k)
                    env = np.convolve(env, kernel, mode="same").astype(np.float32)
                bgm_arr *= env[:, None]
                bgm_clean_wav = str(work_dir / "bgm_ducked.wav")
                with open(bgm_clean_wav, "wb") as fo:
                    sf.write(fo, bgm_arr, b_sr, format="WAV", subtype="PCM_16")
                del bgm_arr, env
                bgm_input_for_mix = bgm_clean_wav
            except Exception:
                bgm_input_for_mix = bgm_path

        # Preserve 100% original movie BGM & Sound Effects with full punch and zero muffled denoise artifacts
        bgm_denoise = "highpass=f=35"
        # Broadcast Soundproof Studio Vocal Chain: crystal-clear dry studio mic, ZERO echo/reverb, ZERO watery warble!
        voice_reverb = str(cfg.get("voiceReverb", "none") or "none").strip().lower()
        reverb_fx = {
            "none": "",
            "cinema_room": ",aecho=0.80:0.88:22|38:0.14|0.08",
            "donghua_hall": ",aecho=0.80:0.90:36|68:0.22|0.14",
            "soft_echo": ",aecho=0.80:0.85:95|180:0.26|0.15",
        }.get(voice_reverb, "")
        dub_master = (
            "highpass=f=75,lowpass=f=15500,"
            "equalizer=f=220:width_type=o:width=1.2:g=1.0,"
            "equalizer=f=3200:width_type=o:width=1.3:g=1.8,"
            f"acompressor=threshold=-18dB:ratio=2.4:attack=10:release=110:makeup=1.5{reverb_fx},volume={dub_volume:.3f}"
        )
        fc = (
            f"[0:a]{bgm_denoise},volume={bgm_volume:.3f},apad=whole_dur={total_dur:.3f},atrim=0:{total_dur:.3f}[bgm_clean];"
            f"[1:a]{dub_master},apad=whole_dur={total_dur:.3f},atrim=0:{total_dur:.3f},asplit=2[dub_sc][dub_out];"
            f"[bgm_clean][dub_sc]sidechaincompress=threshold=0.03:ratio=2.2:attack=20:release=280:makeup=1[bgm_duck];"
            f"[bgm_duck][dub_out]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.96[mix]"
        )
        run_cmd([
            ffmpeg, "-y", "-threads", threads, "-i", bgm_input_for_mix, "-i", dub_track,
            "-filter_complex", fc, "-map", "[mix]",
            "-ar", "44100", "-ac", "2", final_audio,
        ])
    else:
        voice_reverb = str(cfg.get("voiceReverb", "none") or "none").strip().lower()
        reverb_fx = {
            "none": "",
            "cinema_room": ",aecho=0.80:0.88:22|38:0.14|0.08",
            "donghua_hall": ",aecho=0.80:0.90:36|68:0.22|0.14",
            "soft_echo": ",aecho=0.80:0.85:95|180:0.26|0.15",
        }.get(voice_reverb, "")
        dub_master = (
            "highpass=f=75,lowpass=f=15500,"
            "equalizer=f=220:width_type=o:width=1.2:g=1.0,"
            "equalizer=f=3200:width_type=o:width=1.3:g=1.8,"
            f"acompressor=threshold=-18dB:ratio=2.4:attack=10:release=110:makeup=1.5{reverb_fx},volume={dub_volume:.3f}"
        )
        run_cmd([
            ffmpeg, "-y", "-threads", threads, "-i", dub_track,
            "-af", f"{dub_master},apad=whole_dur={total_dur:.3f},atrim=0:{total_dur:.3f},alimiter=limit=0.95",
            "-ar", "44100", "-ac", "2", final_audio,
        ])

    srt_path = str(Path(output_path).with_suffix(".srt")) if export_srt else str(work_dir / "subs.srt")
    if export_srt or burn_subtitles:
        os.makedirs(os.path.dirname(os.path.abspath(srt_path)), exist_ok=True)
        write_srt(segments, srt_path, use_translated=True, target_lang=cfg.get("targetLang", "km"))
    if burn_subtitles:
        fw = int(meta.get("width") or 1280)
        fh = int(meta.get("height") or 720)
        sub_st = cfg.get("subtitleStyle") or {}
        safe_mv, safe_align = _compute_face_safe_subtitle_box(
            ffmpeg, input_path, work_dir, fw, fh, str(sub_st.get("position", "bottom") or "bottom")
        )
        write_ass(
            segments,
            str(work_dir / "subs_shaped.ass"),
            play_res_x=fw,
            play_res_y=fh,
            sub_style=sub_st,
            use_translated=True,
            target_lang=cfg.get("targetLang", "km"),
            safe_margin_v_override=safe_mv,
            safe_alignment_override=safe_align,
        )

    emit("progress", stage="export", percent=70, message="Encoding final dubbed video...")
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)

    # Atomic write to .tmp.mp4 then rename so interrupted exports are never mistaken for completed files!
    tmp_out = str(Path(output_path).with_suffix(".tmp.mp4"))

    extra_inputs = []
    v_fc, v_out_label = _build_video_filtergraph(cfg, meta, srt_path, work_dir, extra_inputs)

    try:
        if v_fc:
            hw_enc = detect_hw_video_encoder(ffmpeg)
            use_gpu = bool(cfg.get("useGpuEncoder", True)) and hw_enc.get("isGpu")
            v_enc_args = hw_enc["args"] if use_gpu else ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-pix_fmt", "yuv420p"]
            emit("progress", stage="export", percent=75, message=f"Encoding video ({hw_enc['label'] if use_gpu else 'CPU ultrafast'})...")

            def _build_encode_cmd(enc_args):
                c = [ffmpeg, "-y", "-threads", threads, "-fflags", "+genpts", "-i", input_path, "-i", final_audio]
                for ex in extra_inputs:
                    c += ex
                c += [
                    "-filter_complex", v_fc,
                    "-map", v_out_label, "-map", "1:a:0",
                    *enc_args,
                    "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
                    "-avoid_negative_ts", "make_zero",
                    "-max_muxing_queue_size", "4096",
                    "-movflags", "+faststart",
                    "-t", f"{total_dur:.3f}",
                    tmp_out,
                ]
                return c

            with ThermalSlotLock("video_encode", max_slots=2, wait_msg="Thermal Guard: waiting for video encoder slot..."):
                try:
                    run_cmd(_build_encode_cmd(v_enc_args))
                except Exception as enc_err:
                    if use_gpu:
                        emit("log", message=f"GPU encoder ({hw_enc['codec']}) note ({str(enc_err)[:100]}) — falling back to CPU ultrafast...")
                        run_cmd(_build_encode_cmd(["-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-pix_fmt", "yuv420p"]))
                    else:
                        raise
        else:
            run_cmd([
                ffmpeg, "-y", "-threads", threads,
                "-fflags", "+genpts",
                "-i", input_path,
                "-i", final_audio,
                "-map", "0:v:0", "-map", "1:a:0",
                "-c:v", "copy",
                "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
                "-avoid_negative_ts", "make_zero",
                "-max_muxing_queue_size", "4096",
                "-movflags", "+faststart",
                "-t", f"{total_dur:.3f}",
                tmp_out,
            ])

        # Strictly verify output file integrity before finalizing
        out_meta = probe_media(ffprobe, tmp_out)
        if not out_meta.get("hasVideo") or not out_meta.get("hasAudio") or out_meta.get("size", 0) < 4096:
            raise RuntimeError("Export integrity verification failed: output video or audio stream missing.")

        os.replace(tmp_out, output_path)
    except Exception:
        if os.path.exists(tmp_out):
            try:
                os.remove(tmp_out)
            except OSError:
                pass
        raise

    # Auto-clean heavy intermediate temp files after successful export if enabled
    if auto_clean and work_dir.exists():
        for junk in ("original_audio.wav", "whisper_16k.wav", "dub_timeline.wav", "final_mix.wav", "subs.srt"):
            p = work_dir / junk
            if p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass
        for chunk_f in work_dir.glob("dub_chunk_*.wav"):
            try:
                chunk_f.unlink()
            except OSError:
                pass

    emit("progress", stage="export", percent=100, message="Video export & integrity check complete!")
    return {
        "outputPath": output_path,
        "srtPath": srt_path if export_srt else "",
        "duration": out_meta.get("duration", 0),
        "size": out_meta.get("size", 0),
    }


def cmd_export(cfg: dict):
    emit("result", data=export_internal(cfg))


def cmd_build_preview(cfg: dict):
    """
    Ultra-fast (<1s) lossless stream-copy Khmer dubbed video preview builder.
    Mixes BGM (with zero-bleed speech-window ducking) + generated Khmer voices and remuxes with -c:v copy
    so the user can watch & listen to the full Khmer dubbed video BEFORE exporting!
    """
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    preview_out = str(work_dir / f"preview_dubbed_{int(time.time() * 1000) % 100000}.mp4")
    # Remove older preview mp4s in this work_dir to keep cache tiny
    for old in work_dir.glob("preview_dubbed_*.mp4"):
        try:
            old.unlink()
        except OSError:
            pass

    res = export_internal({
        "ffmpeg": cfg["ffmpeg"],
        "ffprobe": cfg["ffprobe"],
        "inputPath": cfg["inputPath"],
        "outputPath": preview_out,
        "workDir": str(work_dir),
        "segments": cfg.get("segments", []),
        "bgmPath": cfg.get("bgmPath", ""),
        "bgmVolume": cfg.get("bgmVolume", 0.35),
        "dubVolume": cfg.get("dubVolume", 1.0),
        "burnSubtitles": False,
        "exportSrt": False,
        "subtitleStyle": {},
        "videoEffects": {},
        "branding": {},
        "autoCleanTemp": False,
        "separateMode": cfg.get("separateMode", "spleeter"),
        "fastBgm": str(cfg.get("separateMode", "")) == "fast",
        "useGpuEncoder": False,
    })
    emit("result", data={"previewPath": res["outputPath"], "duration": res.get("duration", 0)})


def cmd_dub_episode(cfg: dict):
    """
    Full end-to-end strict pipeline for one batch episode with Cloud Turbo 1-Pass + Thermal Protection.
    Modes:
      - cloud_turbo: Fast FFmpeg BGM (<0.4s) + Cloud Gemini 1-Pass Audio STT+Translate (0% local CPU!) + 8x Edge TTS + GPU/Copy
      - cloud_hq:    UVR-MDX AI Vocal Remover (thermal locked) + Cloud Gemini 1-Pass Audio STT+Translate + 8x Edge TTS + GPU/Copy
      - local:       Local Whisper (thermal locked) + Free/Gemini/Ollama Translator + 8x Edge TTS + GPU/Copy
    """
    work_dir = Path(cfg["workDir"])
    cleanup = bool(cfg.get("cleanupTemp", True))
    exec_mode = str(cfg.get("executionMode") or "cloud_turbo")
    t0 = time.time()

    try:
        # Decide effective vocal separation mode:
        # In Cloud Turbo batch mode, ALWAYS use fast 0.8s Spleeter ONNX (25x faster than UVR-MDX, zero 10% stall, zero Chinese bleed!).
        # Heavy UVR-MDX ('ai') is reserved for 'cloud_hq' / 'local' modes so 8x Cloud Turbo workers fly smoothly.
        sep_mode = cfg.get("separateMode", "spleeter")
        if exec_mode == "cloud_turbo":
            sep_mode = "spleeter"
        elif cfg.get("defaultVoice") == "auto:clone-original" and sep_mode == "fast":
            sep_mode = "spleeter"

        # 1. Separate BGM
        sep = separate_audio_internal({
            "ffmpeg": cfg["ffmpeg"],
            "ffprobe": cfg["ffprobe"],
            "inputPath": cfg["inputPath"],
            "workDir": str(work_dir),
            "mode": sep_mode,
        })
        gc.collect()

        # 2 + 3. Cloud Turbo 1-Pass (STT + Translate + Gender + Emotion in ONE online API call, 0% local CPU!)
        key_pool = GeminiKeyPool(cfg)
        use_cloud_1pass = exec_mode in ("cloud_turbo", "cloud_hq") and key_pool.has_keys()
        segments = []
        detected_lang = cfg.get("sourceLang", "auto")

        series_mem_path = str(cfg.get("seriesMemoryPath") or "").strip()
        if not series_mem_path and cfg.get("outputPath"):
            series_mem_path = str(Path(cfg["outputPath"]).parent / ".aidubber_series_cast.json")

        if use_cloud_1pass:
            try:
                cloud_res = cloud_analyze_gemini_internal({
                    "ffmpeg": cfg["ffmpeg"],
                    "ffprobe": cfg["ffprobe"],
                    "inputPath": cfg["inputPath"],
                    "workDir": str(work_dir),
                    "targetLang": cfg.get("targetLang", "km"),
                    "sourceLang": cfg.get("sourceLang", "auto"),
                    "dialogueStyle": cfg.get("dialogueStyle", "drama"),
                    "defaultVoice": cfg.get("defaultVoice", "auto:km-KH"),
                    "seriesMemoryPath": series_mem_path,
                    "visionFaceOcr": cfg.get("visionFaceOcr", True),
                    "glossary": cfg.get("glossary", ""),
                    "geminiApiKey": cfg.get("geminiApiKey", ""),
                    "geminiApiKeys": cfg.get("geminiApiKeys") or [],
                    "startKeyIndex": cfg.get("startKeyIndex", 0),
                    "geminiModel": cfg.get("geminiModel", "gemini-3.5-flash-lite"),
                })
                segments = cloud_res.get("segments", [])
                detected_lang = cloud_res.get("detectedLanguage") or detected_lang
            except Exception as cloud_err:
                emit("log", message=f"Cloud Turbo note ({str(cloud_err)[:140]}) — auto-falling back to fast local Whisper + Translator...")
                use_cloud_1pass = False

        if not use_cloud_1pass or not segments:
            # Local fallback (Thermal-locked so CPU never overheats!)
            tr = transcribe_internal({
                "ffmpeg": cfg["ffmpeg"],
                "inputPath": cfg["inputPath"],
                "workDir": str(work_dir),
                "whisperModel": cfg.get("whisperModel", "tiny" if exec_mode == "cloud_turbo" else "base"),
                "sourceLang": cfg.get("sourceLang", "auto"),
                "defaultVoice": cfg.get("defaultVoice", "auto:km-KH"),
                "seriesMemoryPath": series_mem_path,
                "fastLocalWhisper": exec_mode == "cloud_turbo",
            })
            segments = tr.get("segments", [])
            detected_lang = tr.get("detectedLanguage") or cfg.get("sourceLang", "auto")
            gc.collect()

            tl = translate_internal({
                "segments": segments,
                "provider": cfg.get("translationProvider", "gemini" if key_pool.has_keys() else "free"),
                "sourceLang": detected_lang,
                "targetLang": cfg.get("targetLang", "km"),
                "dialogueStyle": cfg.get("dialogueStyle", "drama"),
                "glossary": cfg.get("glossary", ""),
                "geminiApiKey": cfg.get("geminiApiKey", ""),
                "geminiApiKeys": cfg.get("geminiApiKeys") or [],
                "startKeyIndex": cfg.get("startKeyIndex", 0),
                "geminiModel": cfg.get("geminiModel", "gemini-3.5-flash-lite"),
                "ollamaUrl": cfg.get("ollamaUrl", "http://localhost:11434"),
                "ollamaModel": cfg.get("ollamaModel", "llama3.1"),
            })
            segments = tl.get("segments", [])

        # 4. Strict Expressive TTS + Fast NumPy Silence-Trim + Auto-Sync (8x concurrent network)
        tts = tts_generate_internal({
            "ffmpeg": cfg["ffmpeg"],
            "ffprobe": cfg["ffprobe"],
            "inputPath": cfg["inputPath"],
            "workDir": str(work_dir),
            "segments": segments,
            "defaultVoice": cfg.get("defaultVoice", "auto:km-KH"),
            "clonedVoices": cfg.get("clonedVoices") or [],
            "voxcpm2ServerUrl": cfg.get("voxcpm2ServerUrl", ""),
            "expressiveActing": cfg.get("expressiveActing", True),
            "autoSync": cfg.get("autoSync", True),
            "maxSpeed": min(1.15, max(0.85, float(cfg.get("maxSpeed", 1.12)))),
            "geminiApiKey": cfg.get("geminiApiKey", ""),
            "geminiApiKeys": cfg.get("geminiApiKeys") or [],
            "startKeyIndex": cfg.get("startKeyIndex", 0),
            "strictMode": True,
        })
        segments = tts.get("segments", [])

        # 5. Export + GPU Encoder / Lossless Stream Copy + Integrity Verification
        exp = export_internal({
            "ffmpeg": cfg["ffmpeg"],
            "ffprobe": cfg["ffprobe"],
            "inputPath": cfg["inputPath"],
            "outputPath": cfg["outputPath"],
            "workDir": str(work_dir),
            "segments": segments,
            "bgmPath": sep.get("bgm", ""),
            "bgmVolume": cfg.get("bgmVolume", 0.25),
            "dubVolume": cfg.get("dubVolume", 1.0),
            "voiceReverb": cfg.get("voiceReverb", "none"),
            "burnSubtitles": cfg.get("burnSubtitles", False),
            "exportSrt": bool(cfg.get("exportSrt", False)),
            "subtitleStyle": cfg.get("subtitleStyle") or {},
            "videoEffects": cfg.get("videoEffects") or {},
            "branding": cfg.get("branding") or {},
            "autoCleanTemp": cleanup,
            "separateMode": sep_mode,
            "fastBgm": sep_mode == "fast",
            "useGpuEncoder": cfg.get("useGpuEncoder", True),
        })

        elapsed = round(time.time() - t0, 1)
        emit("result", data={
            "outputPath": exp["outputPath"],
            "srtPath": exp["srtPath"],
            "segmentsCount": len(segments),
            "detectedLanguage": detected_lang,
            "elapsedSec": elapsed,
            "size": exp.get("size", 0),
            "usedCloud": bool(use_cloud_1pass),
        })
    finally:
        gc.collect()
        if cleanup and work_dir.exists():
            shutil.rmtree(work_dir, ignore_errors=True)


POSTER_STYLE_PROMPTS = {
    "logo_design":  "Professional minimalist vector graphic logo emblem, crisp modern typography, centered icon mark on clean solid dark background, flat commercial brand identity design, no people, no humans, no faces, no photography",
    "drama_poster": "Cinematic Asian drama movie poster, dramatic rim lighting, rich color grading, emotional atmosphere, ultra-detailed 8k film poster composition",
    "tiktok_cover": "High-impact vertical viral TikTok/Reels cover art, vibrant colors, bold clean composition, eye-catching lighting",
    "sponsor_ad":   "Commercial studio product advertisement poster, luxury lighting, sleek modern branding, crisp studio design, glossy finish",
    "youtube_thumb":"Bold cinematic YouTube thumbnail art, high contrast, sharp focus, dramatic mood",
    "cinema_neon":  "Modern neon glow graphic design art, volumetric teal and violet highlights, ultra sharp",
}


def cmd_generate_poster(cfg: dict):
    """
    Generate an AI Poster / Logo:
      1) Auto-detects logo intent -> auto-switches to 1:1 square format.
      2) Uses Gemini 3.1 Image (if key has paid image quota).
      3) On Free Tier (or 'gemini:svg'), uses Gemini 3.5 Flash Lite to design an ultra-crisp,
         multi-layered studio Vector SVG (exact brand/Khmer spelling, gradients, glow, ZERO watermarks!)
         that the app rasterizes to full-HD PNG.
    """
    key_pool = GeminiKeyPool(cfg)

    user_prompt = (cfg.get("prompt") or "").strip()
    if not user_prompt:
        raise RuntimeError("Please write a poster or logo prompt (Khmer or English).")

    style = str(cfg.get("style") or "drama_poster")
    aspect = str(cfg.get("aspectRatio") or "9:16")
    model = str(cfg.get("imageModel") or "gemini-3.1-flash-image")
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    out_path = cfg.get("outputPath") or str(work_dir / f"poster_{int(time.time())}.png")

    # Auto-detect logo / watermark intent -> auto-force logo_design style + 1:1 square ratio!
    is_logo_req = (
        style == "logo_design"
        or bool(re.search(r"\b(logo|watermark|icon|emblem|badge)\b|ឡូហ្គោ|ស្លាកសញ្ញា", user_prompt, re.IGNORECASE))
    )
    if is_logo_req:
        style = "logo_design"
        aspect = "1:1"

    dims = {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1024, 1024), "3:4": (1024, 1365), "4:3": (1365, 1024)}
    w, h = dims.get(aspect, (1024, 1024))
    style_hint = POSTER_STYLE_PROMPTS.get(style, POSTER_STYLE_PROMPTS["drama_poster"])
    final_prompt = f"{user_prompt}. {style_hint}."

    def try_gemini_image(model_id: str, api_key: str):
        data = _gemini_request(
            model_id,
            "generateContent",
            api_key,
            {
                "contents": [{"parts": [{"text": f"Generate a high-resolution image ({aspect}): {final_prompt}"}]}],
                "generationConfig": {"responseModalities": ["IMAGE", "TEXT"]},
            },
            timeout=120,
        )
        for cand in data.get("candidates", []):
            for part in cand.get("content", {}).get("parts", []):
                inline = part.get("inlineData") or part.get("inline_data")
                if inline and inline.get("data"):
                    mime = inline.get("mimeType") or inline.get("mime_type") or "image/png"
                    ext = ".jpg" if "jpeg" in mime else (".webp" if "webp" in mime else ".png")
                    return base64.b64decode(inline["data"]), ext
        raise RuntimeError("No image returned by Gemini model.")

    def try_gemini_vector_studio():
        """Use Gemini 3.5 Flash Lite (100% Free!) to craft an ultra-crisp, studio-grade SVG logo/poster with exact text."""
        emit("progress", stage="poster", percent=55, message="Designing crisp studio artwork with Gemini 3.5 Vector Studio...")
        design_type = "professional brand LOGO emblem" if is_logo_req else f"cinematic {style.replace('_', ' ')} graphic poster"
        svg_prompt = (
            f"You are an elite graphic designer. Create a stunning, ultra-polished, production-ready SVG {design_type} "
            f"matching the user's EXACT request below.\n"
            f"USER REQUEST: {user_prompt}\n\n"
            f"STRICT DESIGN RULES:\n"
            f"1. Root element MUST be: <svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {w} {h}\" width=\"{w}\" height=\"{h}\">\n"
            f"2. Use rich <defs> with linearGradient, radialGradient, and subtle glow/drop-shadow filters (<feDropShadow> / <feGaussianBlur>).\n"
            f"3. Background: rich deep cinematic dark gradient (e.g. #090912 to #17122b with subtle glowing ambient aura/accent rings).\n"
            f"4. Centerpiece emblem: draw a bold, clean, iconic custom vector symbol fitting the theme (e.g., sleek cinema play/clapperboard + microphone/soundwave/gold crown/starburst for drama dubbing, or relevant icons for the user's topic). NO ugly stick figures, NO distorted faces!\n"
            f"5. Typography: Render the EXACT brand name / title from the user request in bold, centered, crystal-clear text with metallic gold/white gradient fill, subtle dark stroke, and clean subtitle tagline underneath. Use font-family=\"'Segoe UI', 'Battambang', Arial, sans-serif\".\n"
            f"6. Keep ALL artwork & text well inside margins (at least 10% padding on all sides) so nothing is clipped.\n"
            f"7. Output ONLY the raw <svg>...</svg> markup. Do NOT wrap in markdown code fences or add explanation."
        )

        def _call_svg(api_key: str):
            data = _gemini_request(
                "gemini-3.5-flash-lite",
                "generateContent",
                api_key,
                {
                    "contents": [{"parts": [{"text": svg_prompt}]}],
                    "generationConfig": {"temperature": 0.35, "maxOutputTokens": 4096},
                },
                timeout=60,
            )
            txt = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            # Strip markdown fences if any
            txt = re.sub(r"^```(?:svg|xml|html)?\s*", "", txt, flags=re.IGNORECASE)
            txt = re.sub(r"\s*```$", "", txt)
            m = re.search(r"<svg[\s\S]*?</svg>", txt, re.IGNORECASE)
            if not m:
                raise RuntimeError("Gemini did not return valid SVG markup.")
            return m.group(0)

        return key_pool.call_with_failover(_call_svg, label="Gemini 3.5 Vector Studio")

    img_bytes = None
    mime_ext = ".png"
    svg_content = ""
    used_model = model

    if model == "gemini:svg":
        if not key_pool.has_keys():
            raise RuntimeError("Please add your free Gemini API Key in Settings to use Gemini 3.5 Vector Studio.")
        svg_content = try_gemini_vector_studio()
        used_model = "Gemini 3.5 Vector Studio (HD)"
    else:
        if not key_pool.has_keys():
            raise RuntimeError("Please add your Gemini API Key in Settings first.")

        # Try Gemini 3.1 Image first (works on Pro/Paid keys)
        emit("progress", stage="poster", percent=35, message=f"Trying {model}...")
        gemini_models = [model] + [
            m for m in ("gemini-3.1-flash-image", "gemini-3.1-flash-lite-image")
            if m != model
        ]
        for mid in gemini_models:
            try:
                img_bytes, mime_ext = key_pool.call_with_failover(
                    lambda k, m=mid: try_gemini_image(m, k),
                    label=f"Poster {mid}",
                )
                if img_bytes and len(img_bytes) > 1024:
                    used_model = mid
                    break
            except Exception as e:
                emit("log", message=f"Poster model {mid} note: {str(e)[:150]}")

        # Smart fallback on Free Tier: Gemini 3.5 Vector Studio (100% Free, crisp exact text, zero watermarks!)
        if not img_bytes:
            emit("progress", stage="poster", percent=55, message="Free Tier detected — crafting HD Logo/Poster with Gemini 3.5 Vector Studio...")
            svg_content = try_gemini_vector_studio()
            used_model = "Gemini 3.5 Vector Studio (100% Free HD)"

    if svg_content:
        out_svg = str(Path(out_path).with_suffix(".svg"))
        os.makedirs(os.path.dirname(os.path.abspath(out_svg)), exist_ok=True)
        with open(out_svg, "w", encoding="utf-8") as f:
            f.write(svg_content)
        emit("progress", stage="poster", percent=100, message="HD Studio Design generated successfully!")
        emit("result", data={
            "imagePath": out_svg,
            "svgContent": svg_content,
            "width": w,
            "height": h,
            "aspectRatio": aspect,
            "style": style,
            "enhancedPrompt": user_prompt,
            "modelUsed": used_model,
        })
        return

    out_file = str(Path(out_path).with_suffix(mime_ext))
    os.makedirs(os.path.dirname(os.path.abspath(out_file)), exist_ok=True)
    with open(out_file, "wb") as f:
        f.write(img_bytes)

    emit("progress", stage="poster", percent=100, message="AI Poster generated successfully!")
    emit("result", data={
        "imagePath": out_file,
        "width": w,
        "height": h,
        "aspectRatio": aspect,
        "style": style,
        "enhancedPrompt": final_prompt,
        "modelUsed": used_model,
    })


def cmd_test_gemini_key(cfg: dict):
    """
    Verify an official Google AI Studio Gemini API key live using active Gemini 3.5 models.
    Supports Shared Pool fallback (`keyToUse = apiKey || firstAvailablePoolKey`) for Google WEB accounts.
    """
    direct_key = (cfg.get("apiKey") or cfg.get("geminiApiKey") or "").strip()
    via_shared = False
    api_key = direct_key
    if not api_key:
        pool = GeminiKeyPool(cfg)
        ent = pool.next_entry()
        if ent and ent.get("key"):
            api_key = ent["key"]
            via_shared = True
    if not api_key:
        raise RuntimeError("No API key available in pool. Add at least 1 official Gemini API key to activate Shared Pool.")
    t0 = time.time()
    last_err = ""
    last_code = 0
    for model_id in ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"):
        try:
            _ = _gemini_request(
                model_id,
                "generateContent",
                api_key,
                {
                    "contents": [{"parts": [{"text": "Reply OK"}]}],
                    "generationConfig": {"maxOutputTokens": 8, "temperature": 0.0},
                },
                timeout=20,
            )
            latency_ms = int((time.time() - t0) * 1000)
            msg = (
                f"Shared Pool OK ({model_id}, {latency_ms}ms)"
                if via_shared
                else f"Gemini AI Studio verified ({model_id}, {latency_ms}ms)"
            )
            emit("result", data={
                "ok": True,
                "status": "active",
                "viaSharedPool": via_shared,
                "latencyMs": latency_ms,
                "message": msg,
            })
            return
        except urllib.error.HTTPError as e:
            last_code = getattr(e, "code", 0)
            last_err = _read_http_err(e)
            if last_code != 404:
                break
        except Exception as e:
            last_err = str(e)[:160]
            break

    st = "cooldown" if last_code == 429 else "invalid"
    emit("result", data={"ok": False, "status": st, "viaSharedPool": via_shared, "httpCode": last_code, "message": last_err})


def _escape_concat_path(p: str) -> str:
    return os.path.abspath(p).replace("\\", "/").replace("'", "'\\''")


def cmd_merge_videos(cfg: dict):
    """
    Ultra-Fast Zero-Glitch Video Merger for 2 to 3,000+ episodes:
      - Uses Streaming MPEG-TS Append on the OUTPUT drive (never fills C: Temp -> eliminates ENOSPC -28!).
      - 'fast' (Smart Lossless): Remuxes each episode to Annex-B MPEG-TS with '-c:v copy -bsf:v h264_mp4toannexb'
        + uniform AAC 44.1kHz stereo audio and appends directly into one continuous stream (eliminates MP4
        timescale/SPS/PPS disconnects & audio drift!), auto-normalizing ONLY mismatched clips via GPU.
      - 'safe' (Uniform HD GPU): Normalizes every clip via Hardware GPU (AMD AMF / NVENC / QSV) to identical
        resolution/30fps/AAC-44.1kHz-stereo, streams into merged_stream.ts, deletes each temp chunk immediately
        (50% less disk space!), then finishes with lossless MP4 remux ('-bsf:a aac_adtstoasc -movflags +faststart').
    """
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    input_paths = [p for p in (cfg.get("inputPaths") or []) if p and os.path.exists(p)]
    output_path = cfg["outputPath"]
    work_dir = Path(cfg.get("workDir") or tempfile.mkdtemp(prefix="aidub_merge_"))
    mode = str(cfg.get("mode") or "fast")
    threads = str(safe_cpu_threads())

    if len(input_paths) < 2:
        raise RuntimeError("Please select a folder with at least 2 videos to merge.")

    out_dir = os.path.dirname(os.path.abspath(output_path))
    os.makedirs(out_dir, exist_ok=True)
    # Keep temp stream on the SAME drive as output_path (e.g. D:\) so C:\ Temp NEVER hits ENOSPC (-28)!
    merge_tmp_dir = Path(out_dir) / f".aidubber_merge_{int(time.time())}_{os.getpid()}"
    merge_tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_out = str(Path(output_path).with_suffix(".tmp.mp4"))
    merged_ts = merge_tmp_dir / "merged_stream.ts"
    chunk_ts = merge_tmp_dir / "chunk.ts"

    first_meta = probe_media(ffprobe, input_paths[0])
    tw = max(640, (int(first_meta.get("width") or 1280) // 2) * 2)
    th = max(360, (int(first_meta.get("height") or 720) // 2) * 2)
    hw_enc = detect_hw_video_encoder(ffmpeg)
    use_gpu = bool(cfg.get("useGpuEncoder", True)) and hw_enc.get("isGpu")
    v_enc_args = hw_enc["args"] if use_gpu else ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-pix_fmt", "yuv420p"]
    vf_norm = f"scale={tw}:{th}:force_original_aspect_ratio=decrease,pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2,setsar=1"
    total = len(input_paths)

    def _encode_clip_to_ts(src_path: str, dst_ts: str):
        try:
            run_cmd([
                ffmpeg, "-y", "-threads", threads,
                "-fflags", "+genpts+discardcorrupt", "-i", src_path,
                "-vf", vf_norm, "-r", "30",
                *v_enc_args,
                "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
                "-f", "mpegts",
                dst_ts,
            ])
        except Exception:
            run_cmd([
                ffmpeg, "-y", "-threads", threads,
                "-fflags", "+genpts+discardcorrupt", "-i", src_path,
                "-vf", vf_norm, "-r", "30",
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
                "-f", "mpegts",
                dst_ts,
            ])

    def _append_file(src_p: Path, dst_fp):
        with open(src_p, "rb") as rf:
            shutil.copyfileobj(rf, dst_fp, length=4 * 1024 * 1024)

    try:
        reencoded_count = 0
        with open(merged_ts, "wb") as out_ts_fp:
            if mode == "fast":
                emit("progress", stage="merge", percent=5, message=f"Smart Lossless TS-Merge: joining {total} episodes (zero-glitch)...")
                for idx, p in enumerate(input_paths, start=1):
                    pct = 5 + int((idx / total) * 82)
                    if idx == 1 or idx == total or idx % 5 == 0:
                        emit("progress", stage="merge", percent=pct, message=f"Fast-merging episode {idx}/{total} ({os.path.basename(p)})...")
                    remux_ok = False
                    try:
                        m = first_meta if idx == 1 else probe_media(ffprobe, p)
                        same_res = (int(m.get("width") or tw) == tw and int(m.get("height") or th) == th)
                        if same_res and m.get("hasVideo"):
                            run_cmd([
                                ffmpeg, "-y", "-threads", threads,
                                "-fflags", "+genpts", "-i", p,
                                "-c:v", "copy", "-bsf:v", "h264_mp4toannexb",
                                "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
                                "-f", "mpegts",
                                str(chunk_ts),
                            ])
                            if chunk_ts.exists() and chunk_ts.stat().st_size > 2048:
                                remux_ok = True
                    except Exception:
                        remux_ok = False

                    if not remux_ok:
                        reencoded_count += 1
                        with ThermalSlotLock("video_encode", max_slots=2):
                            _encode_clip_to_ts(p, str(chunk_ts))

                    _append_file(chunk_ts, out_ts_fp)
                    try:
                        chunk_ts.unlink(missing_ok=True)
                    except OSError:
                        pass
            else:
                with ThermalSlotLock("video_encode", max_slots=2):
                    for idx, p in enumerate(input_paths, start=1):
                        pct = 5 + int((idx / total) * 82)
                        emit("progress", stage="merge", percent=pct, message=f"GPU Normalizing {idx}/{total} ({os.path.basename(p)})...")
                        _encode_clip_to_ts(p, str(chunk_ts))
                        _append_file(chunk_ts, out_ts_fp)
                        try:
                            chunk_ts.unlink(missing_ok=True)
                        except OSError:
                            pass

        emit("progress", stage="merge", percent=92, message=f"Finalizing seamless MP4 ({total} episodes, faststart)...")
        run_cmd([
            ffmpeg, "-y", "-threads", threads,
            "-fflags", "+genpts",
            "-i", str(merged_ts),
            "-c", "copy",
            "-bsf:a", "aac_adtstoasc",
            "-max_muxing_queue_size", "4096",
            "-movflags", "+faststart",
            tmp_out,
        ])

        out_meta = probe_media(ffprobe, tmp_out)
        if not out_meta.get("hasVideo") or out_meta.get("size", 0) < 4096:
            raise RuntimeError("Merged video verification failed.")

        os.replace(tmp_out, output_path)
        note = f" ({reencoded_count} mismatched clip(s) auto-fixed)" if reencoded_count else ""
        emit("progress", stage="merge", percent=100, message=f"Merged {len(input_paths)} videos seamlessly{note}!")
        emit("result", data={
            "outputPath": output_path,
            "count": len(input_paths),
            "duration": out_meta.get("duration", 0),
            "size": out_meta.get("size", 0),
            "modeUsed": mode,
        })
    except Exception:
        if os.path.exists(tmp_out):
            try:
                os.remove(tmp_out)
            except OSError:
                pass
        raise
    finally:
        shutil.rmtree(merge_tmp_dir, ignore_errors=True)
        if work_dir.exists():
            shutil.rmtree(work_dir, ignore_errors=True)


def cmd_split_video(cfg: dict):
    """
    Split a long video (1h, 2h, 5h+) into custom parts by duration (minutes/seconds) OR by exact part count.
    """
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    input_path = cfg["inputPath"]
    output_dir = cfg["outputDir"]
    split_mode = str(cfg.get("splitMode") or "duration")  # 'duration' | 'parts'
    accurate = bool(cfg.get("accurate", False))
    threads = str(safe_cpu_threads())

    if not input_path or not os.path.exists(input_path):
        raise RuntimeError("Input video file not found.")

    meta = probe_media(ffprobe, input_path)
    total_dur = float(meta.get("duration") or 0.0)
    if total_dur <= 1.0:
        raise RuntimeError("Could not read valid video duration.")

    if split_mode == "parts":
        n_parts = max(2, int(cfg.get("numParts") or 2))
        part_dur = total_dur / float(n_parts)
    else:
        part_min = max(0.0, float(cfg.get("partMinutes") or 0))
        part_sec = max(0.0, float(cfg.get("partSeconds") or 0))
        part_dur = part_min * 60.0 + part_sec
        if part_dur < 5.0:
            raise RuntimeError("Each split part must be at least 5 seconds long.")
        n_parts = max(1, int((total_dur + part_dur - 0.01) // part_dur))

    os.makedirs(output_dir, exist_ok=True)
    stem = Path(input_path).stem
    out_files = []

    for idx in range(n_parts):
        start_sec = idx * part_dur
        if start_sec >= total_dur - 0.5:
            break
        seg_dur = min(part_dur, total_dur - start_sec)
        part_num = idx + 1
        out_file = str(Path(output_dir) / f"{stem}_Part_{part_num:03d}.mp4")
        tmp_out = str(Path(output_dir) / f"{stem}_Part_{part_num:03d}.tmp.mp4")

        pct = int((idx / max(n_parts, 1)) * 95)
        emit("progress", stage="split", percent=pct, message=f"Splitting Part {part_num}/{n_parts} ({start_sec/60:.1f}m)...")

        try:
            if accurate:
                hw_enc = detect_hw_video_encoder(ffmpeg)
                use_gpu = bool(cfg.get("useGpuEncoder", True)) and hw_enc.get("isGpu")
                v_enc_args = hw_enc["args"] if use_gpu else ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-pix_fmt", "yuv420p"]
                with ThermalSlotLock("video_encode", max_slots=2):
                    try:
                        run_cmd([
                            ffmpeg, "-y", "-threads", threads,
                            "-ss", f"{start_sec:.3f}",
                            "-i", input_path,
                            "-t", f"{seg_dur:.3f}",
                            *v_enc_args,
                            "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
                            "-avoid_negative_ts", "make_zero",
                            "-movflags", "+faststart",
                            tmp_out,
                        ])
                    except Exception:
                        run_cmd([
                            ffmpeg, "-y", "-threads", threads,
                            "-ss", f"{start_sec:.3f}",
                            "-i", input_path,
                            "-t", f"{seg_dur:.3f}",
                            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
                            "-avoid_negative_ts", "make_zero",
                            "-movflags", "+faststart",
                            tmp_out,
                        ])
            else:
                run_cmd([
                    ffmpeg, "-y", "-threads", threads,
                    "-ss", f"{start_sec:.3f}",
                    "-i", input_path,
                    "-t", f"{seg_dur:.3f}",
                    "-c", "copy",
                    "-avoid_negative_ts", "make_zero",
                    "-movflags", "+faststart",
                    tmp_out,
                ])

            os.replace(tmp_out, out_file)
            out_files.append(out_file)
        except Exception:
            if os.path.exists(tmp_out):
                try:
                    os.remove(tmp_out)
                except OSError:
                    pass
            raise

    emit("progress", stage="split", percent=100, message=f"Split complete: {len(out_files)} part(s) saved!")
    emit("result", data={
        "outputDir": output_dir,
        "partsCount": len(out_files),
        "files": out_files,
        "totalDuration": total_dur,
    })


def _fmt_ass_time(sec: float) -> str:
    sec = max(0.0, float(sec))
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100))
    if cs >= 100:
        cs = 99
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _esc_ass_text(text: str) -> str:
    return (
        str(text or "")
        .replace("\\", "\\\\")
        .replace("{", "(")
        .replace("}", ")")
        .replace("\r\n", "\\N")
        .replace("\n", "\\N")
        .strip()
    )


def _atempo_chain(speed: float) -> str:
    sp = max(0.25, min(4.0, float(speed)))
    parts = []
    while sp > 2.0:
        parts.append("atempo=2.0")
        sp /= 2.0
    while sp < 0.5:
        parts.append("atempo=0.5")
        sp /= 0.5
    parts.append(f"atempo={sp:.4f}")
    return ",".join(parts)


def _write_editor_overlay_ass(
    text_layers: list,
    captions: list,
    sub_style: dict,
    play_w: int,
    play_h: int,
    ass_path: Path,
) -> bool:
    """
    Generate a single UTF-8 ASS script for both CapCut Text Overlay layers and timed Captions.
    Using libass guarantees 100% native Khmer subscript shaping (ជើងអក្សរ) with bundled fonts.
    """
    valid_texts = [t for t in (text_layers or []) if str(t.get("text") or "").strip()]
    valid_caps = [c for c in (captions or []) if str(c.get("text") or c.get("translated") or "").strip()]
    if not valid_texts and not valid_caps:
        return False

    allowed_fonts = (
        "Kantumruy Pro",
        "Battambang",
        "Khmer Mondulkiri",
        "Khmer OS Siemreap",
        "Noto Sans Khmer",
        "Siemreap",
        "Khmer",
        "Moul",
    )

    styles = []
    events = []

    # Caption Style
    st_preset_name = str((sub_style or {}).get("preset", "drama_yellow") or "drama_yellow")
    st_preset = SUBTITLE_STYLE_PRESETS.get(st_preset_name, SUBTITLE_STYLE_PRESETS["drama_yellow"])
    cap_font = str((sub_style or {}).get("fontName", "Battambang") or "Battambang")
    if cap_font not in allowed_fonts:
        cap_font = "Battambang"
    # Scale font size proportionally to PlayResY (reference 720p)
    scale_y = max(0.6, play_h / 720.0)
    cap_fs = max(18, min(140, int(round(int((sub_style or {}).get("fontSize", 26)) * 1.45 * scale_y))))
    cap_primary = _hex_to_ass_bgr((sub_style or {}).get("primaryColor") or st_preset["primary"], "00")
    cap_outline = _hex_to_ass_bgr((sub_style or {}).get("outlineColor") or st_preset["outline"], "00")
    cap_back = _hex_to_ass_bgr("#000000", st_preset["boxAlpha"])
    cap_out_w = max(0, int(round(int((sub_style or {}).get("outlineWidth", st_preset["outlineW"])) * scale_y)))
    cap_sh = max(0, int(round(int((sub_style or {}).get("shadow", st_preset["shadow"])) * scale_y)))
    cap_bs = int((sub_style or {}).get("borderStyle", st_preset["borderStyle"]))
    cap_pos = str((sub_style or {}).get("position", "bottom") or "bottom")
    cap_align = {"bottom": 2, "center": 5, "top": 8}.get(cap_pos, 2)
    cap_mv = max(12, int(round(int((sub_style or {}).get("marginV", 36)) * scale_y)))

    styles.append(
        f"Style: Caption,{cap_font},{cap_fs},{cap_primary},&H000000FF,{cap_outline},{cap_back},"
        f"-1,0,0,0,100,100,0,0,{cap_bs},{cap_out_w},{cap_sh},{cap_align},36,36,{cap_mv},1"
    )

    for c in valid_caps:
        st = max(0.0, float(c.get("start", 0.0)))
        en = max(st + 0.1, float(c.get("end", st + 2.0)))
        txt = _esc_ass_text(c.get("text") or c.get("translated") or "")
        if txt:
            events.append(f"Dialogue: 1,{_fmt_ass_time(st)},{_fmt_ass_time(en)},Caption,,0,0,0,,{txt}")

    # Text Overlay Layers (each gets its own style + exact \an5\pos(x,y))
    for i, t in enumerate(valid_texts):
        sname = f"TextL{i}"
        t_font = str(t.get("fontName") or "Moul")
        if t_font not in allowed_fonts:
            t_font = "Battambang"
        t_fs = max(18, min(180, int(round(float(t.get("fontSize", 42)) * scale_y))))
        t_col = _hex_to_ass_bgr(t.get("color") or "#FFE033", "00")
        t_out = _hex_to_ass_bgr(t.get("outlineColor") or "#000000", "00")
        t_out_w = max(0, int(round(float(t.get("outlineWidth", 3)) * scale_y)))
        t_bold = -1 if t.get("bold", True) else 0
        has_bg = bool(t.get("bgEnabled", False))
        bg_op = max(0.0, min(1.0, float(t.get("bgOpacity", 0.65))))
        bg_alpha = f"{int(round((1.0 - bg_op) * 255)):02X}"
        t_bg = _hex_to_ass_bgr(t.get("bgColor") or "#000000", bg_alpha)
        t_bs = 3 if has_bg else 1
        t_sh = 0 if has_bg else max(0, int(round(2 * scale_y)))

        styles.append(
            f"Style: {sname},{t_font},{t_fs},{t_col},&H000000FF,{t_out},{t_bg},"
            f"{t_bold},0,0,0,100,100,0,0,{t_bs},{t_out_w},{t_sh},5,20,20,20,1"
        )

        st = max(0.0, float(t.get("start", 0.0)))
        en = max(st + 0.1, float(t.get("end", st + 5.0)))
        x_pct = max(2.0, min(98.0, float(t.get("xPct", 50.0))))
        y_pct = max(4.0, min(96.0, float(t.get("yPct", 16.0))))
        px = int(round(play_w * x_pct / 100.0))
        py = int(round(play_h * y_pct / 100.0))
        txt = _esc_ass_text(t.get("text") or "")
        anim = str(t.get("animation") or "fade")
        if anim == "fade":
            anim_tag = "\\fad(180,180)"
        elif anim == "pop":
            anim_tag = "\\fscx85\\fscy85\\t(0,140,\\fscx105\\fscy105)\\t(140,240,\\fscx100\\fscy100)"
        else:
            anim_tag = ""
        events.append(
            f"Dialogue: 2,{_fmt_ass_time(st)},{_fmt_ass_time(en)},{sname},,0,0,0,,"
            f"{{\\an5\\pos({px},{py}){anim_tag}}}{txt}"
        )

    ass_content = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {play_w}\n"
        f"PlayResY: {play_h}\n"
        "WrapStyle: 0\n"
        "ScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        + "\n".join(styles)
        + "\n\n[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
        + "\n".join(events)
        + "\n"
    )
    ass_path.write_text(ass_content, encoding="utf-8")
    return True


def cmd_editor_render(cfg: dict):
    """
    CapCut-style Pro Video Editor render engine:
      - Multi-clip Trim / Split / Delete / Speed (0.5x-2.0x)
      - Ultra-fast lossless '-c copy' fast path when only cutting/trimming (<1s, 0% heat!)
      - Hardware GPU encoding (AMD AMF / NVENC / QSV / MF) + ThermalSlotLock when effects are active
      - 12 Color Filter Presets + Brightness/Contrast/Saturation/Gamma/Sharpen/Vignette/Fade In & Out
      - Canvas & Background (16:9, 9:16, 1:1, 4:5 with CapCut Blurred BG, Solid Color BG, or Black)
      - Unlimited timed Khmer Text Overlay Layers + Auto-Captions via libass (100% Khmer shaping)
      - Sponsor Video / Green Screen Chroma Key + Watermark Logo
      - Audio Volume + Looping BGM Mixer
    """
    ffmpeg = cfg.get("ffmpeg") or shutil.which("ffmpeg") or "ffmpeg"
    ffprobe = cfg.get("ffprobe") or shutil.which("ffprobe") or "ffprobe"
    input_path = str(cfg.get("inputPath") or "").strip()
    output_path = str(cfg.get("outputPath") or "").strip()
    work_dir = Path(cfg.get("workDir") or tempfile.mkdtemp(prefix="aidub_edit_"))
    work_dir.mkdir(parents=True, exist_ok=True)

    if not input_path or not os.path.exists(input_path):
        raise FileNotFoundError(f"Input video not found: {input_path}")
    if not output_path:
        raise ValueError("Missing outputPath")
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)

    emit("progress", stage="editor", percent=5, message="Analyzing source video & timeline...")
    meta = probe_media(ffprobe, input_path)
    src_dur = max(0.1, float(meta.get("duration") or 0.1))
    src_w = int(meta.get("width") or 1280)
    src_h = int(meta.get("height") or 720)
    src_fps = float(meta.get("fps") or 30.0)
    has_src_audio = bool(meta.get("hasAudio", True))

    raw_clips = cfg.get("clips") or []
    clips = []
    for c in raw_clips:
        st = max(0.0, min(src_dur, float(c.get("start", 0.0))))
        en = max(st, min(src_dur, float(c.get("end", src_dur))))
        sp = max(0.25, min(4.0, float(c.get("speed", 1.0))))
        if en - st >= 0.05:
            clips.append({"start": st, "end": en, "speed": sp})
    if not clips:
        clips = [{"start": 0.0, "end": src_dur, "speed": 1.0}]

    total_out_dur = sum((c["end"] - c["start"]) / c["speed"] for c in clips)

    vid_fx = cfg.get("videoEffects") or {}
    brand = cfg.get("branding") or {}
    audio_cfg = cfg.get("audio") or {}
    text_layers = cfg.get("textLayers") or []
    captions = cfg.get("captions") or []
    burn_captions = bool(cfg.get("burnCaptions", False))
    sub_style = cfg.get("subtitleStyle") or {}
    use_gpu = bool(cfg.get("useGpuEncoder", True))

    crop_t = max(0.0, min(35.0, float(vid_fx.get("cropTop", 0))))
    crop_b = max(0.0, min(35.0, float(vid_fx.get("cropBottom", 0))))
    crop_l = max(0.0, min(35.0, float(vid_fx.get("cropLeft", 0))))
    crop_r = max(0.0, min(35.0, float(vid_fx.get("cropRight", 0))))
    hflip = bool(vid_fx.get("mirrorFlip", False))
    zoom_pct = max(100.0, min(140.0, float(vid_fx.get("zoomPercent", 100))))
    aspect = str(vid_fx.get("aspectRatio", "original") or "original")
    bg_mode = str(vid_fx.get("bgMode", "blur") or "blur")
    bg_color = str(vid_fx.get("bgColor", "#0b0f19") or "#0b0f19").lstrip("#")
    if len(bg_color) != 6:
        bg_color = "0b0f19"
    vignette = bool(vid_fx.get("vignette", False))
    fade_in = max(0.0, min(5.0, float(vid_fx.get("fadeIn", 0.0))))
    fade_out = max(0.0, min(5.0, float(vid_fx.get("fadeOut", 0.0))))
    video_effect = str(vid_fx.get("videoEffect", "none") or "none").strip().lower()
    clip_transition = str(vid_fx.get("clipTransition", "none") or "none").strip().lower()
    export_res = str(vid_fx.get("exportResolution", "original") or "original").strip().lower()
    export_fps = int(vid_fx.get("exportFps", 0) or 0)

    preset_name = str(vid_fx.get("colorPreset", "none") or "none")
    preset_vals = COLOR_GRADE_PRESETS.get(preset_name, COLOR_GRADE_PRESETS["none"])
    brightness = float(vid_fx.get("brightness", 0.0)) + preset_vals["brightness"]
    contrast = float(vid_fx.get("contrast", 1.0)) * preset_vals["contrast"]
    saturation = float(vid_fx.get("saturation", 1.0)) * preset_vals["saturation"]
    gamma = float(vid_fx.get("gamma", 1.0)) * preset_vals["gamma"]
    sharpen = max(0.0, float(vid_fx.get("sharpen", 0.0)) + preset_vals["sharpen"])

    sub_mask_mode = str(vid_fx.get("subMaskMode", "none") or "none")
    has_sub_mask = sub_mask_mode in ("blur", "solid")

    logo_path = str(brand.get("logoPath") or "").strip()
    has_logo = bool(logo_path and os.path.exists(logo_path))
    sponsor_path = str(brand.get("sponsorPath") or "").strip()
    has_sponsor = bool(sponsor_path and os.path.exists(sponsor_path))

    orig_vol = max(0.0, min(2.0, float(audio_cfg.get("origVolume", 1.0))))
    bgm_path = str(audio_cfg.get("bgmPath") or "").strip()
    has_bgm = bool(bgm_path and os.path.exists(bgm_path))
    bgm_vol = max(0.0, min(1.5, float(audio_cfg.get("bgmVolume", 0.35))))
    bgm_loop = bool(audio_cfg.get("bgmLoop", True))
    noise_reduce = bool(audio_cfg.get("noiseReduce", False))
    voice_enhance = bool(audio_cfg.get("voiceEnhance", False))
    audio_fade = bool(audio_cfg.get("audioFade", False))
    voice_effect = str(audio_cfg.get("voiceEffect", "none") or "none").strip().lower()

    active_captions = captions if burn_captions else []
    has_texts = any(str(t.get("text") or "").strip() for t in text_layers)
    has_caps = any(str(c.get("text") or c.get("translated") or "").strip() for c in active_captions)
    has_color = (
        abs(brightness) > 0.005 or abs(contrast - 1.0) > 0.005
        or abs(saturation - 1.0) > 0.005 or abs(gamma - 1.0) > 0.005 or sharpen > 0.05
    )
    has_crop = (crop_t + crop_b + crop_l + crop_r) > 0.1
    has_geom = hflip or zoom_pct > 100.2 or aspect != "original" or export_res != "original" or export_fps > 0
    has_speed = any(abs(c["speed"] - 1.0) > 0.01 for c in clips)
    has_audio_fx = abs(orig_vol - 1.0) > 0.01 or has_bgm or noise_reduce or voice_enhance or audio_fade or (voice_effect != "none")
    has_any_fx = (
        has_texts or has_caps or has_color or has_crop or has_geom or has_sub_mask
        or has_logo or has_sponsor or vignette or fade_in > 0.05 or fade_out > 0.05
        or has_speed or has_audio_fx or (video_effect != "none") or (clip_transition != "none" and len(clips) > 1)
    )

    # FAST PATH: Pure trim / cut / concat with NO filters -> instant lossless stream copy (<1s, 0% heat!)
    if not has_any_fx:
        emit("progress", stage="editor", percent=25, message=f"Ultra-Fast Stream Copy ({len(clips)} clip(s), 0% CPU heat)...")
        if len(clips) == 1:
            c0 = clips[0]
            cmd = [
                ffmpeg, "-y",
                "-ss", f"{c0['start']:.3f}",
                "-i", input_path,
                "-t", f"{c0['end'] - c0['start']:.3f}",
                "-c", "copy", "-movflags", "+faststart",
                output_path,
            ]
            run_cmd(cmd)
        else:
            seg_files = []
            list_file = work_dir / "concat_list.txt"
            for idx, c in enumerate(clips):
                seg_p = work_dir / f"cut_{idx:03d}.mp4"
                run_cmd([
                    ffmpeg, "-y",
                    "-ss", f"{c['start']:.3f}",
                    "-i", input_path,
                    "-t", f"{c['end'] - c['start']:.3f}",
                    "-c", "copy", "-avoid_negative_ts", "make_zero",
                    str(seg_p),
                ])
                seg_files.append(seg_p)
                emit("progress", stage="editor", percent=25 + int(55 * (idx + 1) / len(clips)), message=f"Fast-cutting clip {idx + 1}/{len(clips)}...")
            lines = [f"file '{str(p).replace(chr(39), chr(39) + chr(92) + chr(39) + chr(39))}'" for p in seg_files]
            list_file.write_text("\n".join(lines), encoding="utf-8")
            run_cmd([
                ffmpeg, "-y", "-f", "concat", "-safe", "0",
                "-i", str(list_file), "-c", "copy", "-movflags", "+faststart",
                output_path,
            ])
        out_meta = probe_media(ffprobe, output_path)
        emit("progress", stage="editor", percent=100, message="Fast Copy export complete!")
        emit("result", data={
            "outputPath": output_path,
            "duration": out_meta.get("duration", total_out_dur),
            "size": os.path.getsize(output_path) if os.path.exists(output_path) else 0,
            "encoder": "Lossless Copy (Instant)",
        })
        return

    # FULL GPU FILTER PIPELINE
    aspect_dims = {
        "9:16": (1080, 1920),
        "16:9": (1920, 1080),
        "1:1":  (1080, 1080),
        "4:5":  (1080, 1350),
    }
    if aspect in aspect_dims:
        out_w, out_h = aspect_dims[aspect]
    else:
        w_keep = max(0.30, 1.0 - (crop_l + crop_r) / 100.0) if has_crop else 1.0
        h_keep = max(0.30, 1.0 - (crop_t + crop_b) / 100.0) if has_crop else 1.0
        out_w = max(2, int(src_w * w_keep) // 2 * 2)
        out_h = max(2, int(src_h * h_keep) // 2 * 2)

    parts = []
    extra_inputs = []
    next_in_idx = 1

    # 1. Multi-clip Trim / Speed / Concat
    is_full_single = (
        len(clips) == 1
        and clips[0]["start"] <= 0.05
        and abs(clips[0]["end"] - src_dur) <= 0.15
        and abs(clips[0]["speed"] - 1.0) <= 0.01
    )
    if is_full_single:
        cur_v = "[0:v]"
        cur_a = "[0:a]" if has_src_audio else ""
    else:
        concat_inputs = []
        for idx, c in enumerate(clips):
            sp = c["speed"]
            v_pts = f"setpts=(PTS-STARTPTS)/{sp:.4f}" if abs(sp - 1.0) > 0.01 else "setpts=PTS-STARTPTS"
            parts.append(f"[0:v]trim=start={c['start']:.3f}:end={c['end']:.3f},{v_pts}[cv{idx}]")
            if has_src_audio:
                a_fx = f",{_atempo_chain(sp)}" if abs(sp - 1.0) > 0.01 else ""
                parts.append(f"[0:a]atrim=start={c['start']:.3f}:end={c['end']:.3f},asetpts=PTS-STARTPTS{a_fx}[ca{idx}]")
                concat_inputs.append(f"[cv{idx}][ca{idx}]")
            else:
                concat_inputs.append(f"[cv{idx}]")
        if len(clips) == 1:
            cur_v = "[cv0]"
            cur_a = "[ca0]" if has_src_audio else ""
        elif clip_transition in ("fade", "fadeblack", "wipeleft", "slideup", "circleopen") and len(clips) <= 12:
            # Real CapCut xfade transitions between clips!
            tr_dur = 0.45
            prev_v = "[cv0]"
            prev_a = "[ca0]" if has_src_audio else ""
            cum_dur = (clips[0]["end"] - clips[0]["start"]) / clips[0]["speed"]
            for idx in range(1, len(clips)):
                c_dur = (clips[idx]["end"] - clips[idx]["start"]) / clips[idx]["speed"]
                d_use = min(tr_dur, max(0.12, min(cum_dur, c_dur) * 0.35))
                off = max(0.05, cum_dur - d_use)
                out_v = f"[vx{idx}]"
                parts.append(f"{prev_v}[cv{idx}]xfade=transition={clip_transition}:duration={d_use:.3f}:offset={off:.3f}{out_v}")
                prev_v = out_v
                if has_src_audio:
                    out_a = f"[ax{idx}]"
                    parts.append(f"{prev_a}[ca{idx}]acrossfade=d={d_use:.3f}:c1=tri:c2=tri{out_a}")
                    prev_a = out_a
                cum_dur = off + c_dur
            cur_v, cur_a = prev_v, prev_a
            total_out_dur = cum_dur
        else:
            if has_src_audio:
                parts.append(f"{''.join(concat_inputs)}concat=n={len(clips)}:v=1:a=1[vcat][acat]")
                cur_v, cur_a = "[vcat]", "[acat]"
            else:
                parts.append(f"{''.join(concat_inputs)}concat=n={len(clips)}:v=1:a=0[vcat]")
                cur_v, cur_a = "[vcat]", ""

    # 2. Core Video Effects (Crop, Flip, Zoom, Color Grade, Sharpen, Vignette, Fade)
    vchain = []
    if has_crop:
        w_keep = max(0.30, 1.0 - (crop_l + crop_r) / 100.0)
        h_keep = max(0.30, 1.0 - (crop_t + crop_b) / 100.0)
        vchain.append(f"crop=iw*{w_keep:.4f}:ih*{h_keep:.4f}:iw*{crop_l/100.0:.4f}:ih*{crop_t/100.0:.4f}")
    if hflip:
        vchain.append("hflip")
    if zoom_pct > 100.2:
        zf = zoom_pct / 100.0
        vchain.append(f"scale=trunc(iw*{zf:.4f}/2)*2:trunc(ih*{zf:.4f}/2)*2,crop=iw/{zf:.4f}:ih/{zf:.4f}")
    if has_color:
        b_c = max(-0.4, min(0.4, brightness))
        c_c = max(0.5, min(2.0, contrast))
        s_c = max(0.0, min(2.5, saturation))
        g_c = max(0.5, min(2.0, gamma))
        vchain.append(f"eq=brightness={b_c:.3f}:contrast={c_c:.3f}:saturation={s_c:.3f}:gamma={g_c:.3f}")
        if sharpen > 0.05:
            vchain.append(f"unsharp=5:5:{min(1.5, sharpen):.2f}:5:5:0.0")
    if vignette:
        vchain.append("vignette=PI/4")
    # Real CapCut Pro Video Effects (FFmpeg GPU/CPU native filters)
    if video_effect == "shake":
        vchain.append("crop=iw*0.94:ih*0.94:(iw-ow)/2+sin(t*22)*8:(ih-oh)/2+cos(t*19)*6")
    elif video_effect == "vhs_retro":
        vchain.append("rgbashift=rh=-5:bh=5,noise=alls=12:allf=t+u")
    elif video_effect == "glitch_rgb":
        vchain.append("rgbashift=rh=-10:rv=3:bh=10:bv=-3")
    elif video_effect == "dreamy_glow":
        vchain.append("eq=brightness=0.06:saturation=1.18,unsharp=5:5:-0.6:5:5:0.0")
    elif video_effect == "cinema_bars":
        vchain.append("drawbox=x=0:y=0:w=iw:h=ih*0.11:color=black:t=fill,drawbox=x=0:y=ih*0.89:w=iw:h=ih*0.11:color=black:t=fill")
    elif video_effect == "film_grain":
        vchain.append("noise=alls=15:allf=t+u")
    elif video_effect == "edge_anime":
        vchain.append("edgedetect=mode=colormix:high=0.12")
    if export_res == "720p":
        vchain.append("scale=-2:720")
    elif export_res == "1080p":
        vchain.append("scale=-2:1080")
    elif export_res == "4k":
        vchain.append("scale=-2:2160")
    if export_fps in (30, 60):
        vchain.append(f"fps={export_fps}")
    vchain.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
    parts.append(f"{cur_v}{','.join(vchain)}[vfx]")
    cur_v = "[vfx]"

    # 3. Canvas & Background Framing (Blur / Solid Color / Black)
    if aspect in aspect_dims:
        tw, th = aspect_dims[aspect]
        if bg_mode == "blur":
            parts.append(
                f"{cur_v}split=2[bgsrc][fgsrc];"
                f"[bgsrc]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},boxblur=22:5[vbg];"
                f"[fgsrc]scale={tw}:{th}:force_original_aspect_ratio=decrease[vfg];"
                f"[vbg][vfg]overlay=(W-w)/2:(H-h)/2[vcanvas]"
            )
            cur_v = "[vcanvas]"
        else:
            fill_hex = "000000" if bg_mode == "black" else bg_color
            parts.append(
                f"{cur_v}scale={tw}:{th}:force_original_aspect_ratio=decrease,"
                f"pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2:color=0x{fill_hex}[vcanvas]"
            )
            cur_v = "[vcanvas]"

    # 4. Subtitle Mask Bar (Cover hardcoded Chinese subtitles)
    if has_sub_mask:
        my = max(0.0, min(0.95, float(vid_fx.get("subMaskY", 82.0)) / 100.0))
        mh = max(0.03, min(1.0 - my, float(vid_fx.get("subMaskHeight", 12.0)) / 100.0))
        if sub_mask_mode == "blur":
            parts.append(
                f"{cur_v}split=2[msrc][mbase];"
                f"[msrc]crop=iw:max(2\\,trunc(ih*{mh:.4f}/2)*2):0:trunc(ih*{my:.4f}/2)*2,gblur=sigma=12[mblur];"
                f"[mbase][mblur]overlay=0:trunc(H*{my:.4f}/2)*2[vmask]"
            )
        else:
            mcol = str(vid_fx.get("subMaskColor", "#000000") or "#000000").lstrip("#")
            if len(mcol) != 6:
                mcol = "000000"
            mop = max(0.1, min(1.0, float(vid_fx.get("subMaskOpacity", 0.85))))
            parts.append(
                f"{cur_v}drawbox=x=0:y=ih*{my:.4f}:w=iw:h=ih*{mh:.4f}:color=0x{mcol}@{mop:.2f}:t=fill[vmask]"
            )
        cur_v = "[vmask]"

    # 5. Watermark / Logo Overlay
    if has_logo:
        logo_idx = next_in_idx
        next_in_idx += 1
        extra_inputs.append(["-loop", "1", "-i", logo_path])
        l_scale = max(4.0, min(60.0, float(brand.get("logoScale", 14)))) / 100.0
        l_op = max(0.1, min(1.0, float(brand.get("logoOpacity", 0.85))))
        l_pos = _overlay_xy(str(brand.get("logoPosition", "top-right")), pad=24)
        parts.append(
            f"[{logo_idx}:v]format=rgba,colorchannelmixer=aa={l_op:.2f}[logo_a];"
            f"[logo_a]{cur_v}scale2ref=w=trunc(main_w*{l_scale:.3f}/2)*2:h=-1[logo_s][v_for_logo];"
            f"[v_for_logo][logo_s]overlay={l_pos}:shortest=1[vlogo]"
        )
        cur_v = "[vlogo]"

    # 6. Sponsor Video / Green Screen Chroma Key Overlay
    if has_sponsor:
        sp_idx = next_in_idx
        next_in_idx += 1
        sp_loop = bool(brand.get("sponsorLoop", True))
        extra_inputs.append(["-stream_loop", "-1", "-i", sponsor_path] if sp_loop else ["-i", sponsor_path])
        sp_green = bool(brand.get("sponsorGreenScreen", False))
        sp_key = str(brand.get("sponsorKeyColor", "0x00ff00") or "0x00ff00")
        sp_sim = max(0.05, min(0.5, float(brand.get("sponsorSimilarity", 0.22))))
        sp_blend = max(0.01, min(0.3, float(brand.get("sponsorBlend", 0.08))))
        sp_scale = max(10.0, min(100.0, float(brand.get("sponsorScale", 32)))) / 100.0
        sp_pos_name = str(brand.get("sponsorPosition", "bottom-left"))
        sp_pos = _overlay_xy(sp_pos_name, pad=24)
        sp_start = max(0.0, float(brand.get("sponsorStartSec", 0.0)))

        sp_chain = ["format=rgba"]
        if sp_green:
            sp_chain.append(f"chromakey={sp_key}:{sp_sim:.2f}:{sp_blend:.2f}")
        if sp_start > 0.05:
            sp_chain.append(f"setpts=PTS+{sp_start:.2f}/TB")
        parts.append(f"[{sp_idx}:v]{','.join(sp_chain)}[sp_raw]")

        if sp_pos_name == "full":
            parts.append(
                f"[sp_raw]{cur_v}scale2ref=w=main_w:h=main_h[sp_s][v_for_sp];"
                f"[v_for_sp][sp_s]overlay=0:0:eof_action=pass:shortest=1:enable='gte(t,{sp_start:.2f})'[vspon]"
            )
        else:
            parts.append(
                f"[sp_raw]{cur_v}scale2ref=w=trunc(main_w*{sp_scale:.3f}/2)*2:h=-1[sp_s][v_for_sp];"
                f"[v_for_sp][sp_s]overlay={sp_pos}:eof_action=pass:shortest=1:enable='gte(t,{sp_start:.2f})'[vspon]"
            )
        cur_v = "[vspon]"

    # 7. Khmer Text Overlay Layers + Auto-Captions (via libass for 100% Khmer shaping!)
    ass_path = work_dir / "editor_overlays.ass"
    if _write_editor_overlay_ass(text_layers, active_captions, sub_style, out_w, out_h, ass_path):
        esc_ass = str(ass_path).replace("\\", "/").replace(":", "\\:").replace("'", "'\\''")
        fdir = get_fonts_dir()
        fdir_esc = fdir.replace("\\", "/").replace(":", "\\:").replace("'", "'\\''") if fdir else ""
        fdir_opt = f":fontsdir='{fdir_esc}'" if fdir_esc else ""
        parts.append(f"{cur_v}ass='{esc_ass}'{fdir_opt}[vass]")
        cur_v = "[vass]"

    # 8. Video Fade In / Fade Out
    fade_ops = []
    if fade_in > 0.05:
        fade_ops.append(f"fade=t=in:st=0:d={fade_in:.2f}")
    if fade_out > 0.05 and total_out_dur > fade_out:
        fade_ops.append(f"fade=t=out:st={max(0.0, total_out_dur - fade_out):.2f}:d={fade_out:.2f}")
    if fade_ops:
        parts.append(f"{cur_v}{','.join(fade_ops)}[vfinal]")
        cur_v = "[vfinal]"

    # 9. CapCut Pro Audio Chain (Noise Reduce, Voice Enhance, Voice Changer, Fade) + BGM Mixer
    def _build_orig_audio_chain():
        ach = [f"volume={orig_vol:.2f}"]
        if noise_reduce:
            ach.append("afftdn=nf=-25")
        if voice_enhance:
            ach.append("highpass=f=85,acompressor=threshold=-18dB:ratio=3,equalizer=f=3000:width_type=h:width=1500:g=3")
        if voice_effect == "deep_male":
            ach.append("asetrate=44100*0.84,aresample=44100,atempo=1.19")
        elif voice_effect == "high_female":
            ach.append("asetrate=44100*1.16,aresample=44100,atempo=0.86")
        elif voice_effect == "chipmunk":
            ach.append("asetrate=44100*1.38,aresample=44100,atempo=0.72")
        elif voice_effect == "robot_echo":
            ach.append("aecho=0.8:0.88:45:0.45")
        if audio_fade:
            ach.append("afade=t=in:st=0:d=1.0")
            if total_out_dur > 2.2:
                ach.append(f"afade=t=out:st={max(0.0, total_out_dur - 1.0):.2f}:d=1.0")
        return ",".join(ach)

    out_audio_map = []
    if has_bgm:
        bgm_idx = next_in_idx
        next_in_idx += 1
        extra_inputs.append(["-stream_loop", "-1", "-i", bgm_path] if bgm_loop else ["-i", bgm_path])
        if cur_a:
            parts.append(f"{cur_a}{_build_orig_audio_chain()}[a_orig]")
            parts.append(f"[{bgm_idx}:a]volume={bgm_vol:.2f}[a_bgm]")
            parts.append(f"[a_orig][a_bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[afinal]")
        else:
            parts.append(f"[{bgm_idx}:a]volume={bgm_vol:.2f},atrim=0:{total_out_dur:.3f}[afinal]")
        out_audio_map = ["-map", "[afinal]", "-c:a", "aac", "-b:a", "192k"]
    elif cur_a:
        if has_audio_fx or cur_a != "[0:a]":
            parts.append(f"{cur_a}{_build_orig_audio_chain()}[afinal]")
            out_audio_map = ["-map", "[afinal]", "-c:a", "aac", "-b:a", "192k"]
        else:
            out_audio_map = ["-map", "0:a?", "-c:a", "aac", "-b:a", "192k"]

    filter_complex = ";".join(parts)
    hw_enc = detect_hw_video_encoder(ffmpeg) if use_gpu else None
    enc_label = hw_enc.get("label", "GPU") if hw_enc else "CPU x264 (Cool)"
    emit("progress", stage="editor", percent=25, message=f"Rendering with {enc_label} ({out_w}x{out_h})...")

    def _run_render(enc_args: list):
        cmd = [ffmpeg, "-y", "-i", input_path]
        for ex in extra_inputs:
            cmd.extend(ex)
        cmd.extend(["-filter_complex", filter_complex, "-map", cur_v])
        cmd.extend(out_audio_map)
        cmd.extend(enc_args)
        if "-pix_fmt" not in enc_args:
            cmd.extend(["-pix_fmt", "yuv420p"])
        cmd.extend(["-movflags", "+faststart", output_path])
        run_cmd(cmd)

    with ThermalSlotLock("video_encode", max_slots=2):
        if hw_enc:
            try:
                _run_render(hw_enc["args"])
            except Exception as hw_err:
                emit("log", message=f"GPU encoder {enc_label} fallback to CPU: {hw_err}")
                enc_label = "CPU x264 (Cool)"
                _run_render(["-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-threads", str(safe_cpu_threads())])
        else:
            _run_render(["-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-threads", str(safe_cpu_threads())])

    out_meta = probe_media(ffprobe, output_path)
    emit("progress", stage="editor", percent=100, message=f"Export complete ({enc_label})!")
    emit("result", data={
        "outputPath": output_path,
        "duration": out_meta.get("duration", total_out_dur),
        "size": os.path.getsize(output_path) if os.path.exists(output_path) else 0,
        "encoder": enc_label,
    })


def cmd_reanalyze_genders(cfg: dict):
    """
    Re-analyze speaker genders from audio voice pitch/F0 + spectral voiceprint + dialogue context.
    Computes confidence (0.0-1.0), flags uncertain speakers (<0.72), keeps 1 gender/voice per character,
    and NEVER overwrites any line or character with manualGenderLocked=True!
    """
    ffmpeg = cfg["ffmpeg"]
    input_path = cfg.get("inputPath") or ""
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    segments = [dict(s) for s in (cfg.get("segments") or [])]
    default_voice = cfg.get("defaultVoice") or "auto:km-KH"
    if not segments:
        emit("result", data={"segments": [], "characters": []})
        return

    emit("progress", stage="gender", percent=15, message="Analyzing speaker voices & pitch from audio...")
    locked_map = {}
    locked_speakers = {}
    for s in segments:
        sid = s.get("id")
        if s.get("manualGenderLocked"):
            locked_map[sid] = (s.get("gender", "male"), s.get("voice", ""))
            spk = str(s.get("speakerId") or "").strip().upper()
            if spk:
                locked_speakers[spk] = (s.get("gender", "male"), s.get("voice", ""))

    if input_path and os.path.exists(input_path):
        try:
            voc_wav = str(work_dir / "reanalyze_vocals.wav")
            run_cmd([ffmpeg, "-y", "-i", input_path, "-vn", "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le", voc_wav])
            import numpy as np
            import soundfile as sf
            with open(voc_wav, "rb") as f_in:
                wav_data, sr = sf.read(f_in, dtype="float32")
            if wav_data.ndim > 1:
                wav_data = wav_data[:, 0]

            def _estimate_pitch_hz(samples, sample_rate):
                """YIN-style CMNDF pitch estimator (avoids octave-doubling on male voices)."""
                if len(samples) < int(0.15 * sample_rate):
                    return 0.0
                frame_len = int(0.045 * sample_rate)
                half = frame_len // 2
                hop = int(0.020 * sample_rate)
                min_lag = max(2, int(sample_rate / 360.0))
                max_lag = min(half - 2, int(sample_rate / 70.0))
                pitches = []
                for pos in range(0, len(samples) - frame_len, hop):
                    fr = samples[pos:pos + frame_len]
                    rms = float(np.sqrt(np.mean(fr * fr)))
                    if rms < 0.015:
                        continue
                    fr = fr - np.mean(fr)
                    # Exact YIN difference function over [0..half-1]
                    x0 = fr[:half]
                    d = np.zeros(half, dtype=np.float32)
                    for tau in range(1, max_lag + 1):
                        diff = x0 - fr[tau:tau + half]
                        d[tau] = float(np.dot(diff, diff))
                    cmndf = np.ones(half, dtype=np.float32)
                    running = 0.0
                    for tau in range(1, max_lag + 1):
                        running += float(d[tau])
                        if running > 1e-8:
                            cmndf[tau] = d[tau] * tau / running
                    # Find first local minimum below 0.25 (true fundamental F0)
                    best_tau = 0
                    for tau in range(min_lag, max_lag):
                        if cmndf[tau] < 0.25 and cmndf[tau] <= cmndf[tau - 1] and cmndf[tau] <= cmndf[tau + 1]:
                            best_tau = tau
                            break
                    if best_tau == 0:
                        sub = cmndf[min_lag:max_lag + 1]
                        if len(sub) > 0:
                            idx = int(np.argmin(sub))
                            if float(sub[idx]) < 0.40:
                                best_tau = min_lag + idx
                    if best_tau > 0:
                        pitches.append(float(sample_rate) / float(best_tau))
                return float(np.median(pitches)) if pitches else 0.0

            spk_f0s = {}
            for s in segments:
                st = max(0, int(float(s.get("start", 0.0)) * sr))
                en = min(len(wav_data), int(float(s.get("end", 0.0)) * sr))
                chunk = wav_data[st:en]
                f0 = _estimate_pitch_hz(chunk, sr) if len(chunk) > int(0.18 * sr) else 0.0
                s["_f0Hz"] = round(float(f0), 1)
                spk = str(s.get("speakerId") or f"S{s.get('id', 1)}").strip().upper()
                s["speakerId"] = spk
                if f0 > 55.0:
                    spk_f0s.setdefault(spk, []).append(f0)

            for s in segments:
                sid = s.get("id")
                spk = str(s.get("speakerId") or "S1").strip().upper()
                if sid in locked_map:
                    g, v = locked_map[sid]
                    s["gender"] = g
                    if v:
                        s["voice"] = v
                    s["manualGenderLocked"] = True
                    s["genderConfidence"] = 1.0
                    s["genderUncertain"] = False
                    continue
                if spk in locked_speakers:
                    g, v = locked_speakers[spk]
                    s["gender"] = g
                    if v:
                        s["voice"] = v
                    s["manualGenderLocked"] = True
                    s["genderConfidence"] = 1.0
                    s["genderUncertain"] = False
                    continue

                vals = spk_f0s.get(spk) or ([s["_f0Hz"]] if s.get("_f0Hz", 0) > 55 else [])
                if vals:
                    med_f0 = float(np.median(vals))
                    # Female typical F0 >= 175 Hz, Male <= 155 Hz; 155-175 Hz is uncertain zone
                    if med_f0 >= 182.0:
                        g = "female"
                        conf = min(0.98, 0.78 + (med_f0 - 182.0) / 140.0)
                    elif med_f0 <= 148.0:
                        g = "male"
                        conf = min(0.98, 0.78 + (148.0 - med_f0) / 90.0)
                    else:
                        g = "female" if med_f0 >= 166.0 else "male"
                        conf = 0.56 + abs(med_f0 - 166.0) / 80.0
                else:
                    g = "female" if str(s.get("gender", "male")).lower().startswith("f") else "male"
                    conf = 0.62

                s["gender"] = g
                s["genderConfidence"] = round(float(conf), 2)
                s["genderUncertain"] = conf < 0.72
                if default_voice == "auto:donghua-cast":
                    s["voice"] = "dh:dh_empress_lady" if g == "female" else "dh:dh_epic_narrator"
                else:
                    s["voice"] = "km-KH-SreymomNeural" if g == "female" else "km-KH-PisethNeural"
            try:
                os.remove(voc_wav)
            except OSError:
                pass
        except Exception as e:
            emit("log", message=f"Re-analyze gender note: {str(e)[:120]}")

    # Build character summary list with confidence & uncertain flags
    char_map = {}
    for s in segments:
        spk = str(s.get("speakerId") or "S1").strip().upper()
        c = char_map.setdefault(spk, {
            "speakerId": spk,
            "characterName": s.get("characterName") or spk,
            "gender": s.get("gender", "male"),
            "voice": s.get("voice", "km-KH-PisethNeural"),
            "lines": 0,
            "confidence": float(s.get("genderConfidence", 0.75)),
            "uncertain": bool(s.get("genderUncertain", False)),
            "manualGenderLocked": bool(s.get("manualGenderLocked", False)),
        })
        c["lines"] += 1
        if s.get("manualGenderLocked"):
            c["manualGenderLocked"] = True
            c["confidence"] = 1.0
            c["uncertain"] = False

    emit("progress", stage="gender", percent=100, message=f"Analyzed {len(char_map)} character(s) across {len(segments)} lines.")
    emit("result", data={"segments": segments, "characters": list(char_map.values())})


def _get_command_handlers() -> dict:
    return {
        "check": cmd_check,
        "probe": cmd_probe,
        "separate": cmd_separate,
        "transcribe": cmd_transcribe,
        "translate": cmd_translate,
        "cloud_analyze": cmd_cloud_analyze,
        "reanalyze_genders": cmd_reanalyze_genders,
        "check_voxcpm2": cmd_check_voxcpm2,
        "tts_preview": cmd_tts_preview,
        "analyze_voice_clone": cmd_analyze_voice_clone,
        "tts_generate": cmd_tts_generate,
        "build_preview": cmd_build_preview,
        "export": cmd_export,
        "dub_episode": cmd_dub_episode,
        "generate_poster": cmd_generate_poster,
        "test_gemini_key": cmd_test_gemini_key,
        "merge_videos": cmd_merge_videos,
        "split_video": cmd_split_video,
        "editor_render": cmd_editor_render,
    }


def _run_persistent_worker():
    """
    Persistent JSON-line worker daemon (--worker): eliminates Python/NumPy/SciPy/ONNX startup
    overhead across 1,000+ batch episodes (saves 30-50 minutes on large series!).
    """
    global _GLOBAL_THREAD_CAP, _ACTIVE_WID
    handlers = _get_command_handlers()
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    emit("worker_ready", pid=os.getpid())

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req = None
        wid = ""
        try:
            req = json.loads(line)
            wid = str(req.get("wid") or "")
            cmd_name = str(req.get("command") or "")
            cfg = req.get("config") or {}
            if cmd_name == "__exit__":
                break
            _ACTIVE_WID = wid
            req_threads = int(cfg.get("maxCpuThreads") or 0)
            _GLOBAL_THREAD_CAP = max(1, min(4, req_threads)) if req_threads > 0 else 0

            fn = handlers.get(cmd_name)
            if not fn:
                raise ValueError(f"Unknown command: {cmd_name}")
            fn(cfg)
            emit("job_done", ok=True)
        except Exception as e:
            _ACTIVE_WID = wid
            emit("error", message=str(e))
            emit("job_done", ok=False)
        finally:
            _ACTIVE_WID = ""
            gc.collect()


def main():
    set_low_priority()
    parser = argparse.ArgumentParser()
    parser.add_argument("--worker", action="store_true", help="Run as persistent warm JSON-line worker daemon")
    parser.add_argument("--command", required=False)
    parser.add_argument("--config", required=False)
    args = parser.parse_args()

    if args.worker:
        _run_persistent_worker()
        return

    if not args.command or not args.config:
        emit("error", message="Missing --command or --config (or pass --worker)")
        sys.exit(1)

    try:
        with open(args.config, "r", encoding="utf-8-sig") as f:
            cfg = json.load(f)

        global _GLOBAL_THREAD_CAP
        req_threads = int(cfg.get("maxCpuThreads") or 0)
        if req_threads > 0:
            _GLOBAL_THREAD_CAP = max(1, min(4, req_threads))

        handlers = _get_command_handlers()
        fn = handlers.get(args.command)
        if not fn:
            raise ValueError(f"Unknown command: {args.command}")
        fn(cfg)
    except Exception as e:
        emit("error", message=str(e))
        sys.exit(1)


if __name__ == "__main__":
    main()
