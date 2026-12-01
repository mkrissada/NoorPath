import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { computeAwammStats, formatDurationTh } from '../src/lib/awammStats.ts';
import {
  createEmptyReadingLog,
  exportUserData,
  importUserData,
  normalizeAwammEntries,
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
