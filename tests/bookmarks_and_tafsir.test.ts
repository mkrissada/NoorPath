import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  bookmarkCoversAyah,
  buildQuranBookmarkItem,
  formatAyahSelectionKey,
  formatAyahSelectionLabel,
  getBookmarkAyahs,
  normalizeAyahNumbers,
} from '../src/lib/bookmarks.ts';
import { createEmptyReadingLog, normalizeBookmarks } from '../src/lib/storage.ts';
import { makeBookmarkRecord, mergeRemoteRecords, type LocalSyncState } from '../src/lib/sync.ts';

test('multi-ayah bookmark helpers normalize, format ranges, and detect ayah coverage', () => {
  assert.deepEqual(normalizeAyahNumbers([257, 255, 256, 255, -1, 0]), [255, 256, 257]);
  assert.equal(formatAyahSelectionKey([255]), '255');
  assert.equal(formatAyahSelectionKey([255, 256, 257]), '255-257');
  assert.equal(formatAyahSelectionKey([1, 2, 5, 7, 8]), '1-2,5,7-8');
  assert.equal(formatAyahSelectionLabel([1, 2, 5, 7, 8]), '1–2, 5, 7–8');

  const single = buildQuranBookmarkItem({
    surah: 2,
    surahNameTh: 'อัล-บะเกาะเราะฮ์',
    ayahs: [255],
    subtitle: 'อายะฮ์กุรซีย์',
  });
  assert.equal(single.id, 'quran:2:255');
  assert.equal(single.ayah, 255);
  assert.equal(single.ayahEnd, undefined);
  assert.equal(single.ayahs, undefined);

  const multi = buildQuranBookmarkItem({
    surah: 2,
    surahNameTh: 'อัล-บะเกาะเราะฮ์',
    ayahs: [257, 255, 256],
    subtitle: 'อายะฮ์กุรซีย์และอายะฮ์ถัดไป',
    note: 'ทบทวนก่อนนอน',
  });
  assert.equal(multi.id, 'quran:2:255-257');
  assert.equal(multi.title, 'ซูเราะฮ์ อัล-บะเกาะเราะฮ์ (2:255–257)');
  assert.equal(multi.ayah, 255);
  assert.equal(multi.ayahEnd, 257);
  assert.deepEqual(multi.ayahs, [255, 256, 257]);

  const fullBookmark = { ...multi, createdAt: 1000, updatedAt: 1000 };
  assert.deepEqual(getBookmarkAyahs(fullBookmark), [255, 256, 257]);
  assert.equal(bookmarkCoversAyah(fullBookmark, 2, 255), true);
  assert.equal(bookmarkCoversAyah(fullBookmark, 2, 256), true);
  assert.equal(bookmarkCoversAyah(fullBookmark, 2, 257), true);
  assert.equal(bookmarkCoversAyah(fullBookmark, 2, 258), false);
  assert.equal(bookmarkCoversAyah(fullBookmark, 3, 256), false);

  // Storage normalization and sync merge preserve multi-ayah fields
  const normalized = normalizeBookmarks([fullBookmark]);
  assert.deepEqual(normalized[0]?.ayahs, [255, 256, 257]);
  assert.equal(normalized[0]?.ayahEnd, 257);

  const local: LocalSyncState = {
    hifzProgress: {},
    bookmarks: [],
    readingLog: createEmptyReadingLog(),
    lastRead: { surah: 1, ayah: 1, timestamp: 0 },
    mushafPage: { page: 1, updatedAt: 0 },
    tombstones: {},
  };
  const { next, changed } = mergeRemoteRecords(local, [
    makeBookmarkRecord(fullBookmark.id, fullBookmark, 'ipad', 2000),
  ]);
  assert.equal(changed, true);
  assert.equal(next.bookmarks.length, 1);
  assert.deepEqual(next.bookmarks[0]?.ayahs, [255, 256, 257]);
  assert.equal(next.bookmarks[0]?.ayahEnd, 257);
});

test('tafsir dataset normalized non-final ห/ส Arabic transliterations without touching Thai or finals', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const quranDir = path.join(rootDir, 'public', 'data', 'quran');

  let totalAyahs = 0;
  let allTafsir = '';
  for (let s = 1; s <= 114; s++) {
    const raw = fs.readFileSync(path.join(quranDir, `surah-${s}.json`), 'utf8');
    const data = JSON.parse(raw) as { ayahs: Array<{ tafsir?: string }> };
    totalAyahs += data.ayahs.length;
    for (const a of data.ayahs) {
      if (a.tafsir) allTafsir += `${a.tafsir}\n`;
    }
  }

  assert.equal(totalAyahs, 6236);

  const forbiddenNonFinal = [
    'มุหัมมัด',
    'มูหัมมัด',
    'เราะสูล',
    'รอสูล',
    'วะสัลลัม',
    'สุญูด',
    'สุลัยมาน',
    'สุไลมาน',
    'หะรอม',
    'หะลาล',
    'อุหุด',
    'สูเราะฮ์',
    'อะลัยฮิสสลาม',
    'อัลอะสัด',
    'ฟาติหะฮ์',
  ];
  for (const term of forbiddenNonFinal) {
    assert.equal(allTafsir.includes(term), false, `Found unnormalized term: ${term}`);
  }

  // Ensure final consonants (ตัวสะกด) and native Thai words were preserved
  assert.equal(allTafsir.includes('นูหฺ'), true);
  assert.equal(allTafsir.includes('อิสลาม'), true);
  assert.equal(allTafsir.includes('มุสลิม'), true);
  assert.equal(allTafsir.includes('ผู้มุสา'), true);
});
