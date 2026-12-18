import { normalizeCustomArticle } from './articles.ts';
import {
  mergeHadeethEncWithCustom,
  normalizeCustomHadithItems,
  type RawCustomHadeethFile,
} from './customHadiths.ts';
import {
  normalizeYouTubeClipList,
  SEED_YT_CLIPS_CACHE_KEY,
  type YouTubeRecitationClip,
} from './ytRecitations.ts';
import type {
  AthkarDataset,
  CustomArticle,
  CustomArticlesDataset,
  EnglishTranslationKey,
  EnglishTranslationPayload,
  HadeethCategory,
  HadeethEncDataset,
  HadeethEncIndexItem,
  HadithErrataEntry,
  HadithErrataFile,
  HadithItem,
  HadithTypoFix,
  JuzInfo,
  MushafPageInfo,
  QcfPageData,
  ReciterConfig,
  SheikhManifest,
  SurahMeta,
  SurahPayload,
  TafsirIbnKathirDataset,
  TafsirItemOverride,
  TafsirOverridesFile,
} from '../types/models.ts';

const BASE = import.meta.env.BASE_URL || './';

const surahCache = new Map<number, SurahPayload>();
let surahsIndexCache: SurahMeta[] | null = null;
let mushafPagesCache: MushafPageInfo[] | null = null;
let mushafQcfPagesCache: QcfPageData[] | null = null;
let juzIndexCache: JuzInfo[] | null = null;
let recitersCache: ReciterConfig[] | null = null;
let sheikhManifestCache: SheikhManifest | null = null;
let nawawiCache: HadithItem[] | null = null;
let hadeethEncIndexCache: HadeethEncIndexItem[] | null = null;
let hadeethEncDatasetCache: HadeethEncDataset | null = null;
let hadeethEncErrataCache: HadithErrataEntry[] | null = null;
let customHadithsCache: HadithItem[] | null = null;
let athkarCache: AthkarDataset | null = null;
let tafsirIbnKathirThCache: TafsirIbnKathirDataset | null = null;
let tafsirOverridesCache: Record<string, TafsirItemOverride> | null = null;
let publishedArticlesCache: CustomArticle[] | null = null;
let ytRecitationsCache: YouTubeRecitationClip[] | null = null;
const englishTranslationCache = new Map<EnglishTranslationKey, EnglishTranslationPayload>();

