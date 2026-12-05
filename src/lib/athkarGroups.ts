import type { AthkarDataset, AthkarItem } from '../types/models.ts';

export interface AthkarOccurrence {
  categoryId: string;
  categoryTitle: string;
  itemId: number;
  item: AthkarItem;
}

export interface SharedAthkarGroup {
  groupKey: string;
  title: string;
  primary: AthkarOccurrence;
  occurrences: AthkarOccurrence[];
  categoryCount: number;
}

export interface AthkarDiffPairItem {
  morningAr: string;
  eveningAr: string;
  morningTh?: string;
  eveningTh?: string;
}

export interface TextDiffSegment {
  text: string;
  isDiff: boolean;
}

export interface SimilarAthkarPair {
  id: string;
  title: string;
  morning: AthkarOccurrence;
  evening: AthkarOccurrence;
  diffPairs: AthkarDiffPairItem[];
  morningArabicDiffIndices: Set<number>;
  eveningArabicDiffIndices: Set<number>;
  morningTranslitSegments: TextDiffSegment[];
  eveningTranslitSegments: TextDiffSegment[];
  morningThaiSegments: TextDiffSegment[];
  eveningThaiSegments: TextDiffSegment[];
}

export interface AthkarGroupAnalysis {
  sharedGroups: SharedAthkarGroup[];
  similarPairs: SimilarAthkarPair[];
  sharedByKey: Map<string, SharedAthkarGroup>;
  pairByKey: Map<string, SimilarAthkarPair>;
}

const ARABIC_WORD_DIFF_THAI: Array<{
  mStem: string;
  eStem: string;
  morningTh: string;
  eveningTh: string;
}> = [
  { mStem: 'اصبحنا', eStem: 'امسينا', morningTh: 'อัศบะฮ์นา (ยามเช้า)', eveningTh: 'อัมซัยนา (ยามเย็น)' },
  { mStem: 'واصبح', eStem: 'وامسى', morningTh: 'วะอัศบะฮัล', eveningTh: 'วะอัมซัล' },
  { mStem: 'امسينا', eStem: 'اصبحنا', morningTh: 'อัมซัยนา', eveningTh: 'อัศบะฮ์นา' },
  { mStem: 'هذا', eStem: 'هذه', morningTh: 'ฮาซา (วันนี้)', eveningTh: 'ฮาซิฮิ (คืนนี้)' },
  { mStem: 'اليوم', eStem: 'الليلة', morningTh: 'อัลเยามิ (วัน)', eveningTh: 'อัลลัยละติ (คืน)' },
  { mStem: 'بعده', eStem: 'بعدها', morningTh: 'บะอ์ดะฮู (หลังวันนี้)', eveningTh: 'บะอ์ดะฮา (หลังคืนนี้)' },
  { mStem: 'النشور', eStem: 'المصير', morningTh: 'อันนุชูร (การฟื้นคืน)', eveningTh: 'อัลมะศีร (การกลับคืน)' },
];

