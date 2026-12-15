import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CUSTOM_YT_CLIPS_STORAGE_KEY,
  addCustomYouTubeClip,
  buildClipAyahKeys,
  deleteCustomYouTubeClip,
  extractYouTubeVideoId,
  getClipsForSurah,
  loadCustomYouTubeClips,
  mergeYouTubeClips,
  normalizeYouTubeClipList,
  resolveActiveAyahFromTime,
  saveCustomYouTubeClips,
  type YouTubeRecitationClip,
} from '../src/lib/ytRecitations.ts';
import {
  createEmptyReadingLog,
  exportUserData,
  importUserData,
} from '../src/lib/storage.ts';
import {
  buildInitialOutboxFromLocalState,
  computeMissingOrNewerLocalRecords,
  makeYouTubeClipRecord,
  mergeRemoteRecords,
  type LocalSyncState,
} from '../src/lib/sync.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('public/data/yt_recitations.json exists and contains valid seed clip', () => {
  const filePath = path.join(ROOT_DIR, 'public', 'data', 'yt_recitations.json');
  assert.equal(fs.existsSync(filePath), true);
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const normalized = normalizeYouTubeClipList(raw);
  assert.equal(normalized.length, 1);

  const seed = normalized[0];
  assert.equal(seed.id, 'yt_39_53_75_humaid');
  assert.equal(seed.surah, 39);
  assert.equal(seed.ayah_start, 53);
  assert.equal(seed.ayah_end, 75);
  assert.equal(seed.youtube_id, '0ELscsxEYdc');
  assert.equal(seed.start_sec, 8);
  assert.equal(seed.end_sec, 518);
  assert.deepEqual(seed.ayah_timestamps, { '53': 8, '54': 41, '75': 488 });
});

test('extractYouTubeVideoId parses youtu.be, watch?v=, shorts/, embed/, and rejects invalid URLs', () => {
  assert.equal(extractYouTubeVideoId('0ELscsxEYdc'), '0ELscsxEYdc');
  assert.equal(extractYouTubeVideoId('https://youtu.be/0ELscsxEYdc?t=8'), '0ELscsxEYdc');
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=0ELscsxEYdc&list=PL123'),
    '0ELscsxEYdc'
  );
  assert.equal(
    extractYouTubeVideoId('https://m.youtube.com/watch?v=0ELscsxEYdc'),
    '0ELscsxEYdc'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/shorts/0ELscsxEYdc'),
    '0ELscsxEYdc'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/embed/0ELscsxEYdc?rel=0'),
    '0ELscsxEYdc'
  );
  assert.equal(extractYouTubeVideoId('https://example.com/watch?v=0ELscsxEYdc'), null);
  assert.equal(extractYouTubeVideoId('not-a-valid-id'), null);
});

