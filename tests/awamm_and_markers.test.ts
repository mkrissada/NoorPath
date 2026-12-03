import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  AWAMM_SEED_VERSION,
  HADITH_IMAN_SERIES_ID,
  HADITH_IMAN_SERIES_SEED,
  applyBuiltInAwammSeed,
  splitMinutesAcrossDates,
} from '../src/lib/awammSeed.ts';
import {
  computeAwammStats,
  computeBookProgressPercent,
  computeCourseProgressPercent,
  formatDurationTh,
  formatEpisodeRanges,
  getEffectiveAwammMinutes,
  getNextUnstudiedEpisode,
  parseEpisodeSelection,
} from '../src/lib/awammStats.ts';
import {
  createEmptyReadingLog,
  exportUserData,
  importUserData,
  normalizeAwammEntries,
  normalizeAwammEpisodes,
} from '../src/lib/storage.ts';
import {
  buildInitialOutboxFromLocalState,
  makeAwammRecord,
  mergeRemoteRecords,
  type LocalSyncState,
} from '../src/lib/sync.ts';
import type { AwammEntry } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('computeAwammStats computes totals, monthly growth delta, streaks, and categories', () => {
  const entries: AwammEntry[] = [
    {
      id: 'a1',
      date: '2026-12-01',
      category: 'live_lecture',
      title: 'คุฏบะฮ์วันศุกร์',
      durationMinutes: 45,
      keyTakeaways: 'ความยำเกรงอัลลอฮ์',
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: 'a2',
      date: '2026-11-30',
      category: 'book_reading',
      title: 'ริยาฎุศศอลิฮีน',
      durationMinutes: 60,
      keyTakeaways: 'บทว่าด้วยความบริสุทธิ์ใจ',
      createdAt: 900,
      updatedAt: 900,
    },
    {
      id: 'a3',
      date: '2026-12-01',
      category: 'mosque_event',
      title: 'ฮะละเกาะฮ์มัสยิด',
      durationMinutes: 90,
      keyTakeaways: 'ทบทวนตัจญ์วีด',
      createdAt: 1100,
      updatedAt: 1100,
    },
  ];

  const stats = computeAwammStats(entries, '2026-12-01');
  assert.equal(stats.totalEntries, 3);
  assert.equal(stats.totalMinutes, 195);
  assert.equal(formatDurationTh(stats.totalMinutes), '3 ชม. 15 นาที');
  assert.equal(stats.thisMonthCount, 2);
  assert.equal(stats.lastMonthCount, 1);
  assert.equal(stats.monthDelta, 1);
  assert.equal(stats.thisWeekCount, 3); // 2026-11-30 is Monday, 2026-12-01 is Tuesday
  assert.equal(stats.activeDaysCount, 2);
  assert.equal(stats.currentStreak, 2);
  assert.equal(stats.longestStreak, 2);
  assert.equal(stats.monthlySeries.length, 6);
  assert.equal(stats.monthlySeries[5].monthKey, '2026-12');
  assert.equal(stats.monthlySeries[5].count, 2);
});

