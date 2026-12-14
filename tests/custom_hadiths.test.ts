import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { matchesArabicQuery } from '../src/lib/arabicSearch.ts';
import {
  mergeHadeethEncWithCustom,
  normalizeCustomHadithItems,
  type RawCustomHadeethFile,
} from '../src/lib/customHadiths.ts';
import { buildCategoryIndex, matchesHadithGrade } from '../src/lib/hadithCategories.ts';
import { splitHadithArabic } from '../src/lib/hadithParts.ts';
import type { HadeethCategory, HadithItem } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('public/data/hadith/custom_hadeeths.json is valid, non-duplicate, categorized, and clean', () => {
  const customPath = path.join(ROOT_DIR, 'public', 'data', 'hadith', 'custom_hadeeths.json');
  const legacyPath = path.join(ROOT_DIR, 'public', 'data', 'custom_hadeeths.json');
  assert.equal(fs.existsSync(legacyPath), false, 'old public/data/custom_hadeeths.json must be removed');
  const encPath = path.join(ROOT_DIR, 'public', 'data', 'hadith', 'hadeethenc_th.json');
  const nawawiPath = path.join(ROOT_DIR, 'public', 'data', 'hadith', 'nawawi40.json');

  const rawCustom = JSON.parse(fs.readFileSync(customPath, 'utf8')) as RawCustomHadeethFile;
  const rawEnc = JSON.parse(fs.readFileSync(encPath, 'utf8')) as {
    categories: Array<{ id: string; title: string; hadeeths_count: string | number; parent_id: string | null }>;
    hadeeths: Array<{ id: string; category_ids: string[]; title?: string; hadeeth?: string; hadeeth_ar?: string }>;
  };
  const nawawi = JSON.parse(fs.readFileSync(nawawiPath, 'utf8')) as HadithItem[];

  assert.equal(rawCustom.schema_version, 1);
  assert.ok(Array.isArray(rawCustom.hadeeths) && rawCustom.hadeeths.length === 24);

  const validCatIds = new Set(rawEnc.categories.map((c) => String(c.id)));
  const existingIds = new Set([
    ...rawEnc.hadeeths.map((h) => String(h.id)),
    ...nawawi.map((h) => String(h.id)),
  ]);

  const tashkeelRe = /[\u064B-\u065F\u0670]/;
  const htmlTagRe = /<[^>]+>/;

  for (const h of rawCustom.hadeeths ?? []) {
    assert.ok(h.id && !existingIds.has(h.id), `Duplicate or empty ID: ${h.id}`);
    existingIds.add(h.id);
    assert.ok(h.source_name && h.source_url, `${h.id} must declare source_name and source_url`);
    assert.ok(h.title && h.hadeeth && h.hadeeth_ar, `${h.id} missing core text`);
    assert.ok(tashkeelRe.test(h.hadeeth_ar!), `${h.id} missing Arabic tashkeel`);
    assert.equal(htmlTagRe.test(JSON.stringify(h)), false, `${h.id} contains HTML tags`);
    assert.equal(
      (h.hadeeth_ar ?? '').includes('صلى الله عليه وسلم'),
      false,
      `${h.id} should use ﷺ`
    );
    assert.ok(
      Array.isArray(h.category_ids) && h.category_ids.length > 0,
      `${h.id} must map to at least one category`
    );
    for (const cid of h.category_ids ?? []) {
      assert.ok(validCatIds.has(String(cid)), `${h.id} references unknown category ${cid}`);
    }

    const parts = splitHadithArabic(h.hadeeth_ar ?? '');
    assert.ok(parts.sanad.length > 0, `${h.id} must have separable sanad`);
    assert.ok(parts.matn.length > 0, `${h.id} must have separable matn`);
  }

  const normalizedCustom = normalizeCustomHadithItems(rawCustom);
  assert.equal(normalizedCustom.length, 24);
  assert.equal(normalizedCustom[0].isCustom, true);
  assert.equal(normalizedCustom[0].sourceName, 'SalafiLibrary');

  const jariyah = normalizedCustom.find((h) => h.id === 'custom-jariyah-1');
  assert.ok(jariyah, 'custom-jariyah-1 (Hadith al-Jariyah) must exist');
  assert.equal(matchesArabicQuery(jariyah.arabic, 'أين الله'), true);
  assert.equal(matchesArabicQuery(jariyah.arabic, 'اين الله قالت في السماء'), true);

  const ibnMajah224 = normalizedCustom.find((h) => h.id === 'custom-ibnmajah-224');
  assert.ok(ibnMajah224, 'custom-ibnmajah-224 (Seeking Knowledge) must exist');
  assert.equal(ibnMajah224.appNotes?.length, 1);
  assert.ok(ibnMajah224.appNotes?.[0].includes('เฎาะอีฟ'));
  assert.ok(ibnMajah224.appNotes?.[0].includes('ศอฮีห์ ลิฆ็อยริฮ์'));
  assert.deepEqual(ibnMajah224.categoryIds, ['5', '265', '270', '267', '284']);
  assert.equal(matchesHadithGrade(ibnMajah224.gradeTh, 'sahih'), true);
  assert.equal(matchesArabicQuery(ibnMajah224.arabic, 'طلب العلم فريضة'), true);
  const ibmParts = splitHadithArabic(ibnMajah224.arabic);
  assert.ok(ibmParts.sanad.includes('رَسُولُ اللَّهِ ﷺ'));
  assert.ok(ibmParts.matn.includes('طَلَبُ الْعِلْمِ'));

  for (let i = 1; i <= 7; i++) {
    const epId = `custom_ep68_0${i}`;
    const item = normalizedCustom.find((h) => h.id === epId);
    assert.ok(item, `${epId} must exist`);
    assert.ok(item.thaiText.length > 0, `${epId} must have thaiText`);
    assert.ok(item.arabic.length > 0, `${epId} must have arabic`);
    assert.ok(Array.isArray(item.appNotes) && item.appNotes.length === 1, `${epId} must have appNotes`);
  }

  const baseItems: HadithItem[] = rawEnc.hadeeths.map((h) => ({
    id: String(h.id),
    collection: 'hadeethenc',
    number: String(h.id),
    titleTh: h.title ?? '',
    arabic: h.hadeeth_ar ?? '',
    words: [],
    thaiText: h.hadeeth ?? '',
    englishText: '',
    explanationTh: '',
    benefitsTh: '',
    gradeTh: '',
    takhrijTh: '',
    categoryIds: (h.category_ids ?? []).map(String),
  }));

  const merged = mergeHadeethEncWithCustom(baseItems, normalizedCustom);
  assert.equal(merged.length, 846 + 24);

  const cats: HadeethCategory[] = rawEnc.categories.map((c) => ({
    id: String(c.id),
    title: c.title,
    hadeethsCount: Number(c.hadeeths_count) || 0,
    parentId: c.parent_id ? String(c.parent_id) : null,
  }));
  const index = buildCategoryIndex(cats, merged);
  // Aqidah (3) originally 224 + 9 custom aqidah entries (salafi-1, salafi-2, salafi-3, salafi-10, salafi-13, salafi-14, custom-jariyah-1, custom_ep68_04, custom_ep68_06)
  assert.equal(index.itemCountById.get('3'), 224 + 9);
});

test('matchesArabicQuery handles diacritic-free Arabic searches across full-tashkeel hadiths', () => {
  const encPath = path.join(ROOT_DIR, 'public', 'data', 'hadith', 'hadeethenc_th.json');
  const rawEnc = JSON.parse(fs.readFileSync(encPath, 'utf8')) as {
    hadeeths: Array<{ id: string; hadeeth_ar?: string }>;
  };

  for (const query of ['إنما الأعمال', 'الدين النصيحة', 'تعاهدوا', 'لا تغضب']) {
    const hits = rawEnc.hadeeths.filter((h) =>
      matchesArabicQuery(h.hadeeth_ar ?? '', query)
    );
    assert.ok(hits.length >= 1, `Expected matches for diacritic-free query: ${query}`);
  }

  assert.equal(matchesArabicQuery('أَيْنَ اللَّهُ؟', 'أين الله'), true);
  assert.equal(matchesArabicQuery('أَيْنَ اللَّهُ؟', 'hello'), false);
  assert.equal(matchesArabicQuery('أَيْنَ اللَّهُ؟', ''), false);
});
