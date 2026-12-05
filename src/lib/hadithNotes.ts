import type { HadithNote } from '../types/models.ts';

export const HADITH_NOTES_STORAGE_KEY = 'noorpath_hadith_notes_v1';

export function makeHadithNoteKey(
  collection: 'nawawi40' | 'hadeethenc',
  hadithId: string | number
): string {
  return `${collection}:${String(hadithId)}`;
}

export function sortHadithNotes(notes: HadithNote[]): HadithNote[] {
  return [...notes].sort(
    (a, b) =>
      (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt) ||
      b.createdAt - a.createdAt
  );
}

export function normalizeHadithNotes(raw: unknown): HadithNote[] {
  if (!Array.isArray(raw)) return [];
  const valid: HadithNote[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    const collection =
      rec.collection === 'nawawi40' || rec.collection === 'hadeethenc'
        ? rec.collection
        : null;
    const hadithId =
      typeof rec.hadithId === 'string' && rec.hadithId.trim()
        ? rec.hadithId.trim()
        : typeof rec.hadithId === 'number'
          ? String(rec.hadithId)
          : '';
    const content = typeof rec.content === 'string' ? rec.content.trim() : '';
    if (!id || !collection || !hadithId || !content) continue;

    const hadithTitleTh =
      typeof rec.hadithTitleTh === 'string' ? rec.hadithTitleTh.trim() : '';
    const createdAt =
      typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt)
        ? rec.createdAt
        : Date.now();
    const updatedAt =
      typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt)
        ? rec.updatedAt
        : createdAt;

    valid.push({
      id,
      collection,
      hadithId,
      hadithTitleTh,
      content,
      createdAt,
      updatedAt,
    });
  }

  return sortHadithNotes(valid);
}

export function loadHadithNotes(): HadithNote[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(HADITH_NOTES_STORAGE_KEY);
    if (!raw) return [];
    return normalizeHadithNotes(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveHadithNotes(notes: HadithNote[]): HadithNote[] {
  const normalized = sortHadithNotes(notes.filter((n) => n.content.trim().length > 0));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HADITH_NOTES_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

export function getHadithNotesForItem(
  notes: HadithNote[],
  collection: 'nawawi40' | 'hadeethenc',
  hadithId: string | number
): HadithNote[] {
  const targetId = String(hadithId);
  return sortHadithNotes(
    notes.filter((n) => n.collection === collection && n.hadithId === targetId)
  );
}