test('Awamm+ entries normalize, export/import in backup, and sync via LWW + tombstones', () => {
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
    const sample = normalizeAwammEntries([
      {
        id: 'aw-1',
        date: '2026-12-01',
        category: 'live_lecture',
        title: 'บรรยายพิเศษ',
        source: 'มัสยิดกลาง',
        durationMinutes: 50,
        keyTakeaways: 'ข้อคิดดีๆ',
        tags: ['อะกีดะฮ์', 'อะกีดะฮ์'],
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    assert.equal(sample.length, 1);
    assert.deepEqual(sample[0].tags, ['อะกีดะฮ์']);

    const backupJson = JSON.stringify({
      version: 2,
      exportedAt: 2000,
      lastRead: { surah: 1, ayah: 1, timestamp: 1000 },
      bookmarks: [],
      hifzProgress: {},
      awammLogs: sample,
    });
    const restored = importUserData(backupJson);
    assert.equal(restored.awammLogs?.length, 1);
    const reExported = JSON.parse(exportUserData()) as { awammLogs?: AwammEntry[] };
    assert.equal(reExported.awammLogs?.[0]?.id, 'aw-1');

    // Sync LWW & tombstone test
    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: sample,
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };
    const outbox = buildInitialOutboxFromLocalState(local, 'ipad');
    assert.ok(outbox.some((r) => r.key === 'awamm:aw-1' && r.type === 'awamm'));

    const remoteAdded: AwammEntry = {
      id: 'aw-2',
      date: '2026-12-01',
      category: 'book_reading',
      title: 'หนังสือเล่มใหม่',
      keyTakeaways: 'สรุปบทที่ 1',
      createdAt: 3000,
      updatedAt: 3000,
    };
    const { next, changed } = mergeRemoteRecords(local, [
      makeAwammRecord('aw-1', null, 'iphone', 2500),
      makeAwammRecord('aw-2', remoteAdded, 'iphone', 3000),
    ]);
    assert.equal(changed, true);
    assert.equal(next.awammEntries?.length, 1);
    assert.equal(next.awammEntries?.[0]?.id, 'aw-2');
    assert.equal(next.tombstones['awamm:aw-1'], 2500);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('Ayah markers use high-contrast --ayah-marker (black in parchment/light, white in night)', () => {
  const css = fs.readFileSync(path.join(ROOT_DIR, 'src', 'index.css'), 'utf8');
  assert.ok(css.includes('--ayah-marker: #111111;'));
  assert.ok(css.includes('--ayah-marker: #0f172a;'));
  assert.ok(css.includes('--ayah-marker: #ffffff;'));

  const reader = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'reader', 'ReaderView.tsx'),
    'utf8'
  );
  const mushaf = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'mushaf', 'MushafView.tsx'),
    'utf8'
  );
  assert.ok(reader.includes('var(--ayah-marker)'));
  assert.ok(mushaf.includes('var(--ayah-marker)'));
});

