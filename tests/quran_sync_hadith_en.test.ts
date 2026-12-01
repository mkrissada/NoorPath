import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  computeAthkarDashboardStats,
  createEmptyAthkarStats,
  expandQuranRefs,
  getEffectiveAthkarMemoryStatus,
  syncAthkarMemoryStatusForQuranRefs,
} from '../src/lib/athkarStats.ts';
import { DEFAULT_SETTINGS, loadSettings, STORAGE_KEYS } from '../src/lib/storage.ts';
import type { AthkarDataset, EnglishTranslationPayload, HifzProgressEntry } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('athkar.json includes quran_duas category and quran_refs on full-ayah items', () => {
  const athPath = path.join(ROOT_DIR, 'public', 'data', 'athkar.json');
  const dataset = JSON.parse(fs.readFileSync(athPath, 'utf8')) as AthkarDataset;

  const quranDuas = dataset.categories.find((c) => c.id === 'quran_duas');
  assert.ok(quranDuas, 'quran_duas category must exist');
  assert.ok(quranDuas.items.length >= 15, 'quran_duas should have curated Quranic duas');

  const tashkeelRegex = /[\u064B-\u065F\u0670]/;
  for (const item of quranDuas.items) {
    assert.equal(item.is_quran, true);
    assert.ok(tashkeelRegex.test(item.arabic), `quran_duas#${item.id} missing tashkeel`);
    assert.ok(item.translation_th.trim().length > 0);
  }

  // Ensure Muawwidhat (112, 113, 114) and Ayat al-Kursi (2:255) have quran_refs
  const sabah = dataset.categories.find((c) => c.id === 'sabah');
  const sabah2 = sabah?.items.find((i) => i.id === 2);
  assert.ok(sabah2?.quran_refs);
  assert.deepEqual(expandQuranRefs(sabah2.quran_refs), [
    '112:1', '112:2', '112:3', '112:4',
    '113:1', '113:2', '113:3', '113:4', '113:5',
    '114:1', '114:2', '114:3', '114:4', '114:5', '114:6',
  ]);
});

test('Azkar <-> Quran memorization sync reflects Quran Hifz status and sibling Azkar items', () => {
  const athPath = path.join(ROOT_DIR, 'public', 'data', 'athkar.json');
  const dataset = JSON.parse(fs.readFileSync(athPath, 'utf8')) as AthkarDataset;
  const sabah = dataset.categories.find((c) => c.id === 'sabah')!;
  const sabah2 = sabah.items.find((i) => i.id === 2)!; // 112, 113, 114
  const masaa = dataset.categories.find((c) => c.id === 'masaa')!;
  const masaa2 = masaa.items.find((i) => i.id === 2)!;

  let state = createEmptyAthkarStats();
  const hifz: Record<string, HifzProgressEntry> = {};

  // Memorizing 112, 113, 114 in Quran/Hifz automatically marks sabah:2 and masaa:2 as memorized
  for (const k of expandQuranRefs(sabah2.quran_refs)) {
    hifz[k] = { status: 'memorized', reviewCount: 1, lastReviewedAt: 1000 };
  }
  assert.equal(getEffectiveAthkarMemoryStatus(state, 'sabah', sabah2, hifz), 'memorized');
  assert.equal(getEffectiveAthkarMemoryStatus(state, 'masaa', masaa2, hifz), 'memorized');

  const dash = computeAthkarDashboardStats(state, dataset, '2026-12-01', hifz);
  assert.ok(dash.memorizedCount >= 4, 'All 4 Muawwidhat entries should count as memorized');

  // Un-memorizing one ayah in Quran clears memorized state in Azkar
  hifz['114:6'] = { status: 'review', reviewCount: 2, lastReviewedAt: 2000 };
  assert.equal(getEffectiveAthkarMemoryStatus(state, 'sabah', sabah2, hifz), 'learning');

  // Syncing from Azkar updates sibling Azkar items sharing the same quran_refs
  state = syncAthkarMemoryStatusForQuranRefs(
    state,
    dataset,
    expandQuranRefs(sabah2.quran_refs),
    'memorized'
  );
  assert.equal(state.memoryStatus['sabah:2'], 'memorized');
  assert.equal(state.memoryStatus['masaa:2'], 'memorized');
  assert.equal(state.memoryStatus['after_salah:8'], 'memorized');
  assert.equal(state.memoryStatus['sleep:1'], 'memorized');
});

test('Hadith datasets replaced صلى الله عليه وسلم with ﷺ and nawawi-10 marks Quran quotes', () => {
  for (const rel of ['public/data/hadith/nawawi40.json', 'public/data/hadith/hadeethenc-full.json']) {
    const items = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8')) as Array<{
      id: string;
      arabic: string;
    }>;
    let salawatGlyphCount = 0;
    for (const item of items) {
      if (item.arabic.includes('ﷺ')) salawatGlyphCount++;
      const stripped = item.arabic.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
      assert.equal(
        stripped.includes('صلى الله عليه وسلم') || stripped.includes('صلى الله عليه و سلم'),
        false,
        `${rel} ${item.id} still contains unreplaced salawat`
      );
    }
    assert.ok(salawatGlyphCount > 0, `${rel} should contain ﷺ`);
  }

  const nawawi = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/hadith/nawawi40.json'), 'utf8')
  ) as Array<{ id: string; arabic: string }>;
  const h10 = nawawi.find((h) => h.id === 'nawawi-10');
  assert.ok(h10?.arabic.includes('﴿يَا أَيُّهَا الرُّسُلُ'));
  assert.ok(h10?.arabic.includes('﴿يَا أَيُّهَا الَّذِينَ آمَنُوا'));
});

test('English translations JSONs are complete (114 surahs / 6236 ayahs) and default settings match spec', () => {
  assert.deepEqual(DEFAULT_SETTINGS.activeTranslations, ['th_kfgqpc']);
  assert.equal(DEFAULT_SETTINGS.compareTranslations, false);
  assert.equal(DEFAULT_SETTINGS.englishTranslation, 'en_saheeh');

  for (const key of ['en_saheeh', 'en_rowwad', 'en_hilali_khan'] as const) {
    const p = path.join(ROOT_DIR, 'public', 'data', 'translations', `${key}.json`);
    assert.equal(fs.existsSync(p), true, `${key}.json must exist`);
    const payload = JSON.parse(fs.readFileSync(p, 'utf8')) as EnglishTranslationPayload;
    assert.equal(payload.id, key);
    assert.equal(Object.keys(payload.surahs).length, 114);
    const total = Object.values(payload.surahs).reduce((acc, arr) => acc + arr.length, 0);
    assert.equal(total, 6236, `${key}.json must contain 6236 ayahs`);
  }

  // Legacy localStorage migration check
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
      JSON.stringify({
        theme: 'night',
        activeTranslations: ['th_kfgqpc', 'th_rowwad'],
        compareTranslations: true,
      })
    );
    const migrated = loadSettings();
    assert.equal(migrated.theme, 'night');
    assert.deepEqual(migrated.activeTranslations, ['th_kfgqpc']);
    assert.equal(migrated.compareTranslations, false);
    assert.equal(migrated.englishTranslation, 'en_saheeh');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});
