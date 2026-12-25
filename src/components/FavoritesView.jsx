import React, { useState } from 'react';
import { Star, Plus, Trash2, FolderOpen, Film, Cloud, Loader2, ExternalLink } from 'lucide-react';

export default function FavoritesView({
  favorites,
  user,
  onAddFavorite,
  onDeleteFavorite,
  onOpenInStudio,
  onOpenInBatch,
}) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('folder');
  const [pathVal, setPathVal] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handlePickPath = async () => {
    if (kind === 'folder') {
      const dir = await window.studioAPI?.openFolder('Select Favorite Folder');
      if (dir) {
        setPathVal(dir);
        if (!title) setTitle(dir.split(/[\\/]/).pop() || 'Favorite Folder');
      }
    } else {
      const file = await window.studioAPI?.openVideo();
      if (file) {
        setPathVal(file);
        if (!title) setTitle(file.split(/[\\/]/).pop() || 'Favorite Video');
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !pathVal.trim()) return;
    setSaving(true);
    try {
      await onAddFavorite({ title: title.trim(), kind, path: pathVal.trim(), notes: notes.trim() });
      setTitle('');
      setPathVal('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 h-full overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto space-y-5 pb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-zinc-100 tracking-tight flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
              Saved Favorites
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Bookmark drama folders &amp; videos — automatically synced to your account
            </p>
          </div>
          {user && (
            <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
              <Cloud className="w-3.5 h-3.5" /> Synced to {user.email}
            </span>
          )}
        </div>

        {/* Add Favorite Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. Chinese Drama Ep 1-1000)"
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="folder">Drama Folder (Batch)</option>
              <option value="video">Single Video</option>
            </select>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePickPath}
              className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 shrink-0 cursor-pointer"
            >
              Browse {kind === 'folder' ? 'Folder' : 'Video'}
            </button>
            <input
              value={pathVal}
              onChange={(e) => setPathVal(e.target.value)}
              placeholder="Path to folder or video..."
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={saving || !title.trim() || !pathVal.trim()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Save Favorite
            </button>
          </div>
        </form>

        {/* Favorites List */}
        {favorites.length === 0 ? (
          <div className="border border-dashed border-zinc-800 rounded-2xl p-12 text-center">
            <Star className="w-8 h-8 text-zinc-600 mx-auto mb-3" />
            <div className="text-sm font-medium text-zinc-300">No favorites saved yet</div>
            <p className="text-xs text-zinc-500 mt-1">
              Save your drama folders or projects here for 1-click access anytime.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {favorites.map((fav) => (
              <div
                key={fav.id}
                className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center shrink-0">
                    {fav.kind === 'folder' ? (
                      <FolderOpen className="w-5 h-5 text-amber-400" />
                    ) : (
                      <Film className="w-5 h-5 text-indigo-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-100 truncate">{fav.title}</div>
                    <div className="text-[11px] text-zinc-400 truncate mt-0.5">{fav.path}</div>
                    {fav.notes && <div className="text-[11px] text-zinc-500 mt-0.5">{fav.notes}</div>}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {fav.kind === 'folder' ? (
                    <>
                      {onOpenInBatch && (
                        <button
                          onClick={() => onOpenInBatch(fav.path)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-xs font-medium text-indigo-300 cursor-pointer"
                        >
                          Open in Batch
                        </button>
                      )}
                      <button
                        onClick={() => window.studioAPI?.openPath(fav.path)}
                        className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open Folder
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => onOpenInStudio?.(fav.path)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-xs font-medium text-indigo-300 cursor-pointer"
                    >
                      Open in Studio
                    </button>
                  )}
                  <button
                    onClick={() => onDeleteFavorite(fav.id)}
                    className="p-1.5 rounded-lg hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer"
                    title="Delete favorite"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
