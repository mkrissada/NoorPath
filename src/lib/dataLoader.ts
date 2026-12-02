import type {
  AthkarDataset,
  EnglishTranslationKey,
  EnglishTranslationPayload,
  HadeethEncIndexItem,
  HadithItem,
  JuzInfo,
  MushafPageInfo,
  QcfPageData,
  ReciterConfig,
  SheikhManifest,
  SurahMeta,
  SurahPayload,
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
let hadeethEncFullCache: HadithItem[] | null = null;
let athkarCache: AthkarDataset | null = null;
const englishTranslationCache = new Map<EnglishTranslationKey, EnglishTranslationPayload>();

function dataUrl(relativePath: string): string {
  const cleanBase = BASE.endsWith('/') ? BASE : `${BASE}/`;
  const cleanRel = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${cleanBase}${cleanRel}`;
}

async function fetchJson<T>(relativePath: string): Promise<T> {
  const res = await fetch(dataUrl(relativePath));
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

export async function getHadeethEncFull(): Promise<HadithItem[]> {
  if (hadeethEncFullCache) return hadeethEncFullCache;
  hadeethEncFullCache = await fetchJson<HadithItem[]>('data/hadith/hadeethenc-full.json');
  return hadeethEncFullCache;
}

export async function getAthkarDataset(): Promise<AthkarDataset> {
  if (athkarCache) return athkarCache;
  athkarCache = await fetchJson<AthkarDataset>('data/athkar.json');
  return athkarCache;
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

export function getDataFileUrl(relativePath: string): string {
  return dataUrl(relativePath);
}
