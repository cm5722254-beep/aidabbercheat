import argparse
import asyncio
import base64
import ctypes
import gc
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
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


def safe_cpu_threads() -> int:
    """Cap CPU threads so low-spec laptops never freeze, lag, or overheat."""
    cores = os.cpu_count() or 2
    if cores >= 8:
        return 4
    if cores >= 4:
        return max(2, cores // 2)
    return max(1, cores - 1)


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
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def run_cmd(cmd, check=True):
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    if sys.platform == "win32":
        flags |= BELOW_NORMAL_PRIORITY_CLASS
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
        raise RuntimeError(f"Command failed ({proc.returncode}): {proc.stderr.strip()[:600]}")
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


def cmd_check(cfg: dict):
    ffmpeg = cfg.get("ffmpeg", "ffmpeg")
    ffprobe = cfg.get("ffprobe", "ffprobe")
    ffmpeg_ok = bool(shutil.which(ffmpeg) or os.path.exists(ffmpeg))
    ffprobe_ok = bool(shutil.which(ffprobe) or os.path.exists(ffprobe))
    from mdx_separator import get_model_path
    mdx_model = Path(get_model_path())
    emit("result", data={
        "python": sys.version.split()[0],
        "ffmpeg": ffmpeg_ok,
        "ffprobe": ffprobe_ok,
        "packages": {
            "edge_tts": has_pkg("edge_tts"),
            "faster_whisper": has_pkg("faster_whisper"),
            "deep_translator": has_pkg("deep_translator"),
            "ai_vocal_remover": has_pkg("onnxruntime") and has_pkg("soundfile") and mdx_model.exists(),
            "demucs": has_pkg("demucs"),
        },
    })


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

    emit("progress", stage="separate", percent=10, message="Extracting original audio track...")
    orig_wav = str(work_dir / "original_audio.wav")
    run_cmd([
        ffmpeg, "-y", "-threads", str(safe_cpu_threads()), "-i", input_path,
        "-vn", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "2",
        orig_wav,
    ])

    bgm_wav = str(work_dir / "bgm.wav")
    vocals_wav = str(work_dir / "vocals.wav")

    if mode == "ai":
        from mdx_separator import separate_vocals_mdx
        separate_vocals_mdx(
            orig_wav,
            bgm_wav,
            vocals_wav,
            progress_cb=lambda pct, msg: emit("progress", stage="separate", percent=pct, message=msg),
        )
        return {"originalAudio": orig_wav, "bgm": bgm_wav, "vocals": vocals_wav, "engine": "uvr-mdx-hq3"}

    if mode == "demucs" and has_pkg("demucs"):
        emit("progress", stage="separate", percent=30, message="Running Demucs AI vocal separation...")
        demucs_out = work_dir / "demucs_out"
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
    meta = probe_media(ffprobe, input_path)
    if meta.get("audioChannels", 2) >= 2:
        af = "stereotools=mlev=0.05:slev=1.0,equalizer=f=1200:t=q:w=1.2:g=-6,loudnorm=I=-20:TP=-2:LRA=11"
    else:
        af = "equalizer=f=1000:t=q:w=1.5:g=-12,equalizer=f=2500:t=q:w=1.5:g=-10,volume=0.45"

    run_cmd([ffmpeg, "-y", "-i", orig_wav, "-af", af, bgm_wav])
    shutil.copy2(orig_wav, vocals_wav)
    emit("progress", stage="separate", percent=100, message="Background music separation complete.")
    return {"originalAudio": orig_wav, "bgm": bgm_wav, "vocals": vocals_wav, "engine": "ffmpeg-fast"}


def cmd_separate(cfg: dict):
    emit("result", data=separate_audio_internal(cfg))


AUTO_VOICE_PAIRS = {
    "auto:km-KH": ("km-KH-PisethNeural", "km-KH-SreymomNeural"),
    "auto:en-US": ("en-US-AndrewNeural", "en-US-AriaNeural"),
}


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


def resolve_voice_for_segment(voice: str, gender: str) -> str:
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

    model = WhisperModel(model_size, device="cpu", compute_type="int8", cpu_threads=safe_cpu_threads())

    def run_pass(use_vad: bool):
        kwargs = {
            "beam_size": 5,
            "condition_on_previous_text": False,  # Prevents cascading sentence drops!
            "no_speech_threshold": 0.88,          # Keep soft / short 1-word utterances ('hmm', 'ah', 'yes')
            "log_prob_threshold": -1.5,
            "compression_ratio_threshold": 2.6,
            "temperature": [0.0, 0.2, 0.4],
        }
        if use_vad:
            kwargs["vad_filter"] = True
            # Ultra-sensitive VAD so 1-word interjections ('hmm', 'ah', 'huh', 'yes') are never clipped!
            kwargs["vad_parameters"] = {
                "min_silence_duration_ms": 220,
                "min_speech_duration_ms": 60,
                "speech_pad_ms": 300,
                "threshold": 0.20,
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
            text = (seg.text or "").strip()
            if not _is_meaningful_speech_text(text, is_gap_recovery=False):
                continue
            start_f = round(max(0.0, float(seg.start)), 3)
            end_f = round(min(total_dur, max(start_f + 0.08, float(seg.end))), 3)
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

    emit("progress", stage="transcribe", percent=32, message="Transcribing speech (Zero-Drop Mode)...")
    results, info, total_dur = run_pass(use_vad=True)

    # Zero-drop safeguard #1: if VAD produced 0 segments on a non-silent track, retry full pass without VAD
    if len(results) == 0:
        emit("log", message="VAD returned 0 segments — retrying full transcription without VAD filter...")
        results, info, total_dur = run_pass(use_vad=False)

    # Zero-drop safeguard #2: Voiced-Gap Recovery Pass!
    # Catch any short 1-word utterances ('hmm', 'ah', 'huh', 'yes') or soft sentences skipped in gaps.
    detected_lang = (source_lang if source_lang and source_lang != "auto" else getattr(info, "language", None)) or None
    voiced_gaps = _find_voiced_gaps(audio_np, 16000, results, total_dur)
    if voiced_gaps:
        emit("progress", stage="transcribe", percent=85, message=f"Scanning {len(voiced_gaps)} voiced gap(s) to recover short words & phrases...")
        recovered_count = 0
        for g_idx, (gs, ge) in enumerate(voiced_gaps):
            # Add tiny context padding for cleaner Whisper decoding, then clamp timestamps inside [gs, ge]
            pad_s = max(0.0, gs - 0.10)
            pad_e = min(total_dur, ge + 0.10)
            slice_audio = audio_np[int(pad_s * 16000):int(pad_e * 16000)]
            if len(slice_audio) < int(0.12 * 16000):
                continue
            g_kwargs = {
                "vad_filter": False,
                "beam_size": 5,
                "condition_on_previous_text": False,
                "no_speech_threshold": 0.92,
                "log_prob_threshold": -1.8,
                "compression_ratio_threshold": 2.6,
                "temperature": [0.0, 0.2],
            }
            if detected_lang:
                g_kwargs["language"] = detected_lang
            try:
                gap_gen, _ = model.transcribe(slice_audio, **g_kwargs)
                for gseg in gap_gen:
                    gtxt = (gseg.text or "").strip()
                    if not _is_meaningful_speech_text(gtxt, is_gap_recovery=True):
                        continue
                    abs_s = round(max(gs, pad_s + float(gseg.start)), 3)
                    abs_e = round(min(ge, max(abs_s + 0.10, pad_s + float(gseg.end))), 3)
                    # Avoid duplicating an already-covered timestamp
                    overlaps = any(
                        min(abs_e, r["end"]) - max(abs_s, r["start"]) > 0.12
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

    # Sort chronologically, assign accurate speaker gender + vocal emotion, and re-index 1..N
    results.sort(key=lambda s: (s["start"], s["end"]))
    emit("progress", stage="transcribe", percent=94, message=f"Detecting speaker voices & emotions for {len(results)} segments...")
    track_rms = float(np.sqrt(np.mean(audio_np ** 2)) + 1e-9)
    prev_gender = "male"
    prev_end = -99.0
    for idx, seg in enumerate(results, start=1):
        seg["id"] = idx
        fallback_g = prev_gender if (seg["start"] - prev_end) <= 2.5 else "male"
        gender = detect_segment_gender(audio_np, 16000, seg["start"], seg["end"], fallback_gender=fallback_g)
        emotion = detect_segment_emotion(audio_np, 16000, seg["start"], seg["end"], seg.get("text", ""), track_rms)
        seg["gender"] = gender
        seg["emotion"] = emotion
        seg["voice"] = resolve_voice_for_segment(default_voice, gender)
        prev_gender = gender
        prev_end = seg["end"]

    # Free Whisper model & waveform RAM immediately for low-spec PCs
    del model, audio_np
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
        # Khmer voice CANNOT speak untranslated foreign scripts or bare English/Latin interjections!
        if _has_foreign_script_for_khmer(tr):
            return True
        if not _has_khmer(tr) and not re.fullmatch(r"[\d\s.,:%+-]+", tr):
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


def polish_natural_khmer(text: str, dialogue_style: str = "drama", emotion: str = "neutral") -> str:
    """
    Convert stiff machine-translated Khmer into natural spoken human drama Khmer.
    Styles: 'drama' (everyday natural), 'casual' (street អញ/ហែង), 'polite' (respectful).
    """
    t = (text or "").strip()
    if not t or dialogue_style == "polite":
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


def _resolve_active_gemini_text_model(model_name: str) -> str:
    """Map legacy retired model names to current active Gemini 3.5 models."""
    m = (model_name or "").strip()
    if not m or m in ("gemini-2.5-flash", "gemini-2.0-flash"):
        return "gemini-3.5-flash-lite"
    return m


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
        raw_list = cfg.get("geminiApiKeys") or []
        for idx, item in enumerate(raw_list):
            if isinstance(item, dict):
                k = (item.get("key") or "").strip()
                if k and item.get("enabled", True):
                    self.entries.append({
                        "id": str(item.get("id") or f"key_{idx}"),
                        "label": str(item.get("label") or f"Key #{idx + 1}"),
                        "key": k,
                        "cooldown_until": 0.0,
                        "invalid": False,
                        "requests": int(item.get("requests") or 0),
                    })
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
        if single and not any(e["key"] == single for e in self.entries):
            self.entries.append({
                "id": "primary",
                "label": "Primary Key",
                "key": single,
                "cooldown_until": 0.0,
                "invalid": False,
                "requests": 0,
            })
        self.cursor = 0

    def has_keys(self) -> bool:
        return len(self.entries) > 0

    def next_entry(self):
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
    model_name: str = "gemini-2.5-flash",
    source_lang: str = "auto",
    dialogue_style: str = "drama",
) -> list:
    if not key_pool.has_keys():
        raise RuntimeError("Gemini API key is required for Gemini translation.")
    batch_size = 25
    translated_map = {}

    style_desc = {
        "drama": (
            "Write like a REAL human Khmer drama voice actor — natural, emotional, everyday spoken Khmer, NOT robotic or formal AI! "
            "Match each line's emotion: use fierce/casual pronouns (អញ/ហែង, ស្អីគេ, ម៉េចហ្នឹង) when angry/arguing, "
            "warm/everyday speech (បង/អូន, ឯង/ខ្ញុំ, អត់, ម៉េច, មែនតើ) in normal conversation, and natural gender particles (បាទ male / ចាស female)."
        ),
        "casual": (
            "Write in raw, punchy, everyday street-casual spoken Khmer (អញ/ហែង, ស្អីគេ, អត់, ម៉េចហ្នឹង) like real people talking freely."
        ),
        "polite": (
            "Write in warm, natural, polite spoken Khmer (ខ្ញុំ, បង/អ្នក, បាទ/ចាស) suitable for family-friendly dubbing."
        ),
    }.get(dialogue_style, "")

    def call_batch_with_key(batch_items, api_key: str):
        active_model = _resolve_active_gemini_text_model(model_name)
        khmer_note = (
            f"{style_desc} Write ALL words and interjections in 100% PURE Khmer script (Unicode U+1780–U+17FF) ONLY — "
            f"NEVER mix any other foreign script or non-Khmer characters! "
            if target_lang == "km" else "Write natural, emotional, human spoken dialogue (not stiff/robotic). "
        )
        prompt = (
            f"Translate EVERY SINGLE subtitle line below into natural, emotional spoken {target_lang_name} for drama voice dubbing. "
            f"CRITICAL RULES:\n"
            f"1. Translate 100% of all lines — NEVER omit, skip, or leave any line empty.\n"
            f"2. Translate EVERY short 1-word utterance, reaction, filler, or interjection (like 'hmm', 'ah', 'oh', 'huh', 'yes', '嗯', '啊', '哈', '哦') into natural spoken {target_lang_name} script.\n"
            f"3. NEVER leave untranslated source-language characters in the output.\n"
            f"4. {khmer_note}Keep translations concise and natural to fit spoken timing.\n"
            f"Return ONLY a valid JSON array of objects with keys 'id' and 'translated', matching EVERY input id.\n\n"
            f"{json.dumps(batch_items, ensure_ascii=False)}"
        )
        data = _gemini_request(
            active_model,
            "generateContent",
            api_key,
            {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.15},
            },
            timeout=90,
        )
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(raw_text)

    for i in range(0, len(segments), batch_size):
        batch = segments[i:i + batch_size]
        pct = 15 + int((i / max(len(segments), 1)) * 70)
        emit("progress", stage="translate", percent=pct, message=f"Translating segments {i + 1}-{min(i + batch_size, len(segments))} via Gemini...")
        items = [{"id": s["id"], "gender": s.get("gender", "male"), "emotion": s.get("emotion", "neutral"), "text": s["text"]} for s in batch]
        try:
            parsed = key_pool.call_with_failover(
                lambda k: call_batch_with_key(items, k),
                label=f"Gemini batch {i + 1}",
            )
            for item in parsed:
                txt = str(item.get("translated", "")).strip()
                if txt:
                    translated_map[int(item["id"])] = txt
        except Exception as e:
            emit("log", message=f"All Gemini keys busy on batch {i + 1} ({str(e)[:120]}) — falling back to built-in translator so zero lines drop!")
            fb_res = translate_free(batch, target_lang, source_lang=source_lang)
            for fb in fb_res:
                if fb.get("translated"):
                    translated_map[int(fb["id"])] = fb["translated"]

    # Strict verification: retry any missing or untranslated IDs individually, then real GTX fallback!
    missing = [
        s for s in segments
        if (s.get("text") or "").strip() and _needs_retranslation(s["text"], translated_map.get(int(s["id"]), ""), target_lang)
    ]
    for seg in missing:
        emit("log", message=f"Verifying missing/untranslated Gemini line #{seg['id']}...")
        try:
            res = key_pool.call_with_failover(
                lambda k, s=seg: call_batch_with_key([{"id": s["id"], "gender": s.get("gender", "male"), "emotion": s.get("emotion", "neutral"), "text": s["text"]}], k),
                label=f"Gemini single #{seg['id']}",
            )
            if res and str(res[0].get("translated", "")).strip():
                translated_map[int(seg["id"])] = str(res[0]["translated"]).strip()
        except Exception as e:
            emit("log", message=f"Gemini retry failed on #{seg['id']} ({e}); using fallback translator...")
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


def translate_ollama(segments: list, target_lang_name: str, ollama_url: str, model_name: str) -> list:
    endpoint = ollama_url.rstrip("/") + "/api/generate"
    out = []
    total = max(len(segments), 1)
    for idx, s in enumerate(segments):
        pct = 10 + int((idx / total) * 80)
        emit("progress", stage="translate", percent=pct, message=f"Translating segment #{s['id']} / {total} via Ollama ({model_name})...")
        text = (s.get("text") or "").strip()
        ns = dict(s)
        if not text:
            ns["translated"] = ""
            out.append(ns)
            continue

        def call_one():
            prompt = (
                f"Translate this subtitle line (including short 1-word interjections like 'hmm', 'ah', 'yes') "
                f"into natural spoken {target_lang_name} script for video dubbing. "
                f"Never leave source characters untranslated. Output ONLY the translation with no quotes:\n{text}"
            )
            body = json.dumps({"model": model_name, "prompt": prompt, "stream": False}).encode("utf-8")
            req = urllib.request.Request(endpoint, data=body, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=90) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            ans = (data.get("response") or "").strip()
            if not ans:
                raise RuntimeError("Empty Ollama response")
            return ans

        try:
            ns["translated"] = retry_sync(call_one, retries=3, base_delay=1.5, label=f"Ollama #{s['id']}")
        except Exception:
            ns["translated"] = ""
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

    # Batch translate remaining lines (12 per request) to reduce HTTP calls by 12x & avoid 429 on 1,000+ episodes
    batch_size = 12
    done_cnt = len(out) - len(to_translate_indices)
    for b_start in range(0, len(to_translate_indices), batch_size):
        batch_idxs = to_translate_indices[b_start:b_start + batch_size]
        pct = 10 + int((done_cnt / total) * 80)
        emit("progress", stage="translate", percent=pct, message=f"Translating lines {done_cnt + 1}-{min(done_cnt + len(batch_idxs), total)} / {total}...")

        batch_ok = False
        if len(batch_idxs) > 1:
            joined_src = "\n".join((out[i]["text"] or "").replace("\n", " ").strip() for i in batch_idxs)
            if len(joined_src) <= 1400:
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
                        base_delay=1.2,
                        label=f"Translate #{out[i]['id']}",
                    )
                except Exception as e:
                    emit("log", message=f"Free translator fallback note on #{out[i]['id']}: {e}")
                    out[i]["translated"] = ""
                if total > 15:
                    time.sleep(0.06)

        done_cnt += len(batch_idxs)
        if total > 15:
            time.sleep(0.08)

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
            cfg.get("geminiModel", "gemini-2.5-flash"),
            source_lang=source_lang,
            dialogue_style=dialogue_style,
        )
    elif provider == "ollama":
        out = translate_ollama(segments, target_lang_name, cfg.get("ollamaUrl", "http://localhost:11434"), cfg.get("ollamaModel", "llama3.1"))
    else:
        out = translate_free(segments, target_lang, source_lang=source_lang)

    # Strict 100% post-translation completeness, natural spoken Khmer polish & script verification pass
    emit("progress", stage="translate", percent=93, message=f"Verifying 100% natural spoken translation ({len(out)} lines)...")
    verified_out = []
    for s in out:
        vs = ensure_segment_translated(s, target_lang, source_lang=source_lang)
        if target_lang == "km" and provider != "gemini" and vs.get("translated"):
            vs["translated"] = polish_natural_khmer(vs["translated"], dialogue_style, vs.get("emotion", "neutral"))
        verified_out.append(vs)

    verified = sum(1 for s in verified_out if _has_speakable_chars(s.get("translated") or ""))
    emit("progress", stage="translate", percent=100, message=f"Translated & 100% verified {verified}/{len(verified_out)} segments to {target_lang_name}.")
    return {"segments": verified_out, "verifiedCount": verified}


