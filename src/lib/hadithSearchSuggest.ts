import type { HadeethCategory, HadithItem } from '../types/models.ts';
import {
  hasArabicChars,
  matchesArabicQuery,
  normalizeArabicForSearch,
} from './arabicSearch.ts';

export interface SearchSuggestion {
  text: string;
  kind: 'category' | 'arabic' | 'phrase' | 'hadith';
  count?: number;
  categoryId?: string;
  hadithId?: string;
  collection?: 'nawawi40' | 'hadeethenc';
}

export interface SearchSuggestionIndex {
  entries: SearchSuggestion[];
}

const SEED_ARABIC_PHRASES = [
  'أين الله',
  'إنما الأعمال بالنيات',
  'الدين النصيحة',
  'بني الإسلام على خمس',
  'لا تغضب',
  'سبحان الله',
  'لا إله إلا الله',
  'تعاهدوا هذا القرآن',
  'من حسن إسلام المرء',
  'أستغفر الله',
];

const SEED_THAI_TOPICS = [
  'ละหมาด',
  'ถือศีลอด',
  'ซะกาต',
  'ฮัจญ์',
  'ดุอาอ์',
  'อัลกุรอาน',
  'อะกีดะฮ์',
  'เตาฮีด',
  'ซุนนะฮ์',
  'มารยาท',
  'ความอดทน',
  'เตาบะฮ์',
  'อิสติฆฟาร',
  'บิดามารดา',
  'เพื่อนบ้าน',
  'ความบริสุทธิ์ใจ',
  'การเดินทาง',
  'อัล-ญาริยะฮ์',
  'ทาสหญิง',
  'อบูฮุร็อยเราะฮ์',
  'ท่านหญิงอาอิชะฮ์',
  'อุมัร',
  'อิบนุอุมัร',
  'อิบนุอับบาส',
  'มุอาวิยะฮ์',
  'บุคอรีย์',
  'อัล-บุคอรีย์',
  'มุสลิม',
  'อบูดาวูด',
  'ติรมิซีย์',
  'นะซาอีย์',
  'อิบนุ มาญะฮ์',
  'อะห์มัด',
  'มาลิก',
];

const KIND_PRIORITY: Record<SearchSuggestion['kind'], number> = {
  category: 4,
  arabic: 3,
  phrase: 2,
  hadith: 1,
};

function cleanSuggestionTitle(raw: string): string {
  return raw
    .replace(/^[“"«]+|[”"»]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const THAI_PUNCT_AND_SPACE_RE = /[\s\-–—_/\\'"“”«»()[\]{},.:;?!ฯ]+/g;

export function normalizeThaiForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u0E3A\u0E47\u0E4C]/g, '')
    .replace(THAI_PUNCT_AND_SPACE_RE, ' ')
    .trim();
}

export function compactThaiForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/ีย(?:\u0E4C)?(?=$|[\s\-–—'"“”«»()[\],.:;?!ฯ])/g, 'ี')
    .replace(/[\u0E3A\u0E47\u0E4C]/g, '')
    .replace(/ฮ/g, 'ห')
    .replace(/ติรมีซี/g, 'ติรมิซี')
    .replace(/นะสาอี/g, 'นะซาอี')
    .replace(/อบีดาวูด/g, 'อบูดาวูด')
    .replace(THAI_PUNCT_AND_SPACE_RE, '');
}

export function matchesThaiQuery(
  text: string | undefined,
  query: string
): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = query.trim();
  if (!trimmed) return false;

  const lowQ = trimmed.toLowerCase();
  if (text.toLowerCase().includes(lowQ)) return true;

  const normQ = normalizeThaiForSearch(trimmed);
  if (normQ && normalizeThaiForSearch(text).includes(normQ)) return true;

  const compactQ = compactThaiForSearch(trimmed);
  if (compactQ && compactThaiForSearch(text).includes(compactQ)) return true;

  return false;
}

export function matchesHadithSearchQuery(
  item: HadithItem,
  query: string,
  categoryById: Map<string, HadeethCategory>,
  extraTexts?: string[]
): boolean {
  const rawQ = query.trim();
  if (!rawQ) return true;
  const q = rawQ.toLowerCase();

  if (
    String(item.number).toLowerCase() === q ||
    String(item.id).toLowerCase() === q
  ) {
    return true;
  }

  if (hasArabicChars(rawQ)) {
    if (
      matchesArabicQuery(item.arabic, rawQ) ||
      matchesArabicQuery(item.titleAr ?? '', rawQ) ||
      matchesArabicQuery(item.takhrijTh, rawQ) ||
      matchesArabicQuery(item.thaiText, rawQ) ||
      matchesArabicQuery(item.explanationTh, rawQ) ||
      matchesArabicQuery(item.referenceTh ?? '', rawQ) ||
      (item.appNotes ?? []).some((n) => matchesArabicQuery(n, rawQ)) ||
      (extraTexts ?? []).some((t) => matchesArabicQuery(t, rawQ))
    ) {
      return true;
    }
  }

  const candidateFields: Array<string | undefined> = [
    item.titleTh,
    item.thaiText,
    item.explanationTh,
    item.takhrijTh,
    item.gradeTh,
    item.referenceTh,
    item.sourceName,
    item.sourceBook,
    ...(item.appNotes ?? []),
    ...(item.hints ?? []),
    ...(item.categoryIds ?? []).map((cid) => categoryById.get(cid)?.title),
    ...(extraTexts ?? []),
  ];

  return candidateFields.some((field) => matchesThaiQuery(field, rawQ));
}

