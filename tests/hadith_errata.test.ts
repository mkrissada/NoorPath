import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  applyHadithErrataToField,
  checkUpstreamStillHasOriginal,
  countMatchesInField,
  exportErrataPayload,
  extractContextSnippet,
  formatErrataReportMarkdown,
  mergeHadithErrata,
  parseImportedErrataJson,
} from '../src/lib/hadithErrata.ts';
import type {
  HadithErrataEntry,
  HadithErrataFile,
  HadithItem,
} from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ERRATA_PATH = path.join(
  ROOT_DIR,
  'public',
  'data',
  'hadith',
  'hadeethenc-errata.json'
);
const HADEETH_TH_PATH = path.join(
  ROOT_DIR,
  'public',
  'data',
  'hadith',
  'hadeethenc_th.json'
);

test('bundled hadeethenc-errata.json fixes #66304 without altering upstream hadeethenc_th.json', () => {
  const errataFile = JSON.parse(
    fs.readFileSync(ERRATA_PATH, 'utf8')
  ) as HadithErrataFile;
  assert.equal(errataFile.version, 1);
  assert.ok(Array.isArray(errataFile.entries));

  const fix66304 = errataFile.entries.find(
    (e) => e.hadithId === '66304' && e.field === 'hadeeth'
  );
  assert.ok(fix66304, 'errata entry for #66304 must exist');
  assert.equal(fix66304.originalText, 'อัลมุดัดดิษษิร');
  assert.equal(fix66304.correctedText, 'อัล-มุดดัษษิร');
  assert.equal(fix66304.status, 'pending');

  // Verify upstream hadeethenc_th.json preserves original text while errata fixes both occurrences
  const rawTh = JSON.parse(fs.readFileSync(HADEETH_TH_PATH, 'utf8')) as {
    hadeeths: Array<{ id: string; title: string; hadeeth: string }>;
  };
  const h66304Raw = rawTh.hadeeths.find((h) => h.id === '66304');
  assert.ok(h66304Raw, '#66304 must exist in hadeethenc_th.json');
  assert.equal(h66304Raw.hadeeth.includes('อัลมุดัดดิษษิร'), true);

  const item66304: HadithItem = {
    id: '66304',
    collection: 'hadeethenc',
    number: '66304',
    titleTh: h66304Raw.title,
    arabic: '',
    words: [],
    thaiText: h66304Raw.hadeeth,
    englishText: '',
    explanationTh: '',
    benefitsTh: '',
    gradeTh: '',
    takhrijTh: '',
  };

  assert.equal(
    countMatchesInField(item66304, 'hadeeth', 'อัลมุดัดดิษษิร'),
    2
  );
  assert.equal(checkUpstreamStillHasOriginal(item66304, fix66304), true);

  const patched = applyHadithErrataToField(item66304.thaiText, 'hadeeth', [
    fix66304,
  ]);
  assert.equal(patched.applied.length, 1);
  assert.equal(patched.text.includes('อัลมุดัดดิษษิร'), false);
  assert.equal(patched.text.split('อัล-มุดดัษษิร').length - 1, 2);

  // Resolved entries are skipped so upstream fix won't double-apply
  const resolvedPatch = applyHadithErrataToField(item66304.thaiText, 'hadeeth', [
    { ...fix66304, status: 'resolved' },
  ]);
  assert.equal(resolvedPatch.applied.length, 0);
  assert.equal(resolvedPatch.text, item66304.thaiText);
});

test('mergeHadithErrata, report formatting, and JSON export/import round-trip work cleanly', () => {
  const builtin: HadithErrataEntry[] = [
    {
      id: 'errata-66304-1',
      collection: 'hadeethenc',
      hadithId: '66304',
      field: 'hadeeth',
      originalText: 'อัลมุดัดดิษษิร',
      correctedText: 'อัล-มุดดัษษิร',
      reason: 'ชื่อซูเราะฮ์ อัล-มุดดัษษิร',
      status: 'pending',
      reportedAt: '2026-12-03',
      source: 'builtin',
    },
  ];
  const local: HadithErrataEntry[] = [
    {
      ...builtin[0],
      status: 'submitted',
      source: 'local',
    },
    {
      id: 'errata-100-1',
      collection: 'hadeethenc',
      hadithId: '100',
      field: 'explanation',
      originalText: 'คำเดิม',
      correctedText: 'คำใหม่',
      status: 'pending',
      reportedAt: '2026-12-03',
      source: 'local',
    },
  ];

  const merged = mergeHadithErrata(builtin, local);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].status, 'submitted');
  assert.equal(merged[1].hadithId, '100');

  const itemsById = new Map<string, HadithItem>([
    [
      'hadeethenc:66304',
      {
        id: '66304',
        collection: 'hadeethenc',
        number: '66304',
        titleTh: 'ขณะที่ฉันกำลังเดินอยู่',
        arabic: '',
        words: [],
        thaiText: 'ได้ประทานโองการว่า (อัลมุดัดดิษษิร:1–2) จนถึง (อัลมุดัดดิษษิร:5)',
        englishText: '',
        explanationTh: '',
        benefitsTh: '',
        gradeTh: '',
        takhrijTh: '',
      },
    ],
  ]);

  const snippet = extractContextSnippet(
    itemsById.get('hadeethenc:66304')!.thaiText,
    'อัลมุดัดดิษษิร',
    20
  );
  assert.ok(snippet.includes('อัลมุดัดดิษษิร'));

  const md = formatErrataReportMarkdown(merged, itemsById);
  assert.ok(md.includes('HadeethEnc #66304'));
  assert.ok(md.includes('https://hadeethenc.com/th/browse/hadith/66304'));
  assert.ok(md.includes('อัลมุดัดดิษษิร'));
  assert.ok(md.includes('อัล-มุดดัษษิร'));
  assert.ok(md.includes('จำนวนที่พบในต้นฉบับ:** 2 จุด'));
  assert.ok(md.includes('ชื่อซูเราะฮ์ อัล-มุดดัษษิร'));

  const json = exportErrataPayload(merged);
  const parsed = parseImportedErrataJson(json);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].hadithId, '66304');
  assert.equal(parsed[0].source, 'local');
});
