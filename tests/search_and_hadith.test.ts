import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  getEffectiveHadithReadCount,
  orderHadeethEncList,
  sampleRandomUnreadIds,
} from '../src/lib/hadithOrdering.ts';
import { parseSurahAyahQuery } from '../src/lib/surahSearch.ts';
import type { HadithItem, SurahMeta } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SAMPLE_SURAHS: SurahMeta[] = [
  {
    number: 1,
    nameAr: 'الفاتحة',
    nameEn: 'Al-Fatihah',
    nameTh: 'อัล-ฟาติหะฮ์',
    meaningTh: 'บทเปิด',
    ayahCount: 7,
    revelationType: 'Meccan',
    revelationOrder: 5,
    startPage: 1,
    hasSheikhAbdallahAudio: true,
    sheikhTrackCount: 1,
  },
  {
    number: 2,
    nameAr: 'البقرة',
    nameEn: 'Al-Baqarah',
    nameTh: 'อัล-บะเกาะเราะฮ์',
    meaningTh: 'วัวตัวเมีย',
    ayahCount: 286,
    revelationType: 'Medinan',
    revelationOrder: 87,
    startPage: 2,
    hasSheikhAbdallahAudio: true,
    sheikhTrackCount: 1,
  },
  {
    number: 114,
    nameAr: 'الناس',
    nameEn: 'An-Nas',
    nameTh: 'อัน-นาส',
    meaningTh: 'มนุษยชาติ',
    ayahCount: 6,
    revelationType: 'Meccan',
    revelationOrder: 21,
    startPage: 604,
    hasSheikhAbdallahAudio: true,
    sheikhTrackCount: 1,
  },
];

function makeHadith(id: string, num: number): HadithItem {
  return {
    id,
    collection: 'hadeethenc',
    number: num,
    titleTh: `ฮะดีษที่ ${num}`,
    arabic: 'نص الحديث',
    words: ['نص', 'الحديث'],
    thaiText: `คำแปล ${num}`,
    englishText: '',
    explanationTh: '',
    benefitsTh: '',
    gradeTh: 'เศาะฮีหฺ',
    takhrijTh: '',
  };
}

test('parseSurahAyahQuery handles valid, invalid, Arabic digits, and non-reference queries', () => {
  const valid = parseSurahAyahQuery('2:285', SAMPLE_SURAHS);
  assert.equal(valid.kind, 'valid');
  if (valid.kind === 'valid') {
    assert.equal(valid.surah.number, 2);
    assert.equal(valid.ayah, 285);
  }

  const spaced = parseSurahAyahQuery(' 114 : 6 ', SAMPLE_SURAHS);
  assert.equal(spaced.kind, 'valid');
  if (spaced.kind === 'valid') {
    assert.equal(spaced.surah.number, 114);
    assert.equal(spaced.ayah, 6);
  }

  const arabicDigits = parseSurahAyahQuery('٢:٢٨٥', SAMPLE_SURAHS);
  assert.equal(arabicDigits.kind, 'valid');
  if (arabicDigits.kind === 'valid') {
    assert.equal(arabicDigits.surah.number, 2);
    assert.equal(arabicDigits.ayah, 285);
  }

  const outOfRangeAyah = parseSurahAyahQuery('2:287', SAMPLE_SURAHS);
  assert.equal(outOfRangeAyah.kind, 'invalid');
  if (outOfRangeAyah.kind === 'invalid') {
    assert.ok(outOfRangeAyah.message.includes('ไม่พบอายะฮ์ดังกล่าว'));
    assert.ok(outOfRangeAyah.message.includes('286'));
  }

  const zeroAyah = parseSurahAyahQuery('2:0', SAMPLE_SURAHS);
  assert.equal(zeroAyah.kind, 'invalid');

  const outOfRangeSurahZero = parseSurahAyahQuery('0:1', SAMPLE_SURAHS);
  assert.equal(outOfRangeSurahZero.kind, 'invalid');

  const outOfRangeSurahHigh = parseSurahAyahQuery('115:1', SAMPLE_SURAHS);
  assert.equal(outOfRangeSurahHigh.kind, 'invalid');
  if (outOfRangeSurahHigh.kind === 'invalid') {
    assert.ok(outOfRangeSurahHigh.message.includes('ไม่พบอายะฮ์ดังกล่าว'));
  }

  assert.equal(parseSurahAyahQuery('บะเกาะเราะฮ์', SAMPLE_SURAHS).kind, 'none');
  assert.equal(parseSurahAyahQuery('2', SAMPLE_SURAHS).kind, 'none');
  assert.equal(parseSurahAyahQuery('', SAMPLE_SURAHS).kind, 'none');
});

test('Hadith datasets contain zero HTML tags across all fields including nawawi-16', () => {
  const htmlTagRegex = /<[^>]+>/;
  for (const rel of [
    'public/data/hadith/nawawi40.json',
    'public/data/hadith/hadeethenc-full.json',
  ]) {
    const filePath = path.join(ROOT_DIR, rel);
    const items = JSON.parse(fs.readFileSync(filePath, 'utf8')) as HadithItem[];
    assert.ok(items.length > 0, `${rel} must not be empty`);

    for (const item of items) {
      for (const [key, value] of Object.entries(item)) {
        const serialized = Array.isArray(value) ? value.join(' ') : String(value ?? '');
        assert.equal(
          htmlTagRegex.test(serialized),
          false,
          `${rel} item ${item.id} field ${key} contains HTML tags`
        );
      }
    }

    if (rel.endsWith('nawawi40.json')) {
      const n16 = items.find((h) => h.id === 'nawawi-16');
      assert.ok(n16, 'nawawi-16 must exist');
      assert.equal(n16.arabic.includes('<br'), false);
      assert.equal(n16.words.some((w) => w.includes('<br')), false);
      assert.ok(n16.arabic.includes('\n[رَوَاهُ'));
    }
  }
});

test('sampleRandomUnreadIds and orderHadeethEncList place 3 unread first, then frequent read, then remaining', () => {
  const items = [
    makeHadith('h1', 1),
    makeHadith('h2', 2),
    makeHadith('h3', 3),
    makeHadith('h4', 4),
    makeHadith('h5', 5),
    makeHadith('h6', 6),
    makeHadith('h7', 7),
  ];

  // h2 read count 5, h4 read count 2, h6 only marked read in readMap (effective count 1)
  const readMap: Record<string, number> = {
    'hadeethenc:h2': 1000,
    'hadeethenc:h4': 2000,
    'hadeethenc:h6': 3000,
  };
  const readCounts: Record<string, number> = {
    'hadeethenc:h2': 5,
    'hadeethenc:h4': 2,
  };

  assert.equal(getEffectiveHadithReadCount(items[5], readMap, readCounts), 1);

  const sampled = sampleRandomUnreadIds(items, readMap, 3, () => 0.5);
  assert.equal(sampled.length, 3);
  for (const id of sampled) {
    assert.equal(readMap[`hadeethenc:${id}`] ?? 0, 0, 'Sampled ID must be unread');
  }

  const ordered = orderHadeethEncList({
    items,
    readMap,
    readCounts,
    randomUnreadIds: sampled,
    unreadSampleSize: 3,
  });

  assert.deepEqual(
    ordered.randomUnread.map((i) => i.id),
    sampled
  );
  assert.deepEqual(
    ordered.frequentRead.map((i) => i.id),
    ['h2', 'h4', 'h6']
  );
  assert.equal(ordered.remainingUnread.length, 1);
  assert.equal(ordered.orderedItems.length, items.length);
});
