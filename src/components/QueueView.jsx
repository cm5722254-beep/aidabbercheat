import React, { useState, useEffect } from 'react';
import { FolderOpen, Film, Clock, FileText, Trash2, CheckSquare, Square } from 'lucide-react';

export default function QueueView({ exportsHistory, onDeleteItems, onClearAll }) {
  const [selectedIds, setSelectedIds] = useState([]);

  // Clean up selectedIds if list shrinks
  useEffect(() => {
    const validKeys = new Set(exportsHistory.map((it, idx) => String(it.id ?? `${it.outputPath}_${idx}`)));
    setSelectedIds((prev) => prev.filter((k) => validKeys.has(k)));
  }, [exportsHistory]);

  const itemKey = (item, idx) => String(item.id ?? `${item.outputPath}_${idx}`);
  const allSelected = exportsHistory.length > 0 && selectedIds.length === exportsHistory.length;

  const toggleOne = (key) => {
    setSelectedIds((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(exportsHistory.map((it, idx) => itemKey(it, idx)));
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedIds.length) return;
    const keySet = new Set(selectedIds);
    const toRemove = exportsHistory.filter((it, idx) => keySet.has(itemKey(it, idx)));
    onDeleteItems?.(toRemove, keySet);
    setSelectedIds([]);
  };

  const handleDeleteSingle = (item, idx) => {
    const key = itemKey(item, idx);
    onDeleteItems?.([item], new Set([key]));
    setSelectedIds((prev) => prev.filter((k) => k !== key));
  };

  return (
    <div className="flex-1 h-full overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Export History</h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Recently dubbed videos rendered in this session ({exportsHistory.length})
            </p>
          </div>

          {exportsHistory.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                onClick={toggleAll}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {allSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-zinc-400" />
                )}
                {allSelected ? 'Deselect All' : 'Select All'}
              </button>

              {selectedIds.length > 0 && (
                <button
                  onClick={handleDeleteSelected}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/35 text-xs font-medium text-rose-300 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Selected ({selectedIds.length})
                </button>
              )}

              <button
                onClick={() => {
                  setSelectedIds([]);
                  onClearAll?.();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear All
              </button>
            </div>
          )}
        </div>

        {exportsHistory.length === 0 ? (
          <div className="border border-dashed border-zinc-800 rounded-2xl p-12 text-center">
            <Film className="w-8 h-8 text-zinc-600 mx-auto mb-3" />
            <div className="text-sm font-medium text-zinc-300">No exported videos yet</div>
            <p className="text-xs text-zinc-500 mt-1">
              Dub and export a video in Studio to see it listed here.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {exportsHistory.map((item, idx) => {
              const key = itemKey(item, idx);
              const checked = selectedIds.includes(key);
              return (
                <div
                  key={key}
                  className={`rounded-xl p-4 flex items-center justify-between gap-4 border transition-colors ${
                    checked
                      ? 'bg-indigo-500/10 border-indigo-500/40'
                      : 'bg-zinc-900/60 border-zinc-800/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOne(key)}
                      className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
                    />
                    <div className="w-10 h-10 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
                      <Film className="w-5 h-5 text-indigo-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-100 truncate">{item.name}</div>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5">{item.outputPath}</div>
                      <div className="flex items-center gap-3 mt-1 text-[11px] text-zinc-500">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {item.timestamp}
                        </span>
                        {item.srtPath && (
                          <span className="flex items-center gap-1 text-emerald-400/90">
                            <FileText className="w-3 h-3" /> SRT Saved
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => window.studioAPI?.showItemInFolder(item.outputPath)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5" /> Show Folder
                    </button>
                    <button
                      onClick={() => handleDeleteSingle(item, idx)}
                      title="Delete this item from history"
                      className="p-1.5 rounded-lg bg-zinc-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
