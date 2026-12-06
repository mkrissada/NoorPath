import type { AthkarItem, QcfPageData } from '../types/models.ts';

export interface QcfGlyphWord {
  page: number;
  code: string;
  isEnd: 0 | 1;
}

export interface QcfResolvedAyah {
  ayah: number;
  words: QcfGlyphWord[];
}

export interface QcfResolvedSegment {
  surah: number;
  from: number;
  to: number;
  ayahs: QcfResolvedAyah[];
}

export function buildQcfAyahIndex(
  qcfPages: QcfPageData[] | null | undefined
): Map<string, QcfGlyphWord[]> {
  const map = new Map<string, QcfGlyphWord[]>();
  if (!qcfPages || qcfPages.length === 0) return map;

  for (const pageObj of qcfPages) {
    for (const lineItem of pageObj.lines) {
      if (lineItem.t !== 'words') continue;
      for (const [sNum, aNum, isEnd, code] of lineItem.w) {
        const key = `${sNum}:${aNum}`;
        let arr = map.get(key);
        if (!arr) {
          arr = [];
          map.set(key, arr);
        }
        arr.push({ page: pageObj.p, code, isEnd });
      }
    }
  }
  return map;
}

export function resolveSurahAyahQcfWords(
  surah: number,
  ayah: number,
  ayahIndex: Map<string, QcfGlyphWord[]>
): { nonEndWords: QcfGlyphWord[]; trailingEndGlyph: QcfGlyphWord | null; pages: number[] } {
  const all = ayahIndex.get(`${surah}:${ayah}`) ?? [];
  const nonEndWords: QcfGlyphWord[] = [];
  let trailingEndGlyph: QcfGlyphWord | null = null;
  const pagesSet = new Set<number>();

  for (const w of all) {
    pagesSet.add(w.page);
    if (w.isEnd) {
      trailingEndGlyph = w;
    } else {
      nonEndWords.push(w);
    }
  }

  return {
    nonEndWords,
    trailingEndGlyph,
    pages: Array.from(pagesSet),
  };
}

export function resolveAthkarItemQcf(
  item: Pick<AthkarItem, 'quran_refs' | 'qcf_slices'>,
  ayahIndex: Map<string, QcfGlyphWord[]>
): {
  segments: QcfResolvedSegment[];
  neededPages: number[];
  maskWords: QcfGlyphWord[];
  trailingEndGlyph: QcfGlyphWord | null;
} {
  const segments: QcfResolvedSegment[] = [];
  const pagesSet = new Set<number>();
  const maskWords: QcfGlyphWord[] = [];
  let trailingEndGlyph: QcfGlyphWord | null = null;

  if (ayahIndex.size === 0) {
    return { segments, neededPages: [], maskWords, trailingEndGlyph };
  }

  if (item.quran_refs && item.quran_refs.length > 0) {
    for (const seg of item.quran_refs) {
      const ayahs: QcfResolvedAyah[] = [];
      for (let a = seg.from; a <= seg.to; a++) {
        const rawWords = ayahIndex.get(`${seg.surah}:${a}`) ?? [];
        if (rawWords.length === 0) {
          return { segments: [], neededPages: [], maskWords: [], trailingEndGlyph: null };
        }
        ayahs.push({ ayah: a, words: rawWords });
        for (const w of rawWords) {
          pagesSet.add(w.page);
          if (w.isEnd) trailingEndGlyph = w;
          else maskWords.push(w);
        }
      }
      segments.push({
        surah: seg.surah,
        from: seg.from,
        to: seg.to,
        ayahs,
      });
    }
    return {
      segments,
      neededPages: Array.from(pagesSet),
      maskWords,
      trailingEndGlyph,
    };
  }

  if (item.qcf_slices && item.qcf_slices.length > 0) {
    for (const sl of item.qcf_slices) {
      const { nonEndWords, trailingEndGlyph: endGlyph } = resolveSurahAyahQcfWords(
        sl.surah,
        sl.ayah,
        ayahIndex
      );
      if (nonEndWords.length === 0) {
        return { segments: [], neededPages: [], maskWords: [], trailingEndGlyph: null };
      }
      const sliced = nonEndWords.slice(sl.startWord, sl.endWord);
      if (sliced.length === 0) {
        return { segments: [], neededPages: [], maskWords: [], trailingEndGlyph: null };
      }
      const ayahWords = sl.includeEnd && endGlyph ? [...sliced, endGlyph] : [...sliced];
      for (const w of sliced) {
        pagesSet.add(w.page);
        maskWords.push(w);
      }
      if (sl.includeEnd && endGlyph) {
        pagesSet.add(endGlyph.page);
        trailingEndGlyph = endGlyph;
      }

      const prevSeg = segments[segments.length - 1];
      if (prevSeg && prevSeg.surah === sl.surah && prevSeg.to + 1 === sl.ayah) {
        prevSeg.to = sl.ayah;
        prevSeg.ayahs.push({ ayah: sl.ayah, words: ayahWords });
      } else {
        segments.push({
          surah: sl.surah,
          from: sl.ayah,
          to: sl.ayah,
          ayahs: [{ ayah: sl.ayah, words: ayahWords }],
        });
      }
    }
    return {
      segments,
      neededPages: Array.from(pagesSet),
      maskWords,
      trailingEndGlyph,
    };
  }

  return { segments, neededPages: [], maskWords, trailingEndGlyph };
}

