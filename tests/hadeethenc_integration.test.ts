import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildCategoryIndex,
  getCategoryPath,
  getHadithCategoryPaths,
  matchesHadithGrade,
} from '../src/lib/hadithCategories.ts';
import { splitHadithArabic } from '../src/lib/hadithParts.ts';
import {
  applyTypoFixesPreview,
  formatTypoFixFields,
} from '../src/lib/hadithTypos.ts';
import type {
  HadeethCategory,
  HadithItem,
  HadithTypoFix,
} from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HADEETH_TH_PATH = path.join(
  ROOT_DIR,
  'public',
  'data',
  'hadith',
  'hadeethenc_th.json'
);

interface RawFile {
  source: string;
  language: string;
  updated_at: string;
  categories: Array<{
    id: string;
    title: string;
    hadeeths_count: string;
    parent_id: string | null;
    typo_fixes?: HadithTypoFix[];
  }>;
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
    reference: string;
    app_notes: string[];
    typo_fixes?: HadithTypoFix[];
  }>;
}

test('hadeethenc_th.json has 846 hadiths, 328 categories, intact original text, and accurate typo_fixes', () => {
  const raw = JSON.parse(fs.readFileSync(HADEETH_TH_PATH, 'utf8')) as RawFile;
  assert.equal(raw.source, 'HadeethEnc.com');
  assert.equal(raw.language, 'th');
  assert.equal(raw.categories.length, 328);
  assert.equal(raw.hadeeths.length, 846);

  const roots = raw.categories.filter((c) => c.parent_id === null);
  assert.equal(roots.length, 7);

  for (const h of raw.hadeeths) {
    assert.ok(h.category_ids.length > 0, `hadith ${h.id} must have category_ids`);
    assert.ok(Array.isArray(h.typo_fixes), `hadith ${h.id} must have typo_fixes array`);
  }

  // Verify salawat normalized to ﷺ while non-salawat original text on #5907 is preserved
  const h5907 = raw.hadeeths.find((h) => h.id === '5907');
  assert.ok(h5907, 'hadith 5907 must exist');
  assert.equal(h5907.hadeeth_ar.includes('ﷺ'), true);
  assert.equal(h5907.hadeeth.includes('ﷺ'), true);
  assert.equal(h5907.hadeeth.includes('มุหัมหมัด'), true);
  const fixTerms = new Set((h5907.typo_fixes ?? []).map((f) => f.from));
  assert.equal(fixTerms.has('มุหัมหมัด'), true);

  // Verify #5403 preserves explanatory fragment "ศ็อลลัลลอฮุอะลัยฮิ" (not salawat phrase)
  const h5403 = raw.hadeeths.find((h) => h.id === '5403');
  assert.ok(h5403, 'hadith 5403 must exist');
  assert.equal(
    h5403.hints.some((x) => x.includes('ศ็อลลัลลอฮุอะลัยฮิ (การสดุดี')),
    true
  );

  // Verify zero unreplaced Arabic or Thai salawat across hadeethenc_th, nawawi40, hadeethenc-full
  const thaiSalawatCoreRe =
    /(?:ศ็?อล|ซ็?อล|ส็?อล|ศ๊อล|ศ็ล|ศ็ฮล|ษ็อล)[\u0E00-\u0E7F \t\-]{5,42}?(?:วะ|วั|สะ|วอะ)?[สซ]ัลลัม/;
  for (const rel of [
    'public/data/hadith/hadeethenc_th.json',
    'public/data/hadith/nawawi40.json',
    'public/data/hadith/hadeethenc-full.json',
    'public/data/hadith/hadeethenc-index.json',
  ]) {
    const content = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
    assert.equal(
      thaiSalawatCoreRe.test(content),
      false,
      `${rel} still contains unreplaced Thai salawat`
    );
    const stripped = content.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
    assert.equal(
      stripped.includes('صلى الله عليه وسلم') || stripped.includes('صلى عليه وسلم'),
      false,
      `${rel} still contains unreplaced Arabic salawat`
    );
  }

  // Verify zero false positives on native Thai / final-consonant words in any typo_fixes.from
  const safeWords = ['ผู้หญิง', 'ใหญ่', 'หาก', 'อิสลาม', 'มุสลิม', 'อุสเราะฮ์', 'สุนัข', 'สะอาด'];
  for (const h of raw.hadeeths) {
    for (const fx of h.typo_fixes ?? []) {
      for (const safe of safeWords) {
        assert.equal(
          fx.from === safe,
          false,
          `Unexpected typo_fix match on safe word "${safe}" in hadith ${h.id}: ${fx.from}`
        );
      }
    }
  }
});

