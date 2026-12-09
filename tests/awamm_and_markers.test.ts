import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  AWAMM_SEED_VERSION,
  HADITH_IMAN_SERIES_ID,
  HADITH_IMAN_SERIES_SEED,
  HFC_FREEZETHETRUTH_ID,
  HFC_FREEZETHETRUTH_SEED,
  HFC_GENERAL_ID,
  HFC_GENERAL_SEED,
  HFC_ONLYONETRUTH_ID,
  HFC_ONLYONETRUTH_SEED,
  HFC_PIYASALAFI_ID,
  HFC_PIYASALAFI_SEED,
  HFC_SERIES_SEEDS,
  HFC_YASALAM_ID,
  HFC_YASALAM_SEED,
  KABAIR_SERIES_ID,
  KABAIR_SERIES_SEED,
  applyBuiltInAwammSeed,
  splitMinutesAcrossDates,
} from '../src/lib/awammSeed.ts';
import {
  applyCompleteToSessionDrafts,
  buildArticleDraftFromAwamm,
  completeEpisodeWithRemaining,
  computeAwammStats,
  computeBookProgressPercent,
  computeCourseProgressPercent,
  formatDurationTh,
  formatEpisodeRanges,
  formatMinutesToHms,
  formatSecondsToHms,
  getEffectiveAwammMinutes,
  getEffectiveEntryReviewMinutes,
  getEffectiveEpisodeMinutes,
  getEffectiveEpisodeReviewMinutes,
  getEffectiveEpisodeSeconds,
  getEffectiveEpisodeStudyMinutes,
  getNextUnstudiedEpisode,
  hasAwammNotesForArticle,
  isEpisodeEligibleForReview,
  isStandaloneEntryEligibleForReview,
  normalizeDurationHms,
  parseDurationToMinutes,
  parseDurationToSeconds,
  parseEpisodeSelection,
  resolveSessionDraftDurations,
} from '../src/lib/awammStats.ts';
import {
  createEmptyReadingLog,
  exportUserData,
  importUserData,
  normalizeAwammEntries,
  normalizeAwammEpisodes,
  normalizeAwammReviews,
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

test('Built-in series seeds import Hadith Iman (74 eps), Al-Kabair (44 eps), and 5 HFC groups (51 videos)', () => {
  assert.equal(AWAMM_SEED_VERSION, 'awamm-series-seed-v7');
  const beforeSeedTs = Date.now();
  const freshSeedResult = applyBuiltInAwammSeed([], {});
  assert.equal(freshSeedResult.changedEntries.length, 7);
  for (const seeded of freshSeedResult.changedEntries) {
    assert.ok(
      seeded.updatedAt >= beforeSeedTs,
      `Newly inserted seed ${seeded.id} should use fresh updatedAt`
    );
  }
  assert.equal(HADITH_IMAN_SERIES_SEED.id, HADITH_IMAN_SERIES_ID);
  assert.equal(HADITH_IMAN_SERIES_SEED.totalEpisodes, 74);
  assert.equal(HADITH_IMAN_SERIES_SEED.source, 'อ.อามีน ลอนา');

  const eps = HADITH_IMAN_SERIES_SEED.studiedEpisodes ?? [];
  assert.deepEqual(
    eps.map((e) => e.episodeNumber),
    [1, 2, 3, 4, 5, 64, 67, 68]
  );
  assert.equal(eps.find((e) => e.episodeNumber === 1)?.clipDurationHms, '02:21:48');
  assert.equal(eps.find((e) => e.episodeNumber === 68)?.clipDurationHms, '04:00:21');
  assert.equal(
    KABAIR_SERIES_SEED.studiedEpisodes?.find((e) => e.episodeNumber === 1)?.clipDurationHms,
    '03:17:45'
  );
  assert.equal(
    HFC_ONLYONETRUTH_SEED.studiedEpisodes?.find((e) => e.episodeNumber === 3)?.clipDurationHms,
    '01:09:36'
  );
  assert.equal(getEffectiveAwammMinutes(HADITH_IMAN_SERIES_SEED), 1369);
  assert.equal(HADITH_IMAN_SERIES_SEED.durationMinutes, 1369);

  // Verify exact averaged session distributions for Hadith Iman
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

  // Verify Al-Kabair (44 total, 11 studied, 2437 minutes total)
  assert.equal(KABAIR_SERIES_SEED.id, KABAIR_SERIES_ID);
  assert.equal(KABAIR_SERIES_SEED.title, 'บาปใหญ่: อัลกะบาอิร');
  assert.equal(KABAIR_SERIES_SEED.totalEpisodes, 44);
  const kabairEps = KABAIR_SERIES_SEED.studiedEpisodes ?? [];
  assert.deepEqual(
    kabairEps.map((e) => e.episodeNumber),
    [1, 6, 7, 8, 9, 15, 16, 29, 37, 38, 41]
  );
  assert.equal(getEffectiveAwammMinutes(KABAIR_SERIES_SEED), 2437);
  assert.equal(KABAIR_SERIES_SEED.durationMinutes, 2437);
  assert.deepEqual(kabairEps.find((e) => e.episodeNumber === 7)?.sessions, [
    { date: '2026-06-02', durationMinutes: 96 },
    { date: '2026-11-15', durationMinutes: 95 },
  ]);
  assert.deepEqual(kabairEps.find((e) => e.episodeNumber === 37)?.sessions, [
    { date: '2026-04-01', durationMinutes: 135 },
    { date: '2026-04-05', durationMinutes: 135 },
  ]);
  assert.deepEqual(kabairEps.find((e) => e.episodeNumber === 38)?.sessions, [
    { date: '2026-05-04', durationMinutes: 93 },
    { date: '2026-05-25', durationMinutes: 93 },
    { date: '2026-09-13', durationMinutes: 92 },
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

  // Verify HFC 5 groups (24 + 3 + 7 + 14 + 3 = 51 videos, 3594 minutes total)
  assert.equal(HFC_SERIES_SEEDS.length, 5);
  assert.equal(HFC_ONLYONETRUTH_SEED.studiedEpisodes?.length, 24);
  assert.equal(getEffectiveAwammMinutes(HFC_ONLYONETRUTH_SEED), 1879);
  assert.equal(HFC_YASALAM_SEED.studiedEpisodes?.length, 3);
  assert.equal(getEffectiveAwammMinutes(HFC_YASALAM_SEED), 293);
  assert.equal(HFC_FREEZETHETRUTH_SEED.studiedEpisodes?.length, 7);
  assert.equal(getEffectiveAwammMinutes(HFC_FREEZETHETRUTH_SEED), 215);
  assert.equal(HFC_PIYASALAFI_SEED.studiedEpisodes?.length, 14);
  assert.equal(getEffectiveAwammMinutes(HFC_PIYASALAFI_SEED), 1001);
  assert.equal(HFC_GENERAL_SEED.studiedEpisodes?.length, 3);
  assert.equal(getEffectiveAwammMinutes(HFC_GENERAL_SEED), 206);
  const totalHfcVideos = HFC_SERIES_SEEDS.reduce(
    (sum, s) => sum + (s.studiedEpisodes?.length ?? 0),
    0
  );
  const totalHfcMinutes = HFC_SERIES_SEEDS.reduce(
    (sum, s) => sum + getEffectiveAwammMinutes(s),
    0
  );
  assert.equal(totalHfcVideos, 51);
  assert.equal(totalHfcMinutes, 3594);

  // Verify HFC multi-day splits
  assert.deepEqual(
    HFC_YASALAM_SEED.studiedEpisodes?.find((e) => e.episodeNumber === 1)?.sessions,
    [
      { date: '2026-11-21', durationMinutes: 27 },
      { date: '2026-11-22', durationMinutes: 26 },
      { date: '2026-11-27', durationMinutes: 26 },
    ]
  );
  assert.deepEqual(
    HFC_ONLYONETRUTH_SEED.studiedEpisodes?.find((e) => e.episodeNumber === 24)?.sessions,
    [
      { date: '2026-11-27', durationMinutes: 75 },
      { date: '2026-11-30', durationMinutes: 74 },
    ]
  );

  // Seed inserts all 7 series cleanly on empty list and is idempotent on second run
  const first = applyBuiltInAwammSeed([], {});
  assert.deepEqual(
    first.changedEntries.map((e) => e.id),
    [
      HADITH_IMAN_SERIES_ID,
      KABAIR_SERIES_ID,
      HFC_ONLYONETRUTH_ID,
      HFC_YASALAM_ID,
      HFC_FREEZETHETRUTH_ID,
      HFC_PIYASALAFI_ID,
      HFC_GENERAL_ID,
    ]
  );
  assert.equal(first.entries.length, 7);

  const second = applyBuiltInAwammSeed(first.entries, {});
  assert.equal(second.changedEntries.length, 0);
  assert.equal(second.changedEntry, null);
  assert.equal(second.entries.length, 7);

  // Upgrading from v2 (Hadith Iman + Al-Kabair present) imports only the 5 HFC entries
  const upgradeFromV2 = applyBuiltInAwammSeed(
    [HADITH_IMAN_SERIES_SEED, KABAIR_SERIES_SEED],
    {}
  );
  assert.deepEqual(
    upgradeFromV2.changedEntries.map((e) => e.id),
    [
      HFC_ONLYONETRUTH_ID,
      HFC_YASALAM_ID,
      HFC_FREEZETHETRUTH_ID,
      HFC_PIYASALAFI_ID,
      HFC_GENERAL_ID,
    ]
  );
  assert.equal(upgradeFromV2.entries.length, 7);

  // Respects deletion tombstones for all built-in series
  const tombstoned = applyBuiltInAwammSeed([], {
    [`awamm:${HADITH_IMAN_SERIES_ID}`]: 99999,
    [`awamm:${KABAIR_SERIES_ID}`]: 99999,
    [`awamm:${HFC_ONLYONETRUTH_ID}`]: 99999,
    [`awamm:${HFC_YASALAM_ID}`]: 99999,
    [`awamm:${HFC_FREEZETHETRUTH_ID}`]: 99999,
    [`awamm:${HFC_PIYASALAFI_ID}`]: 99999,
    [`awamm:${HFC_GENERAL_ID}`]: 99999,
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
  assert.equal(mergedExisting.changedEntries.length, 7);
  assert.equal(mergedExisting.entries.length, 7);
  const mergedIman = mergedExisting.entries.find((e) => e.id === 'user-series-1')!;
  assert.equal(mergedIman.totalEpisodes, 74);
  assert.equal(mergedIman.studiedEpisodes?.length, 8);
  assert.equal(mergedIman.studiedEpisodes?.[0]?.title, 'โน้ตของฉันเอง');
  assert.equal(mergedIman.studiedEpisodes?.[0]?.durationMinutes, 99);
  assert.equal(mergedIman.studiedEpisodes?.[0]?.clipDurationMinutes, 142);
  assert.equal(mergedIman.studiedEpisodes?.[0]?.clipDurationHms, '02:21:48');

  // Upgrading from v3/v4 (missing clipDurationMinutes/clipDurationHms) backfills non-destructively
  const v3ImanWithoutClip: AwammEntry = {
    ...HADITH_IMAN_SERIES_SEED,
    studiedEpisodes: (HADITH_IMAN_SERIES_SEED.studiedEpisodes ?? [])
      .filter((ep) => ep.episodeNumber !== 68) // simulate user removed ep 68
      .map((ep) => {
        const copy = { ...ep };
        delete copy.clipDurationMinutes;
        delete copy.clipDurationHms;
        if (ep.episodeNumber === 1) {
          copy.sessions = [
            { date: '2026-11-09', durationMinutes: 71 },
            { date: '2026-11-17', durationMinutes: 71 },
            { date: '2026-12-03', durationMinutes: 45 },
          ];
          copy.durationMinutes = 187;
          copy.note = 'ทบทวนซ้ำรอบที่ 2';
        }
        return copy;
      }),
  };
  const backfilled = applyBuiltInAwammSeed(
    [
      v3ImanWithoutClip,
      KABAIR_SERIES_SEED,
      HFC_ONLYONETRUTH_SEED,
      HFC_YASALAM_SEED,
      HFC_FREEZETHETRUTH_SEED,
      HFC_PIYASALAFI_SEED,
      HFC_GENERAL_SEED,
    ],
    {}
  );
  assert.deepEqual(
    backfilled.changedEntries.map((e) => e.id),
    [HADITH_IMAN_SERIES_ID]
  );
  const updatedV4 = backfilled.entries.find((e) => e.id === HADITH_IMAN_SERIES_ID)!;
  const ep1 = updatedV4.studiedEpisodes?.find((e) => e.episodeNumber === 1)!;
  assert.ok(updatedV4.updatedAt > v3ImanWithoutClip.updatedAt);
  assert.equal(ep1.clipDurationMinutes, 142);
  assert.equal(ep1.clipDurationHms, '02:21:48');
  assert.equal(ep1.durationMinutes, 187);
  assert.equal(ep1.note, 'ทบทวนซ้ำรอบที่ 2');
  assert.equal(ep1.sessions?.length, 3);
  // Does not resurrect user-deleted episode 68 on exact seed ID
  assert.equal(
    updatedV4.studiedEpisodes?.some((e) => e.episodeNumber === 68),
    false
  );

  // Post-sync backfill: merging older remote HADITH_IMAN_SERIES_ID then running applyBuiltInAwammSeed
  // restores clipDurationHms/clipDurationMinutes while preserving remote edits and deletions
  const remoteMerged = mergeRemoteRecords(
    {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: [],
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    },
    [
      makeAwammRecord(
        HADITH_IMAN_SERIES_ID,
        {
          ...v3ImanWithoutClip,
          updatedAt: Date.now() + 5000,
        },
        'android',
        Date.now() + 5000
      ),
    ]
  );
  const postSyncSeeded = applyBuiltInAwammSeed(
    remoteMerged.next.awammEntries ?? [],
    remoteMerged.next.tombstones
  );
  const healedIman = postSyncSeeded.entries.find((e) => e.id === HADITH_IMAN_SERIES_ID)!;
  const healedEp1 = healedIman.studiedEpisodes?.find((e) => e.episodeNumber === 1)!;
  assert.equal(healedEp1.clipDurationHms, '02:21:48');
  assert.equal(healedEp1.clipDurationMinutes, 142);
  assert.equal(healedEp1.note, 'ทบทวนซ้ำรอบที่ 2');
  assert.equal(
    healedIman.studiedEpisodes?.some((e) => e.episodeNumber === 68),
    false
  );
  assert.ok(healedIman.updatedAt > (remoteMerged.next.awammEntries?.[0]?.updatedAt ?? 0));

  // Zero-episode self-healing: when older cached bundle stripped all episodes (studiedEpisodes: [])
  // on exact built-in series IDs, applyBuiltInAwammSeed restores all 8 / 11 episodes
  const strippedIman: AwammEntry = {
    ...HADITH_IMAN_SERIES_SEED,
    studiedEpisodes: [],
    updatedAt: 5000,
  };
  const strippedKabair: AwammEntry = {
    ...KABAIR_SERIES_SEED,
    studiedEpisodes: [],
    updatedAt: 5000,
  };
  const selfHealed = applyBuiltInAwammSeed(
    [
      strippedIman,
      strippedKabair,
      HFC_ONLYONETRUTH_SEED,
      HFC_YASALAM_SEED,
      HFC_FREEZETHETRUTH_SEED,
      HFC_PIYASALAFI_SEED,
      HFC_GENERAL_SEED,
    ],
    {}
  );
  const restoredIman = selfHealed.entries.find((e) => e.id === HADITH_IMAN_SERIES_ID)!;
  const restoredKabair = selfHealed.entries.find((e) => e.id === KABAIR_SERIES_ID)!;
  assert.equal(restoredIman.studiedEpisodes?.length, 8);
  assert.equal(restoredIman.studiedEpisodes?.[0]?.clipDurationHms, '02:21:48');
  assert.ok(restoredIman.updatedAt > strippedIman.updatedAt);
  assert.equal(restoredKabair.studiedEpisodes?.length, 11);
  assert.equal(restoredKabair.studiedEpisodes?.[0]?.clipDurationHms, '03:17:45');
  assert.ok(restoredKabair.updatedAt > strippedKabair.updatedAt);

  // Targeted one-shot tombstone recovery via restoreIds beats prior deletion tombstones
  // while still respecting tombstones on unrelated series
  const futureTombstone = Date.now() + 60_000;
  const targetedRecovery = applyBuiltInAwammSeed(
    [HFC_PIYASALAFI_SEED],
    {
      [`awamm:${HADITH_IMAN_SERIES_ID}`]: futureTombstone,
      [`awamm:${KABAIR_SERIES_ID}`]: futureTombstone,
      [`awamm:${HFC_ONLYONETRUTH_ID}`]: futureTombstone,
    },
    { restoreIds: [HADITH_IMAN_SERIES_ID, KABAIR_SERIES_ID] }
  );
  assert.ok(targetedRecovery.entries.some((e) => e.id === HADITH_IMAN_SERIES_ID));
  assert.ok(targetedRecovery.entries.some((e) => e.id === KABAIR_SERIES_ID));
  assert.equal(
    targetedRecovery.entries.some((e) => e.id === HFC_ONLYONETRUTH_ID),
    false
  );
  assert.deepEqual(targetedRecovery.clearedTombstoneKeys.sort(), [
    `awamm:${HADITH_IMAN_SERIES_ID}`,
    `awamm:${KABAIR_SERIES_ID}`,
  ]);
  const recoveredIman = targetedRecovery.entries.find((e) => e.id === HADITH_IMAN_SERIES_ID)!;
  assert.ok(recoveredIman.updatedAt > futureTombstone);
});

test('clipDurationMinutes stays independent from rewatched sessions through normalization, backup, and LWW sync', () => {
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
    const normalizedEps = normalizeAwammEpisodes([
      {
        episodeNumber: 1,
        title: 'ความสำคัญของหะดีษญิบรีล',
        clipDurationMinutes: 141.6,
        sessions: [
          { date: '2026-11-09', durationMinutes: 71 },
          { date: '2026-11-17', durationMinutes: 71 },
          { date: '2026-12-03', durationMinutes: 45 },
        ],
      },
    ]);
    assert.equal(normalizedEps[0].clipDurationMinutes, 142);
    assert.equal(normalizedEps[0].durationMinutes, 187);

    const entries = normalizeAwammEntries([
      {
        id: 'standalone-clip-1',
        date: '2026-12-03',
        category: 'online_study',
        title: 'คลิปบรรยายเดี่ยว',
        clipDurationMinutes: 95.2,
        durationMinutes: 130,
        keyTakeaways: 'ทบทวนซ้ำช่วงท้าย',
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'series-clip-1',
        date: '2026-12-03',
        category: 'online_study',
        title: 'หลักสูตรทดสอบ',
        totalEpisodes: 10,
        studiedEpisodes: normalizedEps,
        durationMinutes: 187,
        keyTakeaways: '',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    assert.equal(entries[0].clipDurationMinutes, 95);
    assert.equal(entries[1].studiedEpisodes?.[0]?.clipDurationMinutes, 142);
    assert.equal(entries[1].studiedEpisodes?.[0]?.durationMinutes, 187);

    const backupJson = JSON.stringify({
      version: 2,
      exportedAt: 2000,
      lastRead: { surah: 1, ayah: 1, timestamp: 1000 },
      bookmarks: [],
      hifzProgress: {},
      awammLogs: entries,
    });
    const restored = importUserData(backupJson);
    assert.equal(
      restored.awammLogs?.find((e) => e.id === 'standalone-clip-1')?.clipDurationMinutes,
      95
    );
    assert.equal(
      restored.awammLogs?.find((e) => e.id === 'series-clip-1')?.studiedEpisodes?.[0]
        ?.clipDurationMinutes,
      142
    );

    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: [],
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };
    const merged = mergeRemoteRecords(local, [
      makeAwammRecord('standalone-clip-1', entries[0], 'ipad', 3000),
      makeAwammRecord('series-clip-1', entries[1], 'ipad', 3000),
    ]);
    assert.equal(merged.changed, true);
    assert.equal(
      merged.next.awammEntries?.find((e) => e.id === 'standalone-clip-1')?.clipDurationMinutes,
      95
    );
    const syncedEp = merged.next.awammEntries?.find((e) => e.id === 'series-clip-1')
      ?.studiedEpisodes?.[0];
    assert.equal(syncedEp?.clipDurationMinutes, 142);
    assert.equal(syncedEp?.durationMinutes, 187);

    // hh:mm:ss string inputs survive normalization, derive rounded minutes, and round-trip backup & sync
    const hmsEps = normalizeAwammEpisodes([
      {
        episodeNumber: 2,
        clipDurationHms: '2:22:26',
        sessions: [{ date: '2026-11-19', durationMinutes: 71 }],
      },
    ]);
    assert.equal(hmsEps[0].clipDurationHms, '02:22:26');
    assert.equal(hmsEps[0].clipDurationMinutes, 142);

    const hmsEntries = normalizeAwammEntries([
      {
        id: 'standalone-hms-1',
        date: '2026-12-03',
        category: 'online_study',
        title: 'คลิปทดสอบ hh:mm:ss',
        clipDurationHms: '1:29:11',
        keyTakeaways: '',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    assert.equal(hmsEntries[0].clipDurationHms, '01:29:11');
    assert.equal(hmsEntries[0].clipDurationMinutes, 89);

    const hmsBackup = JSON.stringify({
      version: 2,
      exportedAt: 2000,
      lastRead: { surah: 1, ayah: 1, timestamp: 1000 },
      bookmarks: [],
      hifzProgress: {},
      awammLogs: hmsEntries,
    });
    const restoredHms = importUserData(hmsBackup);
    assert.equal(restoredHms.awammLogs?.[0]?.clipDurationHms, '01:29:11');
    assert.equal(restoredHms.awammLogs?.[0]?.clipDurationMinutes, 89);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('hh:mm:ss duration helpers normalize, parse to rounded minutes, and format back cleanly', () => {
  assert.equal(normalizeDurationHms('2:21:48'), '02:21:48');
  assert.equal(normalizeDurationHms('01:09:05'), '01:09:05');
  assert.equal(normalizeDurationHms('40:23'), '00:40:23');
  assert.equal(normalizeDurationHms('142'), '02:22:00');
  assert.equal(normalizeDurationHms(89), '01:29:00');
  assert.equal(normalizeDurationHms('00:00:00'), undefined);
  assert.equal(normalizeDurationHms('01:75:00'), undefined);
  assert.equal(normalizeDurationHms('abc'), undefined);

  assert.equal(parseDurationToMinutes('02:21:48'), 142);
  assert.equal(parseDurationToMinutes('02:22:26'), 142);
  assert.equal(parseDurationToMinutes('00:00:20'), 1);
  assert.equal(parseDurationToMinutes('33:10'), 33);
  assert.equal(parseDurationToMinutes('142'), 142);
  assert.equal(parseDurationToMinutes('bad'), undefined);

  assert.equal(formatMinutesToHms(142), '02:22:00');
  assert.equal(formatMinutesToHms(45), '00:45:00');
  assert.equal(formatMinutesToHms(0), '');
  assert.equal(formatMinutesToHms(undefined), '');
});

test('AwammView and AwammDonationsSection use hh:mm:ss duration inputs and ModalDialog for add/edit forms', () => {
  const awammViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/awamm/AwammView.tsx'),
    'utf8'
  );
  const donationsSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/awamm/AwammDonationsSection.tsx'),
    'utf8'
  );
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/shared/ModalDialog.tsx'),
    'utf8'
  );

  assert.ok(modalSrc.includes('aria-modal="true"'));
  assert.ok(modalSrc.includes("e.key === 'Escape'"));

  assert.ok(awammViewSrc.includes("import { ModalDialog } from '../shared/ModalDialog'"));
  assert.ok(awammViewSrc.includes('open={formOpen}'));
  assert.ok(awammViewSrc.includes('const parsedDurationMins = parseDurationToMinutes(durationInput)'));
  assert.ok(awammViewSrc.includes('placeholder="hh:mm:ss เช่น 00:45:00"'));
  assert.ok(awammViewSrc.includes('placeholder="hh:mm:ss เช่น 01:10:00"'));
  assert.ok(awammViewSrc.includes('formatMinutesToHms(s.durationMinutes)'));

  assert.ok(donationsSrc.includes("import { ModalDialog } from '../shared/ModalDialog'"));
  assert.ok(donationsSrc.includes('open={donationFormOpen}'));
  assert.ok(donationsSrc.includes('open={goalFormOpen}'));
});

test('AwammView notes support inserting Quran ayahs, hadiths, and special Islamic symbols', () => {
  const awammViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/awamm/AwammView.tsx'),
    'utf8'
  );
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/shared/ModalDialog.tsx'),
    'utf8'
  );
  const insertRefSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/articles/InsertReferenceModal.tsx'),
    'utf8'
  );

  assert.ok(modalSrc.includes('zIndexClass'));
  assert.ok(insertRefSrc.includes('zIndexClass="z-[60]"'));

  assert.ok(awammViewSrc.includes("import { ArticleContentRenderer } from '../articles/ArticleContentRenderer'"));
  assert.ok(awammViewSrc.includes("import { InsertReferenceModal } from '../articles/InsertReferenceModal'"));
  assert.ok(awammViewSrc.includes("import { SpecialSymbolsBar } from '../articles/SpecialSymbolsBar'"));
  assert.ok(awammViewSrc.includes("setRefInsertTarget('keyTakeaways')"));
  assert.ok(awammViewSrc.includes("setRefInsertTarget('epNote')"));
  assert.ok(awammViewSrc.includes("setRefInsertTarget('quickEpNote')"));
  assert.ok(awammViewSrc.includes('insertSnippetIntoTarget'));
  assert.ok(awammViewSrc.includes('content={entry.keyTakeaways}'));
  assert.ok(awammViewSrc.includes('content={ep.note}'));
});

test('online study supports exact seconds, reached-time delta calculation, and completed-clip fill', () => {
  // 1. Exact seconds round-trip
  assert.equal(parseDurationToSeconds('2:23:45'), 8625);
  assert.equal(parseDurationToSeconds('0:23:45'), 1425);
  assert.equal(parseDurationToSeconds('1:23:45'), 5025);
  assert.equal(formatSecondsToHms(8625), '02:23:45');
  assert.equal(formatSecondsToHms(3600), '01:00:00');
  assert.equal(parseDurationToSeconds('00:00:00'), undefined);
  assert.equal(parseDurationToSeconds('invalid'), undefined);

  // 2. normalizeAwammEpisodes preserves exact session durationHms and backward compat
  const eps = normalizeAwammEpisodes([
    {
      episodeNumber: 1,
      clipDurationHms: '02:23:45',
      clipDurationMinutes: 144,
      sessions: [
        { date: '2026-12-07', durationMinutes: 24, durationHms: '00:23:45' },
        { date: '2026-12-08', durationMinutes: 60 },
      ],
    },
  ]);
  assert.equal(eps.length, 1);
  assert.equal(eps[0].sessions?.[0]?.durationHms, '00:23:45');
  assert.equal(eps[0].sessions?.[1]?.durationHms, undefined);
  assert.equal(getEffectiveEpisodeSeconds(eps[0]), 1425 + 3600);

  // 3. Exact user scenario: clip 02:23:45, Day 1 = 00:23:45, Day 2 reached = 01:23:45 -> 60m, then complete -> +60m
  const resolved = resolveSessionDraftDurations([
    { date: '2026-12-07', minutes: '0:23:45', mode: 'duration' },
    { date: '2026-12-08', minutes: '1:23:45', mode: 'reached' },
  ]);
  assert.equal(resolved.rows[0].deltaSecs, 1425);
  assert.equal(resolved.rows[0].deltaMinutes, 24);
  assert.equal(resolved.rows[1].priorSecs, 1425);
  assert.equal(resolved.rows[1].deltaSecs, 3600);
  assert.equal(resolved.rows[1].deltaMinutes, 60);
  assert.equal(resolved.rows[1].deltaHms, '01:00:00');
  assert.equal(resolved.rows[1].error, undefined);
  assert.equal(resolved.totalSecs, 5025);

  const completedDrafts = applyCompleteToSessionDrafts(
    [
      { date: '2026-12-07', minutes: '0:23:45', mode: 'duration' },
      { date: '2026-12-08', minutes: '1:23:45', mode: 'reached' },
    ],
    8625,
    '2026-12-09'
  );
  assert.equal(completedDrafts.length, 3);
  assert.deepEqual(completedDrafts[2], {
    date: '2026-12-09',
    minutes: '01:00:00',
    mode: 'duration',
  });
  const afterCompleteResolved = resolveSessionDraftDurations(completedDrafts);
  assert.equal(afterCompleteResolved.totalSecs, 8625);
  assert.equal(afterCompleteResolved.totalMinutes, 144);

  // 4. applyCompleteToSessionDrafts on empty row and same-day partial row
  const emptyCompleted = applyCompleteToSessionDrafts(
    [{ date: '2026-12-08', minutes: '', mode: 'duration' }],
    8625,
    '2026-12-08'
  );
  assert.deepEqual(emptyCompleted, [
    { date: '2026-12-08', minutes: '02:23:45', mode: 'duration' },
  ]);

  const sameDayCompleted = applyCompleteToSessionDrafts(
    [{ date: '2026-12-08', minutes: '00:23:45', mode: 'duration' }],
    8625,
    '2026-12-08'
  );
  assert.deepEqual(sameDayCompleted, [
    { date: '2026-12-08', minutes: '02:23:45', mode: 'duration' },
  ]);

  // 5. Invalid reached timestamp <= prior cumulative produces warning and 0 delta
  const invalidResolved = resolveSessionDraftDurations([
    { date: '2026-12-07', minutes: '00:23:45', mode: 'duration' },
    { date: '2026-12-08', minutes: '00:20:00', mode: 'reached' },
  ]);
  assert.equal(invalidResolved.rows[1].deltaSecs, 0);
  assert.ok(invalidResolved.rows[1].error?.includes('00:23:45'));

  // 6. completeEpisodeWithRemaining preserves earlier session and logs remainder on today (or merges into today)
  const partialEp = eps[0]; // clip 02:23:45 (8625s), studied 00:23:45 + 01:00:00 = 5025s
  const completedEpNewDay = completeEpisodeWithRemaining(partialEp, '2026-12-09');
  assert.equal(completedEpNewDay.sessions?.length, 3);
  assert.equal(completedEpNewDay.sessions?.[2]?.date, '2026-12-09');
  assert.equal(completedEpNewDay.sessions?.[2]?.durationHms, '01:00:00');
  assert.equal(completedEpNewDay.sessions?.[2]?.durationMinutes, 60);
  assert.equal(getEffectiveEpisodeSeconds(completedEpNewDay), 8625);

  const completedEpSameDay = completeEpisodeWithRemaining(partialEp, '2026-12-08');
  assert.equal(completedEpSameDay.sessions?.length, 2);
  assert.equal(completedEpSameDay.sessions?.[1]?.date, '2026-12-08');
  assert.equal(completedEpSameDay.sessions?.[1]?.durationHms, '02:00:00');
  assert.equal(completedEpSameDay.sessions?.[1]?.durationMinutes, 120);

  // 7. AwammView includes both controls and helper wiring
  const awammViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/awamm/AwammView.tsx'),
    'utf8'
  );
  assert.ok(awammViewSrc.includes('เรียนจบแล้ว'));
  assert.ok(awammViewSrc.includes('เรียนถึงเวลา'));
  assert.ok(awammViewSrc.includes('resolveSessionDraftDurations'));
  assert.ok(awammViewSrc.includes('applyCompleteToSessionDrafts'));
  assert.ok(awammViewSrc.includes('completeEpisodeWithRemaining'));
});

test('online study post-completion reviews, stats crediting, and promote-to-article draft generation work cleanly', () => {
  // 1. normalizeAwammReviews preserves note-only, duration-only, and full reviews sorted chronologically
  const rawReviews = normalizeAwammReviews([
    {
      id: 'rev-2',
      date: '2026-12-09',
      durationMinutes: 45,
      durationHms: '0:45:00',
      note: 'เข้าใจเรื่องตักดีรมากขึ้น [[q:57:22]]',
    },
    {
      id: 'rev-1',
      date: '2026-12-05',
      durationMinutes: 0,
      note: 'ทบทวนสรุปประเด็นหลักรอบแรก',
    },
    {
      id: 'rev-bad',
      date: 'invalid-date',
      durationMinutes: 30,
    },
  ]);
  assert.equal(rawReviews.length, 2);
  assert.equal(rawReviews[0].id, 'rev-1');
  assert.equal(rawReviews[0].durationMinutes, 0);
  assert.equal(rawReviews[1].id, 'rev-2');
  assert.equal(rawReviews[1].durationHms, '00:45:00');
  assert.equal(rawReviews[1].durationMinutes, 45);

  // 2. normalizeAwammEntries & normalizeAwammEpisodes preserve reviews and compute effective minutes without double-counting
  const entries = normalizeAwammEntries([
    {
      id: 'course-review-1',
      date: '2026-12-09',
      category: 'online_study',
      title: 'ซีรีส์ หะดีษนบีว่าด้วยหลักศรัทธา',
      source: 'อ.อามีน ลอนา',
      tags: ['อะกีดะฮ์', 'ศรัทธา'],
      keyTakeaways: 'ภาพรวมหลักศรัทธาทั้ง 6 ประการ',
      studiedEpisodes: [
        {
          episodeNumber: 1,
          title: 'ความหมายของอีมาน',
          clipDurationHms: '01:00:00',
          clipDurationMinutes: 60,
          sessions: [{ date: '2026-11-28', durationMinutes: 60, durationHms: '01:00:00' }],
          note: 'คำนิยามของอีมานทั้งด้วยใจ วาจา และการกระทำ [[q:2:285]]',
          reviews: rawReviews,
        },
        {
          episodeNumber: 2,
          title: 'มลาอิกะฮ์',
          clipDurationHms: '01:20:00',
          clipDurationMinutes: 80,
          sessions: [{ date: '2026-12-01', durationMinutes: 30, durationHms: '00:30:00' }],
        },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    },
    {
      id: 'standalone-review-1',
      date: '2026-12-09',
      category: 'online_study',
      title: 'บรรยายพิเศษ: ความบริสุทธิ์ใจ',
      clipDurationHms: '00:50:00',
      clipDurationMinutes: 50,
      durationMinutes: 50,
      durationHms: '00:50:00',
      keyTakeaways: 'อิคลาสเป็นเงื่อนไขการตอบรับอิบาดะฮ์',
      reviews: [
        {
          id: 'srev-1',
          date: '2026-12-08',
          durationMinutes: 25,
          durationHms: '00:25:00',
          note: 'เข้าใจระดับของริยาอ์ชัดเจนขึ้น',
        },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    },
  ]);

  const course = entries[0];
  const standalone = entries[1];
  const ep1 = course.studiedEpisodes![0];
  const ep2 = course.studiedEpisodes![1];

  // Study vs Review durations
  assert.equal(getEffectiveEpisodeStudyMinutes(ep1), 60);
  assert.equal(getEffectiveEpisodeReviewMinutes(ep1), 45);
  assert.equal(getEffectiveEpisodeMinutes(ep1), 105);
  assert.equal(getEffectiveAwammMinutes(course), 135); // ep1 (60+45) + ep2 (30)
  assert.equal(getEffectiveEntryReviewMinutes(standalone), 25);
  assert.equal(getEffectiveAwammMinutes(standalone), 75); // 50 + 25

  // Review eligibility checks
  assert.equal(isEpisodeEligibleForReview(ep1), true);
  assert.equal(isEpisodeEligibleForReview(ep2), false); // only 30/80 studied
  assert.equal(isStandaloneEntryEligibleForReview(standalone), true);
  assert.equal(
    isStandaloneEntryEligibleForReview({
      ...standalone,
      reviews: undefined,
      durationMinutes: 20,
      durationHms: '00:20:00',
    }),
    false
  );

  // Monthly stats credit November study (60m) vs December study+reviews correctly without double counting
  const stats = computeAwammStats(entries, '2026-12-09');
  assert.equal(stats.totalMinutes, 210); // 135 + 75
  const novBucket = stats.monthlySeries.find((m) => m.monthKey === '2026-11');
  const decBucket = stats.monthlySeries.find((m) => m.monthKey === '2026-12');
  assert.equal(novBucket?.minutes, 60);
  assert.equal(decBucket?.minutes, 150); // ep2 (30) + ep1 review (45) + standalone (50 + 25)

  // Promote to article draft checks (single episode & full course)
  assert.equal(hasAwammNotesForArticle(course, ep1), true);
  assert.equal(hasAwammNotesForArticle(course, ep2), false);
  assert.equal(hasAwammNotesForArticle(course), true);

  const epDraft = buildArticleDraftFromAwamm(course, ep1);
  assert.equal(epDraft.category, 'อะกีดะฮ์');
  assert.ok(epDraft.title.includes('ตอนที่ 1: ความหมายของอีมาน'));
  assert.equal(epDraft.sourceName, 'อ.อามีน ลอนา');
  assert.ok(epDraft.content.includes('## สรุปจากการเรียนครั้งแรก'));
  assert.ok(epDraft.content.includes('[[q:2:285]]'));
  assert.ok(epDraft.content.includes('## ความเข้าใจเพิ่มเติม (ทบทวนรอบที่ 1'));
  assert.ok(epDraft.content.includes('## ความเข้าใจเพิ่มเติม (ทบทวนรอบที่ 2'));
  assert.ok(epDraft.content.includes('[[q:57:22]]'));

  const courseDraft = buildArticleDraftFromAwamm(course);
  assert.ok(courseDraft.content.includes('## สรุปและข้อคิดจากการเรียน'));
  assert.ok(courseDraft.content.includes('## ตอนที่ 1: ความหมายของอีมาน'));
  assert.ok(!courseDraft.content.includes('ตอนที่ 2'));

  // Source wiring verification across AwammView, AppContext, and ArticlesView
  const awammViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/awamm/AwammView.tsx'),
    'utf8'
  );
  const appCtxSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/context/AppContext.tsx'),
    'utf8'
  );
  const articlesViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/articles/ArticlesView.tsx'),
    'utf8'
  );
  assert.ok(awammViewSrc.includes('openEpisodeReviewModal'));
  assert.ok(awammViewSrc.includes('ต่อยอดเป็นบทความ'));
  assert.ok(awammViewSrc.includes('buildArticleDraftFromAwamm'));
  assert.ok(appCtxSrc.includes('jumpToArticleStudio'));
  assert.ok(articlesViewSrc.includes('studioArticleId'));
});
