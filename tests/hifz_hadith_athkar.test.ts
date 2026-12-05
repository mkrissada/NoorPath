import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { analyzeAthkarGroups } from '../src/lib/athkarGroups.ts';
import { splitHadithArabic } from '../src/lib/hadithParts.ts';
import { buildQcfAyahIndex, resolveAthkarItemQcf } from '../src/lib/qcfUtils.ts';
import type { AthkarDataset, HadithItem, QcfPageData } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('All quran_duas and is_quran athkar items resolve to valid QCF V2 Mushaf glyphs', () => {
  const athPath = path.join(ROOT_DIR, 'public', 'data', 'athkar.json');
  const qcfPath = path.join(ROOT_DIR, 'public', 'data', 'mushaf-qcf-v2.json');
  const athkar = JSON.parse(fs.readFileSync(athPath, 'utf8')) as AthkarDataset;
  const qcfPages = JSON.parse(fs.readFileSync(qcfPath, 'utf8')) as QcfPageData[];
  const ayahIndex = buildQcfAyahIndex(qcfPages);

  const quranDuas = athkar.categories.find((c) => c.id === 'quran_duas');
  assert.ok(quranDuas, 'quran_duas category must exist');
  assert.equal(quranDuas.items.length, 21);

  for (const cat of athkar.categories) {
    for (const item of cat.items) {
      if (!item.is_quran) continue;
      const res = resolveAthkarItemQcf(item, ayahIndex);
      assert.ok(
        res.segments.length > 0 && res.maskWords.length > 0,
        `${cat.id}#${item.id} (${item.title_th}) must resolve to QCF V2 glyphs`
      );
      assert.ok(
        res.neededPages.every((p) => p >= 1 && p <= 604),
        `${cat.id}#${item.id} has invalid QCF page number`
      );
    }
  }
});

test('athkar.json includes all_day category, multi-category shared groups, and sabah/masaa pairs', () => {
  const athPath = path.join(ROOT_DIR, 'public', 'data', 'athkar.json');
  const athkar = JSON.parse(fs.readFileSync(athPath, 'utf8')) as AthkarDataset;

  const allDay = athkar.categories.find((c) => c.id === 'all_day');
  assert.ok(allDay, 'all_day category must exist');
  assert.ok(
    allDay.items.some((i) => i.title_th?.includes('อิสติฆฟาร') && i.repeat === 100),
    'all_day must contain Istighfar 100x'
  );

  const sabah = athkar.categories.find((c) => c.id === 'sabah');
  const masaa = athkar.categories.find((c) => c.id === 'masaa');
  assert.equal(
    sabah?.items.some((i) => i.title_th?.includes('อิสติฆฟาร — ร้อยครั้งตลอดวัน')),
    false,
    'sabah should no longer duplicate all-day istighfar'
  );
  assert.equal(
    masaa?.items.some((i) => i.title_th?.includes('อิสติฆฟาร — ร้อยครั้งตลอดวัน')),
    false,
    'masaa should no longer duplicate all-day istighfar'
  );

  const analysis = analyzeAthkarGroups(athkar);
  const kursiGroup = analysis.sharedGroups.find((g) => g.groupKey === 'q:2:255-255');
  assert.ok(kursiGroup && kursiGroup.categoryCount === 4, 'Ayat al-Kursi should span 4 categories');

  const qulsGroup = analysis.sharedGroups.find((g) => g.groupKey.includes('112:1-4'));
  assert.ok(qulsGroup && qulsGroup.categoryCount === 4, '3 Quls should span 4 categories');

  assert.ok(analysis.similarPairs.length >= 3, 'Should detect at least 3 sabah <-> masaa pairs');
  const pair3 = analysis.similarPairs.find((p) => p.id === 'sabah:3-masaa:3');
  const pair4 = analysis.similarPairs.find((p) => p.id === 'sabah:4-masaa:4');
  const pair13 = analysis.similarPairs.find((p) => p.id === 'sabah:13-masaa:12');
  assert.ok(pair3 && pair4 && pair13, 'All 3 sabah <-> masaa pairs must exist');
  assert.ok(pair4.diffPairs.length >= 2, 'sabah:4 <-> masaa:4 must surface Arabic word diffs');

  // Verify word-level Arabic, transliteration, and Thai translation diff indices/segments
  assert.deepEqual(Array.from(pair13.morningArabicDiffIndices), [0]);
  assert.deepEqual(Array.from(pair13.eveningArabicDiffIndices), [0]);
  assert.equal(pair4.morningArabicDiffIndices.size, 3);
  assert.equal(pair4.eveningArabicDiffIndices.size, 3);
  assert.equal(pair3.morningArabicDiffIndices.size, 8);
  assert.equal(pair3.eveningArabicDiffIndices.size, 8);

  const pair13MTrDiffs = pair13.morningTranslitSegments.filter((s) => s.isDiff);
  const pair13ETrDiffs = pair13.eveningTranslitSegments.filter((s) => s.isDiff);
  assert.equal(pair13MTrDiffs.length, 1);
  assert.equal(pair13MTrDiffs[0].text, 'อัศบะห์นา');
  assert.equal(pair13ETrDiffs[0].text, 'อัมซัยนา');

  const pair13MThDiffText = pair13.morningThaiSegments
    .filter((s) => s.isDiff)
    .map((s) => s.text)
    .join('');
  const pair13EThDiffText = pair13.eveningThaiSegments
    .filter((s) => s.isDiff)
    .map((s) => s.text)
    .join('');
  assert.ok(pair13MThDiffText.includes('เช้า') && pair13EThDiffText.includes('เย็น'));
  assert.ok(
    pair13.morningThaiSegments.some((s) => !s.isDiff && s.text.includes('ฟิฏเราะฮ์')),
    'Shared Thai text should stay unhighlighted'
  );

  // Verify green/red diff variables are wired in CSS, WordMasker, AthkarView, and AthkarHifzPanel
  const cssSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/index.css'), 'utf8');
  const athkarViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/athkar/AthkarView.tsx'),
    'utf8'
  );
  const hifzPanelSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/hifz/AthkarHifzPanel.tsx'),
    'utf8'
  );
  assert.ok(cssSrc.includes('--diff-morning') && cssSrc.includes('--diff-evening'));
  assert.ok(athkarViewSrc.includes('--diff-morning') && athkarViewSrc.includes('--diff-evening'));
  assert.ok(hifzPanelSrc.includes('--diff-morning') && hifzPanelSrc.includes('--diff-evening'));
});

