import React, { useState } from 'react';
import { BookOpen, Plus, Trash2, CheckCircle2, X, Sparkles, ShieldCheck } from 'lucide-react';

export const BUILTIN_SERIES_PRESETS = [
  {
    id: 'preset_donghua_cultivation',
    name: 'ដុងហ័រក្បាច់គុន & អមតៈ (Donghua Cultivation)',
    voice: 'auto:donghua-cast',
    dialogueStyle: 'donghua',
    builtin: true,
    glossary: [
      '筑基 = កម្រិតបង្កើតគ្រឹះ',
      '金丹 = កម្រិតគ្រាប់មាស',
      '元婴 = កម្រិតទារកព្រលឹង',
      '化神 = កម្រិតប្រែកាយទេព',
      '渡劫 = កម្រិតឆ្លងគ្រោះ',
      '大帝 = កម្រិតអធិរាជ',
      '仙帝 = កម្រិតអធិរាជឋានសួគ៌',
      '宗门 = បក្ស',
      '师父 = លោកគ្រូ',
      '师兄 = សិស្សច្បង',
      '师姐 = សិស្សច្បងស្រី',
      '师妹 = សិស្សប្អូនស្រី',
      '前辈 = ព្រឹទ្ធាចារ្យ',
    ].join('\n'),
  },
  {
    id: 'preset_modern_cdrama',
    name: 'រឿងភាគចិនសម័យទំនើប (Modern C-Drama)',
    voice: 'auto:voxcpm2-cast',
    dialogueStyle: 'drama',
    builtin: true,
    glossary: [
      '总裁 = លោកប្រធាន',
      '夫人 = លោកស្រី',
      '少爷 = អ្នកប្រុសតូច',
      '小姐 = អ្នកនាង',
      '助理 = ជំនួយការ',
      '董事长 = ប្រធានក្រុមប្រឹក្សា',
    ].join('\n'),
  },
];

