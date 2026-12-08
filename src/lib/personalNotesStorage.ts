export const PERSONAL_NOTES_STORAGE_KEY = 'talentgrade_personal_notes_v1';

export type NoteColor = 'yellow' | 'blue' | 'green' | 'pink' | 'purple' | 'grey';

export interface PersonalNote {
  id: string;
  title: string;
  content: string;
  color: NoteColor;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteColorStyle {
  id: NoteColor;
  label: string;
  cardClass: string;
  editorClass: string;
  dividerClass: string;
  swatchClass: string;
  ringClass: string;
}

export const NOTE_COLOR_OPTIONS: NoteColorStyle[] = [
  {
    id: 'yellow',
    label: 'Yellow',
    cardClass:
      'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200/90 dark:border-amber-800/60',
    editorClass:
      'bg-amber-50 dark:bg-zinc-900 border-amber-200 dark:border-amber-800/70',
    dividerClass: 'border-amber-200/70 dark:border-amber-800/50',
    swatchClass: 'bg-amber-400 dark:bg-amber-500',
    ringClass: 'ring-amber-500 dark:ring-amber-400',
  },
  {
    id: 'blue',
    label: 'Blue',
    cardClass:
      'bg-sky-50/90 dark:bg-sky-950/35 border-sky-200/90 dark:border-sky-800/60',
    editorClass:
      'bg-sky-50 dark:bg-zinc-900 border-sky-200 dark:border-sky-800/70',
    dividerClass: 'border-sky-200/70 dark:border-sky-800/50',
    swatchClass: 'bg-sky-400 dark:bg-sky-500',
    ringClass: 'ring-sky-500 dark:ring-sky-400',
  },
  {
    id: 'green',
    label: 'Green',
    cardClass:
      'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-200/90 dark:border-emerald-800/60',
    editorClass:
      'bg-emerald-50 dark:bg-zinc-900 border-emerald-200 dark:border-emerald-800/70',
    dividerClass: 'border-emerald-200/70 dark:border-emerald-800/50',
    swatchClass: 'bg-emerald-400 dark:bg-emerald-500',
    ringClass: 'ring-emerald-500 dark:ring-emerald-400',
  },
  {
    id: 'pink',
    label: 'Pink',
    cardClass:
      'bg-rose-50/90 dark:bg-rose-950/35 border-rose-200/90 dark:border-rose-800/60',
    editorClass:
      'bg-rose-50 dark:bg-zinc-900 border-rose-200 dark:border-rose-800/70',
    dividerClass: 'border-rose-200/70 dark:border-rose-800/50',
    swatchClass: 'bg-rose-400 dark:bg-rose-500',
    ringClass: 'ring-rose-500 dark:ring-rose-400',
  },
  {
    id: 'purple',
    label: 'Purple',
    cardClass:
      'bg-violet-50/90 dark:bg-violet-950/35 border-violet-200/90 dark:border-violet-800/60',
    editorClass:
      'bg-violet-50 dark:bg-zinc-900 border-violet-200 dark:border-violet-800/70',
    dividerClass: 'border-violet-200/70 dark:border-violet-800/50',
    swatchClass: 'bg-violet-400 dark:bg-violet-500',
    ringClass: 'ring-violet-500 dark:ring-violet-400',
  },
  {
    id: 'grey',
    label: 'Grey',
    cardClass:
      'bg-zinc-100/90 dark:bg-zinc-800/70 border-zinc-200/95 dark:border-zinc-700',
    editorClass:
      'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700',
    dividerClass: 'border-zinc-200/80 dark:border-zinc-700/70',
    swatchClass: 'bg-zinc-400 dark:bg-zinc-500',
    ringClass: 'ring-zinc-500 dark:ring-zinc-400',
  },
];

const VALID_COLORS = new Set<NoteColor>(NOTE_COLOR_OPTIONS.map((c) => c.id));

export function getNoteColorStyle(color: NoteColor): NoteColorStyle {
  return NOTE_COLOR_OPTIONS.find((c) => c.id === color) || NOTE_COLOR_OPTIONS[0];
}

export function generateNoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `note_${crypto.randomUUID()}`;
  }
  return `note_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeIsoTimestamp(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) {
      return new Date(ms).toISOString();
    }
  }
  return fallback;
}

function normalizeNoteItem(raw: unknown, seenIds: Set<string>): PersonalNote | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  let id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 128) : generateNoteId();
  while (seenIds.has(id)) {
    id = generateNoteId();
  }
  seenIds.add(id);

  const title = typeof obj.title === 'string' ? obj.title : '';
  const content = typeof obj.content === 'string' ? obj.content : '';
  const color: NoteColor =
    typeof obj.color === 'string' && VALID_COLORS.has(obj.color as NoteColor)
      ? (obj.color as NoteColor)
      : 'yellow';
  const pinned = typeof obj.pinned === 'boolean' ? obj.pinned : false;
  const createdAt = normalizeIsoTimestamp(obj.createdAt, nowIso);
  const updatedAt = normalizeIsoTimestamp(obj.updatedAt, createdAt);

  return {
    id,
    title,
    content,
    color,
    pinned,
    createdAt,
    updatedAt,
  };
}

export function sortPersonalNotes(notes: PersonalNote[]): PersonalNote[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const updatedDiff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    if (!Number.isNaN(updatedDiff) && updatedDiff !== 0) return updatedDiff;
    const createdDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (!Number.isNaN(createdDiff)) return createdDiff;
    return 0;
  });
}

export function isNoteEmpty(note: Pick<PersonalNote, 'title' | 'content'>): boolean {
  return note.title.trim().length === 0 && note.content.trim().length === 0;
}

export function loadPersonalNotes(): { notes: PersonalNote[]; corrupted: boolean } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { notes: [], corrupted: false };
  }

  try {
    const raw = window.localStorage.getItem(PERSONAL_NOTES_STORAGE_KEY);
    if (!raw) {
      return { notes: [], corrupted: false };
    }

    const parsed: unknown = JSON.parse(raw);
    const listCandidate = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { notes?: unknown }).notes)
      ? (parsed as { notes: unknown[] }).notes
      : null;

    if (!listCandidate) {
      return { notes: [], corrupted: true };
    }

    const seenIds = new Set<string>();
    const validNotes: PersonalNote[] = [];
    let hadInvalidItems = false;

    for (const item of listCandidate) {
      const normalized = normalizeNoteItem(item, seenIds);
      if (normalized) {
        validNotes.push(normalized);
      } else {
        hadInvalidItems = true;
      }
    }

    return {
      notes: sortPersonalNotes(validNotes),
      corrupted: hadInvalidItems,
    };
  } catch {
    return { notes: [], corrupted: true };
  }
}

export function savePersonalNotes(notes: PersonalNote[]): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const ordered = sortPersonalNotes(notes);
    window.localStorage.setItem(PERSONAL_NOTES_STORAGE_KEY, JSON.stringify(ordered));
    return true;
  } catch {
    return false;
  }
}

export interface NotesExportBundle {
  app: 'TalentGrade';
  feature: 'PersonalStickyNotes';
  version: 1;
  exportedAt: string;
  notes: PersonalNote[];
}

export function buildNotesExportPayload(notes: PersonalNote[]): string {
  const bundle: NotesExportBundle = {
    app: 'TalentGrade',
    feature: 'PersonalStickyNotes',
    version: 1,
    exportedAt: new Date().toISOString(),
    notes: sortPersonalNotes(notes),
  };
  return JSON.stringify(bundle, null, 2);
}

export function parseImportedNotesJson(rawText: string): {
  notes: PersonalNote[];
  skippedCount: number;
  error?: string;
} {
  if (!rawText || !rawText.trim()) {
    return { notes: [], skippedCount: 0, error: 'The selected JSON file is empty.' };
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    const listCandidate = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { notes?: unknown }).notes)
      ? (parsed as { notes: unknown[] }).notes
      : null;

    if (!listCandidate) {
      return {
        notes: [],
        skippedCount: 0,
        error: 'Invalid format. Expected a TalentGrade notes export file or a JSON array of notes.',
      };
    }

    const seenIds = new Set<string>();
    const validNotes: PersonalNote[] = [];
    let skippedCount = 0;

    for (const item of listCandidate) {
      const normalized = normalizeNoteItem(item, seenIds);
      if (normalized) {
        validNotes.push(normalized);
      } else {
        skippedCount += 1;
      }
    }

    if (validNotes.length === 0 && listCandidate.length > 0) {
      return {
        notes: [],
        skippedCount,
        error: 'No valid sticky notes were found in this file.',
      };
    }

    return {
      notes: sortPersonalNotes(validNotes),
      skippedCount,
    };
  } catch {
    return {
      notes: [],
      skippedCount: 0,
      error: 'Could not parse JSON file. Ensure the file is valid JSON.',
    };
  }
}
