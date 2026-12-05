import type {
  TafsirContentBlock,
  TafsirIbnKathirArticle,
  TafsirIbnKathirAyahEntry,
  TafsirIbnKathirDataset,
} from '../types/models.ts';

export const TAFSIR_NOT_AVAILABLE_TH = 'ยังไม่มีคำอธิบายตัฟซีรภาษาไทยสำหรับอายะฮ์นี้';

export interface AyahNumberRange {
  from: number;
  to: number;
}

export interface IbnKathirSurahCoverage {
  coveredAyahs: number;
  totalAyahs: number;
  entriesCount: number;
  missingRanges: AyahNumberRange[];
}

export function findIbnKathirAyahEntry(
  dataset: TafsirIbnKathirDataset | null | undefined,
  surah: number,
  ayah: number
): TafsirIbnKathirAyahEntry | null {
  if (!dataset || !Array.isArray(dataset.ayahEntries)) return null;
  return (
    dataset.ayahEntries.find(
      (entry) =>
        entry.surah === surah && ayah >= entry.fromAyah && ayah <= entry.toAyah
    ) ?? null
  );
}

export function getIbnKathirEntriesForSurah(
  dataset: TafsirIbnKathirDataset | null | undefined,
  surah: number
): TafsirIbnKathirAyahEntry[] {
  if (!dataset || !Array.isArray(dataset.ayahEntries)) return [];
  return dataset.ayahEntries
    .filter((entry) => entry.surah === surah)
    .sort((a, b) => a.fromAyah - b.fromAyah || a.toAyah - b.toAyah);
}

export function getIbnKathirArticlesForSurah(
  dataset: TafsirIbnKathirDataset | null | undefined,
  surah: number
): TafsirIbnKathirArticle[] {
  if (!dataset || !Array.isArray(dataset.articles)) return [];
  return dataset.articles
    .filter((article) => article.relatedSurah === surah)
    .sort((a, b) => a.order - b.order);
}

export function getIbnKathirSurahCoverage(
  dataset: TafsirIbnKathirDataset | null | undefined,
  surah: number,
  totalAyahs: number
): IbnKathirSurahCoverage {
  const entries = getIbnKathirEntriesForSurah(dataset, surah);
  const coveredSet = new Set<number>();
  for (const entry of entries) {
    const start = Math.max(1, entry.fromAyah);
    const end = totalAyahs > 0 ? Math.min(totalAyahs, entry.toAyah) : entry.toAyah;
    for (let a = start; a <= end; a += 1) {
      coveredSet.add(a);
    }
  }

  const missingRanges: AyahNumberRange[] = [];
  if (totalAyahs > 0) {
    let rangeStart: number | null = null;
    for (let a = 1; a <= totalAyahs; a += 1) {
      if (!coveredSet.has(a)) {
        if (rangeStart === null) rangeStart = a;
      } else if (rangeStart !== null) {
        missingRanges.push({ from: rangeStart, to: a - 1 });
        rangeStart = null;
      }
    }
    if (rangeStart !== null) {
      missingRanges.push({ from: rangeStart, to: totalAyahs });
    }
  }

  return {
    coveredAyahs: coveredSet.size,
    totalAyahs,
    entriesCount: entries.length,
    missingRanges,
  };
}

export function formatMissingRangesLabel(ranges: AyahNumberRange[]): string {
  return ranges
    .map((r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`))
    .join(', ');
}

export function getIbnKathirPlainText(blocks: TafsirContentBlock[]): string {
  return blocks.map((b) => b.text).join('\n');
}
