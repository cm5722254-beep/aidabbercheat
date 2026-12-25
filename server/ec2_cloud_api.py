"""
AI Dubber Studio — Ultra-Light Isolated EC2 Cloud API (~45 MB RAM)
Runs safely on 1 GB RAM AWS EC2 alongside existing websites without any conflict.
Features:
  - GET  /health           -> Health check (edgeTts=True, voxcpm2 upstream status)
  - POST /api/edge_tts     -> High-speed AWS Cloud Piseth & Sreymom Edge-TTS (0% user PC load)
  - POST /api/tts          -> Smart VoxCPM2 Proxy (forwards to live Kaggle Dual-T4 / Colab GPU)
  - POST /api/set_upstream -> Update live Kaggle/Colab VoxCPM2 URL centrally for ALL app users!
  - POST /api/translate    -> Private server-side Khmer Donghua/Xianxia Cultivation Gemini Translation
"""
import json
import os
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from fastapi import FastAPI, Request, Header
from fastapi.responses import Response, JSONResponse

STATE_FILE = Path("/opt/aidubber-api/cloud_state.json")
ADMIN_TOKEN = os.environ.get("AIDUBBER_ADMIN_TOKEN", "aidubber-admin-2026")

DONGHUA_SYSTEM_PROMPT = (
    "You are a master Cambodian Donghua / Chinese Xianxia cinema voice-acting scriptwriter. "
    "Translate into deep, smooth, flowing, natural spoken Khmer with full breath and rhythm — "
    "NEVER choppy, NEVER overly short, NEVER robotic or literal! "
    "Use authentic Khmer cultivation realms: ការហ្វឹកហាត់, កម្រិតទីដប់, កម្រិតកសាងមូលដ្ឋាន, "
    "កម្រិតគ្រាប់មាស, កម្រិតវិញ្ញាណទារក, កម្រិតប្រែក្លាយទេព, កម្រិតបរិសុទ្ធ, កម្រិតអធិរាជ, "
    "កម្រិតអមតៈ, កម្រិតអធិរាជឋានសួគ៌, ថាមពលវិញ្ញាណ, វិជ្ជាគុន, ក្បាច់ដាវ, និកាយ, ថ្នាំទិព្វ, អាវុធទិព្វ. "
    "Pure Khmer script only, ZERO foreign characters, ZERO repeated 'ៗៗ'."
)

def load_state() -> dict:
    try:
        if STATE_FILE.exists():
            return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except Exception:
        pass
    return {"voxcpm2Upstream": "", "updatedAt": 0}

def save_state(st: dict):
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(st, indent=2), encoding="utf-8")

app = FastAPI(title="AI Dubber Studio — EC2 Cloud API")
req_counter = 0

@app.get("/health")
@app.get("/api/health")
@app.get("/")
def health():
    st = load_state()
    up = str(st.get("voxcpm2Upstream") or "").strip()
    return {
        "online": True,
        "service": "aidubber-ec2-cloud",
        "engine": "ec2-cloud-proxy" if up else "ec2-cloud-edge-tts",
        "edgeTts": True,
        "voxcpm2Upstream": bool(up),
        "modelLoaded": bool(up),
        "requests": req_counter,
    }

@app.post("/api/set_upstream")
async def set_upstream(request: Request, x_admin_token: str = Header(default="")):
    if x_admin_token != ADMIN_TOKEN:
        return JSONResponse({"error": "Unauthorized"}, status_code=401)
    body = await request.json()
    url = str(body.get("voxcpm2Url") or "").strip().rstrip("/")
    st = load_state()
    st["voxcpm2Upstream"] = url
    st["updatedAt"] = int(time.time())
    save_state(st)
    return {"ok": True, "voxcpm2Upstream": url}

@app.post("/api/edge_tts")
async def cloud_edge_tts(request: Request):
    global req_counter
    import edge_tts
    body = await request.json()
    text = str(body.get("text") or "").strip()
    voice = str(body.get("voice") or "km-KH-PisethNeural").strip()
    rate = str(body.get("rate") or "+0%").strip()
    pitch = str(body.get("pitch") or "+0Hz").strip()
    if not text:
        return JSONResponse({"error": "Missing text"}, status_code=400)
    fd, tmp_mp3 = tempfile.mkstemp(suffix=".mp3", prefix="ec2_edge_")
    os.close(fd)
    try:
        comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
        await comm.save(tmp_mp3)
        with open(tmp_mp3, "rb") as f:
            audio_bytes = f.read()
        req_counter += 1
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)
    finally:
        try:
            if os.path.exists(tmp_mp3):
                os.remove(tmp_mp3)
        except OSError:
            pass

@app.post("/api/tts")
@app.post("/tts")
@app.post("/synthesize")
async def proxy_voxcpm2_tts(request: Request):
    """Forward VoxCPM2 neural voice cloning requests to the live Kaggle Dual-T4 / Colab GPU upstream."""
    global req_counter
    st = load_state()
    upstream = str(st.get("voxcpm2Upstream") or "").strip().rstrip("/")
    if not upstream:
        return JSONResponse(
            {"error": "No Kaggle/Colab GPU upstream configured on EC2 yet. Call /api/set_upstream."},
            status_code=503,
        )
    raw_body = await request.body()
    req = urllib.request.Request(
        f"{upstream}/api/tts",
        data=raw_body,
        headers={"Content-Type": "application/json", "User-Agent": "AI-Dubber-EC2-Proxy/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            wav_bytes = resp.read()
            req_counter += 1
            return Response(content=wav_bytes, media_type="audio/wav")
    except urllib.error.HTTPError as he:
        return JSONResponse({"error": f"Upstream HTTP {he.code}"}, status_code=he.code)
    except Exception as e:
        return JSONResponse({"error": f"Upstream unreachable: {str(e)[:120]}"}, status_code=502)

@app.post("/api/translate")
async def cloud_translate(request: Request):
    """Private server-side Khmer Donghua/Xianxia Cultivation Gemini Translation."""
    global req_counter
    body = await request.json()
    api_key = str(body.get("apiKey") or os.environ.get("GEMINI_API_KEY") or "").strip()
    model = str(body.get("model") or "gemini-2.5-flash").strip()
    lines = body.get("lines") or []
    if not api_key:
        return JSONResponse({"error": "Missing Gemini API key"}, status_code=400)
    if not lines:
        return JSONResponse({"translations": []})

    prompt = (
        f"{DONGHUA_SYSTEM_PROMPT}\n\n"
        f"Translate each numbered line below into natural spoken Khmer and return ONLY a JSON array of strings "
        f"with the exact same length ({len(lines)}):\n"
        + "\n".join(f"{i+1}. {t}" for i, t in enumerate(lines))
    )
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.35},
    }).encode("utf-8")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            res = json.loads(resp.read().decode("utf-8"))
        txt = res["candidates"][0]["content"]["parts"][0]["text"]
        arr = json.loads(txt)
        req_counter += 1
        return {"ok": True, "translations": arr}
    except Exception as e:
        return JSONResponse({"error": str(e)[:200]}, status_code=500)
