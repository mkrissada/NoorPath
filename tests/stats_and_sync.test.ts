import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  attributeLegacyAthkarStats,
  loadAthkarStats,
  saveAthkarStats,
} from '../src/lib/athkarStats.ts';
import {
  applyQuranAyahsReadToLog,
  computeContentStats,
  computePersonalStats,
} from '../src/lib/stats.ts';
import {
  CURRENT_SYNC_SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  createEmptyReadingLog,
  exportUserData,
  getLocalDateKey,
  importUserData,
  loadRamadanKhatm,
  loadSyncConfig,
  saveRamadanKhatm,
  saveSyncConfig,
} from '../src/lib/storage.ts';
import {
  buildInitialOutboxFromLocalState,
  enqueueSyncRecords,
  makeAthkarDailyRecord,
  makeAthkarMemoryRecord,
  makeAthkarReadRecord,
  makeAwammRecord,
  makeBookmarkRecord,
  makeDonationRecord,
  makeHifzRecord,
  makeRamadanKhatmRecord,
  makeSavingsGoalRecord,
  mergeRemoteRecords,
  pingSyncEndpoint,
  syncNow,
  type LocalSyncState,
} from '../src/lib/sync.ts';
import { APPS_SCRIPT_CODE } from '../src/lib/syncCodeTemplate.ts';
import type { JuzInfo, MushafPageInfo, SurahMeta, SyncRecord } from '../src/types/models.ts';

function createMockLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const SAMPLE_SURAHS: SurahMeta[] = [
  {
    number: 1,
    nameAr: 'الفاتحة',
    nameEn: 'Al-Faatiha',
    nameTh: 'อัล-ฟาติหะฮ์',
    meaningTh: 'การเปิด',
    revelationType: 'Meccan',
    ayahCount: 7,
    hasSheikhAbdallahAudio: true,
    sheikhTrackCount: 1,
    startPage: 1,
    endPage: 1,
    juzList: [1],
  },
  {
    number: 112,
    nameAr: 'الإخلاص',
    nameEn: 'Al-Ikhlaas',
    nameTh: 'อัล-อิคลาศ',
    meaningTh: 'ความบริสุทธิ์ใจ',
    revelationType: 'Meccan',
    ayahCount: 4,
    hasSheikhAbdallahAudio: false,
    sheikhTrackCount: 0,
    startPage: 604,
    endPage: 604,
    juzList: [30],
  },
];

const SAMPLE_PAGES: MushafPageInfo[] = [
  {
    page: 1,
    juz: 1,
    hizb: 1,
    start: [1, 1],
    end: [1, 7],
    surahs: [1],
    ayahCount: 7,
    segments: [{ surah: 1, from: 1, to: 7 }],
  },
  {
    page: 604,
    juz: 30,
    hizb: 60,
    start: [112, 1],
    end: [112, 4],
    surahs: [112],
    ayahCount: 4,
    segments: [{ surah: 112, from: 1, to: 4 }],
  },
];

const SAMPLE_JUZ: JuzInfo[] = [
  {
    juz: 1,
    startPage: 1,
    endPage: 21,
    start: [1, 1],
    end: [1, 7],
    ayahCount: 7,
    surahs: [1],
    segments: [{ surah: 1, from: 1, to: 7 }],
  },
  {
    juz: 30,
    startPage: 582,
    endPage: 604,
    start: [112, 1],
    end: [112, 4],
    ayahCount: 4,
    surahs: [112],
    segments: [{ surah: 112, from: 1, to: 4 }],
  },
];

test('computeContentStats computes Meccan/Medinan and Hadith totals', () => {
  const stats = computeContentStats({
    surahsIndex: SAMPLE_SURAHS,
    mushafPagesCount: 604,
    juzCount: 30,
    nawawiCount: 42,
    hadeethEncCount: 846,
    recitersCount: 5,
    sheikhCoveredSurahs: 91,
    sheikhTotalTracks: 103,
  });
  assert.equal(stats.totalSurahs, 2);
  assert.equal(stats.meccanSurahs, 2);
  assert.equal(stats.medinanSurahs, 0);
  assert.equal(stats.totalAyahs, 11);
  assert.equal(stats.totalHadith, 888);
  assert.equal(stats.totalMushafPages, 604);
});

