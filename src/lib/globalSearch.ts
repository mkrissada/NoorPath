import type {
  AthkarDataset,
  AwammEntry,
  BookmarkItem,
  HadeethCategory,
  HadithItem,
  HadithNote,
  QuranNote,
  SurahMeta,
  SurahPayload,
  TafsirIbnKathirDataset,
} from '../types/models.ts';
import { hasArabicChars, matchesArabicQuery } from './arabicSearch.ts';
import { makeHadithNoteKey } from './hadithNotes.ts';
import {
  matchesHadithSearchQuery,
  matchesThaiQuery,
} from './hadithSearchSuggest.ts';
import { parseSurahAyahQuery } from './surahSearch.ts';
import { getIbnKathirPlainText } from './tafsirIbnKathir.ts';

export type GlobalSearchSection = 'quran' | 'hadith' | 'athkar' | 'notes';

export const GLOBAL_SEARCH_SECTIONS: Array<{
  id: GlobalSearchSection;
  label: string;
}> = [
  { id: 'quran', label: 'อัลกุรอาน' },
  { id: 'hadith', label: 'ฮะดีษ' },
  { id: 'athkar', label: 'อัซการ' },
  { id: 'notes', label: 'บันทึก' },
];

const SECTION_LABELS: Record<GlobalSearchSection, string> = {
  quran: 'อัลกุรอาน',
  hadith: 'ฮะดีษ',
  athkar: 'อัซการ',
  notes: 'บันทึก',
};

export type GlobalSearchTarget =
  | { kind: 'quran'; surah: number; ayah?: number }
  | { kind: 'tafsir'; articleId?: string; surah?: number; ayah?: number }
  | { kind: 'hadith'; collection: 'nawawi40' | 'hadeethenc'; hadithId: string }
  | { kind: 'athkar'; categoryId: string; itemId?: number }
  | { kind: 'awamm'; entryId: string };

export interface GlobalSearchHit {
  id: string;
  section: GlobalSearchSection;
  sectionLabel: string;
  subLabel: string;
  title: string;
  snippet: string;
  arabicSnippet?: string;
  target: GlobalSearchTarget;
}

export interface GlobalSearchDataset {
  surahsIndex: SurahMeta[];
  loadedSurahs?: SurahPayload[];
  ibnKathirDataset?: TafsirIbnKathirDataset | null;
  nawawiItems: HadithItem[];
  hadeethEncItems: HadithItem[];
  hadeethCategories?: HadeethCategory[];
  athkarDataset: AthkarDataset | null;
  quranNotes: QuranNote[];
  hadithNotes: HadithNote[];
  bookmarks: BookmarkItem[];
  awammEntries: AwammEntry[];
}

export interface GlobalSearchResult {
  query: string;
  totalCount: number;
  counts: Record<GlobalSearchSection, number>;
  sections: Record<GlobalSearchSection, GlobalSearchHit[]>;
  allHits: GlobalSearchHit[];
}

function matchesAnyText(text: string | undefined, query: string): boolean {
  if (!text || typeof text !== 'string') return false;
  if (hasArabicChars(query) && matchesArabicQuery(text, query)) {
    return true;
  }
  return matchesThaiQuery(text, query);
}

function makeSnippet(text: string | undefined, query: string, maxLen = 140): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;

  const lowClean = clean.toLowerCase();
  const lowQ = query.trim().toLowerCase();
  const idx = lowQ ? lowClean.indexOf(lowQ) : -1;
  if (idx > 35) {
    const start = Math.max(0, idx - 32);
    const slice = clean.slice(start, start + maxLen).trim();
    return `…${slice}${start + maxLen < clean.length ? '…' : ''}`;
  }
  return `${clean.slice(0, maxLen).trim()}…`;
}