test('buildCategoryIndex, getCategoryPath, getHadithCategoryPaths, and matchesHadithGrade work on full dataset', () => {
  const raw = JSON.parse(fs.readFileSync(HADEETH_TH_PATH, 'utf8')) as RawFile;
  const categories: HadeethCategory[] = raw.categories.map((c) => ({
    id: String(c.id),
    title: c.title,
    hadeethsCount: Number(c.hadeeths_count) || 0,
    parentId: c.parent_id ? String(c.parent_id) : null,
    typoFixes: c.typo_fixes ?? [],
  }));
  const items: HadithItem[] = raw.hadeeths.map((h) => ({
    id: String(h.id),
    collection: 'hadeethenc',
    number: String(h.id),
    titleTh: h.title,
    arabic: h.hadeeth_ar,
    words: h.hadeeth_ar.split(/\s+/).filter(Boolean),
    thaiText: h.hadeeth,
    englishText: '',
    explanationTh: h.explanation,
    benefitsTh: (h.hints ?? []).join('\n'),
    gradeTh: h.grade,
    takhrijTh: h.attribution,
    categoryIds: h.category_ids.map(String),
    hints: h.hints,
    referenceTh: h.reference,
    appNotes: h.app_notes,
    typoFixes: h.typo_fixes ?? [],
  }));

  const index = buildCategoryIndex(categories, items);
  assert.equal(index.roots.length, 7);
  assert.equal(index.itemCountById.get('1'), 44);
  assert.equal(index.itemCountById.get('3'), 224);

  const sample = items.find((i) => i.id === '5907')!;
  const paths = getHadithCategoryPaths(sample, index.byId);
  assert.ok(paths.length >= 1);
  assert.equal(paths[0][0].id, '1');
  assert.equal(paths[0][paths[0].length - 1].id, '39');

  const path39 = getCategoryPath('39', index.byId);
  assert.deepEqual(
    path39.map((c) => c.id),
    ['1', '12', '39']
  );

  // Grade matching across raw HadeethEnc strings
  assert.equal(matchesHadithGrade('เศาะฮีห์', 'sahih'), true);
  assert.equal(matchesHadithGrade('อัล-นะวาวีย์ กล่าวว่า: หะดีษศอเฮี๊ยะฮ์', 'sahih'), true);
  assert.equal(matchesHadithGrade('หะซัน', 'hasan'), true);
  assert.equal(matchesHadithGrade('หะสัน ด้วยการรวมทุกสายรายงาน', 'hasan'), true);
  assert.equal(matchesHadithGrade('เฎาะอีฟ', 'daif'), true);
  assert.equal(matchesHadithGrade('เศาะฮีห์', 'daif'), false);
  assert.equal(matchesHadithGrade('เฎาะอีฟ', 'all'), true);
});

test('applyTypoFixesPreview and formatTypoFixFields behave non-destructively', () => {
  const fixes: HadithTypoFix[] = [
    { from: 'วะสัลลัม', to: 'วะซัลลัม', rule: 'ส→ซ', fields: ['hadeeth', 'explanation'], count: 2 },
    { from: 'มุหัมหมัด', to: 'มุฮัมมัด', rule: 'ห→ฮ', fields: ['title'], count: 1 },
  ];
  const original = 'ท่านนบี ศ็อลลัลลอฮุอะลัยฮิวะสัลลัม และมุหัมหมัด';
  const preview = applyTypoFixesPreview(original, fixes);
  assert.equal(preview, 'ท่านนบี ศ็อลลัลลอฮุอะลัยฮิวะซัลลัม และมุฮัมมัด');
  assert.equal(original.includes('วะสัลลัม'), true);
  assert.equal(formatTypoFixFields(['hadeeth', 'hints']), 'คำแปลหะดีษ, ข้อคิด/ประโยชน์');
});

test('splitHadithArabic handles ﷺ in hadeethenc_th.json and raw صلى الله عليه وسلم', () => {
  const raw = JSON.parse(fs.readFileSync(HADEETH_TH_PATH, 'utf8')) as RawFile;
  const h5907 = raw.hadeeths.find((h) => h.id === '5907')!;
  const parts = splitHadithArabic(h5907.hadeeth_ar);
  assert.ok(parts.sanad.includes('أبي موسى'), 'sanad should include companion');
  assert.ok(parts.matn.includes('تَعَاهَدُوا'), 'matn should start at prophetic text');

  const rawParts = splitHadithArabic(
    'عن أبي هريرة رضي الله عنه عن النبي صلى الله عليه وسلم قال: «الدِّينُ النَّصِيحَةُ»'
  );
  assert.ok(rawParts.sanad.includes('أبي هريرة'));
  assert.ok(rawParts.matn.includes('الدِّينُ'));
});