test('computePersonalStats respects khatm resetAt, multi-device daily sums, and streaks', () => {
  const readingLog = createEmptyReadingLog();
  readingLog.khatm = {
    count: 1,
    completedAt: [1000],
    resetAt: 2000,
    updatedAt: 2000,
  };
  // Surah 1: ayahs 1..7 read AFTER resetAt (3000); Surah 112:1 read BEFORE resetAt (1500)
  for (let a = 1; a <= 7; a++) {
    readingLog.readAyahs[`1:${a}`] = 3000;
  }
  readingLog.readAyahs['112:1'] = 1500;
  readingLog.readHadith = {
    'nawawi40:nawawi-1': 3500,
    'hadeethenc:1751': 3600,
  };
  readingLog.dailyByDevice = {
    '2026-11-21': { ipad: 3 },
    '2026-11-22': { ipad: 5 },
    '2026-11-23': { iphone: 2, ipad: 2 },
    '2026-11-24': { ipad: 7 },
  };

  const hifzProgress = {
    '112:1': { status: 'memorized' as const, reviewCount: 2, lastReviewedAt: 4000 },
    '112:2': { status: 'memorized' as const, reviewCount: 1, lastReviewedAt: 4000 },
    '112:3': { status: 'memorized' as const, reviewCount: 1, lastReviewedAt: 4000 },
    '112:4': { status: 'memorized' as const, reviewCount: 1, lastReviewedAt: 4000 },
    '1:1': { status: 'learning' as const, reviewCount: 1, lastReviewedAt: 4000 },
    'hadith:nawawi40:nawawi-1': {
      status: 'memorized' as const,
      reviewCount: 1,
      lastReviewedAt: 4000,
    },
  };

  const personal = computePersonalStats({
    readingLog,
    hifzProgress,
    surahsIndex: SAMPLE_SURAHS,
    mushafPages: SAMPLE_PAGES,
    juzIndex: SAMPLE_JUZ,
    bookmarks: [
      {
        id: 'quran:1:1',
        type: 'quran',
        title: 'test',
        subtitle: 'sub',
        surah: 1,
        ayah: 1,
        note: '',
        createdAt: 4000,
      },
    ],
    todayDateKey: '2026-11-24',
  });

  assert.equal(personal.ayahsReadCount, 7);
  assert.equal(personal.surahsCompletedRead, 1);
  assert.equal(personal.mushafPagesCompleted, 1);
  assert.equal(personal.khatmCount, 1);
  assert.equal(personal.memorizedAyahs, 4);
  assert.equal(personal.learningAyahs, 1);
  assert.equal(personal.surahsFullyMemorized, 1);
  assert.equal(personal.hadith.nawawiRead, 1);
  assert.equal(personal.hadith.encRead, 1);
  assert.equal(personal.hadith.nawawiMemorized, 1);
  assert.equal(personal.todayCount, 7);
  assert.equal(personal.currentStreak, 4);
  assert.equal(personal.longestStreak, 4);
  assert.equal(personal.perJuz[0].readPercent, 100);
  assert.equal(personal.perJuz[1].memorizedPercent, 100);
});

