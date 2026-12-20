export const TARGET_LANGUAGES = [
  { code: 'km', label: 'Khmer (ខ្មែរ)', defaultVoice: 'auto:km-KH' },
  { code: 'en', label: 'English', defaultVoice: 'auto:en-US' },
  { code: 'vi', label: 'Vietnamese (Tiếng Việt)', defaultVoice: 'vi-VN-NamMinhNeural' },
  { code: 'zh-CN', label: 'Chinese (中文)', defaultVoice: 'zh-CN-YunxiNeural' },
  { code: 'ja', label: 'Japanese (日本語)', defaultVoice: 'ja-JP-KeitaNeural' },
  { code: 'ko', label: 'Korean (한국어)', defaultVoice: 'ko-KR-InJoonNeural' },
  { code: 'fr', label: 'French (Français)', defaultVoice: 'fr-FR-HenriNeural' },
];

export const VOICE_CATALOG = [
  // Auto Dual-Voice (Male + Female Speaker Detection)
  { id: 'auto:km-KH', name: 'Auto ប្រុស/ស្រី (ពិសិដ្ឋ + ស្រីមុំ)', lang: 'km', langLabel: 'Khmer Auto', gender: 'Male & Female', engine: 'Auto Gender AI', sample: 'សួស្តី! ប្រព័ន្ធនឹងចាប់សំឡេងតួប្រុសដាក់ពិសិដ្ឋ និងតួស្រីដាក់ស្រីមុំដោយស្វ័យប្រវត្តិ។' },
  { id: 'auto:en-US', name: 'Auto Male/Female (Andrew + Aria)', lang: 'en', langLabel: 'English Auto', gender: 'Male & Female', engine: 'Auto Gender AI', sample: 'Hello! The system automatically matches male and female voices.' },

  // Khmer (Free Edge TTS)
  { id: 'km-KH-PisethNeural', name: 'Piseth (ពិសិដ្ឋ)', lang: 'km', langLabel: 'Khmer', gender: 'Male', engine: 'Edge TTS (Free)', sample: 'សួស្តី! នេះគឺជាសំឡេងបញ្ចូលវីដេអូភាសាខ្មែរពី AI Dubber Studio។' },
  { id: 'km-KH-SreymomNeural', name: 'Sreymom (ស្រីមុំ)', lang: 'km', langLabel: 'Khmer', gender: 'Female', engine: 'Edge TTS (Free)', sample: 'សួស្តី! នេះគឺជាសំឡេងបញ្ចូលវីដេអូភាសាខ្មែរពី AI Dubber Studio។' },

  // English (Free Edge TTS)
  { id: 'en-US-AndrewNeural', name: 'Andrew (Warm Male)', lang: 'en', langLabel: 'English', gender: 'Male', engine: 'Edge TTS (Free)', sample: 'Hello! Welcome to AI Dubber Studio. Your video dubbing is ready.' },
  { id: 'en-US-AriaNeural', name: 'Aria (Natural Female)', lang: 'en', langLabel: 'English', gender: 'Female', engine: 'Edge TTS (Free)', sample: 'Hello! Welcome to AI Dubber Studio. Your video dubbing is ready.' },
  { id: 'en-US-GuyNeural', name: 'Guy (Narrator)', lang: 'en', langLabel: 'English', gender: 'Male', engine: 'Edge TTS (Free)', sample: 'Hello! Welcome to AI Dubber Studio. Your video dubbing is ready.' },
  { id: 'en-US-JennyNeural', name: 'Jenny (Friendly)', lang: 'en', langLabel: 'English', gender: 'Female', engine: 'Edge TTS (Free)', sample: 'Hello! Welcome to AI Dubber Studio. Your video dubbing is ready.' },

  // Vietnamese, Chinese, Japanese, Korean, French (Free Edge TTS)
  { id: 'vi-VN-NamMinhNeural', name: 'Nam Minh (Male)', lang: 'vi', langLabel: 'Vietnamese', gender: 'Male', engine: 'Edge TTS (Free)', sample: 'Xin chào, đây là giọng lồng tiếng từ AI Dubber Studio.' },
  { id: 'vi-VN-HoaiMyNeural', name: 'Hoai My (Female)', lang: 'vi', langLabel: 'Vietnamese', gender: 'Female', engine: 'Edge TTS (Free)', sample: 'Xin chào, đây là giọng lồng tiếng từ AI Dubber Studio.' },
  { id: 'zh-CN-YunxiNeural', name: 'Yunxi (Male)', lang: 'zh-CN', langLabel: 'Chinese', gender: 'Male', engine: 'Edge TTS (Free)', sample: '你好，欢迎使用 AI Dubber Studio 视频配音。' },
  { id: 'zh-CN-XiaoxiaoNeural', name: 'Xiaoxiao (Female)', lang: 'zh-CN', langLabel: 'Chinese', gender: 'Female', engine: 'Edge TTS (Free)', sample: '你好，欢迎使用 AI Dubber Studio 视频配音。' },
  { id: 'ja-JP-KeitaNeural', name: 'Keita (Male)', lang: 'ja', langLabel: 'Japanese', gender: 'Male', engine: 'Edge TTS (Free)', sample: 'こんにちは、AI Dubber Studio へようこそ。' },
  { id: 'ja-JP-NanamiNeural', name: 'Nanami (Female)', lang: 'ja', langLabel: 'Japanese', gender: 'Female', engine: 'Edge TTS (Free)', sample: 'こんにちは、AI Dubber Studio へようこそ。' },
  { id: 'ko-KR-InJoonNeural', name: 'InJoon (Male)', lang: 'ko', langLabel: 'Korean', gender: 'Male', engine: 'Edge TTS (Free)', sample: '안녕하세요, AI Dubber Studio 입니다.' },
  { id: 'ko-KR-SunHiNeural', name: 'SunHi (Female)', lang: 'ko', langLabel: 'Korean', gender: 'Female', engine: 'Edge TTS (Free)', sample: '안녕하세요, AI Dubber Studio 입니다.' },
  { id: 'fr-FR-HenriNeural', name: 'Henri (Male)', lang: 'fr', langLabel: 'French', gender: 'Male', engine: 'Edge TTS (Free)', sample: 'Bonjour, bienvenue dans AI Dubber Studio.' },

  // Official Gemini TTS Voices (Multilingual including Khmer — requires Gemini API Key)
  { id: 'gemini:Puck', name: 'Gemini Puck (Upbeat Male)', lang: 'multi', langLabel: 'Multilingual', gender: 'Male', engine: 'Gemini API', sample: 'សួស្តី! នេះគឺជាសំឡេង Gemini AI សម្រាប់បញ្ចូលសំឡេងវីដេអូ។' },
  { id: 'gemini:Kore', name: 'Gemini Kore (Clear Female)', lang: 'multi', langLabel: 'Multilingual', gender: 'Female', engine: 'Gemini API', sample: 'សួស្តី! នេះគឺជាសំឡេង Gemini AI សម្រាប់បញ្ចូលសំឡេងវីដេអូ។' },
  { id: 'gemini:Fenrir', name: 'Gemini Fenrir (Deep Male)', lang: 'multi', langLabel: 'Multilingual', gender: 'Male', engine: 'Gemini API', sample: 'សួស្តី! នេះគឺជាសំឡេង Gemini AI សម្រាប់បញ្ចូលសំឡេងវីដេអូ។' },
  { id: 'gemini:Aoede', name: 'Gemini Aoede (Warm Female)', lang: 'multi', langLabel: 'Multilingual', gender: 'Female', engine: 'Gemini API', sample: 'សួស្តី! នេះគឺជាសំឡេង Gemini AI សម្រាប់បញ្ចូលសំឡេងវីដេអូ។' },
  { id: 'gemini:Charon', name: 'Gemini Charon (Narrator)', lang: 'multi', langLabel: 'Multilingual', gender: 'Male', engine: 'Gemini API', sample: 'សួស្តី! នេះគឺជាសំឡេង Gemini AI សម្រាប់បញ្ចូលសំឡេងវីដេអូ។' },
  { id: 'gemini:Zephyr', name: 'Gemini Zephyr (Bright Female)', lang: 'multi', langLabel: 'Multilingual', gender: 'Female', engine: 'Gemini API', sample: 'សួស្តី! នេះគឺជាសំឡេង Gemini AI សម្រាប់បញ្ចូលសំឡេងវីដេអូ។' },
];

export function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

export function parseSrt(content, defaultVoice = 'km-KH-PisethNeural') {
  const blocks = content.replace(/\r\n/g, '\n').trim().split(/\n\s*\n/);
  const toSec = (t) => {
    const m = t.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  };
  const segs = [];
  let idx = 1;
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const [sStr, eStr] = lines[timeLineIdx].split('-->');
    const text = lines.slice(timeLineIdx + 1).join(' ');
    segs.push({
      id: idx++,
      start: Number(toSec(sStr).toFixed(3)),
      end: Number(toSec(eStr).toFixed(3)),
      text,
      translated: text,
      voice: defaultVoice,
      audioPath: '',
    });
  }
  return segs;
}

export function serializeSrt(segments, useTranslated = true) {
  const fmt = (sec) => {
    const ms = Math.round(Math.max(0, sec) * 1000);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const rem = ms % 1000;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
  };
  return segments
    .map((seg, i) => {
      const txt = ((useTranslated ? seg.translated : seg.text) || seg.text || '').trim();
      return `${i + 1}\n${fmt(seg.start)} --> ${fmt(seg.end)}\n${txt}`;
    })
    .join('\n\n');
}
