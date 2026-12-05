import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeCustomHadithItems, type RawCustomHadeethFile } from '../src/lib/customHadiths.ts';
import { buildCategoryIndex } from '../src/lib/hadithCategories.ts';
import { splitHadithThai } from '../src/lib/hadithParts.ts';
import {
  buildHadithSearchSuggestionsIndex,
  getInlineGhostCompletion,
  getSearchSuggestions,
  searchAllHadiths,
} from '../src/lib/hadithSearchSuggest.ts';
import type { HadeethCategory, HadithItem } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadAllDatasets() {
  const nawawi = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'hadith', 'nawawi40.json'), 'utf8')
  ) as HadithItem[];
  const encRaw = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'hadith', 'hadeethenc_th.json'), 'utf8')
  ) as {
    categories: Array<{ id: string; title: string; hadeeths_count: string | number; parent_id: string | null }>;
    hadeeths: Array<{
      id: string;
      category_ids: string[];
      title: string;
      hadeeth: string;
      hadeeth_ar: string;
      attribution: string;
      grade: string;
      explanation: string;
      hints: string[];
    }>;
  };
  const customRaw = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'hadith', 'custom_hadeeths.json'), 'utf8')
  ) as RawCustomHadeethFile;

  const categories: HadeethCategory[] = encRaw.categories.map((c) => ({
    id: String(c.id),
    title: c.title,
    hadeethsCount: Number(c.hadeeths_count) || 0,
    parentId: c.parent_id ? String(c.parent_id) : null,
  }));

  const encItems: HadithItem[] = [
    ...encRaw.hadeeths.map((h) => ({
      id: String(h.id),
      collection: 'hadeethenc' as const,
      number: String(h.id),
      titleTh: h.title ?? '',
      arabic: h.hadeeth_ar ?? '',
      words: [],
      thaiText: h.hadeeth ?? '',
      englishText: '',
      explanationTh: h.explanation ?? '',
      benefitsTh: (h.hints ?? []).join('\n'),
      hints: h.hints ?? [],
      gradeTh: h.grade ?? '',
      takhrijTh: h.attribution ?? '',
      categoryIds: (h.category_ids ?? []).map(String),
    })),
    ...normalizeCustomHadithItems(customRaw),
  ];

  return { nawawi, encItems, categories };
}

test('splitHadithThai separates narrator intro and matn cleanly across >98% of all 904 hadiths', () => {
  const { nawawi, encItems } = loadAllDatasets();
  const all = [...nawawi, ...encItems];
  assert.equal(all.length, 42 + 846 + 17);

  let splitCount = 0;
  for (const item of all) {
    const parts = splitHadithThai(item.thaiText);
    assert.ok(parts.matn.length > 0, `${item.collection}:${item.id} matn must not be empty`);
    if (parts.narrator.length > 0) splitCount++;
  }

  const ratio = splitCount / all.length;
  assert.ok(ratio >= 0.98, `Expected >=98% split coverage, got ${(ratio * 100).toFixed(1)}%`);

  // Check key representative hadiths
  const n1 = all.find((h) => h.id === 'nawawi-1')!;
  const p1 = splitHadithThai(n1.thaiText);
  assert.ok(p1.narrator.includes('อุมัร'));
  assert.ok(p1.narrator.includes('กล่าวว่า:'));
  assert.ok(p1.matn.startsWith('“แท้จริงการงาน'));

  const h5907 = all.find((h) => h.id === '5907')!;
  const p5907 = splitHadithThai(h5907.thaiText);
  assert.ok(p5907.narrator.includes('อบูมูซา'));
  assert.ok(p5907.matn.includes('พวกท่านจงทวน'));

  const jariyah = all.find((h) => h.id === 'custom-jariyah-1')!;
  const pJar = splitHadithThai(jariyah.thaiText);
  assert.ok(pJar.narrator.includes('มุอาวิยะฮ์'));
  assert.ok(pJar.matn.startsWith('ฉันมีทาสหญิง'));

  // No-narrator fallback keeps entire text in matn
  const fallback = splitHadithThai('ข้อความทั่วไปที่ไม่มีสายรายงาน');
  assert.equal(fallback.narrator, '');
  assert.equal(fallback.matn, 'ข้อความทั่วไปที่ไม่มีสายรายงาน');
});

test('searchAllHadiths searches both nawawi40 and hadeethenc simultaneously', () => {
  const { nawawi, encItems, categories } = loadAllDatasets();
  const catIndex = buildCategoryIndex(categories, encItems);

  const intentRes = searchAllHadiths(nawawi, encItems, 'เจตนา', catIndex.byId);
  assert.ok(intentRes.nawawiMatches.length >= 1, 'Should match in nawawi40');
  assert.ok(intentRes.encMatches.length >= 1, 'Should match in hadeethenc');
  assert.equal(
    intentRes.combined.length,
    intentRes.nawawiMatches.length + intentRes.encMatches.length
  );

  const jariyahRes = searchAllHadiths(nawawi, encItems, 'أين الله', catIndex.byId);
  assert.ok(
    jariyahRes.encMatches.some((h) => h.id === 'custom-jariyah-1'),
    'Diacritic-free Arabic search must find Hadith al-Jariyah across collections'
  );

  const nawawiOnlyRes = searchAllHadiths(nawawi, encItems, 'الدين النصيحة', catIndex.byId);
  assert.ok(nawawiOnlyRes.nawawiMatches.some((h) => h.id === 'nawawi-7'));
});

test('Google-style suggestion engine supports Thai prefix, Arabic prefix, and inline ghost completion', () => {
  const { nawawi, encItems, categories } = loadAllDatasets();
  const all = [...nawawi, ...encItems];
  const catIndex = buildCategoryIndex(categories, encItems);
  const suggIndex = buildHadithSearchSuggestionsIndex(all, categories, catIndex.itemCountById);

  const thaiSugg = getSearchSuggestions('ละห', suggIndex, 7);
  assert.ok(thaiSugg.length > 0, 'Should return Thai suggestions for prefix ละห');
  assert.equal(thaiSugg[0].text.startsWith('ละห'), true);
  const ghostThai = getInlineGhostCompletion('ละห', thaiSugg);
  assert.ok(ghostThai && ghostThai.length > 0, 'Should produce inline ghost suffix');

  const jariyahSugg = getSearchSuggestions('อัล-ญา', suggIndex, 7);
  assert.ok(
    jariyahSugg.some((s) => s.text.includes('อัล-ญาริยะฮ์')),
    'Should suggest อัล-ญาริยะฮ์'
  );

  const arabicSugg = getSearchSuggestions('أين', suggIndex, 7);
  assert.ok(
    arabicSugg.some((s) => s.text === 'أين الله'),
    'Should suggest أين الله for Arabic prefix'
  );
  const ghostAr = getInlineGhostCompletion('أين', arabicSugg);
  assert.equal(ghostAr, ' الله');
});