export interface QuranRefQcfItem {
  ayahNumber: number;
  words: QcfGlyphWord[];
  showLeadingEllipsis: boolean;
  showTrailingEllipsis: boolean;
}

export function resolveQuranRefQcfItems(
  surah: number,
  ayahs: ReadonlyArray<{ number: number }>,
  ayahIndex: Map<string, QcfGlyphWord[]>,
  startWord?: number,
  endWord?: number
): { items: QuranRefQcfItem[]; neededPages: number[] } {
  const items: QuranRefQcfItem[] = [];
  const pagesSet = new Set<number>();

  if (ayahIndex.size === 0 || ayahs.length === 0) {
    return { items, neededPages: [] };
  }

  const isPartial =
    ayahs.length === 1 && startWord !== undefined && endWord !== undefined;

  if (isPartial) {
    const ayahNumber = ayahs[0].number;
    const { nonEndWords, trailingEndGlyph } = resolveSurahAyahQcfWords(
      surah,
      ayahNumber,
      ayahIndex
    );
    if (nonEndWords.length === 0) {
      return { items: [], neededPages: [] };
    }
    const sW = Math.max(0, Math.min(nonEndWords.length, startWord));
    const eW = Math.max(sW, Math.min(nonEndWords.length, endWord));
    const sliced = nonEndWords.slice(sW, eW);
    const words =
      eW >= nonEndWords.length && trailingEndGlyph
        ? [...sliced, trailingEndGlyph]
        : [...sliced];

    for (const w of words) {
      pagesSet.add(w.page);
    }

    items.push({
      ayahNumber,
      words,
      showLeadingEllipsis: sW > 0,
      showTrailingEllipsis: eW < nonEndWords.length,
    });
    return { items, neededPages: Array.from(pagesSet) };
  }

  for (const ayah of ayahs) {
    const { nonEndWords, trailingEndGlyph } = resolveSurahAyahQcfWords(
      surah,
      ayah.number,
      ayahIndex
    );
    const words = trailingEndGlyph
      ? [...nonEndWords, trailingEndGlyph]
      : [...nonEndWords];
    for (const w of words) {
      pagesSet.add(w.page);
    }
    items.push({
      ayahNumber: ayah.number,
      words,
      showLeadingEllipsis: false,
      showTrailingEllipsis: false,
    });
  }

  return { items, neededPages: Array.from(pagesSet) };
}