export function runGlobalAppSearch(
  query: string,
  dataset: GlobalSearchDataset,
  options?: { maxPerSection?: number }
): GlobalSearchResult {
  const rawQ = query.trim();
  const maxPerSection = options?.maxPerSection ?? 25;

  const counts: Record<GlobalSearchSection, number> = {
    quran: 0,
    hadith: 0,
    athkar: 0,
    notes: 0,
  };
  const sections: Record<GlobalSearchSection, GlobalSearchHit[]> = {
    quran: [],
    hadith: [],
    athkar: [],
    notes: [],
  };

  if (!rawQ) {
    return { query: '', totalCount: 0, counts, sections, allHits: [] };
  }

  const pushHit = (hit: GlobalSearchHit) => {
    counts[hit.section] += 1;
    if (sections[hit.section].length < maxPerSection) {
      sections[hit.section].push(hit);
    }
  };

  // 1. QURAN (surah:ayah reference, surah metadata, and loaded full-text ayahs)
  const seenAyahKeys = new Set<string>();
  const surahMap = new Map<number, SurahPayload>();
  for (const s of dataset.loadedSurahs ?? []) {
    surahMap.set(s.number, s);
  }

  const refLookup = parseSurahAyahQuery(rawQ, dataset.surahsIndex);
  if (refLookup.kind === 'valid') {
    const key = `${refLookup.surah.number}:${refLookup.ayah}`;
    seenAyahKeys.add(key);
    const loadedAyah = surahMap
      .get(refLookup.surah.number)
      ?.ayahs.find((a) => a.number === refLookup.ayah);
    pushHit({
      id: `quran:ref:${key}`,
      section: 'quran',
      sectionLabel: SECTION_LABELS.quran,
      subLabel: `ซูเราะฮ์ ${refLookup.surah.number} • อายะฮ์ ${refLookup.ayah}`,
      title: `${refLookup.surah.nameTh} (${refLookup.surah.nameAr}) — อายะฮ์ที่ ${refLookup.ayah}`,
      snippet: loadedAyah
        ? makeSnippet(
            loadedAyah.translations.th_kfgqpc || loadedAyah.translations.th_rowwad,
            rawQ
          )
        : refLookup.surah.meaningTh,
      arabicSnippet: loadedAyah
        ? makeSnippet(loadedAyah.arabic, rawQ, 110)
        : undefined,
      target: {
        kind: 'quran',
        surah: refLookup.surah.number,
        ayah: refLookup.ayah,
      },
    });
  }

  for (const surah of dataset.surahsIndex) {
    const numExact = String(surah.number) === rawQ;
    if (
      numExact ||
      matchesAnyText(surah.nameTh, rawQ) ||
      matchesAnyText(surah.nameEn, rawQ) ||
      matchesAnyText(surah.meaningTh, rawQ) ||
      matchesAnyText(surah.nameAr, rawQ)
    ) {
      pushHit({
        id: `quran:surah:${surah.number}`,
        section: 'quran',
        sectionLabel: SECTION_LABELS.quran,
        subLabel: `ซูเราะฮ์ลำดับที่ ${surah.number} • ${surah.ayahCount} อายะฮ์`,
        title: `${surah.number}. ${surah.nameTh} (${surah.nameEn})`,
        snippet: surah.meaningTh ? `ความหมาย: ${surah.meaningTh}` : surah.nameAr,
        arabicSnippet: surah.nameAr,
        target: { kind: 'quran', surah: surah.number, ayah: 1 },
      });
    }
  }

  for (const payload of dataset.loadedSurahs ?? []) {
    const meta = payload.metadata;
    for (const ayah of payload.ayahs) {
      const key = `${payload.number}:${ayah.number}`;
      if (seenAyahKeys.has(key)) continue;

      const matched =
        matchesAnyText(ayah.arabic, rawQ) ||
        matchesAnyText(ayah.translations.th_kfgqpc, rawQ) ||
        matchesAnyText(ayah.translations.th_rowwad, rawQ) ||
        matchesAnyText(ayah.tafsir, rawQ) ||
        matchesAnyText(ayah.footnotes, rawQ);

      if (!matched) continue;
      seenAyahKeys.add(key);

      const matchedThaiSource = matchesAnyText(ayah.translations.th_kfgqpc, rawQ)
        ? ayah.translations.th_kfgqpc
        : matchesAnyText(ayah.translations.th_rowwad, rawQ)
          ? ayah.translations.th_rowwad
          : matchesAnyText(ayah.tafsir, rawQ)
            ? `ตัฟซีร: ${ayah.tafsir}`
            : ayah.translations.th_kfgqpc || ayah.translations.th_rowwad;

      pushHit({
        id: `quran:ayah:${key}`,
        section: 'quran',
        sectionLabel: SECTION_LABELS.quran,
        subLabel: `ซูเราะฮ์ ${payload.number} • อายะฮ์ ${ayah.number}`,
        title: `${meta.nameTh} (${payload.number}:${ayah.number})`,
        snippet: makeSnippet(matchedThaiSource, rawQ),
        arabicSnippet: makeSnippet(ayah.arabic, rawQ, 110),
        target: { kind: 'quran', surah: payload.number, ayah: ayah.number },
      });
    }
  }

  // 1b. TAFSIR IBN KATHIR (Thai articles + ayah entries)
  if (dataset.ibnKathirDataset) {
    const surahNameMap = new Map<number, string>();
    for (const s of dataset.surahsIndex) surahNameMap.set(s.number, s.nameTh);

    for (const article of dataset.ibnKathirDataset.articles) {
      const bodyText = getIbnKathirPlainText(article.blocks);
      const matched =
        matchesAnyText(article.titleTh, rawQ) ||
        matchesAnyText(article.subtitleTh, rawQ) ||
        matchesAnyText(bodyText, rawQ);
      if (!matched) continue;
      const snippetSource = matchesAnyText(article.subtitleTh, rawQ)
        ? article.subtitleTh
        : bodyText;
      pushHit({
        id: `tafsir:article:${article.id}`,
        section: 'quran',
        sectionLabel: SECTION_LABELS.quran,
        subLabel: 'ตัฟซีร อิบนุกะษีร • บทความ',
        title: article.titleTh,
        snippet: makeSnippet(snippetSource, rawQ),
        target: { kind: 'tafsir', articleId: article.id },
      });
    }

    for (const entry of dataset.ibnKathirDataset.ayahEntries) {
      const bodyText = getIbnKathirPlainText(entry.blocks);
      const matched =
        matchesAnyText(entry.titleTh, rawQ) || matchesAnyText(bodyText, rawQ);
      if (!matched) continue;
      const sName = surahNameMap.get(entry.surah) ?? `ซูเราะฮ์ ${entry.surah}`;
      pushHit({
        id: `tafsir:ayah:${entry.id}`,
        section: 'quran',
        sectionLabel: SECTION_LABELS.quran,
        subLabel: `ตัฟซีร อิบนุกะษีร • ซูเราะฮ์ ${entry.surah} อายะฮ์ ${entry.ayahLabel}`,
        title: `${sName} (${entry.surah}:${entry.ayahLabel}) — อิบนุกะษีร`,
        snippet: makeSnippet(bodyText, rawQ),
        target: { kind: 'tafsir', surah: entry.surah, ayah: entry.fromAyah },
      });
    }
  }

  // 2. HADITH (40 Nawawi + HadeethEnc + Custom + linked HadithNotes)
  const categoryById = new Map<string, HadeethCategory>();
  for (const cat of dataset.hadeethCategories ?? []) {
    categoryById.set(cat.id, cat);
  }
  const hadithNoteTextsByKey = new Map<string, string[]>();
  for (const note of dataset.hadithNotes) {
    const k = makeHadithNoteKey(note.collection, note.hadithId);
    const list = hadithNoteTextsByKey.get(k) ?? [];
    list.push(note.content);
    hadithNoteTextsByKey.set(k, list);
  }

  const allHadiths = [...dataset.nawawiItems, ...dataset.hadeethEncItems];
  for (const item of allHadiths) {
    const noteTexts = hadithNoteTextsByKey.get(
      makeHadithNoteKey(item.collection, item.id)
    );
    if (!matchesHadithSearchQuery(item, rawQ, categoryById, noteTexts)) {
      continue;
    }

    const subLabel =
      item.collection === 'nawawi40'
        ? `40 ฮะดีษ นะวาวีย์ • บทที่ ${item.number}`
        : item.isCustom && item.sourceName
          ? `${item.sourceName} • ${item.number}`
          : `HadeethEnc #${item.number}`;

    const snippetSource = matchesAnyText(item.takhrijTh, rawQ)
      ? `ผู้บันทึก: ${item.takhrijTh}`
      : matchesAnyText(item.thaiText, rawQ)
        ? item.thaiText
        : matchesAnyText(item.explanationTh, rawQ)
          ? item.explanationTh
          : item.thaiText || item.takhrijTh || item.explanationTh;

    pushHit({
      id: `hadith:${item.collection}:${item.id}`,
      section: 'hadith',
      sectionLabel: SECTION_LABELS.hadith,
      subLabel,
      title: item.titleTh,
      snippet: makeSnippet(snippetSource, rawQ),
      arabicSnippet: item.arabic ? makeSnippet(item.arabic, rawQ, 100) : undefined,
      target: {
        kind: 'hadith',
        collection: item.collection,
        hadithId: item.id,
      },
    });
  }

  // 3. ATHKAR (all categories & items)
  if (dataset.athkarDataset) {
    for (const cat of dataset.athkarDataset.categories) {
      const catMatched =
        matchesAnyText(cat.title_th, rawQ) ||
        matchesAnyText(cat.title_ar, rawQ) ||
        matchesAnyText(cat.description, rawQ);

      for (const item of cat.items) {
        const itemMatched =
          catMatched ||
          matchesAnyText(item.title_th, rawQ) ||
          matchesAnyText(item.title_ar, rawQ) ||
          matchesAnyText(item.arabic, rawQ) ||
          matchesAnyText(item.transliteration, rawQ) ||
          matchesAnyText(item.translation_th, rawQ) ||
          matchesAnyText(item.virtue, rawQ) ||
          matchesAnyText(item.reference, rawQ);

        if (!itemMatched) continue;

        pushHit({
          id: `athkar:${cat.id}:${item.id}`,
          section: 'athkar',
          sectionLabel: SECTION_LABELS.athkar,
          subLabel: cat.title_th,
          title:
            item.title_th ||
            item.title_ar ||
            makeSnippet(item.translation_th || item.transliteration, rawQ, 64),
          snippet: makeSnippet(
            item.translation_th || item.transliteration || item.virtue || cat.description,
            rawQ
          ),
          arabicSnippet: item.arabic ? makeSnippet(item.arabic, rawQ, 100) : undefined,
          target: { kind: 'athkar', categoryId: cat.id, itemId: item.id },
        });
      }
    }
  }

  // 4. NOTES (QuranNotes + HadithNotes + Bookmarks + Awamm+ notes)
  for (const note of dataset.quranNotes) {
    const refText = `${note.surah}:${note.ayahs.join(',')}`;
    if (
      matchesAnyText(note.content, rawQ) ||
      matchesAnyText(note.surahNameTh, rawQ) ||
      matchesAnyText(refText, rawQ)
    ) {
      pushHit({
        id: `notes:quran:${note.id}`,
        section: 'notes',
        sectionLabel: SECTION_LABELS.notes,
        subLabel: 'บันทึกอัลกุรอาน',
        title: `ซูเราะฮ์ ${note.surah}. ${note.surahNameTh} • อายะฮ์ ${note.ayahs.join(', ')}`,
        snippet: makeSnippet(note.content, rawQ),
        target: { kind: 'quran', surah: note.surah, ayah: note.ayahs[0] ?? 1 },
      });
    }
  }

  for (const note of dataset.hadithNotes) {
    if (
      matchesAnyText(note.content, rawQ) ||
      matchesAnyText(note.hadithTitleTh, rawQ) ||
      matchesAnyText(note.hadithId, rawQ)
    ) {
      pushHit({
        id: `notes:hadith:${note.id}`,
        section: 'notes',
        sectionLabel: SECTION_LABELS.notes,
        subLabel: 'บันทึกฮะดีษ',
        title:
          note.hadithTitleTh ||
          (note.collection === 'nawawi40'
            ? `40 ฮะดีษ นะวาวีย์ (${note.hadithId})`
            : `HadeethEnc #${note.hadithId}`),
        snippet: makeSnippet(note.content, rawQ),
        target: {
          kind: 'hadith',
          collection: note.collection,
          hadithId: note.hadithId,
        },
      });
    }
  }

  for (const bm of dataset.bookmarks) {
    if (
      !matchesAnyText(bm.title, rawQ) &&
      !matchesAnyText(bm.subtitle, rawQ) &&
      !matchesAnyText(bm.note, rawQ)
    ) {
      continue;
    }

    let target: GlobalSearchTarget | null = null;
    if (bm.type === 'hadith' && bm.collection && bm.hadithId) {
      target = {
        kind: 'hadith',
        collection: bm.collection,
        hadithId: bm.hadithId,
      };
    } else if (bm.surah) {
      target = {
        kind: 'quran',
        surah: bm.surah,
        ayah: bm.ayah ?? bm.ayahs?.[0] ?? 1,
      };
    }
    if (!target) continue;

    pushHit({
      id: `notes:bookmark:${bm.id}`,
      section: 'notes',
      sectionLabel: SECTION_LABELS.notes,
      subLabel: 'บุ๊กมาร์ก',
      title: bm.title,
      snippet: makeSnippet(bm.note || bm.subtitle, rawQ),
      target,
    });
  }

  for (const entry of dataset.awammEntries) {
    const epMatchText = (entry.studiedEpisodes ?? [])
      .map((ep) => `${ep.title ?? ''} ${ep.note ?? ''}`.trim())
      .filter(Boolean)
      .join(' ');
    const tagsText = (entry.tags ?? []).join(' ');

    if (
      matchesAnyText(entry.title, rawQ) ||
      matchesAnyText(entry.source, rawQ) ||
      matchesAnyText(entry.keyTakeaways, rawQ) ||
      matchesAnyText(tagsText, rawQ) ||
      matchesAnyText(epMatchText, rawQ)
    ) {
      pushHit({
        id: `notes:awamm:${entry.id}`,
        section: 'notes',
        sectionLabel: SECTION_LABELS.notes,
        subLabel: 'Awamm+',
        title: entry.title,
        snippet: makeSnippet(
          entry.keyTakeaways || entry.source || epMatchText,
          rawQ
        ),
        target: { kind: 'awamm', entryId: entry.id },
      });
    }
  }

  const totalCount =
    counts.quran + counts.hadith + counts.athkar + counts.notes;
  const allHits: GlobalSearchHit[] = [
    ...sections.quran,
    ...sections.hadith,
    ...sections.athkar,
    ...sections.notes,
  ];

  return {
    query: rawQ,
    totalCount,
    counts,
    sections,
    allHits,
  };
}
