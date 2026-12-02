import type { SurahMeta } from '../types/models';

export type SurahAyahLookupResult =
  | { kind: 'none' }
  | { kind: 'valid'; surah: SurahMeta; ayah: number }
  | {
      kind: 'invalid';
      surahNum: number;
      ayahNum: number;
      surah?: SurahMeta;
      message: string;
    };

function normalizeDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

export function parseSurahAyahQuery(
  rawQuery: string,
  surahsIndex: SurahMeta[]
): SurahAyahLookupResult {
  const normalized = normalizeDigits(rawQuery);
  const match = normalized.match(/^\s*(\d+)\s*[:：]\s*(\d+)\s*$/);
  if (!match) {
    return { kind: 'none' };
  }

  const surahNum = Number(match[1]);
  const ayahNum = Number(match[2]);

  if (surahNum < 1 || surahNum > 114) {
    return {
      kind: 'invalid',
      surahNum,
      ayahNum,
      message: 'ไม่พบอายะฮ์ดังกล่าว (เลขซูเราะฮ์ต้องอยู่ระหว่าง 1–114)',
    };
  }

  if (surahsIndex.length === 0) {
    return { kind: 'none' };
  }

  const surah = surahsIndex.find((s) => s.number === surahNum);
  if (!surah) {
    return {
      kind: 'invalid',
      surahNum,
      ayahNum,
      message: 'ไม่พบอายะฮ์ดังกล่าว',
    };
  }

  if (ayahNum < 1 || ayahNum > surah.ayahCount) {
    return {
      kind: 'invalid',
      surahNum,
      ayahNum,
      surah,
      message: `ไม่พบอายะฮ์ดังกล่าว (ซูเราะฮ์ ${surah.number}. ${surah.nameTh} มีทั้งหมด ${surah.ayahCount} อายะฮ์)`,
    };
  }

  return {
    kind: 'valid',
    surah,
    ayah: ayahNum,
  };
}