test('Book reading tracks pagesRead/totalPages, computes progress, and syncs via backup and LWW', () => {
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
    const books = normalizeAwammEntries([
      {
        id: 'book-1',
        date: '2026-12-03',
        category: 'book_reading',
        title: 'ริยาฎุศศอลิฮีน',
        pagesRead: 10.4,
        totalPages: 100.2,
        keyTakeaways: '',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    assert.equal(books.length, 1);
    assert.equal(books[0].pagesRead, 10);
    assert.equal(books[0].totalPages, 100);
    assert.equal(books[0].durationMinutes, undefined);
    assert.equal(computeBookProgressPercent(books[0].pagesRead, books[0].totalPages), 10);

    const stats = computeAwammStats(books, '2026-12-03');
    assert.equal(stats.totalPagesRead, 10);
    assert.equal(stats.totalMinutes, 0);

    const backupJson = JSON.stringify({
      version: 2,
      exportedAt: 2000,
      lastRead: { surah: 1, ayah: 1, timestamp: 1000 },
      bookmarks: [],
      hifzProgress: {},
      awammLogs: books,
    });
    const restored = importUserData(backupJson);
    assert.equal(restored.awammLogs?.[0]?.pagesRead, 10);
    assert.equal(restored.awammLogs?.[0]?.totalPages, 100);
    const reExported = JSON.parse(exportUserData()) as { awammLogs?: AwammEntry[] };
    assert.equal(reExported.awammLogs?.[0]?.pagesRead, 10);
    assert.equal(reExported.awammLogs?.[0]?.totalPages, 100);

    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: books,
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };
    const updatedBook: AwammEntry = {
      ...books[0],
      pagesRead: 45,
      updatedAt: 3000,
    };
    const merged = mergeRemoteRecords(local, [makeAwammRecord('book-1', updatedBook, 'ipad', 3000)]);
    assert.equal(merged.changed, true);
    assert.equal(merged.next.awammEntries?.[0]?.pagesRead, 45);
    assert.equal(merged.next.awammEntries?.[0]?.totalPages, 100);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('Online course 74-episode tracking normalizes episodes, formats ranges, sums variable durations, and syncs', () => {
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
    assert.deepEqual(parseEpisodeSelection('1-5, 8, 10–12, 5, 0'), [1, 2, 3, 4, 5, 8, 10, 11, 12]);
    assert.equal(formatEpisodeRanges([12, 1, 3, 2, 8, 10, 11, 4, 5]), '1–5, 8, 10–12');

    // Deduplicate & sort episodes (last wins for duplicate episodeNumber)
    const normalizedEps = normalizeAwammEpisodes([
      { episodeNumber: 3, title: 'ตอน 3', durationMinutes: 65, studiedDate: '2026-12-02' },
      { episodeNumber: 1, title: 'ตอน 1 เก่า', durationMinutes: 30 },
      { episodeNumber: 1, title: 'ตอน 1 ใหม่', durationMinutes: 42, studiedDate: '2026-12-01' },
      { episodeNumber: 2, title: 'ตอน 2', durationMinutes: 55, studiedDate: '2026-12-01' },
    ]);
    assert.equal(normalizedEps.length, 3);
    assert.deepEqual(
      normalizedEps.map((e) => e.episodeNumber),
      [1, 2, 3]
    );
    assert.equal(normalizedEps[0].title, 'ตอน 1 ใหม่');
    assert.equal(normalizedEps[0].durationMinutes, 42);
    assert.equal(getNextUnstudiedEpisode(normalizedEps, 74), 4);
    assert.equal(computeCourseProgressPercent(3, 74), 4);

    const courses = normalizeAwammEntries([
      {
        id: 'course-iman-74',
        date: '2026-12-02',
        category: 'online_study',
        title: 'ซีรีส์ หะดีษนบีว่าด้วยหลักศรัทธา',
        source: 'อ.อามีน ลอนา',
        totalEpisodes: 74,
        studiedEpisodes: normalizedEps,
        keyTakeaways: 'เข้าใจรุกุ่นอีมานทีละตอน',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    assert.equal(courses.length, 1);
    assert.equal(courses[0].totalEpisodes, 74);
    assert.equal(courses[0].studiedEpisodes?.length, 3);
    // Variable durations sum: 42 + 55 + 65 = 162
    assert.equal(getEffectiveAwammMinutes(courses[0]), 162);

    const stats = computeAwammStats(courses, '2026-12-02');
    assert.equal(stats.totalMinutes, 162);
    assert.equal(stats.totalEpisodesStudied, 3);

    const backupJson = JSON.stringify({
      version: 2,
      exportedAt: 2000,
      lastRead: { surah: 1, ayah: 1, timestamp: 1000 },
      bookmarks: [],
      hifzProgress: {},
      awammLogs: courses,
    });
    const restored = importUserData(backupJson);
    assert.equal(restored.awammLogs?.[0]?.totalEpisodes, 74);
    assert.equal(restored.awammLogs?.[0]?.studiedEpisodes?.length, 3);

    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: courses,
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };
    const remoteUpdated: AwammEntry = {
      ...courses[0],
      studiedEpisodes: [
        ...normalizedEps,
        { episodeNumber: 4, title: 'ตอน 4', durationMinutes: 48, studiedDate: '2026-12-03' },
      ],
      updatedAt: 5000,
    };
    const merged = mergeRemoteRecords(local, [
      makeAwammRecord('course-iman-74', remoteUpdated, 'android', 5000),
    ]);
    assert.equal(merged.changed, true);
    assert.equal(merged.next.awammEntries?.[0]?.studiedEpisodes?.length, 4);
    assert.equal(getEffectiveAwammMinutes(merged.next.awammEntries![0]), 210);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('HADITH_IMAN_SERIES_SEED imports 8 multi-day episodes (74 total), sums 1369m, and is idempotent', () => {
  assert.equal(AWAMM_SEED_VERSION, 'hadith-iman-74-v1');
  assert.equal(HADITH_IMAN_SERIES_SEED.id, HADITH_IMAN_SERIES_ID);
  assert.equal(HADITH_IMAN_SERIES_SEED.totalEpisodes, 74);
  assert.equal(HADITH_IMAN_SERIES_SEED.source, 'อ.อามีน ลอนา');

  const eps = HADITH_IMAN_SERIES_SEED.studiedEpisodes ?? [];
  assert.deepEqual(
    eps.map((e) => e.episodeNumber),
    [1, 2, 3, 4, 5, 64, 67, 68]
  );
  assert.equal(getEffectiveAwammMinutes(HADITH_IMAN_SERIES_SEED), 1369);
  assert.equal(HADITH_IMAN_SERIES_SEED.durationMinutes, 1369);

  // Verify exact averaged session distributions
  assert.deepEqual(eps.find((e) => e.episodeNumber === 3)?.sessions, [
    { date: '2026-11-23', durationMinutes: 45 },
    { date: '2026-11-24', durationMinutes: 44 },
  ]);
  assert.deepEqual(eps.find((e) => e.episodeNumber === 5)?.sessions, [
    { date: '2026-11-30', durationMinutes: 100 },
    { date: '2026-12-01', durationMinutes: 100 },
  ]);
  assert.deepEqual(eps.find((e) => e.episodeNumber === 64)?.sessions, [
    { date: '2026-11-01', durationMinutes: 103 },
    { date: '2026-11-04', durationMinutes: 102 },
  ]);

  // Helper splits remainders cleanly
  assert.deepEqual(splitMinutesAcrossDates(10, ['2026-11-03', '2026-11-01', '2026-11-02']), [
    { date: '2026-11-01', durationMinutes: 4 },
    { date: '2026-11-02', durationMinutes: 3 },
    { date: '2026-11-03', durationMinutes: 3 },
  ]);

  // Normalize multi-day sessions: deduplicate dates, sort ascending, sum durationMinutes, update studiedDate
  const normalized = normalizeAwammEpisodes([
    {
      episodeNumber: 10,
      studiedDate: '2026-11-01',
      sessions: [
        { date: '2026-11-10', durationMinutes: 40 },
        { date: '2026-11-08', durationMinutes: 30 },
        { date: '2026-11-10', durationMinutes: 55 },
      ],
    },
  ]);
  assert.deepEqual(normalized[0].sessions, [
    { date: '2026-11-08', durationMinutes: 30 },
    { date: '2026-11-10', durationMinutes: 55 },
  ]);
  assert.equal(normalized[0].durationMinutes, 85);
  assert.equal(normalized[0].studiedDate, '2026-11-10');

  // Seed inserts cleanly on empty list and is idempotent on second run
  const first = applyBuiltInAwammSeed([], {});
  assert.equal(first.changedEntry?.id, HADITH_IMAN_SERIES_ID);
  assert.equal(first.entries.length, 1);

  const second = applyBuiltInAwammSeed(first.entries, {});
  assert.equal(second.changedEntry, null);
  assert.equal(second.entries.length, 1);

  // Respects deletion tombstone
  const tombstoned = applyBuiltInAwammSeed([], {
    [`awamm:${HADITH_IMAN_SERIES_ID}`]: 99999,
  });
  assert.equal(tombstoned.changedEntry, null);
  assert.equal(tombstoned.entries.length, 0);

  // Merges missing episodes into existing matching online_study series without overwriting user edits
  const userCustomEntry: AwammEntry = {
    id: 'user-series-1',
    date: '2026-12-02',
    category: 'online_study',
    title: 'ซีรีส์ หะดีษนบีว่าด้วยหลักศรัทธา',
    studiedEpisodes: [
      {
        episodeNumber: 1,
        title: 'โน้ตของฉันเอง',
        sessions: [{ date: '2026-11-09', durationMinutes: 99 }],
        durationMinutes: 99,
        studiedDate: '2026-11-09',
      },
    ],
    keyTakeaways: 'บันทึกเดิม',
    createdAt: 100,
    updatedAt: 100,
  };
  const mergedExisting = applyBuiltInAwammSeed([userCustomEntry], {});
  assert.ok(mergedExisting.changedEntry);
  assert.equal(mergedExisting.entries.length, 1);
  assert.equal(mergedExisting.entries[0].id, 'user-series-1');
  assert.equal(mergedExisting.entries[0].totalEpisodes, 74);
  assert.equal(mergedExisting.entries[0].studiedEpisodes?.length, 8);
  assert.equal(mergedExisting.entries[0].studiedEpisodes?.[0]?.title, 'โน้ตของฉันเอง');
  assert.equal(mergedExisting.entries[0].studiedEpisodes?.[0]?.durationMinutes, 99);
});
