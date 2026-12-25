"""
Universal Open-Source VoxCPM2 Local Neural Voice Cloning Server (Apache-2.0 openbmb/VoxCPM2).
- Auto-detects NVIDIA CUDA GPU (RTX/GTX) for real-time zero-shot voice cloning on GPU PCs
- Supports Apple Silicon MPS or CPU fallback with automatic thermal thread limiting
- Exposes clean HTTP endpoints: GET /health, POST /api/tts
"""
import argparse
import base64
import gc
import io
import json
import os
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MODEL_ID = os.environ.get("VOXCPM2_MODEL_ID", "openbmb/VoxCPM2")
_MODEL = None
_MODEL_LOCK = threading.Lock()
_DEVICE_INFO = {"device": "cpu", "gpuName": "", "vramGb": 0.0, "cudaAvailable": False}


def detect_device():
    global _DEVICE_INFO
    info = {"device": "cpu", "gpuName": "", "vramGb": 0.0, "cudaAvailable": False}
    try:
        import torch
        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            vram = round(props.total_memory / (1024 ** 3), 1)
            info = {
                "device": "cuda",
                "gpuName": props.name,
                "vramGb": vram,
                "cudaAvailable": True,
            }
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            info = {"device": "mps", "gpuName": "Apple Silicon GPU", "vramGb": 0.0, "cudaAvailable": False}
    except Exception:
        pass
    _DEVICE_INFO = info
    return info


def get_model():
    global _MODEL
    if _MODEL is not None:
        return _MODEL
    with _MODEL_LOCK:
        if _MODEL is not None:
            return _MODEL
        import torch
        from voxcpm import VoxCPM

        dev = detect_device()
        print(f"[VoxCPM2] Loading {MODEL_ID} on {dev['device']} ({dev['gpuName'] or 'CPU'})...", flush=True)
        if dev["device"] == "cpu":
            torch.set_num_threads(max(1, min(4, (os.cpu_count() or 2) // 2)))
        _MODEL = VoxCPM.from_pretrained(MODEL_ID)
        print(f"[VoxCPM2] Model ready on {dev['device']}!", flush=True)
        return _MODEL


def synthesize_wav_bytes(text: str, ref_audio_path: str = "", prompt_text: str = "") -> bytes:
    import numpy as np
    import soundfile as sf

    model = get_model()
    kwargs = {"text": text}
    if ref_audio_path and os.path.exists(ref_audio_path):
        if prompt_text:
            kwargs["prompt_wav_path"] = ref_audio_path
            kwargs["prompt_text"] = prompt_text
        else:
            kwargs["reference_wav_path"] = ref_audio_path

    with _MODEL_LOCK:
        wav = model.generate(**kwargs)
        sr = int(getattr(model, "sample_rate", 0) or getattr(getattr(model, "tts_model", None), "sample_rate", 44100) or 44100)
        if hasattr(wav, "detach"):
            wav = wav.detach().cpu().numpy()
        wav = np.asarray(wav, dtype=np.float32).squeeze()
        if wav.ndim > 1:
            wav = wav[0]
        wav = np.clip(wav, -0.99, 0.99)

        try:
            import torch
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass

    buf = io.BytesIO()
    sf.write(buf, wav, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


class VoxHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _send_json(self, code: int, obj: dict):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path in ("/", "/health", "/api/health"):
            self._send_json(200, {
                "online": True,
                "engine": "voxcpm2",
                "modelId": MODEL_ID,
                "modelLoaded": _MODEL is not None,
                **_DEVICE_INFO,
            })
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        if self.path not in ("/api/tts", "/tts", "/synthesize"):
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length)
            body = json.loads(raw.decode("utf-8"))
            text = str(body.get("text") or "").strip()
            if not text:
                self._send_json(400, {"error": "Missing text"})
                return

            ref_path = str(body.get("ref_audio_path") or "").strip()
            ref_b64 = str(body.get("ref_audio_base64") or "").strip()
            prompt_text = str(body.get("prompt_text") or "").strip()
            tmp_ref = ""

            if (not ref_path or not os.path.exists(ref_path)) and ref_b64:
                fd, tmp_ref = tempfile.mkstemp(suffix=".wav", prefix="voxref_")
                with os.fdopen(fd, "wb") as tf:
                    tf.write(base64.b64decode(ref_b64))
                ref_path = tmp_ref

            try:
                wav_bytes = synthesize_wav_bytes(text, ref_path, prompt_text)
            finally:
                if tmp_ref and os.path.exists(tmp_ref):
                    try:
                        os.remove(tmp_ref)
                    except OSError:
                        pass

            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(wav_bytes)))
            self.end_headers()
            self.wfile.write(wav_bytes)
        except Exception as e:
            self._send_json(500, {"error": str(e)})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=7860)
    parser.add_argument("--preload", action="store_true")
    args = parser.parse_args()

    dev = detect_device()
    print(json.dumps({"type": "voxcpm2_starting", "host": args.host, "port": args.port, **dev}), flush=True)
    if args.preload:
        get_model()

    server = ThreadingHTTPServer((args.host, args.port), VoxHandler)
    print(json.dumps({"type": "voxcpm2_ready", "url": f"http://{args.host}:{args.port}", **dev}), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        gc.collect()


if __name__ == "__main__":
    main()
