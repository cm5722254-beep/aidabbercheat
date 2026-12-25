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
from fastapi import FastAPI, Request, Header, UploadFile, File, Form
from fastapi.responses import FileResponse
from fastapi.responses import Response, JSONResponse
from fastapi.middleware.cors import CORSMiddleware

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
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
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


@app.post("/api/ping")
async def client_ping(request: Request):
    body = await request.json()
    email = str(body.get("email") or "guest").strip().lower()[:120]
    name = str(body.get("name") or email.split("@")[0]).strip()[:80]
    ver = str(body.get("version") or "1.2.6").strip()[:24]
    now = int(time.time())
    st = load_state()
    users = st.setdefault("users", {})
    prev = users.get(email, {})
    users[email] = {
        "email": email,
        "name": name,
        "version": ver,
        "tier": prev.get("tier", "vip"),
        "blocked": bool(prev.get("blocked", False)),
        "lastSeen": now,
    }
    # Keep state compact (max 500 users)
    if len(users) > 500:
        oldest = sorted(users.items(), key=lambda kv: kv[1].get("lastSeen", 0))[: len(users) - 500]
        for k, _ in oldest:
            users.pop(k, None)
    save_state(st)
    return {
        "ok": True,
        "blocked": bool(users[email]["blocked"]),
        "tier": users[email]["tier"],
        "announcement": str(st.get("announcement") or ""),
        "announcementType": str(st.get("announcementType") or "info"),
    }


@app.get("/api/admin/overview")
async def admin_overview(x_admin_token: str = Header(default="")):
    if x_admin_token != ADMIN_TOKEN:
        return JSONResponse({"error": "Invalid Admin Token"}, status_code=401)
    st = load_state()
    now = int(time.time())
    users_map = st.get("users") or {}
    user_list = sorted(users_map.values(), key=lambda u: u.get("lastSeen", 0), reverse=True)
    online_count = sum(1 for u in user_list if now - int(u.get("lastSeen", 0)) <= 180)
    return {
        "ok": True,
        "voxcpm2Upstream": str(st.get("voxcpm2Upstream") or ""),
        "announcement": str(st.get("announcement") or ""),
        "announcementType": str(st.get("announcementType") or "info"),
        "onlineCount": online_count,
        "totalUsers": len(user_list),
        "requests": req_counter,
        "users": user_list,
    }


@app.post("/api/admin/broadcast")
async def admin_broadcast(request: Request, x_admin_token: str = Header(default="")):
    if x_admin_token != ADMIN_TOKEN:
        return JSONResponse({"error": "Invalid Admin Token"}, status_code=401)
    body = await request.json()
    st = load_state()
    st["announcement"] = str(body.get("announcement") or "").strip()[:300]
    st["announcementType"] = str(body.get("announcementType") or "info").strip()
    save_state(st)
    return {"ok": True, "announcement": st["announcement"], "announcementType": st["announcementType"]}


@app.post("/api/admin/user_status")
async def admin_user_status(request: Request, x_admin_token: str = Header(default="")):
    if x_admin_token != ADMIN_TOKEN:
        return JSONResponse({"error": "Invalid Admin Token"}, status_code=401)
    body = await request.json()
    email = str(body.get("email") or "").strip().lower()
    if not email:
        return JSONResponse({"error": "Missing email"}, status_code=400)
    st = load_state()
    users = st.setdefault("users", {})
    cur = users.get(email, {"email": email, "name": email.split("@")[0], "version": "-", "lastSeen": 0})
    if "blocked" in body:
        cur["blocked"] = bool(body["blocked"])
    if "tier" in body:
        cur["tier"] = str(body["tier"])
    users[email] = cur
    save_state(st)
    return {"ok": True, "user": cur}

import base64
import subprocess
import uuid
import edge_tts

MOBILE_JOBS_DIR = Path("/tmp/aidubber_mobile_jobs")
MOBILE_JOBS_DIR.mkdir(parents=True, exist_ok=True)


