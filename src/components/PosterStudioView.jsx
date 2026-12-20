import React, { useState } from 'react';
import {
  Sparkles,
  Download,
  Loader2,
  Image as ImageIcon,
  Wand2,
  KeyRound,
  ExternalLink,
  CheckCircle2,
  Layers,
  Paintbrush,
} from 'lucide-react';
import PosterDesignerTab from './PosterDesignerTab';

const POSTER_STYLES = [
  { id: 'logo_design', label: 'Logo / Brand Emblem', desc: 'Clean vector logo (no faces)' },
  { id: 'drama_poster', label: 'Drama Movie Poster', desc: 'Cinematic film lighting' },
  { id: 'tiktok_cover', label: 'TikTok / Reels Cover', desc: 'Vibrant vertical drama' },
  { id: 'sponsor_ad', label: 'Sponsor Product Ad', desc: 'Luxury commercial poster' },
  { id: 'youtube_thumb', label: 'YouTube Thumbnail', desc: 'High-contrast bold cover' },
  { id: 'cinema_neon', label: 'Cinema Neon Art', desc: 'Moody neon volumetric' },
];

const ASPECT_RATIOS = ['9:16', '16:9', '1:1', '3:4', '4:3'];

const QUICK_PROMPTS = [
  'បង្កើត Poster រឿងភាគចិនបុរាណ តួប្រុសសង្ហាឈរកាន់ដាវក្រោមពន្លឺព្រះច័ន្ទ និងតួស្រីស្លៀកឈុតក្រហម បែបភាពយន្ត',
  'Poster ផ្សព្វផ្សាយផលិតផលថែរក្សាសម្រស់ ពន្លឺមាសប្រណីត ស្អាតទាក់ទាញ សម្រាប់ដាក់ Sponsor លើវីដេអូ',
  'Cover រឿងភាគស្នេហាសម័យទំនើប បុរសអ្នកមាន និងនារីស្អាត នៅទីក្រុងពេលយប់ ភ្លើងពណ៌ស្អាត',
];

function rasterizeSvgToPngDataUrl(svgContent, width = 1024, height = 1024) {
  return new Promise((resolve, reject) => {
    try {
      const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(blobUrl);
          resolve(canvas.toDataURL('image/png'));
        } catch (err) {
          URL.revokeObjectURL(blobUrl);
          reject(err);
        }
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(blobUrl);
        reject(new Error('Failed to render SVG to PNG'));
      };
      img.src = blobUrl;
    } catch (err) {
      reject(err);
    }
  });
}

