import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  Clock,
  Download,
  Eraser,
  LayoutGrid,
  List,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import {
  NOTE_COLOR_OPTIONS,
  NoteColor,
  PersonalNote,
  buildNotesExportPayload,
  generateNoteId,
  getNoteColorStyle,
  isNoteEmpty,
  loadPersonalNotes,
  parseImportedNotesJson,
  savePersonalNotes,
  sortPersonalNotes,
} from '../lib/personalNotesStorage';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type ViewLayout = 'grid' | 'list';
type SortOrder = 'updated' | 'created';

function formatNoteTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

function getCharacterCount(note: Pick<PersonalNote, 'title' | 'content'>): number {
  return note.title.length + note.content.length;
}

export function MyNotesView() {
  const { showToast } = useToast();

  const [notes, setNotes] = useState<PersonalNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [corruptedRecovered, setCorruptedRecovered] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<'all' | NoteColor>('all');
  const [viewLayout, setViewLayout] = useState<ViewLayout>('grid');
  const [sortOrder, setSortOrder] = useState<SortOrder>('updated');

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [focusTitleOnOpen, setFocusTitleOnOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');

  const [deleteTarget, setDeleteTarget] = useState<PersonalNote | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    notes: PersonalNote[];
    skippedCount: number;
    fileName: string;
  } | null>(null);

  const notesRef = useRef<PersonalNote[]>([]);
  const debounceTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const initial = loadPersonalNotes();
    notesRef.current = initial.notes;
    setNotes(initial.notes);
    setCorruptedRecovered(initial.corrupted);
    setLoaded(true);
  }, []);

  const persistNow = useCallback((nextNotes: PersonalNote[]) => {
    const ordered = sortPersonalNotes(nextNotes);
    notesRef.current = ordered;
    const ok = savePersonalNotes(ordered);
    setSaveState(ok ? 'saved' : 'error');
    return ok;
  }, []);

  const schedulePersist = useCallback(
    (nextNotes: PersonalNote[]) => {
      notesRef.current = nextNotes;
      setSaveState('saving');
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        persistNow(notesRef.current);
      }, 240);
    },
    [persistNow]
  );

  const flushPendingSave = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      persistNow(notesRef.current);
    }
  }, [persistNow]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        savePersonalNotes(notesRef.current);
      }
    };
  }, []);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );

  useEffect(() => {
    if (activeNote && focusTitleOnOpen) {
      const timer = window.setTimeout(() => {
        titleInputRef.current?.focus();
      }, 40);
      setFocusTitleOnOpen(false);
      return () => window.clearTimeout(timer);
    }
  }, [activeNote, focusTitleOnOpen]);

  const anyModalOpen = Boolean(activeNote || deleteTarget || pendingImport);
  useEffect(() => {
    if (!anyModalOpen || typeof document === 'undefined') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [anyModalOpen]);

  const handleCloseEditor = useCallback(() => {
    flushPendingSave();
    setActiveNoteId(null);
  }, [flushPendingSave]);

  useEffect(() => {
    if (!anyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteTarget) {
        setDeleteTarget(null);
      } else if (pendingImport) {
        setPendingImport(null);
      } else if (activeNote) {
        handleCloseEditor();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, deleteTarget, pendingImport, activeNote, handleCloseEditor]);

  const handleCreateNote = () => {
    flushPendingSave();
    const nowIso = new Date().toISOString();
    const nextColor: NoteColor = colorFilter === 'all' ? 'yellow' : colorFilter;
    const newNote: PersonalNote = {
      id: generateNoteId(),
      title: '',
      content: '',
      color: nextColor,
      pinned: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextNotes = sortPersonalNotes([newNote, ...notesRef.current]);
    setNotes(nextNotes);
    persistNow(nextNotes);
    setActiveNoteId(newNote.id);
    setFocusTitleOnOpen(true);
  };

  const handleUpdateNoteFields = (
    noteId: string,
    patch: Partial<Pick<PersonalNote, 'title' | 'content' | 'color' | 'pinned'>>,
    immediate: boolean
  ) => {
    const nowIso = new Date().toISOString();
    const nextNotes = notesRef.current.map((n) =>
      n.id === noteId
        ? {
            ...n,
            ...patch,
            updatedAt: nowIso,
          }
        : n
    );
    const ordered = sortPersonalNotes(nextNotes);
    setNotes(ordered);
    if (immediate) {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      persistNow(ordered);
    } else {
      schedulePersist(ordered);
    }
  };

  const handleTogglePin = (note: PersonalNote, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    handleUpdateNoteFields(note.id, { pinned: !note.pinned }, true);
    showToast(note.pinned ? 'Note unpinned.' : 'Note pinned to top.', 'info');
  };

  const handleRequestDelete = (note: PersonalNote, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setDeleteTarget(note);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    flushPendingSave();
    const nextNotes = notesRef.current.filter((n) => n.id !== deleteTarget.id);
    setNotes(nextNotes);
    persistNow(nextNotes);
    if (activeNoteId === deleteTarget.id) {
      setActiveNoteId(null);
    }
    setDeleteTarget(null);
    showToast('Note deleted.', 'info');
  };

  const emptyNotesCount = useMemo(
    () => notes.filter((n) => isNoteEmpty(n)).length,
    [notes]
  );

  const handleCleanupEmptyNotes = () => {
    if (emptyNotesCount === 0) return;
    flushPendingSave();
    const nextNotes = notesRef.current.filter((n) => !isNoteEmpty(n));
    setNotes(nextNotes);
    persistNow(nextNotes);
    if (activeNoteId && !nextNotes.some((n) => n.id === activeNoteId)) {
      setActiveNoteId(null);
    }
    showToast(
      `Removed ${emptyNotesCount} empty ${emptyNotesCount === 1 ? 'note' : 'notes'}.`,
      'success'
    );
  };

  const handleExportJson = () => {
    flushPendingSave();
    if (notesRef.current.length === 0) {
      showToast('No notes to export.', 'info');
      return;
    }
    const json = buildNotesExportPayload(notesRef.current);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const today = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `talentgrade-my-notes-${today}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${notesRef.current.length} notes to JSON.`, 'success');
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseImportedNotesJson(text);
      if (parsed.error) {
        showToast(parsed.error, 'error');
        return;
      }

      if (notesRef.current.length > 0) {
        setPendingImport({
          notes: parsed.notes,
          skippedCount: parsed.skippedCount,
          fileName: file.name,
        });
      } else {
        setNotes(parsed.notes);
        persistNow(parsed.notes);
        setCorruptedRecovered(false);
        showToast(
          `Imported ${parsed.notes.length} ${parsed.notes.length === 1 ? 'note' : 'notes'}.`,
          'success'
        );
      }
    };
    reader.onerror = () => {
      showToast('Failed to read the selected file.', 'error');
    };
    reader.readAsText(file);
  };

  const applyImportedNotes = (mode: 'replace' | 'merge') => {
    if (!pendingImport) return;
    flushPendingSave();

    let nextNotes: PersonalNote[];
    if (mode === 'replace') {
      nextNotes = sortPersonalNotes(pendingImport.notes);
    } else {
      const existingIds = new Set(notesRef.current.map((n) => n.id));
      const mergedImported = pendingImport.notes.map((n) =>
        existingIds.has(n.id) ? { ...n, id: generateNoteId() } : n
      );
      nextNotes = sortPersonalNotes([...mergedImported, ...notesRef.current]);
    }

    setNotes(nextNotes);
    persistNow(nextNotes);
    setCorruptedRecovered(false);
    if (activeNoteId && !nextNotes.some((n) => n.id === activeNoteId)) {
      setActiveNoteId(null);
    }
    const count = pendingImport.notes.length;
    setPendingImport(null);
    showToast(
      mode === 'replace'
        ? `Replaced existing notes with ${count} imported ${count === 1 ? 'note' : 'notes'}.`
        : `Merged ${count} imported ${count === 1 ? 'note' : 'notes'} into your workspace.`,
      'success'
    );
  };

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = notes.filter((note) => {
      if (colorFilter !== 'all' && note.color !== colorFilter) return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const key = sortOrder === 'created' ? 'createdAt' : 'updatedAt';
      return Date.parse(b[key]) - Date.parse(a[key]);
    });
  }, [notes, searchQuery, colorFilter, sortOrder]);

  const pinnedNotes = useMemo(
    () => filteredNotes.filter((n) => n.pinned),
    [filteredNotes]
  );

  const regularNotes = useMemo(
    () => filteredNotes.filter((n) => !n.pinned),
    [filteredNotes]
  );

  const renderNoteCard = (note: PersonalNote) => {
    const style = getNoteColorStyle(note.color);
    const charCount = getCharacterCount(note);
    const empty = isNoteEmpty(note);

    return (
      <article
        key={note.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          setFocusTitleOnOpen(false);
          setActiveNoteId(note.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFocusTitleOnOpen(false);
            setActiveNoteId(note.id);
          }
        }}
        className={`tg-card-hover group text-left rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B5121B] min-w-0 ${style.cardClass}`}
      >
        <div className="space-y-2 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3
              className={`text-sm font-semibold leading-snug break-words min-w-0 flex-1 ${
                note.title.trim()
                  ? 'text-zinc-950 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 italic font-medium'
              }`}
            >
              {note.title.trim() || 'Untitled Note'}
            </h3>

            <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-1">
              <button
                type="button"
                onClick={(e) => handleTogglePin(note, e)}
                aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                title={note.pinned ? 'Unpin note' : 'Pin note'}
                className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors ${
                  note.pinned
                    ? 'text-[#B5121B] dark:text-red-400 bg-black/5 dark:bg-white/10'
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {note.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={(e) => handleRequestDelete(note, e)}
                aria-label="Delete note"
                title="Delete note"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-red-500/10 hover:text-[#B5121B] dark:hover:text-red-400 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <p
            className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${
              viewLayout === 'grid' ? 'line-clamp-6' : 'line-clamp-2'
            } ${
              empty || !note.content.trim()
                ? 'text-zinc-500/80 dark:text-zinc-400/80 italic'
                : 'text-zinc-700 dark:text-zinc-200'
            }`}
          >
            {note.content.trim() || 'No note content yet. Click to start typing...'}
          </p>
        </div>

        <div
          className={`pt-2.5 border-t ${style.dividerClass} flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${style.swatchClass}`}
              aria-hidden="true"
            />
            <span>{style.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{charCount} chars</span>
          </div>
          <span
            className="font-mono tabular-nums truncate"
            title={`Created ${formatNoteTimestamp(note.createdAt)}`}
          >
            Edited {formatNoteTimestamp(note.updatedAt)}
          </span>
        </div>
      </article>
    );
  };

  const renderNoteCollection = (list: PersonalNote[]) => (
    <div
      className={
        viewLayout === 'grid'
          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
          : 'flex flex-col gap-3'
      }
    >
      {list.map((note) => renderNoteCard(note))}
    </div>
  );

  if (!loaded) return null;

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      {/* Hidden File Input for Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFileChange}
        className="hidden"
      />

      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-display font-semibold text-zinc-950 dark:text-zinc-100">
              My Notes
            </h1>
            {saveState !== 'idle' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                {saveState === 'saving' && (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                )}
                {saveState === 'saved' && (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Saved</span>
                  </>
                )}
                {saveState === 'error' && (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-[#B5121B] dark:text-red-400" />
                    <span className="text-[#B5121B] dark:text-red-400">
                      Browser storage unavailable
                    </span>
                  </>
                )}
              </span>
            )}
          </div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Your personal space for reminders and ideas.
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Private to this browser profile · Stored locally on this device ·{' '}
            <span className="font-mono tabular-nums">{notes.length}</span>{' '}
            {notes.length === 1 ? 'note' : 'notes'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {emptyNotesCount > 0 && (
            <button
              type="button"
              onClick={handleCleanupEmptyNotes}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <Eraser className="w-3.5 h-3.5 shrink-0" />
              <span>Clean Up Empty ({emptyNotesCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Import JSON</span>
          </button>
          <button
            type="button"
            disabled={notes.length === 0}
            onClick={handleExportJson}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-45 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={handleCreateNote}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs sm:text-sm font-medium shadow-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Create Note</span>
          </button>
        </div>
      </div>

      {/* Corrupted localStorage Recovery Notice */}
      {corruptedRecovered && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              Some unreadable data was detected in local browser storage and safely skipped so your workspace remains usable.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCorruptedRecovered(false)}
            aria-label="Dismiss storage notice"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search, Filter, Sort & Layout Toolbar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes by title or content..."
              aria-label="Search notes"
              className="w-full min-h-[40px] pl-10 pr-9 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 shrink-0">
            {/* Sort Order Selector */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setSortOrder('updated')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  sortOrder === 'updated'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Recently Edited
              </button>
              <button
                type="button"
                onClick={() => setSortOrder('created')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  sortOrder === 'created'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Recently Created
              </button>
            </div>

            {/* Grid / List Toggle */}
            <div
              role="group"
              aria-label="Notes layout"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
            >
              <button
                type="button"
                onClick={() => setViewLayout('grid')}
                aria-pressed={viewLayout === 'grid'}
                aria-label="Grid view"
                title="Grid view"
                className={`min-h-[32px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                  viewLayout === 'grid'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('list')}
                aria-pressed={viewLayout === 'list'}
                aria-label="List view"
                title="List view"
                className={`min-h-[32px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                  viewLayout === 'list'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">List</span>
              </button>
            </div>
          </div>
        </div>

        {/* Color Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setColorFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              colorFilter === 'all'
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
            }`}
          >
            All Colors
          </button>
          {NOTE_COLOR_OPTIONS.map((opt) => {
            const active = colorFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setColorFilter(active ? 'all' : opt.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                    : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${opt.swatchClass}`} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State: No Notes Yet */}
      {notes.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl px-6 py-14 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
            <StickyNote className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
              No personal notes yet
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Capture daily reminders, meeting follow-ups, or quick ideas. Everything stays strictly inside your local browser storage.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCreateNote}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              Create First Note
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <Upload className="w-4 h-4" />
              Import Backup
            </button>
          </div>
        </div>
      ) : filteredNotes.length === 0 ? (
        /* Empty Search / Filter State */
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl px-6 py-12 text-center space-y-3">
          <Search className="w-7 h-7 text-zinc-400 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
              No matching notes found
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Try adjusting your search keywords or color filter.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setColorFilter('all');
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Pinned Notes Section */}
          {pinnedNotes.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Pin className="w-4 h-4 text-[#B5121B] dark:text-red-400" />
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Pinned Notes
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    ({pinnedNotes.length})
                  </span>
                </div>
              </div>
              {renderNoteCollection(pinnedNotes)}
            </section>
          )}

          {/* All Notes Section */}
          {(regularNotes.length > 0 || pinnedNotes.length === 0) && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StickyNote className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    All Notes
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    ({regularNotes.length})
                  </span>
                </div>
              </div>
              {renderNoteCollection(regularNotes)}
            </section>
          )}
        </div>
      )}

      {/* Note Editor Modal (Portal) */}
      {activeNote &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit personal note"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCloseEditor();
            }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center overflow-hidden overscroll-none tg-modal-backdrop pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:p-6"
          >
            {(() => {
              const style = getNoteColorStyle(activeNote.color);
              const charCount = getCharacterCount(activeNote);

              return (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[calc(92dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] sm:max-h-[90dvh] tg-modal-panel ${style.editorClass}`}
                >
                  {/* Editor Header Bar */}
                  <div
                    className={`px-4 py-3 sm:px-5 border-b ${style.dividerClass} flex flex-wrap items-center justify-between gap-2.5 shrink-0`}
                  >
                    {/* Color Swatches */}
                    <div
                      role="group"
                      aria-label="Note color"
                      className="flex items-center gap-1.5 flex-wrap"
                    >
                      {NOTE_COLOR_OPTIONS.map((opt) => {
                        const selected = activeNote.color === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              handleUpdateNoteFields(activeNote.id, { color: opt.id }, true)
                            }
                            aria-label={`${opt.label} color`}
                            aria-pressed={selected}
                            title={opt.label}
                            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-transform ${opt.swatchClass} ${
                              selected
                                ? `ring-2 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900 ${opt.ringClass} scale-105`
                                : 'opacity-80 hover:opacity-100 hover:scale-105'
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5 text-zinc-950" />}
                          </button>
                        );
                      })}
                    </div>

                    {/* Save Indicator + Actions */}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 mr-1">
                        {saveState === 'saving' ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : saveState === 'error' ? (
                          <span className="text-[#B5121B] dark:text-red-400">Save failed</span>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Saved</span>
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleTogglePin(activeNote)}
                        aria-label={activeNote.pinned ? 'Unpin note' : 'Pin note'}
                        title={activeNote.pinned ? 'Unpin note' : 'Pin note'}
                        className={`min-h-[38px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                          activeNote.pinned
                            ? 'bg-[#B5121B]/12 text-[#B5121B] dark:text-red-300'
                            : 'text-zinc-700 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        {activeNote.pinned ? (
                          <PinOff className="w-4 h-4" />
                        ) : (
                          <Pin className="w-4 h-4" />
                        )}
                        <span className="hidden sm:inline">
                          {activeNote.pinned ? 'Pinned' : 'Pin'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRequestDelete(activeNote)}
                        aria-label="Delete note"
                        title="Delete note"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-red-500/10 hover:text-[#B5121B] dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={handleCloseEditor}
                        aria-label="Close note editor"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  {/* Editor Content */}
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-3">
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={activeNote.title}
                      onChange={(e) =>
                        handleUpdateNoteFields(
                          activeNote.id,
                          { title: e.target.value },
                          false
                        )
                      }
                      onBlur={flushPendingSave}
                      placeholder="Note title..."
                      aria-label="Note title"
                      className="w-full bg-transparent text-lg sm:text-xl font-display font-semibold text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                    />
                    <textarea
                      value={activeNote.content}
                      onChange={(e) =>
                        handleUpdateNoteFields(
                          activeNote.id,
                          { content: e.target.value },
                          false
                        )
                      }
                      onBlur={flushPendingSave}
                      placeholder="Write your reminder, checklist, or idea..."
                      aria-label="Note content"
                      rows={10}
                      className="w-full min-h-[220px] sm:min-h-[280px] resize-y bg-transparent text-sm sm:text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>

                  {/* Editor Footer Metadata */}
                  <div
                    className={`px-4 py-3 sm:px-5 border-t ${style.dividerClass} flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400 shrink-0`}
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono tabular-nums">
                        {charCount} {charCount === 1 ? 'character' : 'characters'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3 h-3 shrink-0" />
                        Created {formatNoteTimestamp(activeNote.createdAt)}
                      </span>
                      <span className="font-mono tabular-nums">
                        Last edited {formatNoteTimestamp(activeNote.updatedAt)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleCloseEditor}
                      className="self-end sm:self-auto min-h-[36px] px-4 py-1.5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-medium hover:opacity-90 shrink-0"
                    >
                      Done
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>,
          document.body
        )}

      {/* Delete Confirmation Modal (Portal) */}
      {deleteTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-note-dialog-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDeleteTarget(null);
            }}
            className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden overscroll-none tg-modal-backdrop"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl p-5 space-y-4 tg-modal-panel"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-[#B5121B] dark:text-red-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="delete-note-dialog-title"
                    className="text-base font-semibold text-zinc-950 dark:text-zinc-100"
                  >
                    Delete this note?
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 break-words">
                    &ldquo;{deleteTarget.title.trim() || 'Untitled Note'}&rdquo; will be permanently removed from your local browser storage.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-medium"
                >
                  Delete Note
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Import Replace Warning Modal (Portal) */}
      {pendingImport &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-notes-warning-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingImport(null);
            }}
            className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden overscroll-none tg-modal-backdrop"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl p-5 space-y-4 tg-modal-panel"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3
                    id="import-notes-warning-title"
                    className="text-base font-semibold text-zinc-950 dark:text-zinc-100"
                  >
                    Replace existing personal notes?
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    You currently have{' '}
                    <span className="font-semibold font-mono tabular-nums">{notes.length}</span>{' '}
                    {notes.length === 1 ? 'note' : 'notes'} saved in this browser. Choosing{' '}
                    <span className="font-semibold">Replace Existing Notes</span> will permanently overwrite them with{' '}
                    <span className="font-semibold font-mono tabular-nums">
                      {pendingImport.notes.length}
                    </span>{' '}
                    {pendingImport.notes.length === 1 ? 'note' : 'notes'} from{' '}
                    <span className="font-mono break-all">{pendingImport.fileName}</span>.
                  </p>
                  {pendingImport.skippedCount > 0 && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      Note: {pendingImport.skippedCount} invalid{' '}
                      {pendingImport.skippedCount === 1 ? 'entry was' : 'entries were'} skipped during validation.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => applyImportedNotes('merge')}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200/80 dark:hover:bg-zinc-700"
                >
                  Merge with Existing
                </button>
                <button
                  type="button"
                  onClick={() => applyImportedNotes('replace')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-medium"
                >
                  Replace Existing Notes
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
