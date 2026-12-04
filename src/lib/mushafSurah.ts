import type {
  AyahData,
  MushafPageInfo,
  QcfPageData,
  SurahPayload,
} from '../types/models.ts';

export interface QcfWordToken {
  page: number;
  code: string;
  isEnd: 0 | 1;
}

export interface SurahMushafSection {
  page: number;
  juz: number;
  ayahs: AyahData[];
  qcfWordsByAyah: Map<number, QcfWordToken[]>;
}

/**
 * Extracts Mushaf page sections strictly for `surahPayload.number` (never including
 * trailing or leading ayahs from neighboring Surahs on shared Mushaf pages).
 */
export function buildSurahMushafSections(
  surahPayload: SurahPayload,
  qcfPages: QcfPageData[] | null
): { sections: SurahMushafSection[]; pageNumbers: number[] } {
  const surahNum = surahPayload.number;
  const allTokensByAyah = new Map<number, QcfWordToken[]>();

  if (qcfPages) {
    for (const pageObj of qcfPages) {
      for (const lineItem of pageObj.lines) {
        if (lineItem.t !== 'words') continue;
        for (const [sNum, aNum, isEnd, code] of lineItem.w) {
          if (sNum !== surahNum) continue;
          let arr = allTokensByAyah.get(aNum);
          if (!arr) {
            arr = [];
            allTokensByAyah.set(aNum, arr);
          }
          arr.push({ page: pageObj.p, code, isEnd });
        }
      }
    }
  }

  const sections: SurahMushafSection[] = [];
  const pageNumbers: number[] = [];
  const seenPages = new Set<number>();

  for (const ayah of surahPayload.ayahs) {
    const tokens = allTokensByAyah.get(ayah.number) ?? [];
    const pageNum =
      ayah.page ?? tokens[0]?.page ?? surahPayload.metadata.startPage ?? 1;
    const juzNum = ayah.juz ?? 1;

    let current = sections[sections.length - 1];
    if (!current || current.page !== pageNum) {
      current = {
        page: pageNum,
        juz: juzNum,
        ayahs: [],
        qcfWordsByAyah: new Map<number, QcfWordToken[]>(),
      };
      sections.push(current);
      if (!seenPages.has(pageNum)) {
        seenPages.add(pageNum);
        pageNumbers.push(pageNum);
      }
    }

    current.ayahs.push(ayah);
    if (tokens.length > 0) {
      current.qcfWordsByAyah.set(ayah.number, tokens);
    }
  }

  return { sections, pageNumbers };
}

/**
 * Resolves the target Surah (and optional Ayah > 1) when entering MushafView.
 * When given only a Mushaf page number, prefers a Surah that begins (`from === 1`)
 * on that page so opening from a Surah/Juz jump starts cleanly at the Surah start.
 */
export function resolveSurahFromMushafTarget(
  target: { page?: number; surah?: number; ayah?: number } | null,
  mushafPages: MushafPageInfo[],
  fallbackSurah: number
): { surah: number; targetAyah: number | null } {
  if (
    target?.surah &&
    Number.isFinite(target.surah) &&
    target.surah >= 1 &&
    target.surah <= 114
  ) {
    const cleanSurah = Math.floor(target.surah);
    const cleanAyah =
      target.ayah && Number.isFinite(target.ayah) && target.ayah > 1
        ? Math.floor(target.ayah)
        : null;
    return { surah: cleanSurah, targetAyah: cleanAyah };
  }

  if (
    target?.page &&
    Number.isFinite(target.page) &&
    target.page >= 1 &&
    target.page <= 604
  ) {
    const pageInfo = mushafPages[Math.floor(target.page) - 1];
    if (pageInfo && pageInfo.segments.length > 0) {
      const startingSeg = pageInfo.segments.find((seg) => seg.from === 1);
      if (startingSeg) {
        return { surah: startingSeg.surah, targetAyah: null };
      }
      const firstSeg = pageInfo.segments[0];
      return {
        surah: firstSeg.surah,
        targetAyah: firstSeg.from > 1 ? firstSeg.from : null,
      };
    }
  }

  const safeFallback =
    Number.isFinite(fallbackSurah) && fallbackSurah >= 1 && fallbackSurah <= 114
      ? Math.floor(fallbackSurah)
      : 1;
  return { surah: safeFallback, targetAyah: null };
}
