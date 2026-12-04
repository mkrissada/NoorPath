import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildAyahRange,
  formatQuranNoteReference,
  getQuranNotesForAyah,
  getQuranNotesForSurah,
  normalizeQuranNotes,
  quranNoteCoversAyah,
  sortQuranNotes,
} from '../src/lib/quranNotes.ts';
import {
  createEmptyReadingLog,
  exportUserData,
  importUserData,
  loadQuranNotes,
  saveQuranNotes,
} from '../src/lib/storage.ts';
import {
  buildInitialOutboxFromLocalState,
  makeQuranNoteRecord,
  mergeRemoteRecords,
  type LocalSyncState,
} from '../src/lib/sync.ts';
import type { QuranNote } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('normalizeQuranNotes and sortQuranNotes deduplicate ayahs, reject invalid entries, and sort newest-first', () => {
  const normalized = normalizeQuranNotes([
    {
      id: 'qn-1',
      surah: 2,
      surahNameTh: 'อัล-บะเกาะเราะฮ์',
      ayahs: [257, 255, 255, 256],
      content: '   อายะฮ์กุรซีย์และอายะฮ์ถัดมา   ',
      createdAt: 1000,
      updatedAt: 1500,
    },
    {
      id: 'qn-2',
      surah: 1,
      surahNameTh: 'อัล-ฟาติฮะฮ์',
      ayahs: [5],
      content: 'อียากะนะอ์บุดุ',
      createdAt: 2000,
      updatedAt: 2000,
    },
    {
      id: 'bad-empty-content',
      surah: 1,
      surahNameTh: 'อัล-ฟาติฮะฮ์',
      ayahs: [1],
      content: '   ',
    },
    {
      id: 'bad-surah',
      surah: 115,
      surahNameTh: 'Invalid',
      ayahs: [1],
      content: 'test',
    },
    {
      id: 'bad-ayahs',
      surah: 2,
      surahNameTh: 'อัล-บะเกาะเราะฮ์',
      ayahs: [],
      content: 'test',
    },
  ]);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].id, 'qn-2');
  assert.equal(normalized[1].id, 'qn-1');
  assert.deepEqual(normalized[1].ayahs, [255, 256, 257]);
  assert.equal(normalized[1].content, 'อายะฮ์กุรซีย์และอายะฮ์ถัดมา');

  const resorted = sortQuranNotes([
    { ...normalized[1], updatedAt: 5000 },
    normalized[0],
  ]);
  assert.equal(resorted[0].id, 'qn-1');
});

test('quranNoteCoversAyah, buildAyahRange, and formatQuranNoteReference support single and multi-ayah reflections', () => {
  assert.deepEqual(buildAyahRange(5, 2, 7), [2, 3, 4, 5]);
  assert.deepEqual(buildAyahRange(0, 99, 7), [1, 2, 3, 4, 5, 6, 7]);

  const notes: QuranNote[] = [
    {
      id: 'n-single',
      surah: 2,
      surahNameTh: 'อัล-บะเกาะเราะฮ์',
      ayahs: [255],
      content: 'เดี่ยว',
      createdAt: 100,
      updatedAt: 100,
    },
    {
      id: 'n-range',
      surah: 2,
      surahNameTh: 'อัล-บะเกาะเราะฮ์',
      ayahs: [255, 256, 257],
      content: 'ชุด',
      createdAt: 200,
      updatedAt: 200,
    },
    {
      id: 'n-noncontig',
      surah: 2,
      surahNameTh: 'อัล-บะเกาะเราะฮ์',
      ayahs: [1, 2, 5],
      content: 'แยกจุด',
      createdAt: 300,
      updatedAt: 300,
    },
  ];

  assert.equal(quranNoteCoversAyah(notes[1], 2, 256), true);
  assert.equal(quranNoteCoversAyah(notes[1], 3, 256), false);
  assert.equal(getQuranNotesForAyah(notes, 2, 255).length, 2);
  assert.equal(getQuranNotesForAyah(notes, 2, 256).length, 1);
  assert.equal(getQuranNotesForSurah(notes, 2).length, 3);

  assert.equal(formatQuranNoteReference(notes[0]), 'ซูเราะฮ์ อัล-บะเกาะเราะฮ์ (2:255)');
  assert.equal(formatQuranNoteReference(notes[1]), 'ซูเราะฮ์ อัล-บะเกาะเราะฮ์ (2:255–257)');
  assert.equal(formatQuranNoteReference(notes[2]), 'ซูเราะฮ์ อัล-บะเกาะเราะฮ์ (2:1–2, 5)');
});