test('mergeRemoteRecords enforces LWW, tombstones, and per-device daily isolation', () => {
  const local: LocalSyncState = {
    hifzProgress: {
      '1:1': {
        status: 'learning',
        reviewCount: 1,
        lastReviewedAt: 1000,
        updatedAt: 1000,
      },
      '1:2': {
        status: 'memorized',
        reviewCount: 3,
        lastReviewedAt: 5000,
        updatedAt: 5000,
      },
    },
    bookmarks: [
      {
        id: 'quran:2:255',
        type: 'quran',
        title: 'Ayat Kursi',
        subtitle: '',
        surah: 2,
        ayah: 255,
        note: 'local note',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ],
    readingLog: {
      ...createEmptyReadingLog(),
      dailyByDevice: { '2026-11-24': { ipad: 10 } },
    },
    lastRead: { surah: 1, ayah: 1, timestamp: 1000 },
    mushafPage: { page: 5, updatedAt: 2000 },
    tombstones: { 'hifz:1:3': 6000 },
  };

  const remote = [
    // Newer update for 1:1 should win
    makeHifzRecord(
      '1:1',
      { status: 'memorized', reviewCount: 2, lastReviewedAt: 3000, updatedAt: 3000 },
      'iphone',
      3000
    ),
    // Older update for 1:2 should NOT overwrite local 5000
    makeHifzRecord(
      '1:2',
      { status: 'review', reviewCount: 1, lastReviewedAt: 2000, updatedAt: 2000 },
      'iphone',
      2000
    ),
    // Older update for deleted 1:3 (tombstone 6000) must NOT resurrect it
    makeHifzRecord(
      '1:3',
      { status: 'learning', reviewCount: 1, lastReviewedAt: 4000, updatedAt: 4000 },
      'iphone',
      4000
    ),
    // Tombstone deletion for bookmark quran:2:255 at 2500 > 1000 should delete it
    makeBookmarkRecord('quran:2:255', null, 'iphone', 2500),
    // Remote device daily entry should coexist without overwriting ipad's 10
    {
      key: 'daily:2026-11-24:iphone',
      type: 'daily' as const,
      value: { count: 4 },
      updatedAt: 3500,
      deviceId: 'iphone',
      deleted: false,
    },
    // Newer mushaf page should win
    {
      key: 'singleton:mushafPage',
      type: 'singleton' as const,
      value: { page: 42, updatedAt: 7000 },
      updatedAt: 7000,
      deviceId: 'iphone',
      deleted: false,
    },
  ];

  const { next, changed } = mergeRemoteRecords(local, remote);
  assert.equal(changed, true);
  assert.equal(next.hifzProgress['1:1']?.status, 'memorized');
  assert.equal(next.hifzProgress['1:2']?.status, 'memorized');
  assert.equal(next.hifzProgress['1:3'], undefined);
  assert.equal(next.bookmarks.length, 0);
  assert.equal(next.tombstones['bookmark:quran:2:255'], 2500);
  assert.equal(next.readingLog.dailyByDevice['2026-11-24']?.ipad, 10);
  assert.equal(next.readingLog.dailyByDevice['2026-11-24']?.iphone, 4);
  assert.equal(next.mushafPage.page, 42);

  // Outbox builder emits valid initial records
  const outboxRecords = buildInitialOutboxFromLocalState(next, 'ipad');
  assert.ok(outboxRecords.some((r) => r.key === 'hifz:1:1'));
  assert.ok(outboxRecords.some((r) => r.key === 'singleton:mushafPage'));
});

test('storage backup import accepts v1 and exports v2 without sync credentials', () => {
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    configurable: true,
    writable: true,
  });

  try {
    saveSyncConfig({
      enabled: true,
      autoSync: true,
      webAppUrl: 'https://script.google.com/macros/s/SECRET_URL/exec',
      token: 'SUPER_SECRET_TOKEN',
      deviceId: 'dev-1',
      deviceName: 'iPad',
      lastSyncedAt: 0,
      lastPulledAt: 0,
    });

    const v1Json = JSON.stringify({
      version: 1,
      exportedAt: 1000,
      settings: { theme: 'night', arabicFontSize: 34 },
      lastRead: { surah: 18, ayah: 10, timestamp: 1200 },
      bookmarks: [
        {
          id: 'quran:18:10',
          type: 'quran',
          title: 'Al-Kahf 18:10',
          subtitle: 'sub',
          surah: 18,
          ayah: 10,
          note: 'memorize',
          createdAt: 1200,
        },
      ],
      hifzProgress: {
        '18:10': { status: 'memorized', reviewCount: 2, lastReviewedAt: 1300 },
      },
    });

    const restored = importUserData(v1Json);
    assert.equal(restored.version, 2);
    assert.equal(restored.lastRead.surah, 18);
    assert.equal(restored.hifzProgress['18:10']?.status, 'memorized');

    const exported = exportUserData();
    const parsedExport = JSON.parse(exported);
    assert.equal(parsedExport.version, 2);
    assert.equal(exported.includes('SUPER_SECRET_TOKEN'), false);
    assert.equal(exported.includes('SECRET_URL'), false);
    assert.match(getLocalDateKey(Date.now()), /^\d{4}-\d{2}-\d{2}$/);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('QCF V2 dataset and 604 offline woff2 font files are complete and valid', () => {
  assert.equal(DEFAULT_SETTINGS.mushafRenderMode, 'qcf-v2');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const qcfJsonPath = path.join(rootDir, 'public', 'data', 'mushaf-qcf-v2.json');
  const qcfPages = JSON.parse(fs.readFileSync(qcfJsonPath, 'utf-8')) as Array<{
    p: number;
    lines: Array<{ t: string }>;
  }>;
  assert.equal(qcfPages.length, 604);
  assert.equal(qcfPages[0].lines.length, 8);
  assert.equal(qcfPages[1].lines.length, 8);
  for (let i = 2; i < 604; i++) {
    assert.equal(qcfPages[i].lines.length, 15, `Page ${i + 1} should have 15 lines`);
  }
  // Spot-check woff2 headers for pages 1, 2, 300, 604 and UthmanicHafs1Ver18
  for (const rel of [
    'public/fonts/UthmanicHafs1Ver18.woff2',
    'public/fonts/qcf-v2/p1.woff2',
    'public/fonts/qcf-v2/p2.woff2',
    'public/fonts/qcf-v2/p300.woff2',
    'public/fonts/qcf-v2/p604.woff2',
  ]) {
    const buf = fs.readFileSync(path.join(rootDir, rel));
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'wOF2', `${rel} must be valid wOFF2`);
  }
});

test('loadSyncConfig migrates v1/v2 to CURRENT_SYNC_SCHEMA_VERSION by resetting lastPulledAt once', () => {
  const prevStorage = globalThis.localStorage;
  const mockStorage = createMockLocalStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });

  try {
    assert.equal(CURRENT_SYNC_SCHEMA_VERSION, 7);

    // Legacy v1 config (no syncSchemaVersion) with non-zero lastPulledAt
    mockStorage.setItem(
      STORAGE_KEYS.SYNC_CONFIG,
      JSON.stringify({
        enabled: true,
        autoSync: true,
        webAppUrl: 'https://script.google.com/macros/s/TEST/exec',
        token: 'tok-1',
        deviceId: 'ipad-1',
        deviceName: 'iPad',
        lastSyncedAt: 900000,
        lastPulledAt: 900000,
      })
    );

    const migrated = loadSyncConfig();
    assert.equal(migrated.syncSchemaVersion, CURRENT_SYNC_SCHEMA_VERSION);
    assert.equal(migrated.lastPulledAt, 0);
    assert.equal(migrated.lastSyncedAt, 900000);

    // v2..v6 configs also migrate to v7 by resetting lastPulledAt once
    for (const oldVer of [2, 3, 4, 5, 6]) {
      mockStorage.setItem(
        STORAGE_KEYS.SYNC_CONFIG,
        JSON.stringify({
          ...migrated,
          lastPulledAt: 920000,
          syncSchemaVersion: oldVer,
        })
      );
      const migratedOld = loadSyncConfig();
      assert.equal(migratedOld.syncSchemaVersion, CURRENT_SYNC_SCHEMA_VERSION);
      assert.equal(migratedOld.lastPulledAt, 0);
    }

    // Subsequent loads with current version preserve lastPulledAt
    saveSyncConfig({
      ...migrated,
      lastPulledAt: 950000,
      syncSchemaVersion: CURRENT_SYNC_SCHEMA_VERSION,
    });
    const reloaded = loadSyncConfig();
    assert.equal(reloaded.syncSchemaVersion, CURRENT_SYNC_SCHEMA_VERSION);
    assert.equal(reloaded.lastPulledAt, 950000);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('syncNow({ full: true }) recovers older Awamm+ records and pushes only missing/newer local records', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    configurable: true,
    writable: true,
  });

  const remoteRecords: SyncRecord[] = [
    // Older Awamm+, Donation, and SavingsGoal created before iPad's lastPulledAt (500_000)
    makeAwammRecord(
      'aw-remote-old',
      {
        id: 'aw-remote-old',
        date: '2026-11-20',
        category: 'live_lecture',
        title: 'คุฏบะฮ์ย้อนหลัง',
        keyTakeaways: 'เนื้อหาสำคัญ',
        createdAt: 100000,
        updatedAt: 100000,
      },
      'pc',
      100000
    ),
    makeDonationRecord(
      'don-remote-old',
      {
        id: 'don-remote-old',
        date: '2026-11-21',
        type: 'other_donation',
        title: 'ซอดาเกาะฮ์',
        amount: 500,
        frequency: 'one_time',
        createdAt: 120000,
        updatedAt: 120000,
      },
      'pc',
      120000
    ),
    makeSavingsGoalRecord(
      'goal-custom-remote',
      {
        id: 'goal-custom-remote',
        name: 'วากัฟมัสยิด',
        targetAmount: 10000,
        createdAt: 130000,
        updatedAt: 130000,
      },
      'pc',
      130000
    ),
    // Remote already has matching daily count and newer deleted tombstone for aw-deleted
    {
      key: 'daily:2026-11-19:ipad-1',
      type: 'daily',
      value: { count: 12 },
      updatedAt: 50000,
      deviceId: 'ipad-1',
      deleted: false,
    },
    makeAwammRecord('aw-deleted-remote', null, 'pc', 400000),
    // Remote has an older version of aw-local-newer
    makeAwammRecord(
      'aw-local-newer',
      {
        id: 'aw-local-newer',
        date: '2026-11-25',
        category: 'book_reading',
        title: 'ฉบับเก่า',
        keyTakeaways: 'เดิม',
        createdAt: 200000,
        updatedAt: 200000,
      },
      'pc',
      200000
    ),
  ];

  const fetchCalls: Array<{
    url: string;
    method: string;
    cache?: RequestCache;
    credentials?: RequestCredentials;
    body?: Record<string, unknown>;
  }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    fetchCalls.push({
      url,
      method,
      cache: init?.cache,
      credentials: init?.credentials,
      body,
    });

    if (method === 'GET') {
      const parsed = new URL(url);
      const since = Number(parsed.searchParams.get('since') ?? 0);
      return new Response(
        JSON.stringify({
          ok: true,
          serverTime: 800000,
          records: remoteRecords.filter((r) => r.updatedAt > since),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        serverTime: 800500,
        applied: Array.isArray(body?.records) ? body.records.length : 0,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: {
        ...createEmptyReadingLog(),
        dailyByDevice: { '2026-11-19': { 'ipad-1': 12 } },
      },
      awammEntries: [
        {
          id: 'aw-local-missing',
          date: '2026-12-01',
          category: 'online_study',
          title: 'บันทึกใหม่บนเครื่อง',
          keyTakeaways: 'ยังไม่เคยขึ้นชีต',
          createdAt: 300000,
          updatedAt: 300000,
        },
        {
          id: 'aw-local-newer',
          date: '2026-11-25',
          category: 'book_reading',
          title: 'ฉบับแก้ไขใหม่',
          keyTakeaways: 'อัปเดตแล้ว',
          createdAt: 200000,
          updatedAt: 600000,
        },
        {
          id: 'aw-deleted-remote',
          date: '2026-11-18',
          category: 'other',
          title: 'ถูกลบจากเครื่องอื่นแล้ว',
          keyTakeaways: 'ไม่ควรถูกส่งซ้ำ',
          createdAt: 100000,
          updatedAt: 100000,
        },
      ],
      donationEntries: [],
      savingsGoals: [],
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };

    const config = {
      enabled: true,
      autoSync: true,
      webAppUrl: 'https://script.google.com/macros/s/TEST/exec',
      token: 'secret-token',
      deviceId: 'ipad-1',
      deviceName: 'iPad',
      lastSyncedAt: 500000,
      lastPulledAt: 500000,
      syncSchemaVersion: CURRENT_SYNC_SCHEMA_VERSION,
    };

    // Incremental sync uses since = 500_000 - 60_000 = 440_000 and misses older Awamm+ records
    const incRes = await syncNow(config, local);
    assert.equal(incRes.ok, true);
    assert.equal(incRes.pulledCount, 0);
    assert.match(fetchCalls[0].url, /since=440000/);
    assert.match(fetchCalls[0].url, /&_t=\d+/);
    assert.equal(fetchCalls[0].cache, 'no-store');
    assert.equal(fetchCalls[0].credentials, 'omit');

    // Full sync pulls with since=0, recovers older Awamm+/donation/savingsGoal, deletes aw-deleted-remote,
    // and pushes only aw-local-missing & aw-local-newer (not historical daily or deleted record)
    fetchCalls.length = 0;
    const fullRes = await syncNow(config, local, { full: true });
    assert.equal(fullRes.ok, true);
    assert.equal(fullRes.stateChanged, true);
    assert.equal(fullRes.pulledCount, remoteRecords.length);
    assert.equal(fullRes.nextLastPulledAt, 800000);
    assert.match(fetchCalls[0].url, /since=0/);
    assert.match(fetchCalls[0].url, /&_t=\d+/);
    assert.equal(fetchCalls[0].cache, 'no-store');
    assert.equal(fetchCalls[0].credentials, 'omit');

    assert.ok(fullRes.mergedState.awammEntries?.some((e) => e.id === 'aw-remote-old'));
    assert.ok(fullRes.mergedState.awammEntries?.some((e) => e.id === 'aw-local-missing'));
    assert.equal(
      fullRes.mergedState.awammEntries?.find((e) => e.id === 'aw-local-newer')?.title,
      'ฉบับแก้ไขใหม่'
    );
    assert.equal(
      fullRes.mergedState.awammEntries?.some((e) => e.id === 'aw-deleted-remote'),
      false
    );
    assert.ok(fullRes.mergedState.donationEntries?.some((e) => e.id === 'don-remote-old'));
    assert.ok(fullRes.mergedState.savingsGoals?.some((g) => g.id === 'goal-custom-remote'));

    assert.equal(fetchCalls.length, 2);
    assert.equal(fetchCalls[1].method, 'POST');
    assert.equal(fetchCalls[1].cache, 'no-store');
    assert.equal(fetchCalls[1].credentials, 'omit');
    const pushedRecords = (fetchCalls[1].body?.records ?? []) as SyncRecord[];
    const pushedKeys = pushedRecords.map((r) => r.key).sort();
    assert.deepEqual(pushedKeys, ['awamm:aw-local-missing', 'awamm:aw-local-newer']);
    assert.equal(fullRes.pushedCount, 2);
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('syncNow falls back to POST pull when GET fails (iPad Safari HTML/redirect quirk)', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    configurable: true,
    writable: true,
  });

  const awammRec = makeAwammRecord(
    'aw-safari-fallback',
    {
      id: 'aw-safari-fallback',
      date: '2026-12-02',
      category: 'mosque_event',
      title: 'ซิงก์ผ่าน POST fallback',
      keyTakeaways: 'ทำงานได้แม้ GET ติด redirect',
      createdAt: 1000,
      updatedAt: 1000,
    },
    'android',
    1000
  );

  const calls: Array<{ method: string; body?: Record<string, unknown> }> = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ method, body });

    if (method === 'GET') {
      return new Response('<html><body>Redirecting...</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        serverTime: 5000,
        records: [awammRec],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: [],
      donationEntries: [],
      savingsGoals: [],
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };

    const res = await syncNow(
      {
        enabled: true,
        autoSync: true,
        webAppUrl: 'https://script.google.com/macros/s/TEST/exec',
        token: 'secret-token',
        deviceId: 'ipad-1',
        deviceName: 'iPad',
        lastSyncedAt: 0,
        lastPulledAt: 0,
        syncSchemaVersion: CURRENT_SYNC_SCHEMA_VERSION,
      },
      local,
      { full: true }
    );

    assert.equal(res.ok, true);
    assert.equal(res.stateChanged, true);
    assert.equal(res.mergedState.awammEntries?.length, 1);
    assert.equal(res.mergedState.awammEntries?.[0]?.id, 'aw-safari-fallback');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[1].method, 'POST');
    assert.deepEqual(calls[1].body?.records, []);
    assert.equal(calls[1].body?.pull, true);
    assert.equal(calls[1].body?.since, 0);
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('PWA uses selfDestroying normal browser caching without Workbox CacheFirst or registerSW', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const viteConfig = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
  const mainTsx = fs.readFileSync(path.join(rootDir, 'src', 'main.tsx'), 'utf8');

  assert.ok(viteConfig.includes('selfDestroying: true'));
  assert.ok(viteConfig.includes('injectRegister: false'));
  assert.equal(viteConfig.includes('CacheFirst'), false);
  assert.equal(mainTsx.includes('registerSW'), false);
  assert.ok(mainTsx.includes('cleanupLegacyServiceWorkers'));
});

