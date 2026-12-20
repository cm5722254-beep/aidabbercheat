# 🎬 AI Dubber Studio

**AI Dubber Studio** is an open, desktop AI video dubbing, Khmer captioning, anti-copyright video editing, and AI poster design studio built with **Electron + React + Vite + Tailwind CSS + Python + FFmpeg + Faster-Whisper + UVR MDX-Net + Edge TTS + Gemini AI**.

> **កម្មវិធីបញ្ចូលសំឡេងវីដេអូ AI ស្វ័យប្រវត្តិ (AI Dubber Studio)** — បកប្រែ និងបញ្ចូលសំឡេងរឿងភាគជាភាសាខ្មែរធម្មតាដូចមនុស្សពិត មានអារម្មណ៍តាមសាច់រឿង បែងចែកសំឡេងតួប្រុស/ស្រីស្វ័យប្រវត្តិ ដាក់ Subtitle ខ្មែរ (Battambang, Siemreap, NiDA, Moul) កាត់ Copyright បង្កើត Logo/Poster AI និងធ្វើម្តងរាប់ពាន់ភាគ!

---

## ✨ Key Features / មុខងារសំខាន់ៗ

### 1. 🎙️ 100% Zero-Drop AI Video Dubbing (Single Video & Batch Folder)
- **AI Vocal & BGM Separation (`UVR-MDX-NET-Inst_HQ_3`)**: Removes original speech cleanly while preserving background music & sound effects. Optimized with pre-allocated memory buffers and safe CPU thread capping for low-spec PCs.
- **Zero-Drop Speech Recognition (`faster-whisper`)**: Ultra-sensitive Silero VAD + **Voiced-Gap Recovery Pass** that scans uncovered vocal gaps so even 1-word utterances and short interjections (`"hmm"`, `"ah"`, `"huh"`, `"yes"`, `"嗯"`, `"啊"`, `"哈"`) are **never skipped**.
- **Automatic Male / Female Speaker Detection**: YIN (CMNDF) F0 pitch detection with short-utterance padding and neighbor fallback — automatically routes male lines to `Piseth (ពិសិដ្ឋ)` and female lines to `Sreymom (ស្រីមុំ)`.
- **Natural Human Emotional Khmer Translation**:
  - **Drama Human Natural**, **Street / Fierce Casual (`អញ / ហែង`)**, and **Polite (`បាទ / ចាស`)** speaking styles.
  - **Vocal Emotion Detection** (`angry`, `excited`, `sad`, `urgent`, `neutral`) that dynamically modulates TTS speaking rate, pitch, and loudness.
  - **3-Tier Anti-429 Free Translation Cascade** (Google GTX → Google clients5 → MyMemory) + **Official Gemini 3.5 API Key Manager** with live quota counters and automatic HTTP 429 failover.
  - **100% Pure Khmer Script Verification**: Automatically strips stray symbols (`+`, `*`, `#`) and blocks non-Khmer foreign script leaks.
- **Sample-Accurate Streaming Audio Timeline**: Low-RAM (~10 MB) streaming WAV timeline mixer + Edge TTS silence trimming (`silenceremove`) + exact full-duration video export.

### 2. 📁 Batch Folder Dubbing (1,000–2,000+ Episodes)
- Natural numeric episode sorting (`Ep 1`, `Ep 2`, ..., `Ep 2000`), recursive subfolder scanning, pagination, live ETA, **Auto-Resume** (skip already completed episodes), **Pause After Current**, **Retry Failed**, and **Auto-Clean Temp**.

### 3. 🎨 Effects, Khmer Subtitles, Logo & Sponsor Studio
- **Bundled Khmer Fonts** (no manual Windows font installation needed):
  - `Khmer Battambang (បាត់ដំបង)`
  - `Khmer Siemreap (សៀមរាប)`
  - `Khmer NiDA (ខ្មែរ NiDA)`
  - `Khmer Moul (មូល)`
- **Subtitle Presets**: Drama Yellow, TikTok Bold White, Cinema Dark Box, Gold Luxury, Neon Cyan — plus full custom font size, position, outline thickness, and colors (exported with UTF-8 BOM `.srt`).
- **Logo / Watermark & Sponsor Video / Green Screen (`chromakey`)**: Overlay PNG/JPG logos or MP4/MOV sponsor clips with automatic green/blue screen removal, scaling, start time, and loop.
- **Anti-Copyright & Color Grading**: Horizontal mirror flip, zoom %, slim-face framing, edge crop (top/bottom/left/right % to remove hardcoded subtitles), aspect ratio framing (`9:16` TikTok/Reels blurred background, `16:9`, `1:1`, `4:5`), and 6 color grading presets + fine sliders.

### 4. 🖼️ AI Poster Studio & Custom Poster Designer (19,200+ Styles)
- **AI Generator (`Gemini 3.5 Vector Studio` + `Gemini 3.1 Image`)**: Write prompts in Khmer or English; auto-detects logo requests (`1:1` HD PNG) with exact crisp typography and zero watermarks.
- **Custom Poster Designer**: Upload any drama poster and combine **20 Color Moods × 16 Luxury Khmer Text Effects × 12 Pro Frames × 5 Khmer Fonts = 19,200+ unique style combinations**, plus a 1-click **Random Style** generator, Episode/VIP badges, corner logo overlay, and HD PNG export.

### 5. ⚡ Low-Spec PC Friendly & Storage Management
- Runs worker processes at Windows `BELOW_NORMAL_PRIORITY_CLASS` with safe CPU thread caps so low-spec laptops never freeze or overheat.
- **Auto-Clean Temp** after every export + manual **Clear Temp Junk Now** button with live cache size in Settings.
- **Export History** with multi-select, Select All, single-item delete, Clear All, and optional Supabase Google cloud sync.

---

## 🛠️ Tech Stack
- **Frontend**: React 19, Vite 6, Tailwind CSS 4, Lucide Icons
- **Desktop Shell**: Electron 34, Electron Builder (Windows NSIS x64)
- **AI & Media Engine**: Python 3.13, PyInstaller, FFmpeg / FFprobe, `faster-whisper`, `onnxruntime` (UVR MDX-Net HQ3), `edge-tts`, `soundfile`, `numpy`, `deep-translator`
- **Cloud Sync (Optional)**: Supabase Auth (Google OAuth PKCE) + Postgres

---

## 🚀 Development & Build

### Prerequisites
- Node.js 18+
- Python 3.11+ (with virtual environment in `engine/.venv`)

### Run Locally
```bash
npm install
npm run dev
```

### Build Windows Installer (`.exe`)
1. Rebuild the Python engine executable:
   ```powershell
   cd engine
   .\.venv\Scripts\pyinstaller.exe --noconfirm dub_engine.spec
   ```
2. Build the Vite frontend & Windows NSIS installer:
   ```powershell
   npm run dist:win
   ```
   Output: `release/AI-Dubber-Studio-Setup-1.0.0.exe`

---

## 📄 License & Contact
- **License**: MIT — see [LICENSE.txt](LICENSE.txt)
- **Developer**: BongCheatz IT — Telegram: [@BongCheatz_IT](https://t.me/BongCheatz_IT)