test('QuranNote persistence, backup export/import, and LWW + tombstone sync work cleanly without bookmarks', () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map<string, string>();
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
    const noteA: QuranNote = {
      id: 'qnote-a',
      surah: 103,
      surahNameTh: 'อัล-อัศร์',
      ayahs: [1, 2, 3],
      content: 'ข้อคิดเรื่องเวลาและการตักเตือนซึ่งกันและกัน',
      createdAt: 1000,
      updatedAt: 1000,
    };
    saveQuranNotes([noteA]);
    assert.equal(loadQuranNotes().length, 1);
    assert.equal(loadQuranNotes()[0].content, noteA.content);

    const backupRaw = exportUserData();
    const parsedBackup = JSON.parse(backupRaw);
    assert.equal(parsedBackup.quranNotes.length, 1);

    // Clear and restore via importUserData
    saveQuranNotes([]);
    assert.equal(loadQuranNotes().length, 0);
    const restored = importUserData(backupRaw);
    assert.equal(restored.quranNotes?.length, 1);
    assert.deepEqual(loadQuranNotes()[0].ayahs, [1, 2, 3]);

    // Sync outbox + mergeRemoteRecords LWW & tombstone
    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      quranNotes: [noteA],
      readingLog: createEmptyReadingLog(),
      lastRead: { surah: 1, ayah: 1, timestamp: 1 },
      mushafPage: { page: 1, updatedAt: 1 },
      tombstones: {},
    };
    const outbox = buildInitialOutboxFromLocalState(local, 'dev-a');
    assert.ok(outbox.some((r) => r.key === 'quranNote:qnote-a' && r.type === 'quranNote'));

    const remoteAdd = makeQuranNoteRecord(
      'qnote-b',
      {
        id: 'qnote-b',
        surah: 1,
        surahNameTh: 'อัล-ฟาติฮะฮ์',
        ayahs: [6, 7],
        content: 'ขอดุอาให้ทรงชี้นำสู่ทางอันเที่ยงตรง',
        createdAt: 2000,
        updatedAt: 2000,
      },
      'dev-b',
      2000
    );
    const remoteDelete = makeQuranNoteRecord('qnote-a', null, 'dev-b', 3000);

    const merged = mergeRemoteRecords(local, [remoteAdd, remoteDelete]);
    assert.equal(merged.changed, true);
    assert.equal(merged.next.quranNotes?.length, 1);
    assert.equal(merged.next.quranNotes?.[0].id, 'qnote-b');
    assert.equal(merged.next.tombstones['quranNote:qnote-a'], 3000);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: prevStorage,
        configurable: true,
        writable: true,
      });
    }
  }
});

test('ReaderView and MushafView expose QuranNoteModal independently of bookmarking', () => {
  const readerSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/reader/ReaderView.tsx'),
    'utf-8'
  );
  const mushafSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/MushafView.tsx'),
    'utf-8'
  );

  assert.match(readerSrc, /<QuranNoteModal/);
  assert.match(readerSrc, /จดโน้ตส่วนตัว \/ Reflection \(ไม่ต้องบุ๊กมาร์กก็จดได้\)/);
  assert.match(mushafSrc, /<QuranNoteModal/);
  assert.match(mushafSrc, /จดโน้ตส่วนตัว \/ Reflection \(ไม่ต้องบุ๊กมาร์กก็จดได้\)/);
});
