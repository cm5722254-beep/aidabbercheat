import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Tv, RefreshCw, FolderOpen, Layers, AlertTriangle, Loader2, Zap, Film, CheckCircle2, X } from 'lucide-react';
import { getUiText } from '../data/i18n';

export default function DramaHubView({ isActive, uiLang = 'en', onOpenInBatch, onLoadToStudio, onAddLog }) {
  const t = (key) => getUiText(uiLang, key);
  const hostRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [latestDownload, setLatestDownload] = useState(null);

  const syncBounds = useCallback(
    async (visibleOverride) => {
      if (!window.studioAPI?.setDramaHubBounds) return;
      const shouldShow = visibleOverride !== undefined ? visibleOverride : isActive;
      if (!shouldShow || !hostRef.current) {
        try {
          await window.studioAPI.setDramaHubBounds({ visible: false });
        } catch {
          // ignore
        }
        return;
      }

      const rect = hostRef.current.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;

      try {
        const res = await window.studioAPI.setDramaHubBounds({
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
          visible: true,
        });
        if (res?.ok) {
          setLoading(false);
          setErrorMsg('');
        }
      } catch (err) {
        setLoading(false);
        setErrorMsg(err?.message || 'Failed to embed Chinese Drama Hub.');
      }
    },
    [isActive]
  );

  useEffect(() => {
    if (!isActive) {
      syncBounds(false);
      return;
    }

    // Small delay so layout settles after display:hidden -> flex
    const raf = requestAnimationFrame(() => syncBounds(true));
    const t = setTimeout(() => syncBounds(true), 80);

    const observer = new ResizeObserver(() => {
      syncBounds(true);
    });
    if (hostRef.current) observer.observe(hostRef.current);

    const onResize = () => syncBounds(true);
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [isActive, syncBounds]);

  useEffect(() => {
    const unsub = window.studioAPI?.onDramaHubDownloadCompleted?.((data) => {
      if (data?.filePath) {
        setLatestDownload(data);
        onAddLog?.(`DramaHub Downloaded: ${data.seriesTitle ? `${data.seriesTitle} ` : ''}${data.title || ''} (${data.filePath})`);
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
      window.studioAPI?.setDramaHubBounds?.({ visible: false });
    };
  }, []);

  const handleReload = async () => {
    setLoading(true);
    await window.studioAPI?.reloadDramaHub?.();
    setTimeout(() => setLoading(false), 600);
  };

  const handleSendDownloadsToBatch = async () => {
    let defaultDir = '';
    try {
      defaultDir = (await window.studioAPI?.getDramaHubDownloadDir?.()) || '';
    } catch {
      defaultDir = '';
    }
    const picked = await window.studioAPI?.openFolder?.(
      defaultDir
        ? `Select DramaHub Folder (Default: ${defaultDir})`
        : 'Select Downloaded Drama Folder for Batch Dubbing'
    );
    const target = picked || defaultDir;
    if (!target) return;
    onAddLog?.(`GenZ DramaHub: Sending folder to Batch Dubbing (${target})`);
    onOpenInBatch?.(target, false);
  };

  const handleAutoDubPipeline = async () => {
    let target = '';
    try {
      target = (await window.studioAPI?.getDramaHubDownloadDir?.()) || '';
    } catch {
      target = '';
    }
    if (!target) {
      target = (await window.studioAPI?.openFolder?.('Select DramaHub Download Folder to Auto-Dub')) || '';
    }
    if (!target) return;
    onAddLog?.(`Auto-Dub Pipeline: Scanning & starting DramaHub episodes in (${target})`);
    onOpenInBatch?.(target, true);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Compact Top Integration Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-zinc-800/80 bg-zinc-900/70 shrink-0">
        <div className="flex items-center gap-2">
          <Tv className="w-4 h-4 text-rose-500" />
          <span className="text-xs font-semibold text-zinc-100">{t('dramahub.title')}</span>
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            {t('dramahub.badge')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleAutoDubPipeline}
            title="1-Click: Scan DramaHub downloads folder and start batch dubbing automatically"
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm shadow-rose-500/25 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" /> {t('dramahub.autoDub')}
          </button>
          <button
            onClick={handleSendDownloadsToBatch}
            className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/60 text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-rose-400" /> {t('dramahub.sendBatch')}
          </button>
          <button
            onClick={async () => {
              const dir = await window.studioAPI?.getDramaHubDownloadDir?.();
              if (dir) window.studioAPI?.openPath?.(dir);
            }}
            className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-400" /> {t('dramahub.openFolder')}
          </button>
          <button
            onClick={async () => {
              const p = await window.studioAPI?.openVideo?.();
              if (p) onLoadToStudio?.(p);
            }}
            title="Pick a downloaded episode (.mp4) to dub directly in Dubbing Studio"
            className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <Film className="w-3.5 h-3.5 text-emerald-400" /> {uiLang === 'km' ? 'បញ្ចូលទៅស្ទូឌីយោ' : 'Load to Studio'}
          </button>
          <button
            onClick={handleReload}
            className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> {t('dramahub.reload')}
          </button>
        </div>
      </div>

      {/* Connected Latest Download Banner (1-Click Load into Dubbing Studio) */}
      {latestDownload?.filePath && (
        <div className="flex items-center justify-between gap-3 px-4 py-1.5 bg-emerald-500/10 border-b border-emerald-500/25 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-emerald-300 font-medium shrink-0">
              {uiLang === 'km' ? 'ទាញយករួចរាល់៖' : 'Downloaded:'}
            </span>
            <span className="text-zinc-200 truncate">
              {latestDownload.seriesTitle ? `${latestDownload.seriesTitle} — ` : ''}
              {latestDownload.title || latestDownload.filePath.split(/[/\\]/).pop()}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onLoadToStudio?.(latestDownload.filePath)}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <Film className="w-3 h-3" /> {uiLang === 'km' ? 'បញ្ចូលសំឡេងភ្លាម' : 'Dub This Episode Now'}
            </button>
            <button
              onClick={() => setLatestDownload(null)}
              className="text-zinc-400 hover:text-zinc-200 p-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Embedded WebContentsView Host Area */}
      <div ref={hostRef} className="flex-1 min-h-0 w-full relative bg-zinc-950 flex items-center justify-center">
        {errorMsg ? (
          <div className="max-w-md text-center space-y-2 p-6 rounded-xl bg-zinc-900 border border-rose-500/30">
            <AlertTriangle className="w-6 h-6 text-rose-400 mx-auto" />
            <div className="text-sm font-semibold text-zinc-100">Could not load built-in Drama Hub</div>
            <p className="text-xs text-zinc-400">{errorMsg}</p>
          </div>
        ) : (
          loading && (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-rose-400" /> Loading Chinese Drama Hub...
            </div>
          )
        )}
      </div>
    </div>
  );
}
