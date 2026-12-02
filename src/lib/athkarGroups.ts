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

export interface SimilarAthkarPair {
  id: string;
  title: string;
  morning: AthkarOccurrence;
  evening: AthkarOccurrence;
  diffPairs: AthkarDiffPairItem[];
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

function computeWordDiffPairs(
  morningItem: AthkarItem,
  eveningItem: AthkarItem
): AthkarDiffPairItem[] {
  const mWords = morningItem.arabic.trim().split(/\s+/).filter(Boolean);
  const eWords = eveningItem.arabic.trim().split(/\s+/).filter(Boolean);
  const pairs: AthkarDiffPairItem[] = [];
  const seen = new Set<string>();
  const minLen = Math.min(mWords.length, eWords.length);

  for (let i = 0; i < minLen; i++) {
    const mNorm = stripDiacriticsAndHamza(mWords[i]);
    const eNorm = stripDiacriticsAndHamza(eWords[i]);
    if (mNorm !== eNorm) {
      const dedupKey = `${mNorm}=>${eNorm}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const hint = ARABIC_WORD_DIFF_THAI.find(
        (entry) => mNorm.includes(entry.mStem) && eNorm.includes(entry.eStem)
      );
      pairs.push({
        morningAr: mWords[i],
        eveningAr: eWords[i],
        ...(hint ? { morningTh: hint.morningTh, eveningTh: hint.eveningTh } : {}),
      });
    }
  }

  return pairs;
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

      const pair: SimilarAthkarPair = {
        id: `sabah:${sItem.id}-masaa:${mItem.id}`,
        title: sItem.title_th || mItem.title_th || 'อัซการคู่คล้าย เช้า–เย็น',
        morning: morningOcc,
        evening: eveningOcc,
        diffPairs: computeWordDiffPairs(sItem, mItem),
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