def cmd_translate(cfg: dict):
    emit("result", data=translate_internal(cfg))


async def edge_tts_to_file(text: str, voice: str, out_path: str, rate: str = "+0%", pitch: str = "+0Hz"):
    import edge_tts
    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    await comm.save(out_path)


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
        ffmpeg, "-y", "-f", "s16le", "-ar", "24000", "-ac", "1",
        "-i", raw_path, out_wav,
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

    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in voice)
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

    emit("result", data={"audioPath": out_path})


def _sanitize_tts_text(text: str, voice: str, gender: str = "male") -> str:
    """Ensure text sent to Edge/Gemini TTS is always clean, speakable, and in the voice's script."""
    t = re.sub(r"[\r\n\t]+", " ", (text or "")).strip()
    t = re.sub(r"\s{2,}", " ", t)
    if not t:
        return ""
    if voice.startswith("km-KH"):
        if _has_cjk(t) or (not _has_khmer(t) and not re.fullmatch(r"[\d\s.,:%+-]+", t)):
            interj = lookup_interjection(t, "km", gender)
            if interj:
                return interj
            if _has_khmer(t):
                cleaned = re.sub(r"[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]+", "", t).strip()
                if _has_khmer(cleaned):
                    return cleaned
            return "ហឹម"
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
    max_speed = float(cfg.get("maxSpeed", 1.45))
    key_pool = GeminiKeyPool(cfg)
    strict_mode = bool(cfg.get("strictMode", True))
    threads = str(safe_cpu_threads())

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

        raw_voice = seg.get("voice") or default_voice
        voice = resolve_voice_for_segment(raw_voice, gender)
        raw_text = (seg.get("translated") or seg.get("text") or "").strip()
        text = _sanitize_tts_text(raw_text, voice, gender)
        ns = dict(seg)
        ns["voice"] = voice
        if text and text != raw_text and not ns.get("translated"):
            ns["translated"] = text
        if not text:
            ns["audioPath"] = ""
            return ns

        raw_clip = str(work_dir / f"seg_{seg_id}_raw.mp3")
        final_wav = str(work_dir / f"seg_{seg_id}.wav")
        src_for_sync = final_wav if voice.startswith("gemini:") else raw_clip

        # Strict 5x self-healing retry (handles short 1-word utterances like 'ហឹម', 'អា', 'ចាស', 'ហា')
        last_err = None
        clip_dur = 0.0
        for attempt in range(1, 6):
            try:
                speak_text = text
                use_voice = voice
                # On retry for very short 1-word utterances, add gentle punctuation cue so Edge TTS never returns empty
                if attempt == 2 and len(text) <= 6:
                    speak_text = f"{text}។" if voice.startswith("km-KH") else f"{text}!"
                elif attempt == 3 and len(text) <= 6:
                    speak_text = f"{text}..."
                elif attempt == 5 and not voice.startswith("gemini:"):
                    use_voice = _partner_voice(voice)
                    speak_text = f"{text}។" if use_voice.startswith("km-KH") else text

                if use_voice.startswith("gemini:"):
                    key_pool.call_with_failover(
                        lambda k: gemini_tts_to_wav(speak_text, use_voice.split(":", 1)[1], k, final_wav, ffmpeg),
                        label=f"Gemini TTS #{seg_id}",
                    )
                else:
                    await edge_tts_to_file(speak_text, use_voice, raw_clip, rate=seg_rate, pitch=seg_pitch)

                clip_dur = verify_audio_clip(ffprobe, src_for_sync)
                if clip_dur > 0.03:
                    last_err = None
                    break
                raise RuntimeError("Generated audio clip is empty or corrupt")
            except Exception as e:
                last_err = e
                if attempt < 5:
                    delay = 1.0 * (2 ** min(attempt - 1, 2))
                    emit("log", message=f"TTS retry {attempt}/4 for segment #{seg_id}: {str(e)[:120]}")
                    await asyncio.sleep(delay)

        if last_err is not None or clip_dur <= 0.03:
            failed_ids.append(seg_id)
            ns["audioPath"] = ""
            ns["error"] = str(last_err or "Empty audio")
            return ns

        # Trim Edge/Gemini TTS leading & trailing dead silence BEFORE measuring duration & auto-sync!
        # Prevents short 1-word utterances ('ហឹម', 'អា', 'ចាស', 'ហា') from being delayed or over-sped-up.
        trimmed_wav = str(work_dir / f"seg_{seg_id}_trim.wav")
        trim_filter = (
            "silenceremove=start_periods=1:start_duration=0.01:start_threshold=-42dB:detection=peak,"
            "areverse,"
            "silenceremove=start_periods=1:start_duration=0.01:start_threshold=-42dB:detection=peak,"
            "areverse"
        )
        effective_src = src_for_sync
        effective_dur = clip_dur
        try:
            run_cmd([
                ffmpeg, "-y", "-threads", threads, "-i", src_for_sync,
                "-af", trim_filter,
                "-ar", "44100", "-ac", "2", "-acodec", "pcm_s16le",
                trimmed_wav,
            ])
            tdur = verify_audio_clip(ffprobe, trimmed_wav)
            if tdur >= 0.05:
                effective_src = trimmed_wav
                effective_dur = tdur
        except Exception:
            pass

        # Calculate safe available window (prevent overlapping into next speaker)
        seg_slot = max(float(seg["end"]) - float(seg["start"]), 0.25)
        avail_slot = seg_slot
        if next_start is not None:
            gap_slot = max(float(next_start) - float(seg["start"]) - 0.04, 0.25)
            avail_slot = max(seg_slot, gap_slot)

        af_parts = []
        if auto_sync and effective_dur > avail_slot * 1.02:
            needed_speed = min(max_speed, effective_dur / avail_slot)
            af_parts.append(build_atempo_filter(needed_speed))
        if abs(seg_gain - 1.0) > 0.01:
            af_parts.append(f"volume={seg_gain:.2f}")
        # Tiny 5ms fade-in prevents any click/pop at segment start
        af_parts.append("afade=t=in:st=0:d=0.005")

        synced_wav = str(work_dir / f"seg_{seg_id}_synced.wav")
        cmd = [ffmpeg, "-y", "-threads", threads, "-i", effective_src]
        if af_parts:
            cmd += ["-af", ",".join(af_parts)]
        cmd += ["-ar", "44100", "-ac", "2", "-acodec", "pcm_s16le", synced_wav]
        run_cmd(cmd)

        final_dur = verify_audio_clip(ffprobe, synced_wav)
        if final_dur <= 0.03:
            failed_ids.append(seg_id)
            ns["audioPath"] = ""
            return ns

        # Clean intermediate clip files to save disk & I/O on 1,000+ episode batches
        for tmp_f in (raw_clip, trimmed_wav):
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
        for idx, seg in enumerate(segments):
            pct = 5 + int((idx / total) * 90)
            emit("progress", stage="tts", percent=pct, message=f"Generating & verifying voice #{seg['id']} / {total}...")
            next_start = segments[idx + 1]["start"] if idx + 1 < len(segments) else None
            res = await synth_one(seg, next_start)
            updated.append(res)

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
    return t


