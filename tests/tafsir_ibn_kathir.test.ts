import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runGlobalAppSearch } from '../src/lib/globalSearch.ts';
import { DEFAULT_SETTINGS, loadSettings, STORAGE_KEYS } from '../src/lib/storage.ts';
import {
  TAFSIR_NOT_AVAILABLE_TH,
  findIbnKathirAyahEntry,
  formatMissingRangesLabel,
  getIbnKathirArticlesForSurah,
  getIbnKathirEntriesForSurah,
  getIbnKathirSurahCoverage,
} from '../src/lib/tafsirIbnKathir.ts';
import type { SurahMeta, TafsirIbnKathirDataset } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATASET_PATH = path.join(ROOT_DIR, 'public', 'data', 'tafsir', 'ibn-kathir-th.json');
const SURAHS_INDEX_PATH = path.join(ROOT_DIR, 'public', 'data', 'surahs-index.json');

function loadDataset(): TafsirIbnKathirDataset {
  return JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8')) as TafsirIbnKathirDataset;
}

test('ibn-kathir-th.json schema, counts, coverage, and clean text blocks', () => {
  assert.equal(fs.existsSync(DATASET_PATH), true, 'ibn-kathir-th.json must exist');
  const ds = loadDataset();

  assert.equal(ds.coverage.totalArticles, 9);
  assert.equal(ds.articles.length, 9);
  assert.equal(ds.coverage.totalAyahEntries, 51);
  assert.equal(ds.ayahEntries.length, 51);
  assert.equal(ds.coverage.totalCoveredAyahs, 130);
  assert.deepEqual(ds.coverage.coveredSurahs, [12, 67]);

  // Verify required intro & extra categories from almustofasite
  const articleIds = new Set(ds.articles.map((a) => a.id));
  assert.equal(articleIds.has('ibn-kathir-intro'), true);
  assert.equal(articleIds.has('tafsir-methodology'), true);
  assert.equal(articleIds.has('pre-fatihah-intro'), true);
  assert.equal(articleIds.has('fatihah-overview'), true);
  assert.equal(articleIds.has('fatihah-virtues'), true);
  assert.equal(articleIds.has('fatihah-hadith-notes'), true);
  assert.equal(articleIds.has('istiadhah-tafsir'), true);
  assert.equal(articleIds.has('mulk-intro'), true);

  // Verify Surah 12 covers 1..111 completely and Surah 67 covers 1..19 with missing 20..30
  const s12Coverage = getIbnKathirSurahCoverage(ds, 12, 111);
  assert.equal(s12Coverage.coveredAyahs, 111);
  assert.deepEqual(s12Coverage.missingRanges, []);

  const s67Coverage = getIbnKathirSurahCoverage(ds, 67, 30);
  assert.equal(s67Coverage.coveredAyahs, 19);
  assert.deepEqual(s67Coverage.missingRanges, [{ from: 20, to: 30 }]);
  assert.equal(formatMissingRangesLabel(s67Coverage.missingRanges), '20–30');

  // Verify no empty blocks and no raw HTML tag leaks
  const rawHtmlRe = /<(p|div|span|img|br|a|strong|em)\b/i;
  for (const item of [...ds.articles, ...ds.ayahEntries]) {
    assert.ok(item.blocks.length > 0, `${item.id} must have blocks`);
    for (const block of item.blocks) {
      assert.ok(block.text.trim().length > 0, `${item.id} contains empty block`);
      assert.equal(
        rawHtmlRe.test(block.text),
        false,
        `${item.id} leaked HTML: ${block.text.slice(0, 80)}`
      );
    }
  }
});

test('tafsirIbnKathir lookup helpers and exact empty-state constant', () => {
  assert.equal(TAFSIR_NOT_AVAILABLE_TH, 'ยังไม่มีคำอธิบายตัฟซีรภาษาไทยสำหรับอายะฮ์นี้');
  const ds = loadDataset();

  // Range lookup in Surah 12 (12:2 falls inside 12:1-3)
  const yusuf2 = findIbnKathirAyahEntry(ds, 12, 2);
  assert.ok(yusuf2);
  assert.equal(yusuf2.fromAyah, 1);
  assert.equal(yusuf2.toAyah, 3);

  // Covered vs missing in Surah 67
  assert.ok(findIbnKathirAyahEntry(ds, 67, 19));
  assert.equal(findIbnKathirAyahEntry(ds, 67, 20), null);
  assert.equal(findIbnKathirAyahEntry(ds, 2, 255), null);

  // Surah-level entries & related articles
  assert.equal(getIbnKathirEntriesForSurah(ds, 12).length, 47);
  assert.equal(getIbnKathirEntriesForSurah(ds, 67).length, 4);
  assert.equal(getIbnKathirArticlesForSurah(ds, 1).length, 4);
  assert.equal(getIbnKathirArticlesForSurah(ds, 67).length, 1);
});

test('DEFAULT_SETTINGS and loadSettings normalize activeTafsir properly', () => {
  assert.equal(DEFAULT_SETTINGS.activeTafsir, 'th_mokhtasar');

  const store = new Map<string, string>();
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    store.set(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({ activeTafsir: 'th_ibn_kathir', englishTranslation: 'en_saheeh' })
    );
    assert.equal(loadSettings().activeTafsir, 'th_ibn_kathir');

    store.set(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({ activeTafsir: 'unknown_value', englishTranslation: 'en_saheeh' })
    );
    assert.equal(loadSettings().activeTafsir, 'th_mokhtasar');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('runGlobalAppSearch indexes Ibn Kathir articles and ayah entries', () => {
  const ds = loadDataset();
  const surahsIndex = JSON.parse(fs.readFileSync(SURAHS_INDEX_PATH, 'utf8')) as SurahMeta[];

  const res = runGlobalAppSearch('บทนำของอิบนุกะษีร', {
    surahsIndex,
    ibnKathirDataset: ds,
    nawawiItems: [],
    hadeethEncItems: [],
    athkarDataset: null,
    quranNotes: [],
    hadithNotes: [],
    bookmarks: [],
    awammEntries: [],
  });

  const hit = res.sections.quran.find(
    (h) => h.target.kind === 'tafsir' && h.target.articleId === 'ibn-kathir-intro'
  );
  assert.ok(hit, 'Global search should match บทนำของอิบนุกะษีร');
});