test('Hadith and Athkar datasets eliminate non-final ห/ส Arabic transliteration typos while keeping Thai & finals', () => {
  const forbidden = [
    'อัลหัมดุ',
    'มุหัมมัด',
    'มูหัมมัด',
    'เราะสูล',
    'รอสูล',
    'วะสัลลัม',
    'สุญูด',
    'สุนนะฮ์',
    'สุนนะฮฺ',
    'สุลัยมาน',
    'สูเราะฮ์',
    'อัมสัยนา',
    'อะลัยฮิสสลาม',
    'หะลาล',
    'หะรอม',
    'หะสัน',
    'หะดีษ',
    'หะญัร',
    'หะกีม',
    'นัฟสี',
  ];

  const targets = [
    path.join(ROOT_DIR, 'public', 'data', 'hadith', 'nawawi40.json'),
    path.join(ROOT_DIR, 'public', 'data', 'hadith', 'hadeethenc-full.json'),
    path.join(ROOT_DIR, 'public', 'data', 'athkar.json'),
  ];

  let combinedText = '';
  for (const fp of targets) {
    const raw = fs.readFileSync(fp, 'utf8');
    combinedText += raw + '\n';
    for (const term of forbidden) {
      assert.equal(raw.includes(term), false, `${path.basename(fp)} still contains forbidden term: ${term}`);
    }
  }

  // Verify final consonants & Thai native words were preserved
  assert.equal(combinedText.includes('อิสลาม'), true);
  assert.equal(combinedText.includes('มุสลิม'), true);
  assert.equal(combinedText.includes('ตัสบีหฺ'), true);
  assert.equal(combinedText.includes('สุนัข'), true);
  assert.equal(combinedText.includes('สะอาด'), true);
  assert.equal(combinedText.includes('อัมซัยนา'), true);
  assert.equal(combinedText.includes('อัลฮัมดุลิลลาฮ์'), true);
});

test('splitHadithArabic separates Sanad, Matn, and Takhrij cleanly across all 42 Nawawi hadiths', () => {
  const nawawiPath = path.join(ROOT_DIR, 'public', 'data', 'hadith', 'nawawi40.json');
  const nawawi = JSON.parse(fs.readFileSync(nawawiPath, 'utf8')) as HadithItem[];
  assert.equal(nawawi.length, 42);

  for (const h of nawawi) {
    const parts = splitHadithArabic(h.arabic);
    assert.ok(parts.sanad.length > 0, `${h.id} missing sanad`);
    assert.ok(parts.matn.length > 0, `${h.id} missing matn`);
    assert.ok(parts.sanadWords.length > 0, `${h.id} missing sanadWords`);
    assert.ok(parts.matnWords.length > 0, `${h.id} missing matnWords`);
  }

  const n16 = nawawi.find((h) => h.id === 'nawawi-16')!;
  const p16 = splitHadithArabic(n16.arabic);
  assert.ok(p16.sanad.includes('أَبِي هُرَيْرَةَ'));
  assert.ok(p16.matn.includes('لَا تَغْضَبْ'));
  assert.ok(p16.takhrij.includes('الْبُخَارِيُّ'));
});