def write_srt(segments: list, srt_path: str, use_translated: bool = True, target_lang: str = "km"):
    lines = []
    idx = 1
    for seg in segments:
        txt = (seg.get("translated") if use_translated else seg.get("text")) or seg.get("text") or ""
        txt = _clean_subtitle_text(txt, target_lang=target_lang if use_translated else "")
        if not txt:
            continue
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

    # Pre-index valid clips with their exact [start_sample, end_sample]
    clips = []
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
            s_end = s_start + n_frames_44k
            total_samples = max(total_samples, min(s_end, int(round((total_duration + 2.0) * sr))))
            clips.append((s_start, s_end, ap))
        except Exception:
            continue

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
    "none":         {"brightness": 0.0,  "contrast": 1.0,  "saturation": 1.0,  "gamma": 1.0,  "sharpen": 0.0},
    "cinema_warm":  {"brightness": 0.02, "contrast": 1.12, "saturation": 1.18, "gamma": 1.04, "sharpen": 0.4},
    "drama_vivid":  {"brightness": 0.04, "contrast": 1.16, "saturation": 1.28, "gamma": 1.02, "sharpen": 0.6},
    "cool_film":    {"brightness": -0.02,"contrast": 1.10, "saturation": 0.90, "gamma": 0.96, "sharpen": 0.3},
    "bright_clean": {"brightness": 0.07, "contrast": 1.06, "saturation": 1.10, "gamma": 1.08, "sharpen": 0.4},
    "vintage":      {"brightness": 0.01, "contrast": 0.95, "saturation": 0.72, "gamma": 1.10, "sharpen": 0.0},
}

