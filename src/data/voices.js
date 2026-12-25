export const TARGET_LANGUAGES = [
  { code: 'km', label: 'Khmer (ខ្មែរ)', defaultVoice: 'auto:voxcpm2-cast' },
  { code: 'en', label: 'English', defaultVoice: 'auto:en-US' },
  { code: 'vi', label: 'Vietnamese (Tiếng Việt)', defaultVoice: 'vi-VN-NamMinhNeural' },
  { code: 'zh-CN', label: 'Chinese (中文)', defaultVoice: 'zh-CN-YunxiNeural' },
  { code: 'ja', label: 'Japanese (日本語)', defaultVoice: 'ja-JP-KeitaNeural' },
  { code: 'ko', label: 'Korean (한국어)', defaultVoice: 'ko-KR-InJoonNeural' },
  { code: 'fr', label: 'French (Français)', defaultVoice: 'fr-FR-HenriNeural' },
];

export const VOICE_CATALOG = [
  // Curated 6-Voice Donghua / Chinese Anime Master Cast (4 Male + 2 Female — exact role lock!)
  { id: 'auto:donghua-cast', name: 'Auto Cast ដុងហ័រ / Anime (6 សំឡេងពិសេស: តួឯកប្រុស + ព្រះតេជគុណ + អ្នកនិទានរឿង + សិស្សប្អូន + ព្រះនាងធំ + មិត្តស្រី)', lang: 'km', langLabel: 'Donghua Cast 6×', gender: 'Curated 6-Voice Cast', engine: 'Donghua VoxCPM2 Prompt-Clone', sample: 'សួស្តី! ប្រព័ន្ធប្រើសំឡេងដុងហ័រពិសេស ៦ តួអង្គតាមមុខតួអង្គផ្ទាល់៖ តួឯកប្រុស, ព្រះតេជគុណ, អ្នកនិទានរឿង, សិស្សប្អូន, ព្រះនាងធំ-ទេពធីតាធំ និង មិត្តភក្តិតួស្រី!' },
  // Cross-Lingual Zero-Shot Original Actor Voice Cloning (Original Actor Tone -> Speaks Khmer!)
  { id: 'auto:clone-original', name: 'Clone សំឡេងតួអង្គដើមផ្ទាល់ (Original Actor → ខ្មែរ)', lang: 'km', langLabel: 'Original Actor Clone', gender: 'Exact Original Actors', engine: 'VoxCPM2 Zero-Shot', sample: 'សួស្តី! ប្រព័ន្ធនឹងកាត់យកសំឡេងតួអង្គដើមក្នុងរឿងផ្ទាល់ ហើយ Clone ឱ្យតួអង្គនីមួយៗនិយាយភាសាខ្មែរ ដោយរក្សាទឹកដមសំឡេងដើម ១០០%!' },
  // Auto Multi-Character Unique Voice Clone Cast (No duplicate voices per character!)
  { id: 'auto:voxcpm2-cast', name: 'Auto Cast 33 Voice Clone (មួយតួអង្គមួយសំឡេង មិនជាន់គ្នា)', lang: 'km', langLabel: 'Auto Cast 33×', gender: 'Unique Per Character', engine: 'VoxCPM2 / Fast CPU Auto', sample: 'សួស្តី! ប្រព័ន្ធនឹងចាប់តួអង្គនីមួយៗក្នុងសាច់រឿង ហើយដាក់សំឡេង Clone ខុសៗគ្នា មួយតួអង្គមួយសំឡេង មិនឱ្យជាន់គ្នាឡើយ។' },
  { id: 'auto:km-KH-drama', name: 'Auto 9 តួអង្គរឿងភាគ (Multi-Character Cast AI)', lang: 'km', langLabel: 'Khmer Auto 9×', gender: 'All Characters', engine: 'Cloud Multi-Cast AI', sample: 'សួស្តី! ប្រព័ន្ធនឹងបែងចែកសំឡេងតួឯក លោកប្រធាន លោកតា លោកយាយ និងក្មេងតូចដោយស្វ័យប្រវត្តិ។' },
  { id: 'auto:km-KH', name: 'Auto ប្រុស/ស្រី (ពិសិដ្ឋ + ស្រីមុំ)', lang: 'km', langLabel: 'Khmer Auto', gender: 'Male & Female', engine: 'Auto Gender AI', sample: 'សួស្តី! ប្រព័ន្ធនឹងចាប់សំឡេងតួប្រុសដាក់ពិសិដ្ឋ និងតួស្រីដាក់ស្រីមុំដោយស្វ័យប្រវត្តិ។' },
  { id: 'auto:en-US', name: 'Auto Male/Female (Andrew + Aria)', lang: 'en', langLabel: 'English Auto', gender: 'Male & Female', engine: 'Auto Gender AI', sample: 'Hello! The system automatically matches male and female voices.' },

  // Khmer (Free Edge TTS — Standard & Drama Character Voices)
  { id: 'km-KH-PisethNeural', name: 'Piseth (ពិសិដ្ឋ - ស្តង់ដារ)', lang: 'km', langLabel: 'Khmer', gender: 'Male', engine: 'Edge TTS (Online)', sample: 'សួស្តី! នេះគឺជាសំឡេងបញ្ចូលវីដេអូភាសាខ្មែរពី AI Dubber Studio។' },
  { id: 'km-KH-SreymomNeural', name: 'Sreymom (ស្រីមុំ - ស្តង់ដារ)', lang: 'km', langLabel: 'Khmer', gender: 'Female', engine: 'Edge TTS (Online)', sample: 'សួស្តី! នេះគឺជាសំឡេងបញ្ចូលវីដេអូភាសាខ្មែរពី AI Dubber Studio។' },
  { id: 'char:km_hero_male', name: 'តួឯកប្រុស (Drama Hero)', lang: 'km', langLabel: 'Khmer Drama', gender: 'Male', engine: 'Studio Character AI', sample: 'កុំភ័យអី! មានបងនៅទីនេះហើយ គ្មានអ្នកណាហ៊ានធ្វើបាបអូនទេ។' },
  { id: 'char:km_heroine_female', name: 'តួឯកស្រី (Drama Heroine)', lang: 'km', langLabel: 'Khmer Drama', gender: 'Female', engine: 'Studio Character AI', sample: 'បងពិតជាមកជួយអូនមែនឬ? អូនស្មានតែបងភ្លេចអូនហើយតើ!' },
  { id: 'char:km_boss_deep', name: 'លោកប្រធាន / តួធំ (Deep Boss)', lang: 'km', langLabel: 'Khmer Drama', gender: 'Male', engine: 'Studio Character AI', sample: 'រឿងនេះខ្ញុំជាអ្នកសម្រេចចិត្ត កុំឱ្យមានកំហុសឱ្យសោះ។' },
  { id: 'char:km_narrator', name: 'អ្នកនិទានរឿង (Storyteller)', lang: 'km', langLabel: 'Khmer Drama', gender: 'Male', engine: 'Studio Character AI', sample: 'កាលពីដប់ឆ្នាំមុន រឿងរ៉ាវដ៏អាថ៌កំបាំងមួយបានចាប់ផ្តើមឡើង។' },
  { id: 'char:km_young_prince', name: 'តួប្រុសក្មេង / ព្រះអង្គម្ចាស់', lang: 'km', langLabel: 'Khmer Drama', gender: 'Male', engine: 'Studio Character AI', sample: 'ហេ! ចាំខ្ញុំផង ខ្ញុំក៏ចង់ទៅជាមួយដែរ!' },
  { id: 'char:km_sweet_girl', name: 'ក្មេងស្រីផ្អែមល្ហែម / ប្អូនស្រី', lang: 'km', langLabel: 'Khmer Drama', gender: 'Female', engine: 'Studio Character AI', sample: 'បងប្រុស! ថ្ងៃនេះបងទិញអ្វីមកផ្ញើប្អូនដែរអត់?' },
  { id: 'char:km_elder_male', name: 'លោកតា / ឪពុកចាស់ (Elder Male)', lang: 'km', langLabel: 'Khmer Drama', gender: 'Male', engine: 'Studio Character AI', sample: 'កូនអើយ ធ្វើអ្វីក៏ត្រូវគិតឱ្យបានវែងឆ្ងាយផងណា។' },
  { id: 'char:km_elder_female', name: 'លោកយាយ / ម្តាយចាស់ (Elder Female)', lang: 'km', langLabel: 'Khmer Drama', gender: 'Female', engine: 'Studio Character AI', sample: 'ចៅសម្លាញ់ ម៉េចមិនទាន់សម្រាកទៀត យប់ជ្រៅហើយណា។' },
  { id: 'char:km_child', name: 'ក្មេងតូច (Child Voice)', lang: 'km', langLabel: 'Khmer Drama', gender: 'Female', engine: 'Studio Character AI', sample: 'ម៉ាក់ៗ មើលនោះហ្ន៎ ស្អាតណាស់!' },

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