test('apps-script/Code.gs and syncCodeTemplate.ts match and track server syncedAt', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const codeGs = fs.readFileSync(path.join(rootDir, 'apps-script', 'Code.gs'), 'utf8');
  assert.equal(
    codeGs.replace(/\r\n/g, '\n').trim(),
    APPS_SCRIPT_CODE.replace(/\r\n/g, '\n').trim(),
    'apps-script/Code.gs and APPS_SCRIPT_CODE must stay identical'
  );
  assert.ok(codeGs.includes("'syncedAt'"));
  assert.ok(codeGs.includes('Math.max(r.updatedAt, r.syncedAt || 0) > since'));
});

test('mergeRemoteRecords unwraps JSON-stringified payloads and sync fallbacks recover omitted pull records', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    configurable: true,
    writable: true,
  });

  try {
    // 1. JSON-stringified awamm payload in remote record
    const stringifiedAwamm: SyncRecord = {
      key: 'awamm:aw-json-str',
      type: 'awamm',
      value: JSON.stringify({
        id: 'aw-json-str',
        date: '2026-12-03',
        category: 'online_study',
        title: 'JSON String Record',
        keyTakeaways: 'unwrapped cleanly',
        createdAt: 1000,
        updatedAt: 2000,
      }),
      updatedAt: 2000,
      deviceId: 'android',
      deleted: false,
    };

    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: [],
      donationEntries: [],
      savingsGoals: [],
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };
    const unwrapped = mergeRemoteRecords(local, [stringifiedAwamm]);
    assert.equal(unwrapped.changed, true);
    assert.equal(unwrapped.next.awammEntries?.[0]?.title, 'JSON String Record');

    // 2. pingSyncEndpoint falls back to POST when GET returns HTML
    let pingCalls: string[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      pingCalls.push(method);
      if (method === 'GET') {
        return new Response('<html>Redirect</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response(JSON.stringify({ ok: true, serverTime: 1000, applied: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const pingRes = await pingSyncEndpoint('https://script.google.com/macros/s/TEST/exec', 'tok');
    assert.equal(pingRes.ok, true);
    assert.deepEqual(pingCalls, ['GET', 'POST']);

    // 3. syncNow falls back to pullRemoteWithFallback when POST push response omits records[]
    enqueueSyncRecords([
      makeAwammRecord(
        'aw-outbox-1',
        {
          id: 'aw-outbox-1',
          date: '2026-12-03',
          category: 'live_lecture',
          title: 'ส่งออกจากเครื่องนี้',
          keyTakeaways: '',
          createdAt: 1000,
          updatedAt: 3000,
        },
        'ipad-1',
        3000
      ),
    ]);

    const seq: string[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      seq.push(method);
      if (method === 'POST') {
        // Legacy server omits `records` in POST response
        return new Response(JSON.stringify({ ok: true, serverTime: 4000, applied: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          serverTime: 5000,
          records: [stringifiedAwamm],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const syncRes = await syncNow(
      {
        enabled: true,
        autoSync: true,
        webAppUrl: 'https://script.google.com/macros/s/TEST/exec',
        token: 'tok',
        deviceId: 'ipad-1',
        deviceName: 'iPad',
        lastSyncedAt: 0,
        lastPulledAt: 0,
        syncSchemaVersion: CURRENT_SYNC_SCHEMA_VERSION,
      },
      local,
      { full: true }
    );
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.pushedCount, 1);
    assert.equal(syncRes.pulledCount, 1);
    assert.equal(syncRes.pulledRecords?.length, 1);
    assert.equal(syncRes.mergedState.awammEntries?.[0]?.id, 'aw-json-str');
    assert.deepEqual(seq, ['POST', 'GET']);
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('Athkar sync merges disjoint dates (iPad 11 & 13 + PC 12), same-day counts additively, and legacy data cleanly', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    configurable: true,
    writable: true,
  });

  try {
    // Simulated Google Sheets remote store
    const remoteStore = new Map<string, SyncRecord>();
    let clock = 1000;

    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      clock += 100;
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body ?? '{}')) as {
          records?: SyncRecord[];
          pull?: boolean;
          since?: number;
        };
        for (const r of body.records ?? []) {
          const prev = remoteStore.get(r.key);
          if (!prev || r.updatedAt >= prev.updatedAt) {
            remoteStore.set(r.key, r);
          }
        }
        return new Response(
          JSON.stringify({
            ok: true,
            serverTime: clock,
            applied: body.records?.length ?? 0,
            ...(body.pull ? { records: Array.from(remoteStore.values()) } : {}),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          serverTime: clock,
          records: Array.from(remoteStore.values()),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    // 1. iPad has legacy unattributed data on Dec 11 & Dec 13
    const ipadRaw = {
      readCounts: { 'sabah:1': 2 },
      memoryStatus: { 'sabah:1': 'memorized' as const },
      memoryUpdatedAt: { 'sabah:1': 5000 },
      daily: {
        '2026-12-11': { tapCount: 20, sabah_completed: true, completedCategories: ['sabah'] },
        '2026-12-13': { tapCount: 10 },
      },
    };
    const ipadAttributed = attributeLegacyAthkarStats(ipadRaw, 'ipad-1');
    const ipadLocal: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      athkarStats: ipadAttributed,
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };

    // 2. PC has legacy unattributed data on Dec 12 + same-day Dec 13 (15 taps, masaa completed)
    const pcRaw = {
      readCounts: { 'sabah:1': 3 },
      memoryStatus: { 'sabah:1': 'learning' as const },
      memoryUpdatedAt: { 'sabah:1': 2000 },
      daily: {
        '2026-12-12': { tapCount: 25, sabah_completed: true, completedCategories: ['sabah'] },
        '2026-12-13': { tapCount: 15, masaa_completed: true, completedCategories: ['masaa'] },
      },
    };
    const pcAttributed = attributeLegacyAthkarStats(pcRaw, 'pc-1');
    const pcLocal: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      athkarStats: pcAttributed,
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };

    const baseCfg = {
      enabled: true,
      autoSync: true,
      webAppUrl: 'https://script.google.com/macros/s/TEST/exec',
      token: 'tok',
      lastSyncedAt: 0,
      lastPulledAt: 0,
      syncSchemaVersion: CURRENT_SYNC_SCHEMA_VERSION,
    };

    // iPad syncs first (pushes 11 & 13)
    const ipadRes1 = await syncNow(
      { ...baseCfg, deviceId: 'ipad-1', deviceName: 'iPad' },
      ipadLocal,
      { full: true }
    );
    assert.equal(ipadRes1.ok, true);

    // PC syncs next (pushes 12 & 13, pulls 11 & 13)
    const pcRes1 = await syncNow(
      { ...baseCfg, deviceId: 'pc-1', deviceName: 'PC' },
      pcLocal,
      { full: true }
    );
    assert.equal(pcRes1.ok, true);

    // iPad syncs again to pull 12 & 13 from PC
    const ipadRes2 = await syncNow(
      { ...baseCfg, deviceId: 'ipad-1', deviceName: 'iPad' },
      ipadRes1.mergedState,
      { full: true }
    );
    assert.equal(ipadRes2.ok, true);

    // Both iPad and PC must now show identical totals for 11, 12, and 13
    for (const side of [pcRes1.mergedState.athkarStats!, ipadRes2.mergedState.athkarStats!]) {
      assert.equal(side.daily['2026-12-11']?.tapCount, 20);
      assert.equal(side.daily['2026-12-12']?.tapCount, 25);
      assert.equal(side.daily['2026-12-13']?.tapCount, 25); // 10 (iPad) + 15 (PC)
      assert.equal(side.daily['2026-12-13']?.masaa_completed, true);
      assert.deepEqual(side.daily['2026-12-13']?.completedCategories, ['masaa']);
      assert.equal(side.readCounts['sabah:1'], 5); // 2 + 3 across devices (colon key handled properly)
      assert.equal(side.memoryStatus['sabah:1'], 'memorized'); // LWW (5000 > 2000)
    }

    // Re-syncing idempotently must NOT double-count or report stateChanged
    const idempotent = mergeRemoteRecords(
      ipadRes2.mergedState,
      Array.from(remoteStore.values()),
      'ipad-1'
    );
    assert.equal(idempotent.changed, false);
    assert.equal(idempotent.next.athkarStats?.daily['2026-12-13']?.tapCount, 25);
    assert.equal(idempotent.next.athkarStats?.readCounts['sabah:1'], 5);

    // Unattributed local legacy data merges cleanly with remote device data without losing or double-counting
    const legacyUnattributed: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      athkarStats: {
        readCounts: { 'masaa:2': 4 },
        memoryStatus: {},
        daily: {
          '2026-12-13': { tapCount: 12, sabah_completed: true, completedCategories: ['sabah'] },
        },
      },
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      tombstones: {},
    };
    const mergedLegacy = mergeRemoteRecords(
      legacyUnattributed,
      [
        makeAthkarDailyRecord('2026-12-13', 'pc-1', {
          tapCount: 8,
          masaa_completed: true,
          completedCategories: ['masaa'],
        }),
        makeAthkarReadRecord('masaa:2', 'pc-1', 6),
        makeAthkarMemoryRecord('masaa:2', 'review', 'pc-1', 3000),
      ],
      'ipad-1'
    );
    assert.equal(mergedLegacy.changed, true);
    assert.equal(mergedLegacy.next.athkarStats?.daily['2026-12-13']?.tapCount, 20);
    assert.equal(mergedLegacy.next.athkarStats?.daily['2026-12-13']?.sabah_completed, true);
    assert.equal(mergedLegacy.next.athkarStats?.daily['2026-12-13']?.masaa_completed, true);
    assert.deepEqual(
      mergedLegacy.next.athkarStats?.daily['2026-12-13']?.completedCategories?.sort(),
      ['masaa', 'sabah']
    );
    assert.equal(mergedLegacy.next.athkarStats?.readCounts['masaa:2'], 10);
    assert.equal(mergedLegacy.next.athkarStats?.memoryStatus['masaa:2'], 'review');
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('exportUserData and importUserData round-trip athkarStats', () => {
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    configurable: true,
    writable: true,
  });

  try {
    saveAthkarStats({
      readCounts: { 'sabah:1': 4 },
      readCountsByDevice: { 'sabah:1': { 'ipad-1': 2, 'pc-1': 2 } },
      memoryStatus: { 'sabah:1': 'memorized' },
      memoryUpdatedAt: { 'sabah:1': 12345 },
      daily: {
        '2026-12-11': {
          tapCount: 15,
          tapCountByDevice: { 'ipad-1': 15 },
          sabah_completed: true,
          completedCategories: ['sabah'],
        },
      },
    });

    const exported = exportUserData();
    globalThis.localStorage.clear();

    const imported = importUserData(exported);
    assert.equal(imported.athkarStats?.daily['2026-12-11']?.tapCount, 15);
    assert.equal(imported.athkarStats?.daily['2026-12-11']?.tapCountByDevice?.['ipad-1'], 15);
    assert.equal(imported.athkarStats?.readCounts['sabah:1'], 4);
    assert.equal(imported.athkarStats?.memoryStatus['sabah:1'], 'memorized');

    const loaded = loadAthkarStats();
    assert.equal(loaded.daily['2026-12-11']?.tapCount, 15);
    assert.equal(loaded.readCounts['sabah:1'], 4);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('ramadanKhatm syncs via singleton:ramadanKhatm:1448 LWW and round-trips in backup export/import', () => {
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    configurable: true,
    writable: true,
  });

  try {
    const localRamadan = {
      yearHijri: 1448 as const,
      totalPagesRead: 182,
      offsetDays: 1 as const,
      ramadanDays: 29 as const,
      stretchGoalRounds: 1.5 as const,
      customHolidays: ['2027-02-19'],
      dailyLogs: { '2027-02-15': 30 },
      forecastActive: true,
      khatmSyncedRounds: 0,
      updatedAt: 5000,
    };

    saveRamadanKhatm(localRamadan);
    const exported = exportUserData();
    globalThis.localStorage.clear();
    const imported = importUserData(exported);
    assert.equal(imported.ramadanKhatm?.totalPagesRead, 182);
    assert.equal(imported.ramadanKhatm?.offsetDays, 1);
    assert.deepEqual(imported.ramadanKhatm?.customHolidays, ['2027-02-19']);
    assert.equal(loadRamadanKhatm().stretchGoalRounds, 1.5);

    const localState: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      lastRead: { surah: 1, ayah: 1, timestamp: 0 },
      mushafPage: { page: 1, updatedAt: 0 },
      ramadanKhatm: localRamadan,
      tombstones: {},
    };

    const outbox = buildInitialOutboxFromLocalState(localState, 'ipad-1');
    const ramadanOut = outbox.find((r) => r.key === 'singleton:ramadanKhatm:1448');
    assert.ok(ramadanOut);
    assert.equal(ramadanOut.type, 'singleton');

    // Older remote record is ignored
    const olderRemote = makeRamadanKhatmRecord(
      { ...localRamadan, totalPagesRead: 50, updatedAt: 3000 },
      'iphone-1'
    );
    const mergedOlder = mergeRemoteRecords(localState, [olderRemote], 'ipad-1');
    assert.equal(mergedOlder.changed, false);
    assert.equal(mergedOlder.next.ramadanKhatm?.totalPagesRead, 182);

    // Newer remote record overwrites via LWW
    const newerRemote = makeRamadanKhatmRecord(
      { ...localRamadan, totalPagesRead: 240, updatedAt: 9000 },
      'iphone-1'
    );
    const mergedNewer = mergeRemoteRecords(localState, [newerRemote], 'ipad-1');
    assert.equal(mergedNewer.changed, true);
    assert.equal(mergedNewer.next.ramadanKhatm?.totalPagesRead, 240);
    assert.equal(mergedNewer.next.ramadanKhatm?.updatedAt, 9000);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('applyQuranAyahsReadToLog counts daily totals (including YouTube/Azkar re-reads) independently from unique Khatm progress', () => {
  const day1 = '2026-12-01';
  const day2 = '2026-12-02';
  const day1Morning = new Date(2026, 11, 1, 9, 0, 0).getTime();
  const day1Evening = new Date(2026, 11, 1, 20, 0, 0).getTime();
  const day2Morning = new Date(2026, 11, 2, 9, 0, 0).getTime();

  const surahs: SurahMeta[] = [
    {
      number: 1,
      nameAr: 'الفاتحة',
      nameEn: 'Al-Fatihah',
      nameTh: 'อัล-ฟาติฮะฮ์',
      meaningTh: 'ปฐมบท',
      revelationType: 'Meccan',
      ayahCount: 7,
      hasSheikhAbdallahAudio: true,
      sheikhTrackCount: 1,
    },
    {
      number: 17,
      nameAr: 'الإسراء',
      nameEn: 'Al-Isra',
      nameTh: 'อัล-อิสรออ์',
      meaningTh: 'การเดินทางกลางคืน',
      revelationType: 'Meccan',
      ayahCount: 111,
      hasSheikhAbdallahAudio: true,
      sheikhTrackCount: 1,
    },
  ];

  // 1) Initial Day 1 read of 3 ayahs via Reader/Mushaf (countReReads: false)
  let log = createEmptyReadingLog();
  const step1 = applyQuranAyahsReadToLog(log, ['17:22', '17:23', '17:24'], {
    deviceId: 'ipad',
    now: day1Morning,
    dateKey: day1,
    countReReads: false,
  });
  assert.equal(step1.changed, true);
  assert.equal(step1.addedDailyCount, 3);
  assert.deepEqual(step1.updatedAyahKeys, ['17:22', '17:23', '17:24']);
  log = step1.next;

  // 2) Same-day viewport re-scroll does NOT double-count
  const step2 = applyQuranAyahsReadToLog(log, ['17:22', '17:23', '17:24'], {
    deviceId: 'ipad',
    now: day1Morning + 60_000,
    dateKey: day1,
    countReReads: false,
  });
  assert.equal(step2.changed, false);
  assert.equal(step2.addedDailyCount, 0);

  // 3) Same-day YouTube clip replay of already-read ayahs DOES add to daily total, without inflating unique Khatm count
  const step3 = applyQuranAyahsReadToLog(log, ['17:22', '17:23', '17:24'], {
    deviceId: 'ipad',
    now: day1Evening,
    dateKey: day1,
    countReReads: true,
  });
  assert.equal(step3.changed, true);
  assert.equal(step3.addedDailyCount, 3);
  assert.equal(step3.updatedAyahKeys.length, 0);
  log = step3.next;

  // 4) Same-day Azkar repeat 3x of 1:1 adds 3 to daily total and 1 unique ayah to Khatm
  const step4 = applyQuranAyahsReadToLog(log, ['1:1'], {
    deviceId: 'ipad',
    now: day1Evening + 1000,
    dateKey: day1,
    countReReads: true,
    repeatCount: 3,
  });
  assert.equal(step4.changed, true);
  assert.equal(step4.addedDailyCount, 3);
  assert.deepEqual(step4.updatedAyahKeys, ['1:1']);
  log = step4.next;

  assert.equal(log.dailyByDevice[day1].ipad, 9); // 3 + 3 + 3

  // 5) Day 2 re-read via Reader/Mushaf adds to Day 2 daily total while leaving Day 1 intact & unique Khatm count = 4
  const step5 = applyQuranAyahsReadToLog(log, ['17:22', '17:23', '17:24'], {
    deviceId: 'ipad',
    now: day2Morning,
    dateKey: day2,
    countReReads: false,
  });
  assert.equal(step5.changed, true);
  assert.equal(step5.addedDailyCount, 3);
  log = step5.next;

  assert.equal(log.dailyByDevice[day1].ipad, 9);
  assert.equal(log.dailyByDevice[day2].ipad, 3);

  const personalDay2 = computePersonalStats({
    readingLog: log,
    hifzProgress: {},
    surahsIndex: surahs,
    mushafPages: [],
    juzIndex: [],
    bookmarks: [],
    todayDateKey: day2,
  });
  assert.equal(personalDay2.ayahsReadCount, 4); // unique 1:1 + 17:22,23,24
  assert.equal(personalDay2.todayCount, 3);
});
