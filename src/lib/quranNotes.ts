import type { QuranNote } from '../types/models.ts';
import { formatAyahSelectionLabel, normalizeAyahNumbers } from './bookmarks.ts';

/**
 * Sorts Quran reflection notes newest-first by updatedAt (falling back to createdAt).
 */
export function sortQuranNotes(notes: QuranNote[]): QuranNote[] {
  return [...notes].sort((a, b) => {
    const diff = (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0);
    if (diff !== 0) return diff;
    return (b.createdAt ?? 0) - (a.createdAt ?? 0);
  });
}

/**
 * Validates and normalizes unknown JSON input into clean QuranNote entries.
 */
export function normalizeQuranNotes(raw: unknown): QuranNote[] {
  if (!Array.isArray(raw)) return [];
  const out: QuranNote[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Partial<QuranNote>;
    if (typeof n.id !== 'string' || !n.id.trim()) continue;
    const surah = typeof n.surah === 'number' ? Math.floor(n.surah) : 0;
    if (!Number.isFinite(surah) || surah < 1 || surah > 114) continue;

    const ayahs = Array.isArray(n.ayahs) ? normalizeAyahNumbers(n.ayahs) : [];
    const content = typeof n.content === 'string' ? n.content.trim() : '';
    if (ayahs.length === 0 || !content) continue;

    const createdAt = typeof n.createdAt === 'number' && Number.isFinite(n.createdAt)
      ? n.createdAt
      : Date.now();
    const updatedAt = typeof n.updatedAt === 'number' && Number.isFinite(n.updatedAt)
      ? n.updatedAt
      : createdAt;
    const surahNameTh =
      typeof n.surahNameTh === 'string' && n.surahNameTh.trim()
        ? n.surahNameTh.trim()
        : `ซูเราะฮ์ที่ ${surah}`;

    out.push({
      id: n.id.trim(),
      surah,
      surahNameTh,
      ayahs,
      content,
      createdAt,
      updatedAt,
    });
  }

  return sortQuranNotes(out);
}

export function quranNoteCoversAyah(
  note: Pick<QuranNote, 'surah' | 'ayahs'>,
  surah: number,
  ayah: number
): boolean {
  return note.surah === surah && note.ayahs.includes(ayah);
}

export function getQuranNotesForAyah(
  notes: QuranNote[],
  surah: number,
  ayah: number
): QuranNote[] {
  return notes.filter((n) => quranNoteCoversAyah(n, surah, ayah));
}

export function getQuranNotesForSurah(notes: QuranNote[], surah: number): QuranNote[] {
  return notes.filter((n) => n.surah === surah);
}

/**
 * Builds an inclusive sorted range of ayah numbers clamped to 1..maxAyah.
 */
export function buildAyahRange(start: number, end: number, maxAyah: number): number[] {
  const limit = Math.max(1, Math.floor(maxAyah) || 1);
  const s = Math.max(1, Math.min(limit, Math.floor(start) || 1));
  const e = Math.max(1, Math.min(limit, Math.floor(end) || s));
  const lo = Math.min(s, e);
  const hi = Math.max(s, e);
  const out: number[] = [];
  for (let a = lo; a <= hi; a++) out.push(a);
  return out;
}

export function formatQuranNoteReference(
  note: Pick<QuranNote, 'surah' | 'surahNameTh' | 'ayahs'>
): string {
  const label = formatAyahSelectionLabel(note.ayahs);
  return `ซูเราะฮ์ ${note.surahNameTh} (${note.surah}:${label})`;
}