test('custom YouTube clips persist in np_custom_yt_clips, merge with seed, and delete cleanly', () => {
  const store = new Map<string, string>();
  const prevStorage = globalThis.localStorage;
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
    const seedClip: YouTubeRecitationClip = {
      id: 'yt_39_53_75_humaid',
      reciter_name: 'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์',
      tag: 'Emotional / Tilawah',
      surah: 39,
      ayah_start: 53,
      ayah_end: 75,
      youtube_id: '0ELscsxEYdc',
    };

    const customClip: YouTubeRecitationClip = {
      id: 'yt_2_284_286_custom',
      reciter_name: 'เชค ยาซิร อัด-เดาซะรีย์',
      tag: 'Taraweeh',
      surah: 2,
      ayah_start: 284,
      ayah_end: 286,
      youtube_id: 'dQw4w9WgXcQ',
      start_sec: 12,
      end_sec: 120,
    };

    assert.deepEqual(loadCustomYouTubeClips(), []);
    addCustomYouTubeClip(customClip);
    assert.equal(store.has(CUSTOM_YT_CLIPS_STORAGE_KEY), true);
    assert.equal(loadCustomYouTubeClips().length, 1);

    const merged = mergeYouTubeClips([seedClip], loadCustomYouTubeClips());
    assert.equal(merged.length, 2);
    assert.equal(merged.find((c) => c.id === customClip.id)?.isCustom, true);
    assert.equal(merged.find((c) => c.id === seedClip.id)?.isCustom, false);
    assert.equal(getClipsForSurah(merged, 39).length, 1);
    assert.equal(getClipsForSurah(merged, 2).length, 1);
    assert.deepEqual(buildClipAyahKeys(2, 284, 286), ['2:284', '2:285', '2:286']);

    deleteCustomYouTubeClip(customClip.id);
    assert.equal(loadCustomYouTubeClips().length, 0);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('resolveActiveAyahFromTime tracks sparse ayah_timestamps and fallback uniform pacing', () => {
  const withTimestamps: YouTubeRecitationClip = {
    id: 'yt_39_53_75_humaid',
    reciter_name: 'Test',
    tag: 'Tilawah',
    surah: 39,
    ayah_start: 53,
    ayah_end: 75,
    youtube_id: '0ELscsxEYdc',
    start_sec: 8,
    end_sec: 518,
    ayah_timestamps: {
      '53': 8,
      '54': 41,
      '75': 488,
    },
  };

  const atStart = resolveActiveAyahFromTime(withTimestamps, 10, 520);
  assert.equal(atStart.activeAyah, 53);
  assert.deepEqual(atStart.completedAyahs, []);
  assert.equal(atStart.reachedEnd, false);

  const atAyah54 = resolveActiveAyahFromTime(withTimestamps, 42, 520);
  assert.equal(atAyah54.activeAyah, 54);
  assert.deepEqual(atAyah54.completedAyahs, [53]);
  assert.equal(atAyah54.reachedEnd, false);

  const atEnd = resolveActiveAyahFromTime(withTimestamps, 518, 520);
  assert.equal(atEnd.reachedEnd, true);
  assert.equal(atEnd.activeAyah, 75);
  assert.equal(atEnd.completedAyahs.length, 23);

  // Without timestamps: 4 ayahs over 40s (10s each, start=10, end=50)
  const withoutTimestamps: YouTubeRecitationClip = {
    id: 'yt_2_284_287_even',
    reciter_name: 'Test',
    tag: 'Tilawah',
    surah: 2,
    ayah_start: 1,
    ayah_end: 4,
    youtube_id: '0ELscsxEYdc',
    start_sec: 10,
    end_sec: 50,
  };

  const at25s = resolveActiveAyahFromTime(withoutTimestamps, 25, 60);
  assert.equal(at25s.activeAyah, 2);
  assert.deepEqual(at25s.completedAyahs, [1]);

  const at45s = resolveActiveAyahFromTime(withoutTimestamps, 45, 60);
  assert.equal(at45s.activeAyah, 4);
  assert.deepEqual(at45s.completedAyahs, [1, 2, 3]);
});

test('custom YouTube clips support backup export/import, LWW sync, tombstones, and legacy clips', () => {
  const store = new Map<string, string>();
  const prevStorage = globalThis.localStorage;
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
    const clipLegacy: YouTubeRecitationClip = {
      id: 'yt_1_1_7_legacy',
      reciter_name: 'กอรี A',
      tag: 'Tilawah',
      surah: 1,
      ayah_start: 1,
      ayah_end: 7,
      youtube_id: '0ELscsxEYdc',
    };
    const clipNew: YouTubeRecitationClip = {
      id: 'yt_2_255_255_new',
      reciter_name: 'กอรี B',
      tag: 'Emotional',
      surah: 2,
      ayah_start: 255,
      ayah_end: 255,
      youtube_id: 'dQw4w9WgXcQ',
      createdAt: 1000,
      updatedAt: 2000,
    };

    // 1. Backup export / import round-trip
    saveCustomYouTubeClips([clipLegacy, clipNew]);
    const backupRaw = exportUserData();
    const parsedBackup = JSON.parse(backupRaw);
    assert.equal(parsedBackup.customYtClips.length, 2);

    saveCustomYouTubeClips([]);
    assert.equal(loadCustomYouTubeClips().length, 0);
    const restored = importUserData(backupRaw);
    assert.equal(restored.customYtClips?.length, 2);
    assert.equal(loadCustomYouTubeClips().length, 2);

    // 2. buildInitialOutboxFromLocalState emits ytClip:<id>
    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      customYtClips: [clipLegacy, clipNew],
      readingLog: createEmptyReadingLog(),
      lastRead: { surah: 1, ayah: 1, timestamp: 1 },
      mushafPage: { page: 1, updatedAt: 1 },
      tombstones: { 'ytClip:yt_deleted_old': 5000 },
    };
    const outbox = buildInitialOutboxFromLocalState(local, 'dev-a');
    const legacyOut = outbox.find((r) => r.key === 'ytClip:yt_1_1_7_legacy');
    const newOut = outbox.find((r) => r.key === 'ytClip:yt_2_255_255_new');
    assert.equal(legacyOut?.type, 'ytClip');
    assert.equal(legacyOut?.updatedAt, 1);
    assert.equal(newOut?.type, 'ytClip');
    assert.equal(newOut?.updatedAt, 2000);

    // 3. mergeRemoteRecords: remote add, update legacy clip, tombstone delete, and ignore stale update
    const remoteAdd = makeYouTubeClipRecord(
      'yt_18_1_10_remote',
      {
        id: 'yt_18_1_10_remote',
        reciter_name: 'กอรี Remote',
        tag: 'Taraweeh',
        surah: 18,
        ayah_start: 1,
        ayah_end: 10,
        youtube_id: '9bZkp7q19f0',
        createdAt: 3000,
        updatedAt: 3000,
      },
      'dev-b',
      3000
    );
    const remoteUpdateLegacy = makeYouTubeClipRecord(
      'yt_1_1_7_legacy',
      { ...clipLegacy, reciter_name: 'กอรี A (อัปเดต)', updatedAt: 2500 },
      'dev-b',
      2500
    );
    const remoteDeleteNew = makeYouTubeClipRecord('yt_2_255_255_new', null, 'dev-b', 4000);
    const staleRestoreDeleted = makeYouTubeClipRecord(
      'yt_deleted_old',
      { ...clipLegacy, id: 'yt_deleted_old', updatedAt: 4500 },
      'dev-b',
      4500
    );

    const merged = mergeRemoteRecords(local, [
      remoteAdd,
      remoteUpdateLegacy,
      remoteDeleteNew,
      staleRestoreDeleted,
    ]);
    assert.equal(merged.changed, true);
    assert.equal(merged.next.customYtClips?.length, 2);
    assert.equal(
      merged.next.customYtClips?.find((c) => c.id === 'yt_1_1_7_legacy')?.reciter_name,
      'กอรี A (อัปเดต)'
    );
    assert.equal(
      merged.next.customYtClips?.some((c) => c.id === 'yt_18_1_10_remote'),
      true
    );
    assert.equal(
      merged.next.customYtClips?.some((c) => c.id === 'yt_2_255_255_new'),
      false
    );
    assert.equal(
      merged.next.customYtClips?.some((c) => c.id === 'yt_deleted_old'),
      false
    );
    assert.equal(merged.next.tombstones['ytClip:yt_2_255_255_new'], 4000);

    // 4. computeMissingOrNewerLocalRecords pushes missing local clip and local tombstone
    const remoteClipsSnapshot = [
      makeYouTubeClipRecord(
        'yt_deleted_old',
        { ...clipLegacy, id: 'yt_deleted_old', updatedAt: 1000 },
        'dev-b',
        1000
      ),
    ];
    const missingOrNewer = computeMissingOrNewerLocalRecords(local, remoteClipsSnapshot, 'dev-a');
    assert.ok(missingOrNewer.some((r) => r.key === 'ytClip:yt_1_1_7_legacy' && !r.deleted));
    assert.ok(missingOrNewer.some((r) => r.key === 'ytClip:yt_2_255_255_new' && !r.deleted));
    assert.ok(
      missingOrNewer.some(
        (r) => r.key === 'ytClip:yt_deleted_old' && r.deleted === true && r.updatedAt === 5000
      )
    );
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
