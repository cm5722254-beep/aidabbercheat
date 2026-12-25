# ==============================================================================
# AI Dubber Studio — FREE Google Colab T4 GPU VoxCPM2 Voice Cloning Server
# ==============================================================================
# Instructions:
#   1. Open https://colab.research.google.com -> New Notebook
#   2. Click Runtime -> Change runtime type -> T4 GPU -> Save
#   3. Paste this entire script into Cell 1 and press Run (Shift+Enter)
#   4. Copy the printed "https://xxxx.trycloudflare.com" URL
#   5. Paste into AI Dubber Studio -> Voice Library -> VoxCPM2 Server URL -> Test Server!
# ==============================================================================

import os, sys, subprocess, time, re, io, base64, tempfile, threading, json

# 1. Install dependencies + Cloudflare Quick Tunnel (NO token / NO account required!)
print("📦 Installing open-source VoxCPM2 + FastAPI + Cloudflared...")
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--upgrade", "voxcpm", "soundfile", "fastapi", "uvicorn", "numpy"], check=True)
if not os.path.exists("/usr/local/bin/cloudflared"):
    subprocess.run(["wget", "-q", "-O", "/usr/local/bin/cloudflared", "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"], check=True)
    os.chmod("/usr/local/bin/cloudflared", 0o755)

import torch
import numpy as np
import soundfile as sf
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import Response, JSONResponse
from voxcpm import VoxCPM

# 2. Load official open-source VoxCPM2 model on Colab T4 GPU
MODEL_ID = "openbmb/VoxCPM2"
assert torch.cuda.is_available(), "❌ Please enable GPU: Runtime -> Change runtime type -> T4 GPU!"
gpu_name = torch.cuda.get_device_name(0)
vram_gb = round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 1)
print(f"🚀 Loading {MODEL_ID} on {gpu_name} ({vram_gb} GB VRAM)...")
model = VoxCPM.from_pretrained(MODEL_ID)
model_lock = threading.Lock()
print(f"✅ {MODEL_ID} loaded & ready on {gpu_name}!")

# 3. Build FastAPI server compatible 100% with AI Dubber Studio (/health + /api/tts)
app = FastAPI(title="AI Dubber Studio — VoxCPM2 Cloud GPU Server")

@app.get("/health")
@app.get("/api/health")
@app.get("/")
def health():
    return {
        "online": True,
        "engine": "voxcpm2-colab",
        "modelId": MODEL_ID,
        "device": "cuda",
        "gpuName": gpu_name,
        "vramGb": vram_gb,
        "modelLoaded": True,
    }

@app.post("/api/tts")
@app.post("/tts")
@app.post("/synthesize")
async def tts(request: Request):
    body = await request.json()
    text = str(body.get("text") or "").strip()
    if not text:
        return JSONResponse({"error": "Missing text"}, status_code=400)

    ref_b64 = str(body.get("ref_audio_base64") or "").strip()
    prompt_text = str(body.get("prompt_text") or "").strip()
    tmp_ref = ""

    if ref_b64:
        fd, tmp_ref = tempfile.mkstemp(suffix=".wav", prefix="colab_ref_")
        with os.fdopen(fd, "wb") as f:
            f.write(base64.b64decode(ref_b64))

    try:
        kwargs = {"text": text}
        if tmp_ref and os.path.exists(tmp_ref):
            if prompt_text:
                kwargs["prompt_wav_path"] = tmp_ref
                kwargs["prompt_text"] = prompt_text
            else:
                kwargs["reference_wav_path"] = tmp_ref

        with model_lock:
            wav = model.generate(**kwargs)
            sr = int(getattr(model, "sample_rate", 0) or getattr(getattr(model, "tts_model", None), "sample_rate", 44100) or 44100)
            if hasattr(wav, "detach"):
                wav = wav.detach().cpu().numpy()
            wav = np.asarray(wav, dtype=np.float32).squeeze()
            if wav.ndim > 1:
                wav = wav[0]
            wav = np.clip(wav, -0.99, 0.99)
            torch.cuda.empty_cache()

        buf = io.BytesIO()
        sf.write(buf, wav, sr, format="WAV", subtype="PCM_16")
        return Response(content=buf.getvalue(), media_type="audio/wav")
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)
    finally:
        if tmp_ref and os.path.exists(tmp_ref):
            try:
                os.remove(tmp_ref)
            except OSError:
                pass

# 4. Start Uvicorn in background thread + open free public Cloudflare Tunnel URL
threading.Thread(
    target=lambda: uvicorn.run(app, host="127.0.0.1", port=7860, log_level="warning"),
    daemon=True,
).start()
time.sleep(2)

tunnel = subprocess.Popen(
    ["/usr/local/bin/cloudflared", "tunnel", "--url", "http://127.0.0.1:7860"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)

public_url = ""
print("🌐 Starting free public HTTPS tunnel (Cloudflare)...")
for line in tunnel.stdout:
    m = re.search(r"https://[a-zA-Z0-9\-]+\.trycloudflare\.com", line)
    if m:
        public_url = m.group(0)
        print("\n" + "=" * 72)
        print(f"🔥 COPY THIS URL INTO AI DUBBER STUDIO (Voice Library -> VoxCPM2 Server URL):")
        print(f"   {public_url}")
        print("=" * 72 + "\n")
        break

# Keep Colab cell alive so tunnel stays connected
print("⚡ Server is LIVE! Keep this Colab tab open while dubbing in AI Dubber Studio.")
try:
    while True:
        time.sleep(30)
except KeyboardInterrupt:
    tunnel.terminate()
    print("Server stopped.")