export default function SeriesMemoryModal({ open, onClose, settings, onSaveSettings, uiLang = 'km' }) {
  const customList = Array.isArray(settings.seriesProfiles) ? settings.seriesProfiles : [];
  const allSeries = [...BUILTIN_SERIES_PRESETS, ...customList];
  const activeId = settings.activeSeriesId || '';

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [voice, setVoice] = useState(settings.defaultVoice || 'auto:donghua-cast');
  const [dialogueStyle, setDialogueStyle] = useState(settings.dialogueStyle || 'donghua');
  const [glossary, setGlossary] = useState(settings.glossary || '');

  if (!open) return null;

  const applySeries = (series) => {
    onSaveSettings({
      ...settings,
      activeSeriesId: series.id,
      activeSeriesName: series.name,
      defaultVoice: series.voice || settings.defaultVoice,
      dialogueStyle: series.dialogueStyle || settings.dialogueStyle,
      glossary: series.glossary || '',
    });
    onClose();
  };

  const handleSaveNew = (e) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const item = {
      id: `series_${Date.now()}`,
      name: cleanName,
      voice,
      dialogueStyle,
      glossary: glossary.trim(),
    };
    const nextList = [item, ...customList];
    onSaveSettings({
      ...settings,
      seriesProfiles: nextList,
      activeSeriesId: item.id,
      activeSeriesName: item.name,
      defaultVoice: item.voice,
      dialogueStyle: item.dialogueStyle,
      glossary: item.glossary,
    });
    setName('');
    setCreating(false);
    onClose();
  };

  const handleDelete = (id) => {
    const nextList = customList.filter((s) => s.id !== id);
    const patch = { ...settings, seriesProfiles: nextList };
    if (activeId === id) {
      patch.activeSeriesId = '';
      patch.activeSeriesName = '';
    }
    onSaveSettings(patch);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4 studio-modal-backdrop">
      <div className="w-full max-w-2xl rounded-2xl p-[1.5px] bg-gradient-to-br from-indigo-500/70 via-cyan-400/50 to-violet-500/70 shadow-2xl studio-modal-panel">
        <div className="rounded-[15px] studio-update-card overflow-hidden flex flex-col max-h-[84vh]">
          {/* Header */}
          <div className="px-6 py-4 border-b studio-update-divider flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center">
                <BookOpen className="w-4 h-4 text-indigo-400" />
              </span>
              <div>
                <h3 className="text-sm font-bold studio-update-title">
                  {uiLang === 'km' ? 'Series Memory — ចងចាំតួអង្គ & វចនានុក្រមឆ្លងភាគ (ភាគ 1 → 1,000)' : 'Series Memory — Cross-Episode Character & Glossary Lock'}
                </h3>
                <p className="text-[11px] studio-update-sub">
                  {uiLang === 'km'
                    ? 'រក្សាឈ្មោះតួអង្គ, ពាក្យបច្ចេកទេស និងសំឡេងតួអង្គឱ្យដូចគ្នា 100% គ្រប់ភាគក្នុងរឿងតែមួយ'
                    : 'Keep character names, cultivation terms, and voice casts 100% consistent across all 1,000 episodes'}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg border studio-update-chip hover:opacity-80 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-4">
            {!creating ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold studio-update-sub">
                    {uiLang === 'km' ? `បញ្ជីរឿងដែលបានរក្សាទុក (${allSeries.length})` : `Saved Series Profiles (${allSeries.length})`}
                  </span>
                  <button
                    onClick={() => setCreating(true)}
                    className="px-3.5 py-1.5 rounded-xl studio-btn-primary text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {uiLang === 'km' ? 'បង្កើត Series រឿងថ្មី' : 'New Series Profile'}
                  </button>
                </div>

                <div className="space-y-2.5">
                  {allSeries.map((s) => {
                    const isActive = activeId === s.id;
                    const termCount = (s.glossary || '').split('\n').filter((l) => l.trim()).length;
                    return (
                      <div
                        key={s.id}
                        className={`p-3.5 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                          isActive
                            ? 'border-emerald-400/60 bg-emerald-500/10'
                            : 'studio-update-chip'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold studio-update-title">{s.name}</span>
                            {s.builtin && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-400/30 font-semibold">
                                Built-in
                              </span>
                            )}
                            {isActive && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-400/40 font-semibold inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> កំពុងប្រើ
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] studio-update-sub flex items-center gap-3 flex-wrap">
                            <span>Style: <b>{s.dialogueStyle}</b></span>
                            <span>Voice: <b>{s.voice}</b></span>
                            <span>Glossary: <b>{termCount} ពាក្យ</b></span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => applySeries(s)}
                            className="px-3 py-1.5 rounded-lg studio-btn-emerald text-[11px] font-bold text-white cursor-pointer flex items-center gap-1"
                          >
                            <Sparkles className="w-3 h-3" />
                            {uiLang === 'km' ? 'ប្រើ Series នេះ' : 'Apply'}
                          </button>
                          {!s.builtin && (
                            <button
                              onClick={() => handleDelete(s.id)}
                              title="Delete"
                              className="p-1.5 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <form onSubmit={handleSaveNew} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold studio-update-title mb-1">
                    {uiLang === 'km' ? 'ឈ្មោះរឿង (Series Name)' : 'Series Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="ឧ. គុជអមតៈធានី / ពិភពនៃក្បាច់គុន..."
                    className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold studio-update-title mb-1">Voice Cast</label>
                    <select
                      value={voice}
                      onChange={(e) => setVoice(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="auto:donghua-cast">Auto Cast ដុងហ័រ / Anime (6 សំឡេងពិសេស)</option>
                      <option value="auto:voxcpm2-cast">Auto 9 តួអង្គរឿងភាគ (Multi-Character)</option>
                      <option value="auto:gender">Auto ប្រុស/ស្រី (ពិសិដ្ឋ + ស្រីមុំ)</option>
                      <option value="auto:clone-original">Clone សំឡេងតួអង្គដើម 100%</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold studio-update-title mb-1">Dialogue Style</label>
                    <select
                      value={dialogueStyle}
                      onChange={(e) => setDialogueStyle(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="donghua">Donghua / ដុងហ័រក្បាច់គុនបុរាណ</option>
                      <option value="drama">Drama / រឿងភាគមនោសញ្ចេតនា</option>
                      <option value="natural">Natural / សាមញ្ញធម្មជាតិ</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold studio-update-title mb-1">
                    {uiLang === 'km' ? 'ឈ្មោះតួអង្គ & វចនានុក្រមចាក់សោ (១ បន្ទាត់ ១ ពាក្យ: ចិន = ខ្មែរ)' : 'Locked Character Names & Terms (Chinese = Khmer, one per line)'}
                  </label>
                  <textarea
                    rows={6}
                    value={glossary}
                    onChange={(e) => setGlossary(e.target.value)}
                    placeholder={'萧炎 = សៀវ យ៉ាន\n药老 = ព្រឹទ្ធាចារ្យ យ៉ាវ\n大帝 = កម្រិតអធិរាជ'}
                    className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="px-4 py-2 rounded-xl border studio-update-chip text-xs font-semibold cursor-pointer"
                  >
                    {uiLang === 'km' ? 'ត្រឡប់ក្រោយ' : 'Back'}
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl studio-btn-primary text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {uiLang === 'km' ? 'រក្សាទុក & ប្រើ Series នេះ' : 'Save & Activate'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