export function normalizeAthkarArabicSignature(arabic: string): string {
  return arabic
    .replace(/^أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ\s*/g, '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\s.,،؛:()﴿﴾0-9٠-٩-]+/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .slice(0, 90);
}

export function getAthkarCanonicalKey(item: Pick<AthkarItem, 'arabic' | 'quran_refs'>): string {
  if (item.quran_refs && item.quran_refs.length > 0) {
    return (
      'q:' +
      item.quran_refs
        .map((seg) => `${seg.surah}:${seg.from}-${seg.to}`)
        .join(',')
    );
  }
  return 'a:' + normalizeAthkarArabicSignature(item.arabic);
}

function extractHisnRefNumber(ref?: string): string | null {
  if (!ref) return null;
  const m = ref.match(/#\s*(\d+)/);
  return m ? m[1] : null;
}

function stripDiacriticsAndHamza(word: string): string {
  return word
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا');
}

function computeLcsAlignment<T>(
  a: T[],
  b: T[],
  keyFn: (item: T) => string
): { aMatched: boolean[]; bMatched: boolean[]; pairs: Array<[number, number]> } {
  const m = a.length;
  const n = b.length;
  const aKeys = a.map(keyFn);
  const bKeys = b.map(keyFn);

  // When two texts have equal token counts and align predominantly in-place,
  // positional comparison preserves swapped pairs like "أَصْبَحْنَا ... أَمْسَيْنَا" vs "أَمْسَيْنَا ... أَصْبَحْنَا".
  if (m === n) {
    let mismatchCount = 0;
    for (let k = 0; k < m; k++) {
      if (aKeys[k] !== bKeys[k]) mismatchCount++;
    }
    if (mismatchCount <= Math.ceil(m * 0.5)) {
      const aMatched = new Array<boolean>(m).fill(false);
      const bMatched = new Array<boolean>(n).fill(false);
      const pairs: Array<[number, number]> = [];
      for (let k = 0; k < m; k++) {
        if (aKeys[k] === bKeys[k]) {
          aMatched[k] = true;
          bMatched[k] = true;
          pairs.push([k, k]);
        }
      }
      return { aMatched, bMatched, pairs };
    }
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (aKeys[i] === bKeys[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const aMatched = new Array<boolean>(m).fill(false);
  const bMatched = new Array<boolean>(n).fill(false);
  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aKeys[i] === bKeys[j]) {
      aMatched[i] = true;
      bMatched[j] = true;
      pairs.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  return { aMatched, bMatched, pairs };
}

export function computeWordDiffIndices(
  wordsA: string[],
  wordsB: string[],
  normalize: (w: string) => string = stripDiacriticsAndHamza
): { aDiffIndices: Set<number>; bDiffIndices: Set<number> } {
  const { aMatched, bMatched } = computeLcsAlignment(wordsA, wordsB, normalize);
  const aDiffIndices = new Set<number>();
  const bDiffIndices = new Set<number>();
  for (let i = 0; i < aMatched.length; i++) {
    if (!aMatched[i]) aDiffIndices.add(i);
  }
  for (let j = 0; j < bMatched.length; j++) {
    if (!bMatched[j]) bDiffIndices.add(j);
  }
  return { aDiffIndices, bDiffIndices };
}

function tokenizeForTextDiff(text: string, mode: 'whitespace' | 'thai'): string[] {
  if (!text) return [];
  if (mode === 'thai') {
    const SegmenterCtor = (
      Intl as {
        Segmenter?: new (
          locale: string,
          options: { granularity: 'word' | 'grapheme' | 'sentence' }
        ) => { segment: (input: string) => Iterable<{ segment: string }> };
      }
    ).Segmenter;
    if (typeof SegmenterCtor === 'function') {
      const segmenter = new SegmenterCtor('th', { granularity: 'word' });
      return Array.from(segmenter.segment(text), (s) => s.segment).filter(Boolean);
    }
  }
  return text.split(/(\s+)/).filter(Boolean);
}

function mergeTextDiffSegments(tokens: string[], wordMask: Map<number, boolean>): TextDiffSegment[] {
  const out: TextDiffSegment[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const isDiff = Boolean(wordMask.get(i));
    const prev = out[out.length - 1];
    if (prev && prev.isDiff === isDiff) {
      prev.text += tok;
    } else {
      out.push({ text: tok, isDiff });
    }
  }
  return out;
}

export function computeTokenDiffSegments(
  textA: string,
  textB: string,
  mode: 'whitespace' | 'thai'
): { aSegments: TextDiffSegment[]; bSegments: TextDiffSegment[] } {
  const rawA = tokenizeForTextDiff(textA, mode);
  const rawB = tokenizeForTextDiff(textB, mode);
  const aWordEntries: Array<{ idx: number; text: string }> = [];
  const bWordEntries: Array<{ idx: number; text: string }> = [];

  for (let i = 0; i < rawA.length; i++) {
    if (!/^\s+$/.test(rawA[i])) aWordEntries.push({ idx: i, text: rawA[i] });
  }
  for (let j = 0; j < rawB.length; j++) {
    if (!/^\s+$/.test(rawB[j])) bWordEntries.push({ idx: j, text: rawB[j] });
  }

  const { aMatched, bMatched } = computeLcsAlignment(aWordEntries, bWordEntries, (item) =>
    item.text.trim().toLowerCase()
  );

  const aMask = new Map<number, boolean>();
  const bMask = new Map<number, boolean>();
  for (let i = 0; i < aWordEntries.length; i++) {
    if (!aMatched[i]) aMask.set(aWordEntries[i].idx, true);
  }
  for (let j = 0; j < bWordEntries.length; j++) {
    if (!bMatched[j]) bMask.set(bWordEntries[j].idx, true);
  }

  return {
    aSegments: mergeTextDiffSegments(rawA, aMask),
    bSegments: mergeTextDiffSegments(rawB, bMask),
  };
}

function computeWordDiffPairs(
  morningItem: AthkarItem,
  eveningItem: AthkarItem
): AthkarDiffPairItem[] {
  const mWords = morningItem.arabic.trim().split(/\s+/).filter(Boolean);
  const eWords = eveningItem.arabic.trim().split(/\s+/).filter(Boolean);
  const { pairs: anchors } = computeLcsAlignment(mWords, eWords, stripDiacriticsAndHamza);
  const sentinels = [...anchors, [mWords.length, eWords.length] as [number, number]];

  const out: AthkarDiffPairItem[] = [];
  const seen = new Set<string>();
  let mCur = 0;
  let eCur = 0;

  for (const [mAnchor, eAnchor] of sentinels) {
    const gapM = mWords.slice(mCur, mAnchor);
    const gapE = eWords.slice(eCur, eAnchor);
    if (gapM.length > 0 && gapE.length > 0) {
      const pairCount = Math.min(gapM.length, gapE.length);
      for (let k = 0; k < pairCount; k++) {
        const mWord = k === pairCount - 1 && gapM.length > pairCount ? gapM.slice(k).join(' ') : gapM[k];
        const eWord = k === pairCount - 1 && gapE.length > pairCount ? gapE.slice(k).join(' ') : gapE[k];
        const mNorm = stripDiacriticsAndHamza(mWord);
        const eNorm = stripDiacriticsAndHamza(eWord);
        const dedupKey = `${mNorm}=>${eNorm}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        const hint = ARABIC_WORD_DIFF_THAI.find(
          (entry) => mNorm.includes(entry.mStem) && eNorm.includes(entry.eStem)
        );
        out.push({
          morningAr: mWord,
          eveningAr: eWord,
          ...(hint ? { morningTh: hint.morningTh, eveningTh: hint.eveningTh } : {}),
        });
      }
    }
    mCur = mAnchor + 1;
    eCur = eAnchor + 1;
  }

  return out;
}

export function analyzeAthkarGroups(
  dataset: AthkarDataset | null | undefined
): AthkarGroupAnalysis {
  const sharedGroups: SharedAthkarGroup[] = [];
  const similarPairs: SimilarAthkarPair[] = [];
  const sharedByKey = new Map<string, SharedAthkarGroup>();
  const pairByKey = new Map<string, SimilarAthkarPair>();

  if (!dataset || dataset.categories.length === 0) {
    return { sharedGroups, similarPairs, sharedByKey, pairByKey };
  }

  const byCanonical = new Map<string, AthkarOccurrence[]>();

  for (const cat of dataset.categories) {
    for (const item of cat.items) {
      const key = getAthkarCanonicalKey(item);
      const occ: AthkarOccurrence = {
        categoryId: cat.id,
        categoryTitle: cat.title_th,
        itemId: item.id,
        item,
      };
      let list = byCanonical.get(key);
      if (!list) {
        list = [];
        byCanonical.set(key, list);
      }
      list.push(occ);
    }
  }

  for (const [groupKey, occurrences] of byCanonical.entries()) {
    const distinctCats = new Set(occurrences.map((o) => o.categoryId));
    if (distinctCats.size < 2 && occurrences.length < 2) continue;

    const primary = occurrences[0];
    const group: SharedAthkarGroup = {
      groupKey,
      title: primary.item.title_th || primary.item.arabic.slice(0, 48),
      primary,
      occurrences,
      categoryCount: distinctCats.size,
    };
    sharedGroups.push(group);
    for (const occ of occurrences) {
      sharedByKey.set(`${occ.categoryId}:${occ.itemId}`, group);
    }
  }

  sharedGroups.sort((a, b) => {
    const catDiff = b.categoryCount - a.categoryCount;
    if (catDiff !== 0) return catDiff;
    return b.occurrences.length - a.occurrences.length;
  });

  // Detect sabah <-> masaa near-identical pairs differing by morning/evening wording
  const sabahCat = dataset.categories.find((c) => c.id === 'sabah');
  const masaaCat = dataset.categories.find((c) => c.id === 'masaa');
  if (sabahCat && masaaCat) {
    for (const sItem of sabahCat.items) {
      const sRef = extractHisnRefNumber(sItem.reference);
      if (!sRef) continue;
      const sCanon = getAthkarCanonicalKey(sItem);
      const mItem = masaaCat.items.find(
        (m) =>
          extractHisnRefNumber(m.reference) === sRef &&
          getAthkarCanonicalKey(m) !== sCanon
      );
      if (!mItem) continue;

      const morningOcc: AthkarOccurrence = {
        categoryId: sabahCat.id,
        categoryTitle: sabahCat.title_th,
        itemId: sItem.id,
        item: sItem,
      };
      const eveningOcc: AthkarOccurrence = {
        categoryId: masaaCat.id,
        categoryTitle: masaaCat.title_th,
        itemId: mItem.id,
        item: mItem,
      };

      const mWords = sItem.arabic.trim().split(/\s+/).filter(Boolean);
      const eWords = mItem.arabic.trim().split(/\s+/).filter(Boolean);
      const { aDiffIndices: morningArabicDiffIndices, bDiffIndices: eveningArabicDiffIndices } =
        computeWordDiffIndices(mWords, eWords, stripDiacriticsAndHamza);
      const { aSegments: morningTranslitSegments, bSegments: eveningTranslitSegments } =
        computeTokenDiffSegments(
          sItem.transliteration ?? '',
          mItem.transliteration ?? '',
          'whitespace'
        );
      const { aSegments: morningThaiSegments, bSegments: eveningThaiSegments } =
        computeTokenDiffSegments(
          sItem.translation_th ?? '',
          mItem.translation_th ?? '',
          'thai'
        );

      const pair: SimilarAthkarPair = {
        id: `sabah:${sItem.id}-masaa:${mItem.id}`,
        title: sItem.title_th || mItem.title_th || 'อัซการคู่คล้าย เช้า–เย็น',
        morning: morningOcc,
        evening: eveningOcc,
        diffPairs: computeWordDiffPairs(sItem, mItem),
        morningArabicDiffIndices,
        eveningArabicDiffIndices,
        morningTranslitSegments,
        eveningTranslitSegments,
        morningThaiSegments,
        eveningThaiSegments,
      };
      similarPairs.push(pair);
      pairByKey.set(`sabah:${sItem.id}`, pair);
      pairByKey.set(`masaa:${mItem.id}`, pair);
    }
  }

  return {
    sharedGroups,
    similarPairs,
    sharedByKey,
    pairByKey,
  };
}