function dataUrl(relativePath: string): string {
  const cleanBase = BASE.endsWith('/') ? BASE : `${BASE}/`;
  const cleanRel = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${cleanBase}${cleanRel}`;
}

async function fetchJson<T>(relativePath: string, init?: RequestInit): Promise<T> {
  const res = await fetch(dataUrl(relativePath), init);
  if (!res.ok) {
    throw new Error(`โหลดข้อมูลไม่สำเร็จ (${res.status}): ${relativePath}`);
  }
  return (await res.json()) as T;
}

export async function getSurahsIndex(): Promise<SurahMeta[]> {
  if (surahsIndexCache) return surahsIndexCache;
  surahsIndexCache = await fetchJson<SurahMeta[]>('data/surahs-index.json');
  return surahsIndexCache;
}

export async function getMushafPages(): Promise<MushafPageInfo[]> {
  if (mushafPagesCache) return mushafPagesCache;
  mushafPagesCache = await fetchJson<MushafPageInfo[]>('data/mushaf-pages.json');
  return mushafPagesCache;
}

export async function getMushafQcfPages(): Promise<QcfPageData[]> {
  if (mushafQcfPagesCache) return mushafQcfPagesCache;
  mushafQcfPagesCache = await fetchJson<QcfPageData[]>('data/mushaf-qcf-v2.json');
  return mushafQcfPagesCache;
}

export async function getJuzIndex(): Promise<JuzInfo[]> {
  if (juzIndexCache) return juzIndexCache;
  juzIndexCache = await fetchJson<JuzInfo[]>('data/juz-index.json');
  return juzIndexCache;
}

export async function getSurah(surahNumber: number): Promise<SurahPayload> {
  const existing = surahCache.get(surahNumber);
  if (existing) return existing;
  const payload = await fetchJson<SurahPayload>(`data/quran/surah-${surahNumber}.json`);
  surahCache.set(surahNumber, payload);
  return payload;
}

export async function getPageSurahPayloads(
  pageInfo: MushafPageInfo
): Promise<Map<number, SurahPayload>> {
  const uniqueSurahs = Array.from(new Set(pageInfo.surahs));
  const payloads = await Promise.all(uniqueSurahs.map((s) => getSurah(s)));
  const map = new Map<number, SurahPayload>();
  for (const p of payloads) {
    map.set(p.number, p);
  }
  return map;
}

export async function getAudioCatalog(): Promise<{
  reciters: ReciterConfig[];
  sheikhManifest: SheikhManifest;
}> {
  const [recitersResp, sheikh] = await Promise.all([
    recitersCache
      ? Promise.resolve({ reciters: recitersCache })
      : fetchJson<{ reciters: ReciterConfig[] }>('data/audio/reciters.json'),
    sheikhManifestCache
      ? Promise.resolve(sheikhManifestCache)
      : fetchJson<SheikhManifest>('data/audio/sheikh-abdallah-humeid.json'),
  ]);
  recitersCache = recitersResp.reciters;
  sheikhManifestCache = sheikh;
  return { reciters: recitersCache, sheikhManifest: sheikhManifestCache };
}

export async function getNawawi40(): Promise<HadithItem[]> {
  if (nawawiCache) return nawawiCache;
  nawawiCache = await fetchJson<HadithItem[]>('data/hadith/nawawi40.json');
  return nawawiCache;
}

export async function getHadeethEncIndex(): Promise<HadeethEncIndexItem[]> {
  if (hadeethEncIndexCache) return hadeethEncIndexCache;
  hadeethEncIndexCache = await fetchJson<HadeethEncIndexItem[]>('data/hadith/hadeethenc-index.json');
  return hadeethEncIndexCache;
}

interface RawHadeethCategory {
  id: string;
  title: string;
  hadeeths_count: string | number;
  parent_id: string | null;
  typo_fixes?: HadithTypoFix[];
}

interface RawHadeethItem {
  id: string;
  category_ids?: string[];
  title?: string;
  hadeeth?: string;
  hadeeth_ar?: string;
  attribution?: string;
  grade?: string;
  explanation?: string;
  hints?: string[];
  reference?: string;
  app_notes?: string[];
  typo_fixes?: HadithTypoFix[];
}

interface RawHadeethEncFile {
  source?: string;
  language?: string;
  updated_at?: string;
  categories?: RawHadeethCategory[];
  hadeeths?: RawHadeethItem[];
}

export async function getCustomHadiths(): Promise<HadithItem[]> {
  if (customHadithsCache) return customHadithsCache;
  const raw = await fetchJson<RawCustomHadeethFile>('data/hadith/custom_hadeeths.json').catch(() => null);
  customHadithsCache = normalizeCustomHadithItems(raw);
  return customHadithsCache;
}

export async function getHadeethEncDataset(): Promise<HadeethEncDataset> {
  if (hadeethEncDatasetCache) return hadeethEncDatasetCache;
  const [raw, customItems] = await Promise.all([
    fetchJson<RawHadeethEncFile>('data/hadith/hadeethenc_th.json'),
    getCustomHadiths(),
  ]);

  const categories: HadeethCategory[] = (raw.categories ?? []).map((c) => ({
    id: String(c.id),
    title: c.title ?? '',
    hadeethsCount: Number(c.hadeeths_count) || 0,
    parentId: c.parent_id ? String(c.parent_id) : null,
    typoFixes: c.typo_fixes ?? [],
  }));

  const baseItems: HadithItem[] = (raw.hadeeths ?? []).map((h) => {
    const id = String(h.id);
    const arabic = h.hadeeth_ar ?? '';
    const cleanHints = (h.hints ?? [])
      .map((x) => x.replace(/\r/g, '').trim())
      .filter(Boolean);
    return {
      id,
      collection: 'hadeethenc',
      number: id,
      titleTh: h.title ?? '',
      arabic,
      words: arabic.trim() ? arabic.trim().split(/\s+/).filter(Boolean) : [],
      thaiText: h.hadeeth ?? '',
      englishText: '',
      explanationTh: h.explanation ?? '',
      hints: cleanHints,
      benefitsTh: cleanHints.join('\n'),
      gradeTh: h.grade ?? '',
      takhrijTh: h.attribution ?? '',
      referenceTh: h.reference ?? '',
      categoryIds: (h.category_ids ?? []).map(String),
      appNotes: (h.app_notes ?? []).filter(Boolean),
      typoFixes: h.typo_fixes ?? [],
      link: `https://hadeethenc.com/th/browse/hadith/${id}`,
    };
  });

  const mergedItems = mergeHadeethEncWithCustom(baseItems, customItems);

  hadeethEncDatasetCache = {
    source:
      customItems.length > 0
        ? `${raw.source ?? 'HadeethEnc.com'} + คลังเพิ่มเติม (${customItems.length})`
        : raw.source ?? 'HadeethEnc.com',
    language: raw.language ?? 'th',
    updatedAt: raw.updated_at ?? '',
    categories,
    items: mergedItems,
    customCount: customItems.length,
  };
  return hadeethEncDatasetCache;
}