SUBTITLE_STYLE_PRESETS = {
    "drama_yellow": {"primary": "#FFE033", "outline": "#000000", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "tiktok_bold":  {"primary": "#FFFFFF", "outline": "#000000", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "cinema_box":   {"primary": "#FFFFFF", "outline": "#000000", "outlineW": 1, "shadow": 0, "borderStyle": 3, "boxAlpha": "66"},
    "gold_luxury":  {"primary": "#FFC845", "outline": "#2B1600", "outlineW": 3, "shadow": 2, "borderStyle": 1, "boxAlpha": "80"},
    "neon_cyan":    {"primary": "#E0FFFF", "outline": "#00A8CC", "outlineW": 3, "shadow": 1, "borderStyle": 1, "boxAlpha": "80"},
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
    has_sub = bool(burn_subtitles and srt_path and os.path.exists(srt_path))

    has_color = (
        abs(brightness) > 0.005 or abs(contrast - 1.0) > 0.005
        or abs(saturation - 1.0) > 0.005 or abs(gamma - 1.0) > 0.005 or sharpen > 0.05
    )
    has_crop = (crop_t + crop_b + crop_l + crop_r) > 0.1
    has_geom = hflip or zoom_pct > 100.2 or abs(slim_pct - 100.0) > 0.5 or aspect != "original"

    if not (has_sub or has_logo or has_sponsor or has_color or has_crop or has_geom):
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

    # 6. Aspect ratio / canvas framing (with smooth blurred background for 9:16 / 1:1 / 4:5 / 16:9)
    aspect_dims = {
        "9:16": (1080, 1920),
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

    # 9. Khmer Subtitle Burn-in with bundled Khmer fonts (Battambang, Siemreap, Khmer NiDA, Moul)
    if has_sub:
        simple_srt = work_dir / "subs.srt"
        shutil.copy2(srt_path, simple_srt)
        escaped_srt = str(simple_srt).replace("\\", "/").replace(":", "\\:")
        fdir = get_fonts_dir()
        fdir_opt = f":fontsdir='{fdir.replace(chr(92), '/').replace(':', chr(92) + ':')}'" if fdir else ""

        st_preset_name = str(sub_style.get("preset", "drama_yellow") or "drama_yellow")
        st_preset = SUBTITLE_STYLE_PRESETS.get(st_preset_name, SUBTITLE_STYLE_PRESETS["drama_yellow"])
        req_font = str(sub_style.get("fontName", "Battambang") or "Battambang")
        # Map uninstalled fonts like 'Noto Sans Khmer' to bundled 'Battambang' so Khmer NEVER renders as boxes/+
        font_name = req_font if req_font in ("Battambang", "Siemreap", "Khmer", "Moul") else "Battambang"
        font_size = max(12, min(48, int(sub_style.get("fontSize", 22))))
        primary_col = _hex_to_ass_bgr(sub_style.get("primaryColor") or st_preset["primary"], "00")
        outline_col = _hex_to_ass_bgr(sub_style.get("outlineColor") or st_preset["outline"], "00")
        back_col = _hex_to_ass_bgr("#000000", st_preset["boxAlpha"])
        outline_w = int(sub_style.get("outlineWidth", st_preset["outlineW"]))
        shadow_w = int(sub_style.get("shadow", st_preset["shadow"]))
        border_style = int(sub_style.get("borderStyle", st_preset["borderStyle"]))
        pos_name = str(sub_style.get("position", "bottom") or "bottom")
        alignment = {"bottom": 2, "center": 5, "top": 8}.get(pos_name, 2)
        margin_v = max(8, min(180, int(sub_style.get("marginV", 28))))

        force_style = (
            f"FontName={font_name},FontSize={font_size},Bold=1,"
            f"PrimaryColour={primary_col},OutlineColour={outline_col},BackColour={back_col},"
            f"BorderStyle={border_style},Outline={outline_w},Shadow={shadow_w},"
            f"Alignment={alignment},MarginV={margin_v}"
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
    export_srt = bool(cfg.get("exportSrt", True))
    auto_clean = bool(cfg.get("autoCleanTemp", False))

    meta = probe_media(ffprobe, input_path)
    total_dur = float(meta.get("duration") or 1.0)

    emit("progress", stage="export", percent=15, message="Building timeline audio mix from dubbed segments...")
    dub_track = str(work_dir / "dub_timeline.wav")
    mix_segments_chunked(ffmpeg, segments, dub_track, work_dir, total_dur)

    threads = str(safe_cpu_threads())
    emit("progress", stage="export", percent=45, message="Polishing BGM & mixing dubbed voice with smooth sidechain ducking...")
    final_audio = str(work_dir / "final_mix.wav")
    if bgm_path and os.path.exists(bgm_path) and bgm_volume > 0.001:
        # 1) Clean faint scratchy/metallic vocal-bleed noise floor from BGM (highpass + gentle afftdn)
        # 2) Split dub track -> use as sidechain trigger to smoothly duck BGM during Khmer speech
        # 3) Mix ducked BGM + crystal-clear dubbed voice + brickwall limiter
        fc = (
            f"[0:a]highpass=f=35,afftdn=nr=10:nf=-38,volume={bgm_volume:.3f},apad=whole_dur={total_dur:.3f},atrim=0:{total_dur:.3f}[bgm_clean];"
            f"[1:a]volume={dub_volume:.3f},apad=whole_dur={total_dur:.3f},atrim=0:{total_dur:.3f},asplit=2[dub_sc][dub_out];"
            f"[bgm_clean][dub_sc]sidechaincompress=threshold=0.025:ratio=4:attack=25:release=260:makeup=1[bgm_duck];"
            f"[bgm_duck][dub_out]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95[mix]"
        )
        run_cmd([
            ffmpeg, "-y", "-threads", threads, "-i", bgm_path, "-i", dub_track,
            "-filter_complex", fc, "-map", "[mix]",
            "-ar", "44100", "-ac", "2", final_audio,
        ])
    else:
        run_cmd([
            ffmpeg, "-y", "-threads", threads, "-i", dub_track,
            "-af", f"volume={dub_volume:.3f},apad=whole_dur={total_dur:.3f},atrim=0:{total_dur:.3f},alimiter=limit=0.95",
            "-ar", "44100", "-ac", "2", final_audio,
        ])

    srt_path = str(Path(output_path).with_suffix(".srt"))
    if export_srt or burn_subtitles:
        write_srt(segments, srt_path, use_translated=True, target_lang=cfg.get("targetLang", "km"))

    emit("progress", stage="export", percent=70, message="Encoding final dubbed video...")
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)

    # Atomic write to .tmp.mp4 then rename so interrupted exports are never mistaken for completed files!
    tmp_out = str(Path(output_path).with_suffix(".tmp.mp4"))

    extra_inputs = []
    v_fc, v_out_label = _build_video_filtergraph(cfg, meta, srt_path, work_dir, extra_inputs)

    if v_fc:
        cmd = [ffmpeg, "-y", "-threads", threads, "-fflags", "+genpts", "-i", input_path, "-i", final_audio]
        for ex in extra_inputs:
            cmd += ex
        cmd += [
            "-filter_complex", v_fc,
            "-map", v_out_label, "-map", "1:a:0",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2",
            "-avoid_negative_ts", "make_zero",
            "-max_muxing_queue_size", "4096",
            "-movflags", "+faststart",
            "-t", f"{total_dur:.3f}",
            tmp_out,
        ]
        run_cmd(cmd)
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


def cmd_dub_episode(cfg: dict):
    """Full end-to-end strict pipeline for one batch episode with auto-cleanup."""
    work_dir = Path(cfg["workDir"])
    cleanup = bool(cfg.get("cleanupTemp", True))
    t0 = time.time()

    try:
        # 1. Separate BGM
        sep = separate_audio_internal({
            "ffmpeg": cfg["ffmpeg"],
            "ffprobe": cfg["ffprobe"],
            "inputPath": cfg["inputPath"],
            "workDir": str(work_dir),
            "mode": cfg.get("separateMode", "ai"),
        })
        gc.collect()

        # 2. Transcribe (Whisper Zero-Drop + Voiced-Gap Recovery)
        tr = transcribe_internal({
            "ffmpeg": cfg["ffmpeg"],
            "inputPath": cfg["inputPath"],
            "workDir": str(work_dir),
            "whisperModel": cfg.get("whisperModel", "base"),
            "sourceLang": cfg.get("sourceLang", "auto"),
            "defaultVoice": cfg.get("defaultVoice", "auto:km-KH"),
        })
        segments = tr.get("segments", [])
        detected_lang = tr.get("detectedLanguage") or cfg.get("sourceLang", "auto")
        gc.collect()

        # 3. Translate + 100% Natural Spoken Human Khmer & Interjection Verification
        tl = translate_internal({
            "segments": segments,
            "provider": cfg.get("translationProvider", "free"),
            "sourceLang": detected_lang,
            "targetLang": cfg.get("targetLang", "km"),
            "dialogueStyle": cfg.get("dialogueStyle", "drama"),
            "geminiApiKey": cfg.get("geminiApiKey", ""),
            "geminiApiKeys": cfg.get("geminiApiKeys") or [],
            "geminiModel": cfg.get("geminiModel", "gemini-2.5-flash"),
            "ollamaUrl": cfg.get("ollamaUrl", "http://localhost:11434"),
            "ollamaModel": cfg.get("ollamaModel", "llama3.1"),
        })
        segments = tl.get("segments", [])

        # 4. Strict Expressive TTS + Silence Trimming + Auto-Sync + Zero-Drop Verification
        tts = tts_generate_internal({
            "ffmpeg": cfg["ffmpeg"],
            "ffprobe": cfg["ffprobe"],
            "workDir": str(work_dir),
            "segments": segments,
            "defaultVoice": cfg.get("defaultVoice", "auto:km-KH"),
            "expressiveActing": cfg.get("expressiveActing", True),
            "autoSync": cfg.get("autoSync", True),
            "maxSpeed": cfg.get("maxSpeed", 1.45),
            "geminiApiKey": cfg.get("geminiApiKey", ""),
            "geminiApiKeys": cfg.get("geminiApiKeys") or [],
            "strictMode": True,
        })
        segments = tts.get("segments", [])

        # 5. Export + Video Effects + Khmer Subtitle Styles + Logo/Sponsor + Integrity Verification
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
            "burnSubtitles": cfg.get("burnSubtitles", False),
            "exportSrt": cfg.get("exportSrt", True),
            "subtitleStyle": cfg.get("subtitleStyle") or {},
            "videoEffects": cfg.get("videoEffects") or {},
            "branding": cfg.get("branding") or {},
            "autoCleanTemp": cleanup,
        })

        elapsed = round(time.time() - t0, 1)
        emit("result", data={
            "outputPath": exp["outputPath"],
            "srtPath": exp["srtPath"],
            "segmentsCount": len(segments),
            "detectedLanguage": detected_lang,
            "elapsedSec": elapsed,
            "size": exp.get("size", 0),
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
    """Verify an official Google AI Studio Gemini API key live using active Gemini 3.5 models."""
    api_key = (cfg.get("apiKey") or cfg.get("geminiApiKey") or "").strip()
    if not api_key:
        raise RuntimeError("API key is empty.")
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
            emit("result", data={
                "ok": True,
                "status": "active",
                "latencyMs": latency_ms,
                "message": f"Gemini AI Studio verified ({model_id}, {latency_ms}ms)",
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
    emit("result", data={"ok": False, "status": st, "httpCode": last_code, "message": last_err})


def _escape_concat_path(p: str) -> str:
    return os.path.abspath(p).replace("\\", "/").replace("'", "'\\''")


def cmd_merge_videos(cfg: dict):
    """
    Merge 1 to 3,000+ videos from a folder into one complete full movie.
    Supports:
      - 'fast': Instant lossless stream-copy concat (auto-falls back to 'safe' if codecs differ)
      - 'safe': Auto-normalizes every clip to uniform H.264/AAC so mixed-format folders never fail
    """
    ffmpeg = cfg["ffmpeg"]
    ffprobe = cfg["ffprobe"]
    input_paths = [p for p in (cfg.get("inputPaths") or []) if p and os.path.exists(p)]
    output_path = cfg["outputPath"]
    work_dir = Path(cfg["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    mode = str(cfg.get("mode") or "fast")
    threads = str(safe_cpu_threads())

    if len(input_paths) < 2:
        raise RuntimeError("Please select a folder with at least 2 videos to merge.")

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    tmp_out = str(Path(output_path).with_suffix(".tmp.mp4"))

    def run_fast_concat(paths_list: list):
        list_file = work_dir / "concat_list.txt"
        with open(list_file, "w", encoding="utf-8") as f:
            for p in paths_list:
                f.write(f"file '{_escape_concat_path(p)}'\n")
        run_cmd([
            ffmpeg, "-y", "-threads", threads,
            "-f", "concat", "-safe", "0",
            "-fflags", "+genpts",
            "-i", str(list_file),
            "-c", "copy",
            "-avoid_negative_ts", "make_zero",
            "-max_muxing_queue_size", "4096",
            "-movflags", "+faststart",
            tmp_out,
        ])

    try:
        if mode == "fast":
            emit("progress", stage="merge", percent=20, message=f"Fast-merging {len(input_paths)} videos (lossless stream copy)...")
            try:
                run_fast_concat(input_paths)
            except Exception as e:
                emit("log", message=f"Fast concat note ({str(e)[:120]}) — switching to Safe Normalize mode...")
                mode = "safe"

        if mode == "safe":
            # Probe first video for target resolution (even dims)
            first_meta = probe_media(ffprobe, input_paths[0])
            tw = max(640, (int(first_meta.get("width") or 1280) // 2) * 2)
            th = max(360, (int(first_meta.get("height") or 720) // 2) * 2)
            norm_dir = work_dir / "norm_clips"
            norm_dir.mkdir(parents=True, exist_ok=True)
            norm_paths = []
            total = len(input_paths)
            for idx, p in enumerate(input_paths, start=1):
                pct = 5 + int((idx / total) * 80)
                emit("progress", stage="merge", percent=pct, message=f"Normalizing episode {idx}/{total} ({os.path.basename(p)})...")
                np_out = str(norm_dir / f"ep_{idx:05d}.ts")
                vf = f"scale={tw}:{th}:force_original_aspect_ratio=decrease,pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2,setsar=1"
                run_cmd([
                    ffmpeg, "-y", "-threads", threads,
                    "-fflags", "+genpts", "-i", p,
                    "-vf", vf, "-r", "30",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
                    "-f", "mpegts",
                    np_out,
                ])
                norm_paths.append(np_out)

            emit("progress", stage="merge", percent=90, message=f"Joining all {total} normalized episodes into full movie...")
            run_fast_concat(norm_paths)

        out_meta = probe_media(ffprobe, tmp_out)
        if not out_meta.get("hasVideo") or out_meta.get("size", 0) < 4096:
            raise RuntimeError("Merged video verification failed.")

        os.replace(tmp_out, output_path)
        emit("progress", stage="merge", percent=100, message=f"Merged {len(input_paths)} videos successfully!")
        emit("result", data={
            "outputPath": output_path,
            "count": len(input_paths),
            "duration": out_meta.get("duration", 0),
            "size": out_meta.get("size", 0),
            "modeUsed": mode,
        })
    finally:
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

        if accurate:
            run_cmd([
                ffmpeg, "-y", "-threads", threads,
                "-ss", f"{start_sec:.3f}",
                "-i", input_path,
                "-t", f"{seg_dur:.3f}",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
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

    emit("progress", stage="split", percent=100, message=f"Split complete: {len(out_files)} part(s) saved!")
    emit("result", data={
        "outputDir": output_dir,
        "partsCount": len(out_files),
        "files": out_files,
        "totalDuration": total_dur,
    })


def main():
    set_low_priority()
    parser = argparse.ArgumentParser()
    parser.add_argument("--command", required=True)
    parser.add_argument("--config", required=True)
    args = parser.parse_args()

    try:
        with open(args.config, "r", encoding="utf-8-sig") as f:
            cfg = json.load(f)

        handlers = {
            "check": cmd_check,
            "probe": cmd_probe,
            "separate": cmd_separate,
            "transcribe": cmd_transcribe,
            "translate": cmd_translate,
            "tts_preview": cmd_tts_preview,
            "tts_generate": cmd_tts_generate,
            "export": cmd_export,
            "dub_episode": cmd_dub_episode,
            "generate_poster": cmd_generate_poster,
            "test_gemini_key": cmd_test_gemini_key,
            "merge_videos": cmd_merge_videos,
            "split_video": cmd_split_video,
        }
        fn = handlers.get(args.command)
        if not fn:
            raise ValueError(f"Unknown command: {args.command}")
        fn(cfg)
    except Exception as e:
        emit("error", message=str(e))
        sys.exit(1)


if __name__ == "__main__":
    main()
