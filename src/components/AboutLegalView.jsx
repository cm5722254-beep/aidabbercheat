import React, { useState } from 'react';
import {
  BookOpen,
  Shield,
  Scale,
  Info,
  CheckCircle2,
  Send,
  ExternalLink,
  Cpu,
  Lock,
  Sparkles,
} from 'lucide-react';
import appLogo from '../assets/app-logo.png';

export default function AboutLegalView({ onOpenContact }) {
  const [section, setSection] = useState('guide');

  const tabs = [
    { id: 'guide', label: 'របៀបប្រើប្រាស់ (Guide)', icon: BookOpen },
    { id: 'privacy', label: 'ឯកជនភាព (Privacy)', icon: Shield },
    { id: 'license', label: 'អាជ្ញាប័ណ្ណ (License)', icon: Scale },
    { id: 'about', label: 'អំពីកម្មវិធី (About)', icon: Info },
  ];

  return (
    <div className="flex-1 h-full overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto space-y-5 pb-10">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src={appLogo} alt="AI Dubber Studio" className="w-11 h-11 rounded-xl shadow-md" />
            <div>
              <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">
                AI Dubber Studio — Help, Privacy &amp; License
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Version 1.0.0 • Published by BongCheatz IT • Standard Desktop Edition
              </p>
            </div>
          </div>

          <button
            onClick={onOpenContact}
            className="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-medium text-sky-300 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Send className="w-3.5 h-3.5" /> Contact Admin
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-900/70 border border-zinc-800/80 flex-wrap">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSection(t.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* 1. USER GUIDE */}
        {section === 'guide' && (
          <div className="space-y-4">
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                ១. របៀបបញ្ចូលសំឡេងវីដេអូ ១ ភាគ (Dubbing Studio)
              </h2>
              <ol className="text-xs text-zinc-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>ចុច <strong className="text-zinc-100">Import Video</strong> ឬអូសវីដេអូ (MP4, MKV, MOV) ដាក់ចូលប្រអប់វីដេអូ។</li>
                <li>ជ្រើសរើសភាសាគោលដៅ <strong className="text-zinc-100">Khmer (ខ្មែរ)</strong> និងសំឡេង <strong className="text-zinc-100">Auto ប្រុស/ស្រី (ពិសិដ្ឋ + ស្រីមុំ)</strong> ដើម្បីឱ្យ AI ចាប់តួប្រុស/តួស្រីដោយស្វ័យប្រវត្តិ។</li>
                <li>ចុចប៊ូតុង <strong className="text-indigo-300">Auto Dub All</strong> — កម្មវិធីនឹងរត់គ្រប់ជំហានដោយស្វ័យប្រវត្តិ (លុបសំឡេងនិយាយដើមដោយ AI → បង្កើត Subtitle → បកប្រែខ្មែរ → បង្កើតសំឡេងខ្មែរ)។</li>
                <li>អ្នកអាចកែសម្រួលអក្សរខ្មែរ ឬប្តូរសំឡេងតួអង្គតាមបន្ទាត់នីមួយៗ រួចចុច <strong className="text-emerald-400">Export MP4</strong>។</li>
              </ol>
            </div>

            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ២. របៀបបញ្ចូលសំឡេងម្តង ១,០០០ – ២,០០០ ភាគ (Batch Folder)
              </h2>
              <ol className="text-xs text-zinc-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>ចូលទៅ Tab <strong className="text-zinc-100">Batch Folder</strong> ហើយចុច <strong className="text-zinc-100">Input Folder</strong> ជ្រើសថតដែលមានភាគរឿងទាំងអស់។</li>
                <li>ពិនិត្យ <strong className="text-zinc-100">Auto-Resume</strong> (រំលងភាគដែលធ្វើរួច) និង <strong className="text-zinc-100">Auto-Clean Temp</strong> (លុបឯកសារបណ្តោះអាសន្នកុំឱ្យពេញ Disk) ឱ្យបើកជានិច្ច។</li>
                <li>ចុច <strong className="text-indigo-300">Start Batch</strong> — កម្មវិធីនឹងរត់តាមលំដាប់ភាគ ១ → ២០០០ ដោយស្វ័យប្រវត្តិ ព្រមទាំងមានប្រព័ន្ធ <strong>4× Auto-Retry</strong> ការពារមិនឱ្យបាត់ឃ្លា ឬបាត់សំឡេង។</li>
              </ol>
            </div>

            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-semibold text-zinc-100">៣. គន្លឹះបន្ថែម (Tips)</h2>
              <ul className="text-xs text-zinc-400 space-y-1.5 list-disc list-inside leading-relaxed">
                <li>ចុចប៊ូតុង <strong className="text-zinc-200">Light Mode / Night Mode</strong> នៅខាងលើស្តាំដើម្បីប្តូរពណ៌អេក្រង់តាមចិត្ត។</li>
                <li>ចូលគណនី Google ឬ Email ដើម្បីឱ្យ Settings, Favorites និង Export History រក្សាទុកលើ Cloud ស្វ័យប្រវត្តិ។</li>
                <li>សម្រាប់ការបកប្រែភាគច្រើនឱ្យកាន់តែធម្មជាតិ អ្នកអាចដាក់ Official Gemini API Key ឬ Local Ollama នៅក្នុង <strong className="text-zinc-200">Settings</strong>។</li>
              </ul>
            </div>
          </div>
        )}

        {/* 2. PRIVACY POLICY */}
        {section === 'privacy' && (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-6 space-y-4 text-xs text-zinc-300 leading-relaxed">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Lock className="w-4 h-4 text-emerald-400" />
              Privacy Policy (គោលការណ៍ឯកជនភាព) — Effective December 2026
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-zinc-100">1. Local-First Media Processing</h3>
              <p className="text-zinc-400">
                វីដេអូ និងឯកសារសំឡេងទាំងអស់របស់អ្នកត្រូវបានដំណើរការផ្ទាល់នៅលើកុំព្យូទ័ររបស់អ្នក (Local PC) តាមរយៈ FFmpeg, faster-whisper, និង UVR MDX-Net ONNX។ កម្មវិធី <strong>មិនដែល</strong> Upload វីដេអូរបស់អ្នកទៅកាន់ Server ខាងក្រៅឡើយ។
              </p>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-zinc-100">2. Account &amp; Cloud Sync Data</h3>
              <p className="text-zinc-400">
                ប្រសិនបើអ្នកចូលគណនី (Google Gmail ឬ Email) យើងរក្សាទុកតែព័ត៌មានចាំបាច់ប៉ុណ្ណោះនៅលើ Supabase Database៖ អ៊ីមែល, ឈ្មោះបង្ហាញ, រូប Profile, ការកំណត់កម្មវិធី (Settings), បញ្ជី Favorites, និងប្រវត្តិ Export (ឈ្មោះឯកសារ)។ ទិន្នន័យទាំងអស់ត្រូវបានការពារដោយ <strong>Postgres Row-Level Security (RLS)</strong> ដែលមានតែម្ចាស់គណនីផ្ទាល់ប៉ុណ្ណោះអាចមើល និងកែប្រែបាន។
              </p>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-zinc-100">3. Third-Party Services</h3>
              <p className="text-zinc-400">
                នៅពេលប្រើប្រាស់មុខងារបកប្រែអនឡាញ ឬ Edge TTS / Official Gemini API មានតែអត្ថបទ Subtitle ប៉ុណ្ណោះដែលត្រូវបានផ្ញើទៅសេវាកម្មទាំងនោះដើម្បីបកប្រែ ឬបង្កើតសំឡេង។ API Key ផ្ទាល់ខ្លួនរបស់អ្នកត្រូវបានរក្សាទុកក្នុងការកំណត់ផ្ទាល់ខ្លួនរបស់អ្នកប៉ុណ្ណោះ។
              </p>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-zinc-100">4. Data Deletion &amp; Contact</h3>
              <p className="text-zinc-400">
                អ្នកអាច Sign Out, ប្រើប្រាស់ក្នុង Offline Mode, ឬលុប Favorites របស់អ្នកបានគ្រប់ពេល។ សម្រាប់សំណើលុបគណនី ឬសំណួរអំពីឯកជនភាព សូមទាក់ទង Admin តាម Telegram <strong>@BongCheatz_IT</strong>។
              </p>
            </div>
          </div>
        )}

        {/* 3. LICENSE & TERMS */}
        {section === 'license' && (
          <div className="space-y-4 text-xs text-zinc-300 leading-relaxed">
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-6 space-y-3">
              <h2 className="text-sm font-semibold text-zinc-100">Software License (MIT License)</h2>
              <p className="text-zinc-400 font-mono text-[11px] bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-3.5 whitespace-pre-wrap">
{`Copyright (c) 2026 BongCheatz IT (AI Dubber Studio)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.`}
              </p>
              <p className="text-zinc-400">
                <strong>ការទទួលខុសត្រូវរបស់អ្នកប្រើប្រាស់ (Terms of Use)៖</strong> អ្នកប្រើប្រាស់ត្រូវទទួលខុសត្រូវចំពោះសិទ្ធិកម្មសិទ្ធិបញ្ញានៃវីដេអូ និងមាតិកាដែលខ្លួននាំចូលមកបញ្ចូលសំឡេង។
              </p>
            </div>

            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-2.5">
              <h2 className="text-sm font-semibold text-zinc-100">Open-Source Attributions</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-zinc-400">
                {[
                  'Electron (MIT)',
                  'React & Vite (MIT)',
                  'Tailwind CSS (MIT)',
                  'FFmpeg / FFprobe (LGPL/GPL)',
                  'faster-whisper (MIT)',
                  'ONNX Runtime (MIT)',
                  'UVR MDX-Net (MIT)',
                  'edge-tts (GPLv3)',
                  'Supabase JS (MIT)',
                ].map((lib) => (
                  <div key={lib} className="px-2.5 py-1.5 rounded-lg bg-zinc-950/60 border border-zinc-800/70">
                    {lib}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 4. ABOUT & VERSION */}
        {section === 'about' && (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-4">
              <img src={appLogo} alt="AI Dubber Studio" className="w-16 h-16 rounded-2xl shadow-lg" />
              <div>
                <h2 className="text-lg font-bold text-zinc-100">AI Dubber Studio</h2>
                <div className="text-xs text-zinc-400 mt-0.5">Version 1.0.0 (Build 2026.12) • Windows 64-bit</div>
                <div className="text-xs text-indigo-300 mt-0.5">Published by BongCheatz IT</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-1">
                <div className="text-zinc-500 text-[11px] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-indigo-400" /> Runtime Stack
                </div>
                <div className="text-zinc-200 font-medium">Electron 34 • React 19 • Python 3.13</div>
                <div className="text-zinc-500 text-[11px]">ONNX Runtime • faster-whisper • FFmpeg</div>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-1">
                <div className="text-zinc-500 text-[11px] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-400" /> Distribution &amp; Integrity
                </div>
                <div className="text-zinc-200 font-medium">Standalone NSIS Installer (x64)</div>
                <div className="text-zinc-500 text-[11px]">SHA-256 Verified • RLS Protected Cloud Sync</div>
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
              <span>© 2026 BongCheatz IT. All rights reserved.</span>
              <button
                onClick={onOpenContact}
                className="text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
              >
                Telegram @BongCheatz_IT <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