export function searchAllHadiths(
  nawawiItems: HadithItem[],
  encItems: HadithItem[],
  query: string,
  categoryById: Map<string, HadeethCategory>,
  getExtraTexts?: (item: HadithItem) => string[] | undefined
): {
  nawawiMatches: HadithItem[];
  encMatches: HadithItem[];
  combined: HadithItem[];
} {
  const nawawiMatches = nawawiItems.filter((item) =>
    matchesHadithSearchQuery(item, query, categoryById, getExtraTexts?.(item))
  );
  const encMatches = encItems.filter((item) =>
    matchesHadithSearchQuery(item, query, categoryById, getExtraTexts?.(item))
  );
  return {
    nawawiMatches,
    encMatches,
    combined: [...nawawiMatches, ...encMatches],
  };
}

export function buildHadithSearchSuggestionsIndex(
  items: HadithItem[],
  categories: HadeethCategory[],
  itemCountById: Map<string, number>
): SearchSuggestionIndex {
  const dedup = new Map<string, SearchSuggestion>();

  const register = (entry: SearchSuggestion) => {
    const clean = entry.text.trim();
    if (!clean) return;
    const normKey = hasArabicChars(clean)
      ? `ar:${normalizeArabicForSearch(clean)}`
      : `th:${clean.toLowerCase()}`;
    const existing = dedup.get(normKey);
    if (!existing || KIND_PRIORITY[entry.kind] > KIND_PRIORITY[existing.kind]) {
      dedup.set(normKey, { ...entry, text: clean });
    }
  };

  for (const phrase of SEED_ARABIC_PHRASES) {
    const count = items.reduce(
      (acc, item) => (matchesArabicQuery(item.arabic, phrase) ? acc + 1 : acc),
      0
    );
    if (count > 0 || items.length === 0) {
      register({ text: phrase, kind: 'arabic', count });
    }
  }

  for (const topic of SEED_THAI_TOPICS) {
    const count = items.reduce(
      (acc, item) =>
        matchesThaiQuery(item.titleTh, topic) ||
        matchesThaiQuery(item.thaiText, topic) ||
        matchesThaiQuery(item.explanationTh, topic) ||
        matchesThaiQuery(item.takhrijTh, topic) ||
        matchesThaiQuery(item.referenceTh, topic)
          ? acc + 1
          : acc,
      0
    );
    if (count > 0 || items.length === 0) {
      register({ text: topic, kind: 'phrase', count });
    }
  }

  for (const cat of categories) {
    const count = itemCountById.get(cat.id) ?? cat.hadeethsCount;
    if (count <= 0) continue;
    register({
      text: cat.title,
      kind: 'category',
      count,
      categoryId: cat.id,
    });
  }

  for (const item of items) {
    const title = cleanSuggestionTitle(item.titleTh);
    if (!title || title.length > 58) continue;
    register({
      text: title,
      kind: 'hadith',
      hadithId: item.id,
      collection: item.collection,
    });
  }

  return { entries: Array.from(dedup.values()) };
}

export function getSearchSuggestions(
  query: string,
  index: SearchSuggestionIndex,
  limit = 7
): SearchSuggestion[] {
  const trimmed = query.trim();
  if (!trimmed || limit <= 0) return [];

  const isArabic = hasArabicChars(trimmed);
  const normQ = isArabic ? normalizeArabicForSearch(trimmed) : trimmed.toLowerCase();
  const compactQ = isArabic ? '' : compactThaiForSearch(trimmed);
  if (!normQ && !compactQ) return [];

  const scored: Array<{ tier: number; entry: SearchSuggestion }> = [];

  for (const entry of index.entries) {
    const candidate = isArabic
      ? normalizeArabicForSearch(entry.text)
      : entry.text.toLowerCase();
    if (!candidate || candidate === normQ) continue;

    let matchIdx = candidate.indexOf(normQ);
    if (matchIdx < 0 && !isArabic && compactQ) {
      const compactCandidate = compactThaiForSearch(entry.text);
      if (compactCandidate === compactQ) continue;
      matchIdx = compactCandidate.indexOf(compactQ);
    }
    if (matchIdx < 0) continue;

    let tier = 2;
    if (matchIdx === 0) {
      tier = 0;
    } else {
      const prevChar = candidate[matchIdx - 1];
      if (prevChar === ' ' || prevChar === '-' || prevChar === '(') {
        tier = 1;
      }
    }
    scored.push({ tier, entry });
  }

  scored.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    const countDiff = (b.entry.count ?? 0) - (a.entry.count ?? 0);
    if (countDiff !== 0) return countDiff;
    const kindDiff = KIND_PRIORITY[b.entry.kind] - KIND_PRIORITY[a.entry.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.entry.text.length - b.entry.text.length;
  });

  return scored.slice(0, limit).map((s) => s.entry);
}

export function getInlineGhostCompletion(
  query: string,
  suggestions: SearchSuggestion[]
): string | null {
  if (!query || suggestions.length === 0) return null;
  const trimmedStart = query.trimStart();
  if (!trimmedStart) return null;

  const topText = suggestions[0].text;
  if (topText.length <= trimmedStart.length) return null;

  if (hasArabicChars(trimmedStart)) {
    if (topText.startsWith(trimmedStart)) {
      return topText.slice(trimmedStart.length);
    }
    return null;
  }

  if (topText.toLowerCase().startsWith(trimmedStart.toLowerCase())) {
    return topText.slice(trimmedStart.length);
  }
  return null;
}