export default function PosterStudioView({
  settings,
  user,
  onOpenSettings,
  onApplyAsLogo,
  onAddLog,
}) {
  const [subTab, setSubTab] = useState('ai'); // 'ai' | 'designer'
  const [designerInitUrl, setDesignerInitUrl] = useState('');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('logo_design');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [imageModel, setImageModel] = useState('gemini:svg');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);

  const enabledKeys = (settings.geminiKeys || []).filter((k) => k.enabled && k.key);
  const hasKey = enabledKeys.length > 0 || !!(settings.geminiApiKey || '').trim();

  const handlePromptChange = (val) => {
    setPrompt(val);
    if (/\b(logo|watermark|icon|emblem)\b|ឡូហ្គោ|ស្លាកសញ្ញា/i.test(val)) {
      setStyle('logo_design');
      setAspectRatio('1:1');
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim() || !window.studioAPI) return;
    if (!hasKey) {
      setError('Please add your free Gemini API Key in Settings first.');
      return;
    }
    setError('');
    setGenerating(true);
    try {
      const workDir = await window.studioAPI.createWorkDir('posters');
      const res = await window.studioAPI.runEngine('generate_poster', {
        prompt: prompt.trim(),
        style,
        aspectRatio,
        imageModel,
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        workDir,
      });

      let finalImagePath = res.imagePath;
      let previewUrl = window.studioAPI.mediaUrl(res.imagePath);

      // If Gemini 3.5 Vector Studio returned crisp SVG, rasterize it to a full-HD PNG file on disk!
      if (res.svgContent && window.studioAPI.writePosterPng) {
        const pngDataUrl = await rasterizeSvgToPngDataUrl(
          res.svgContent,
          res.width || 1024,
          res.height || 1024
        );
        finalImagePath = await window.studioAPI.writePosterPng(pngDataUrl, `AI_Design_${Date.now()}.png`);
        previewUrl = pngDataUrl;
      }

      const finalAspect = res.aspectRatio || aspectRatio;
      if (res.aspectRatio) setAspectRatio(res.aspectRatio);
      if (res.style) setStyle(res.style);

      const entry = {
        id: Date.now(),
        imagePath: finalImagePath,
        url: previewUrl,
        prompt: prompt.trim(),
        enhancedPrompt: res.enhancedPrompt,
        modelUsed: res.modelUsed,
        aspectRatio: finalAspect,
        style: res.style || style,
      };
      setHistory((prev) => [entry, ...prev]);
      setSelected(entry);
      onAddLog?.(`AI Design generated via ${res.modelUsed}: ${finalImagePath}`);
    } catch (err) {
      setError(err.message || 'Poster generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async (item) => {
    if (!item?.imagePath || !window.studioAPI) return;
    const saved = await window.studioAPI.saveImage(item.imagePath, `AI_Poster_${item.id}.png`);
    if (saved) onAddLog?.(`Saved AI Poster to: ${saved}`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-5 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-zinc-100 tracking-tight flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-400" /> AI Poster &amp; Design Studio (Gemini)
            </h1>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300 border border-violet-500/30">
              Khmer Prompt Ready
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Write your idea in Khmer or English to generate Drama Posters, TikTok Covers &amp; Sponsor Ads with Gemini AI
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-xl p-1">
            <button
              onClick={() => setSubTab('ai')}
              className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                subTab === 'ai'
                  ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" /> AI Generator
            </button>
            <button
              onClick={() => setSubTab('designer')}
              className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                subTab === 'designer'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/30'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Paintbrush className="w-3.5 h-3.5" /> Custom Poster Designer (19,200+ Styles)
            </button>
          </div>
          {user && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
              <CheckCircle2 className="w-3.5 h-3.5" /> {user.email}
            </span>
          )}
          <button
            onClick={() => window.studioAPI?.openExternal('https://aistudio.google.com/apikey')}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-sky-400" /> Gemini Key
          </button>
          {!hasKey && (
            <button
              onClick={onOpenSettings}
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs text-amber-300 flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" /> Settings
            </button>
          )}
        </div>
      </div>

      {subTab === 'designer' ? (
        <PosterDesignerTab
          initialImageUrl={designerInitUrl}
          onApplyAsLogo={onApplyAsLogo}
          onAddLog={onAddLog}
        />
      ) : (
      <>

      {!hasKey && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-3 shrink-0">
          <span>
            Connect your <strong>Google AI Studio Gemini API Key</strong> (supports Free &amp; Pro billing) in Settings to unlock Gemini Image / Imagen 3 generation.
          </span>
          <button
            onClick={onOpenSettings}
            className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-medium shrink-0 cursor-pointer"
          >
            Open Settings
          </button>
        </div>
      )}

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-2 text-xs text-rose-300 shrink-0">
          {error}
        </div>
      )}

      <div className="flex-1 grid grid-cols-12 gap-4 min-h-0 overflow-hidden">
        {/* Left Controls */}
        <div className="col-span-5 bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-4 flex flex-col gap-3.5 overflow-y-auto">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Poster Prompt (សរសេរជាភាសាខ្មែរ ឬ អង់គ្លេសក៏បាន)
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => handlePromptChange(e.target.value)}
              placeholder="ឧទាហរណ៍៖ ចង់បង្កើត logo AI Dubber Drama មួយ សម្រាប់ដាក់លើវីដេអូរឿងភាគ..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 resize-none"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {QUICK_PROMPTS.map((qp, idx) => (
                <button
                  key={idx}
                  onClick={() => setPrompt(qp)}
                  className="text-[10px] px-2 py-1 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 truncate max-w-full cursor-pointer"
                  title={qp}
                >
                  Template #{idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Design Style</label>
            <div className="grid grid-cols-2 gap-1.5">
              {POSTER_STYLES.map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStyle(st.id)}
                  className={`p-2 rounded-lg border text-left cursor-pointer transition-all ${
                    style === st.id
                      ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                      : 'bg-zinc-950/60 border-zinc-800/70 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-[11px] font-semibold">{st.label}</div>
                  <div className="text-[10px] text-zinc-500">{st.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Aspect Ratio</label>
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar}
                    onClick={() => setAspectRatio(ar)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer border ${
                      aspectRatio === ar
                        ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Gemini Model</label>
              <select
                value={imageModel}
                onChange={(e) => setImageModel(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                <option value="gemini:svg">Gemini 3.5 Vector Studio (100% Free HD — Exact Text)</option>
                <option value="gemini-3.1-flash-image">Gemini 3.1 Flash Image (Auto-Fallback HD)</option>
                <option value="gemini-3-pro-image">Gemini 3 Pro Image (Paid / Pro Key)</option>
              </select>
            </div>
          </div>

          <button
            onClick={handleGenerate}
            disabled={generating || !prompt.trim()}
            className="mt-auto w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-2 shadow-sm shadow-violet-500/25 cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Generating AI Poster...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" /> Generate Poster with Gemini AI
              </>
            )}
          </button>
        </div>

        {/* Right Preview & Gallery */}
        <div className="col-span-7 bg-zinc-900/40 border border-zinc-800/80 rounded-xl p-4 flex flex-col min-h-0 overflow-hidden gap-3">
          {selected ? (
            <>
              <div className="flex-1 min-h-0 bg-zinc-950 rounded-xl border border-zinc-800/80 flex items-center justify-center overflow-hidden p-2">
                <img
                  src={selected.url}
                  alt="Generated Poster"
                  className="max-h-full max-w-full object-contain rounded-lg shadow-lg"
                />
              </div>
              {selected.enhancedPrompt && (
                <div className="text-[10px] text-zinc-500 bg-zinc-950/70 border border-zinc-800/70 rounded-lg px-2.5 py-1.5 line-clamp-2 shrink-0" title={selected.enhancedPrompt}>
                  <span className="text-zinc-400 font-medium">Prompt sent:</span> {selected.enhancedPrompt}
                </div>
              )}
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="text-[11px] text-zinc-400 truncate">
                  Model: <span className="text-zinc-200">{selected.modelUsed}</span> • Ratio:{' '}
                  <span className="text-zinc-200">{selected.aspectRatio}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => {
                      setDesignerInitUrl(selected.url);
                      setSubTab('designer');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-medium text-amber-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Paintbrush className="w-3.5 h-3.5" /> Edit in Designer
                  </button>
                  <button
                    onClick={() => onApplyAsLogo?.(selected.imagePath)}
                    className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-medium text-indigo-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" /> Use as Overlay / Watermark
                  </button>
                  <button
                    onClick={() => handleSave(selected)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Save PNG
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center text-zinc-500 p-8">
              <ImageIcon className="w-10 h-10 text-zinc-700 mb-2" />
              <div className="text-xs font-medium text-zinc-400">Your AI Poster will appear here</div>
              <div className="text-[11px] text-zinc-500 mt-1 max-w-xs">
                Write a Khmer or English description on the left and click Generate Poster with Gemini AI.
              </div>
            </div>
          )}

          {history.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pt-1 shrink-0">
              {history.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSelected(item)}
                  className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                    selected?.id === item.id ? 'border-violet-400' : 'border-zinc-800'
                  }`}
                >
                  <img src={item.url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      </>
      )}
    </div>
  );
}