export async function getHadeethEncFull(): Promise<HadithItem[]> {
  const dataset = await getHadeethEncDataset();
  return dataset.items;
}

export async function getHadeethEncErrata(): Promise<HadithErrataEntry[]> {
  if (hadeethEncErrataCache) return hadeethEncErrataCache;
  const file = await fetchJson<HadithErrataFile>('data/hadith/hadeethenc-errata.json').catch(
    () => null
  );
  hadeethEncErrataCache = Array.isArray(file?.entries) ? file.entries : [];
  return hadeethEncErrataCache;
}

export async function getAthkarDataset(): Promise<AthkarDataset> {
  if (athkarCache) return athkarCache;
  athkarCache = await fetchJson<AthkarDataset>('data/athkar.json');
  return athkarCache;
}

export async function getTafsirIbnKathirTh(): Promise<TafsirIbnKathirDataset> {
  if (tafsirIbnKathirThCache) return tafsirIbnKathirThCache;
  tafsirIbnKathirThCache = await fetchJson<TafsirIbnKathirDataset>('data/tafsir/ibn-kathir-th.json');
  return tafsirIbnKathirThCache;
}

export async function getTafsirOverrides(
  forceReload = false
): Promise<Record<string, TafsirItemOverride>> {
  if (!forceReload && tafsirOverridesCache) return tafsirOverridesCache;
  try {
    const raw = await fetchJson<TafsirOverridesFile>('data/tafsir/ibn-kathir-overrides.json', {
      cache: 'no-cache',
    });
    tafsirOverridesCache =
      raw && raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : {};
  } catch {
    tafsirOverridesCache = {};
  }
  return tafsirOverridesCache;
}

export async function getPublishedArticles(forceReload = false): Promise<CustomArticle[]> {
  if (!forceReload && publishedArticlesCache) return publishedArticlesCache;
  try {
    const raw = await fetchJson<CustomArticlesDataset | CustomArticle[]>('data/articles.json', {
      cache: 'no-cache',
    });
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.articles) ? raw.articles : [];
    publishedArticlesCache = list
      .map(normalizeCustomArticle)
      .filter((item): item is CustomArticle => item !== null);
  } catch {
    publishedArticlesCache = [];
  }
  return publishedArticlesCache;
}

export async function getEnglishTranslation(
  key: EnglishTranslationKey
): Promise<EnglishTranslationPayload> {
  const cached = englishTranslationCache.get(key);
  if (cached) return cached;
  const payload = await fetchJson<EnglishTranslationPayload>(`data/translations/${key}.json`);
  englishTranslationCache.set(key, payload);
  return payload;
}

export async function getYouTubeRecitations(
  forceReload = false
): Promise<YouTubeRecitationClip[]> {
  if (!forceReload && ytRecitationsCache) return ytRecitationsCache;
  try {
    const raw = await fetchJson<unknown>('data/yt_recitations.json');
    const normalized = normalizeYouTubeClipList(raw);
    ytRecitationsCache = normalized;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SEED_YT_CLIPS_CACHE_KEY, JSON.stringify(normalized));
      }
    } catch {
      // Ignore storage quota issues
    }
    return normalized;
  } catch {
    try {
      if (typeof localStorage !== 'undefined') {
        const cached = localStorage.getItem(SEED_YT_CLIPS_CACHE_KEY);
        if (cached) {
          const parsed = normalizeYouTubeClipList(JSON.parse(cached));
          ytRecitationsCache = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore malformed cache
    }
    return [];
  }
}

export function getDataFileUrl(relativePath: string): string {
  return dataUrl(relativePath);
}