def _cleanup_old_mobile_jobs():
    now = time.time()
    for f in MOBILE_JOBS_DIR.glob("*"):
        try:
            if now - f.stat().st_mtime > 1800:
                f.unlink()
        except Exception:
            pass


def _gemini_analyze_audio(audio_mp3_path: str, api_key: str, prompt: str) -> str:
    b64 = base64.b64encode(Path(audio_mp3_path).read_bytes()).decode("ascii")
    payload = {
        "contents": [
            {
                "parts": [
                    {"inline_data": {"mime_type": "audio/mp3", "data": b64}},
                    {"text": prompt},
                ]
            }
        ],
        "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json"},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key={api_key}"
    # Try gemini-3.5-flash-lite first, fallback to gemini-2.5-flash
    for mdl in ("gemini-3.5-flash-lite", "gemini-2.5-flash"):
        try:
            req = urllib.request.Request(
                f"https://generativelanguage.googleapis.com/v1beta/models/{mdl}:generateContent?key={api_key}",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=90) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = data["candidates"][0]["content"]["parts"][0]["text"]
                return txt.strip()
        except Exception as e:
            last_err = e
    raise RuntimeError(f"Gemini API error: {last_err}")


@app.post("/api/mobile/dub")
async def mobile_dub(
    file: UploadFile = File(...),
    geminiApiKey: str = Form(...),
    voice: str = Form("auto:gender"),
    dialogueStyle: str = Form("donghua"),
    glossary: str = Form(""),
    bgmVolume: float = Form(0.25),
    hardsubBlur: str = Form("0"),
    antiCopyright: str = Form("0"),
):
    _cleanup_old_mobile_jobs()
    job_id = uuid.uuid4().hex[:12]
    in_vid = MOBILE_JOBS_DIR / f"{job_id}_in.mp4"
    aud_mp3 = MOBILE_JOBS_DIR / f"{job_id}_aud.mp3"
    dub_mp3 = MOBILE_JOBS_DIR / f"{job_id}_dub.mp3"
    out_vid = MOBILE_JOBS_DIR / f"{job_id}_out.mp4"
    try:
        in_vid.write_bytes(await file.read())
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(in_vid), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", str(aud_mp3)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60,
        )
        prompt = (
            f"{DONGHUA_SYSTEM_PROMPT}\n"
            f"Style: {dialogueStyle}. Glossary:\n{glossary}\n"
            "Listen to this audio and translate all spoken dialogue into natural flowing Khmer. "
            'Return STRICT JSON: {"lines":[{"speakerGender":"male|female","translated":"<Khmer sentence>"}]}'
        )
        raw_json = _gemini_analyze_audio(str(aud_mp3), geminiApiKey.strip(), prompt)
        parsed = json.loads(raw_json.replace("```json", "").replace("```", "").strip())
        lines = parsed.get("lines") or []
        if not lines:
            return JSONResponse({"ok": False, "error": "រកមិនឃើញការនិយាយក្នុងវីដេអូនេះទេ។"}, status_code=400)

        full_khmer = " ".join(str(x.get("translated") or "").strip() for x in lines if str(x.get("translated") or "").strip())
        chosen_voice = voice if voice.startswith("km-KH-") else (
            "km-KH-SreymomNeural" if (lines[0].get("speakerGender") == "female") else "km-KH-PisethNeural"
        )
        comm = edge_tts.Communicate(text=full_khmer, voice=chosen_voice, rate="+4%")
        await comm.save(str(dub_mp3))

        vf_parts = []
        if hardsubBlur == "1":
            vf_parts.append("split[a][b];[b]crop=iw:ih*0.14:0:ih*0.82,boxblur=12:2[bl];[a][bl]overlay=0:H*0.82")
        if antiCopyright == "1":
            vf_parts.append("scale=iw*1.04:ih*1.04,crop=iw/1.04:ih/1.04,eq=contrast=1.05:saturation=1.1")

        bgm_v = max(0.0, min(0.7, float(bgmVolume)))
        cmd = [
            "ffmpeg", "-y", "-i", str(in_vid), "-i", str(dub_mp3),
            "-filter_complex", f"[0:a]volume={bgm_v}[a0];[1:a]volume=1.15[a1];[a0][a1]amix=inputs=2:duration=first:dropout_transition=2[aout]",
            "-map", "0:v:0", "-map", "[aout]",
        ]
        if vf_parts:
            cmd += ["-vf", ",".join(vf_parts), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24"]
        else:
            cmd += ["-c:v", "copy"]
        cmd += ["-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out_vid)]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
        return {"ok": True, "downloadUrl": f"/api/mobile/download/{job_id}", "lines": lines}
    except Exception as e:
        return JSONResponse({"ok": False, "error": str(e)}, status_code=500)
    finally:
        for tmp in (in_vid, aud_mp3, dub_mp3):
            try:
                if tmp.exists():
                    tmp.unlink()
            except Exception:
                pass


@app.post("/api/mobile/recap")
async def mobile_recap(
    file: UploadFile = File(...),
    geminiApiKey: str = Form(...),
    voice: str = Form("km-KH-PisethNeural"),
    style: str = Form("donghua_epic"),
):
    _cleanup_old_mobile_jobs()
    job_id = uuid.uuid4().hex[:12]
    in_vid = MOBILE_JOBS_DIR / f"{job_id}_in.mp4"
    aud_mp3 = MOBILE_JOBS_DIR / f"{job_id}_aud.mp3"
    dub_mp3 = MOBILE_JOBS_DIR / f"{job_id}_dub.mp3"
    out_vid = MOBILE_JOBS_DIR / f"{job_id}_out.mp4"
    try:
        in_vid.write_bytes(await file.read())
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(in_vid), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", str(aud_mp3)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60,
        )
        prompt = (
            f"{DONGHUA_SYSTEM_PROMPT}\n"
            f"Recap Style: {style}. Listen to the full audio and write a thrilling, viral Khmer storytelling recap narration "
            'with a strong hook. Return STRICT JSON: {"hookTitle":"<Khmer title>","narration":"<Full smooth Khmer recap paragraph>"}'
        )
        raw_json = _gemini_analyze_audio(str(aud_mp3), geminiApiKey.strip(), prompt)
        parsed = json.loads(raw_json.replace("```json", "").replace("```", "").strip())
        hook = str(parsed.get("hookTitle") or "សង្ខេបរឿងពិសេស").strip()
        narration = str(parsed.get("narration") or "").strip()
        if not narration:
            return JSONResponse({"ok": False, "error": "AI មិនអាចបង្កើត Script សង្ខេបបានទេ។"}, status_code=400)

        chosen_voice = voice if voice.startswith("km-KH-") else "km-KH-PisethNeural"
        comm = edge_tts.Communicate(text=narration, voice=chosen_voice, rate="+5%")
        await comm.save(str(dub_mp3))

        cmd = [
            "ffmpeg", "-y", "-i", str(in_vid), "-i", str(dub_mp3),
            "-filter_complex", "[0:a]volume=0.22[a0];[1:a]volume=1.18[a1];[a0][a1]amix=inputs=2:duration=first:dropout_transition=2[aout]",
            "-map", "0:v:0", "-map", "[aout]", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out_vid),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
        return {"ok": True, "downloadUrl": f"/api/mobile/download/{job_id}", "hookTitle": hook, "narration": narration}
    except Exception as e:
        return JSONResponse({"ok": False, "error": str(e)}, status_code=500)
    finally:
        for tmp in (in_vid, aud_mp3, dub_mp3):
            try:
                if tmp.exists():
                    tmp.unlink()
            except Exception:
                pass


@app.get("/api/mobile/download/{job_id}")
async def mobile_download(job_id: str):
    safe_id = "".join(c for c in job_id if c.isalnum())
    out_vid = MOBILE_JOBS_DIR / f"{safe_id}_out.mp4"
    if not out_vid.exists():
        return JSONResponse({"error": "File expired or not found"}, status_code=404)
    return FileResponse(str(out_vid), media_type="video/mp4", filename=f"AI_Dubber_{safe_id}.mp4")
