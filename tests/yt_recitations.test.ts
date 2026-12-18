import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CUSTOM_YT_CLIPS_STORAGE_KEY,
  DEFAULT_AUDIO_RECITER_NAMES,
  addCustomYouTubeClip,
  buildClipAyahKeys,
  buildClipAyahNumbers,
  buildReciterFilterList,
  buildYouTubeReciterOptions,
  computeAyahWordWeights,
  deleteCustomYouTubeClip,
  estimateArabicAyahLines,
  expandRecitationTimeline,
  extractYouTubeVideoId,
  filterSurahsByQuery,
  filterYouTubeClips,
  formatClipTranslationReference,
  formatSecondsToClipTime,
  getClipAyahWordBounds,
  getClipsForSurah,
  getTimelineCueRelation,
  groupClipAyahsIntoTranslationChunks,
  hasClipPartialAyah,
  loadCustomYouTubeClips,
  mergeYouTubeClips,
  normalizeRecitationTimeline,
  normalizeReciterName,
  normalizeYouTubeClip,
  normalizeYouTubeClipList,
  parseAndValidateAyahRange,
  parseClipTimeToSeconds,
  resolveActiveAyahFromTime,
  saveCustomYouTubeClips,
  splitTextByHighlight,
  upsertTimelineCue,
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
  assert.equal(seed.reciter_name, 'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์');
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

test('normalizeReciterName merges parenthesized English alias into canonical Sheikh name', () => {
  assert.equal(
    normalizeReciterName('เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์ (Abdullah Humaid)'),
    'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์'
  );
  assert.equal(
    normalizeReciterName('  เชค มุฮัมมัด อัล-มุฮัยซินีย์ (Al-Muhaisny)  '),
    'เชค มุฮัมมัด อัล-มุฮัยซินีย์ (Al-Muhaisny)'
  );
  assert.equal(normalizeReciterName('   '), 'ไม่ระบุชื่อกอรี');
});

test('buildYouTubeReciterOptions and buildReciterFilterList merge aliases and sort reciters by most clips first', () => {
  const audioReciters = [
    { nameTh: DEFAULT_AUDIO_RECITER_NAMES[0] },
    { nameTh: DEFAULT_AUDIO_RECITER_NAMES[2] },
  ];
  const clips = [
    { reciter_name: 'เชค มุฮัมมัด อัล-มุฮัยซินีย์' },
    { reciter_name: DEFAULT_AUDIO_RECITER_NAMES[2] },
    { reciter_name: DEFAULT_AUDIO_RECITER_NAMES[2] },
    { reciter_name: DEFAULT_AUDIO_RECITER_NAMES[2] },
    { reciter_name: 'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์ (Abdullah Humaid)' },
    { reciter_name: DEFAULT_AUDIO_RECITER_NAMES[0] },
    { reciter_name: 'ไม่ระบุชื่อกอรี' },
  ];

  const options = buildYouTubeReciterOptions(audioReciters, clips);
  assert.deepEqual(options.audioReciterNames, [
    DEFAULT_AUDIO_RECITER_NAMES[0],
    DEFAULT_AUDIO_RECITER_NAMES[2],
  ]);
  assert.deepEqual(options.extraReciterNames, ['เชค มุฮัมมัด อัล-มุฮัยซินีย์']);

  const filters = buildReciterFilterList(clips, audioReciters);
  assert.deepEqual(filters, [
    { reciterName: DEFAULT_AUDIO_RECITER_NAMES[2], count: 3, hasAudio: true },
    { reciterName: DEFAULT_AUDIO_RECITER_NAMES[0], count: 2, hasAudio: true },
    { reciterName: 'เชค มุฮัมมัด อัล-มุฮัยซินีย์', count: 1, hasAudio: false },
    { reciterName: 'ไม่ระบุชื่อกอรี', count: 1, hasAudio: false },
  ]);
});

test('filterYouTubeClips filters by canonical Sheikh name and search query across surah, ayah, and tag', () => {
  const sampleClips = [
    {
      id: 'c1',
      reciter_name: 'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์',
      tag: 'Emotional',
      surah: 39,
      ayah_start: 53,
      ayah_end: 75,
      youtube_id: '0ELscsxEYdc',
      isCustom: false,
    },
    {
      id: 'c2',
      reciter_name: 'เชค ยาซิร อัด-เดาซะรีย์',
      tag: 'Taraweeh',
      surah: 2,
      ayah_start: 284,
      ayah_end: 286,
      youtube_id: 'dQw4w9WgXcQ',
      isCustom: true,
    },
  ];
  const surahsByNum = new Map([
    [
      39,
      {
        number: 39,
        nameTh: 'อัซ-ซุมัร',
        nameEn: 'Az-Zumar',
        nameAr: 'الزمر',
        meaningTh: 'หมวดหมู่',
      },
    ],
    [
      2,
      {
        number: 2,
        nameTh: 'อัล-บะเกาะเราะฮ์',
        nameEn: 'Al-Baqarah',
        nameAr: 'البقرة',
        meaningTh: 'วัวตัวเมีย',
      },
    ],
  ]);

  assert.equal(
    filterYouTubeClips(sampleClips, {
      reciter: 'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์',
      surahsByNum,
    }).length,
    1
  );
  assert.equal(
    filterYouTubeClips(sampleClips, { query: 'บะเกาะเราะฮ์', surahsByNum })[0]?.id,
    'c2'
  );
  assert.equal(
    filterYouTubeClips(sampleClips, { query: '2:284', surahsByNum })[0]?.id,
    'c2'
  );
  assert.equal(
    filterYouTubeClips(sampleClips, { query: 'emotional', surahsByNum })[0]?.id,
    'c1'
  );
});

test('parseAndValidateAyahRange validates iPad-friendly string inputs without mid-edit clamping', () => {
  assert.deepEqual(parseAndValidateAyahRange('', '', 286), {
    ok: true,
    ayahStart: 1,
    ayahEnd: 1,
  });
  assert.deepEqual(parseAndValidateAyahRange('12', '19', 286), {
    ok: true,
    ayahStart: 12,
    ayahEnd: 19,
  });
  assert.deepEqual(parseAndValidateAyahRange('12', '', 286), {
    ok: true,
    ayahStart: 12,
    ayahEnd: 12,
  });

  const endBeforeStart = parseAndValidateAyahRange('12', '5', 286);
  assert.equal(endBeforeStart.ok, false);

  const endOverMax = parseAndValidateAyahRange('12', '20', 19);
  assert.equal(endOverMax.ok, false);

  const startOverMax = parseAndValidateAyahRange('8', '8', 7);
  assert.equal(startOverMax.ok, false);
});

test('YouTubeClipsModal uses select reciter picker, unrestricted numeric ayah inputs, and submit validation', () => {
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeClipsModal.tsx'),
    'utf-8'
  );
  assert.match(modalSrc, /CUSTOM_RECITER_OPTION/);
  assert.match(modalSrc, /buildYouTubeReciterOptions/);
  assert.match(modalSrc, /inputMode="numeric"/);
  assert.match(modalSrc, /parseAndValidateAyahRange/);
  assert.equal(modalSrc.includes('Math.max(ayahStart'), false);
  assert.equal(modalSrc.includes('คลิปของฉัน'), false);
});

test('YouTube clip editing, range translation toggle, and Reader/Tafsir navigation are wired cleanly', () => {
  assert.deepEqual(buildClipAyahNumbers(9, 12), [9, 10, 11, 12]);
  assert.deepEqual(buildClipAyahNumbers(9, 9), [9]);

  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeClipsModal.tsx'),
    'utf-8'
  );
  const playerSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeMushafPlayerBar.tsx'),
    'utf-8'
  );
  const mushafSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/MushafView.tsx'),
    'utf-8'
  );
  const dashboardSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/quran/QuranDashboardView.tsx'),
    'utf-8'
  );

  assert.match(modalSrc, /initialEditingClip/);
  assert.match(modalSrc, /populateFormForEdit/);
  assert.match(modalSrc, /แก้ไขคลิป/);
  assert.match(playerSrc, /onToggleTranslation/);
  assert.match(playerSrc, /onOpenReader/);
  assert.match(playerSrc, /onEditClip/);
  assert.match(mushafSrc, /showYtClipTranslation/);
  assert.match(mushafSrc, /ytClipAyahs/);
  assert.match(mushafSrc, /editingYtClip/);
  assert.match(mushafSrc, /handleOpenActiveYtClipInReader/);
  assert.match(dashboardSrc, /editingYtClip/);
  assert.match(dashboardSrc, /buildClipAyahNumbers/);
});

test('partial-ayah clip normalization, word bounds, splitTextByHighlight, and sync round-trip', () => {
  const normalized = normalizeYouTubeClip({
    id: 'yt_partial_1',
    reciter_name: 'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์',
    tag: 'Tilawah',
    surah: 2,
    ayah_start: 255,
    ayah_end: 257,
    youtube_id: '0ELscsxEYdc',
    start_word: 3,
    end_word: 5,
    custom_translations: {
      '255': '...อัลลอฮ์ ไม่มีพระเจ้าอื่นใดนอกจากพระองค์...',
      '257': 'อัลลอฮ์ทรงเป็นผู้คุ้มครอง...',
      '254': 'out of range',
      '256': '   ',
    },
  });

  assert.ok(normalized);
  assert.equal(normalized.start_word, 3);
  assert.equal(normalized.end_word, 5);
  assert.deepEqual(normalized.custom_translations, {
    '255': '...อัลลอฮ์ ไม่มีพระเจ้าอื่นใดนอกจากพระองค์...',
    '257': 'อัลลอฮ์ทรงเป็นผู้คุ้มครอง...',
  });
  assert.equal(hasClipPartialAyah(normalized), true);
  assert.equal(hasClipPartialAyah({}), false);

  // Single-ayah partial bounds
  const singleClip = { ayah_start: 255, ayah_end: 255, start_word: 2, end_word: 6 };
  assert.deepEqual(getClipAyahWordBounds(singleClip, 255, 10), {
    startWord: 2,
    endWord: 6,
    isPartial: true,
    includeEndMarker: false,
  });

  // Multi-ayah bounds (start partial, middle full, end partial)
  assert.deepEqual(getClipAyahWordBounds(normalized, 255, 10), {
    startWord: 3,
    endWord: 10,
    isPartial: true,
    includeEndMarker: true,
  });
  assert.deepEqual(getClipAyahWordBounds(normalized, 256, 12), {
    startWord: 0,
    endWord: 12,
    isPartial: false,
    includeEndMarker: true,
  });
  assert.deepEqual(getClipAyahWordBounds(normalized, 257, 10), {
    startWord: 0,
    endWord: 5,
    isPartial: true,
    includeEndMarker: false,
  });

  // splitTextByHighlight
  assert.deepEqual(
    splitTextByHighlight(
      'แท้จริง อัลลอฮ์ ไม่มีพระเจ้าอื่นใดนอกจากพระองค์ ผู้ทรงมีชีวิตนิรันดร์',
      '...อัลลอฮ์ ไม่มีพระเจ้าอื่นใดนอกจากพระองค์...'
    ),
    {
      before: 'แท้จริง ',
      match: 'อัลลอฮ์ ไม่มีพระเจ้าอื่นใดนอกจากพระองค์',
      after: ' ผู้ทรงมีชีวิตนิรันดร์',
    }
  );
  assert.equal(splitTextByHighlight('ข้อความเต็ม', 'ไม่พบในข้อความ'), null);

  // Sync round-trip preserves partial fields
  const local: LocalSyncState = {
    hifzProgress: {},
    bookmarks: [],
    customYtClips: [],
    readingLog: createEmptyReadingLog(),
    lastRead: { surah: 1, ayah: 1, timestamp: 1 },
    mushafPage: { page: 1, updatedAt: 1 },
    tombstones: {},
  };
  const remoteRec = makeYouTubeClipRecord('yt_partial_1', normalized, 'dev-b', 5000);
  const merged = mergeRemoteRecords(local, [remoteRec]);
  assert.equal(merged.changed, true);
  assert.equal(merged.next.customYtClips?.[0]?.start_word, 3);
  assert.equal(merged.next.customYtClips?.[0]?.end_word, 5);
  assert.equal(
    merged.next.customYtClips?.[0]?.custom_translations?.['255'],
    '...อัลลอฮ์ ไม่มีพระเจ้าอื่นใดนอกจากพระองค์...'
  );
});

test('YouTubeClipsModal and MushafView wire partial-ayah slicing and full-ayah partial highlight mode', () => {
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeClipsModal.tsx'),
    'utf-8'
  );
  const mushafSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/MushafView.tsx'),
    'utf-8'
  );

  assert.match(modalSrc, /คลิปนี้ไม่เต็มอายะฮ์/);
  assert.match(modalSrc, /sliceThaiTranslation/);
  assert.match(modalSrc, /custom_translations/);
  assert.match(mushafSrc, /showFullPartialAyah/);
  assert.match(mushafSrc, /เปิดเต็มอายะฮ์ \(ไฮไลต์ส่วนคลิป\)/);
  assert.match(mushafSrc, /getClipAyahWordBounds/);
  assert.match(mushafSrc, /splitTextByHighlight/);
});

test('multi-ayah bookmark range inputs are iPad-friendly and YouTube clip rows are compact single-line without tag badges', () => {
  const mushafSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/MushafView.tsx'),
    'utf-8'
  );
  const readerSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/reader/ReaderView.tsx'),
    'utf-8'
  );
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeClipsModal.tsx'),
    'utf-8'
  );
  const playerSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeMushafPlayerBar.tsx'),
    'utf-8'
  );

  assert.match(mushafSrc, /handleBookmarkRangeEndInputChange/);
  assert.match(mushafSrc, /parseAndValidateAyahRange/);
  assert.match(mushafSrc, /inputMode="numeric"/);
  assert.equal(mushafSrc.includes('handleRangeEndChange(Number('), false);

  assert.match(readerSrc, /parseAndValidateAyahRange/);
  assert.match(readerSrc, /inputMode="numeric"/);

  assert.equal(modalSrc.includes('{clip.tag}'), false);
  assert.match(modalSrc, /whitespace-nowrap/);
  assert.equal(playerSrc.includes('{clip.tag}'), false);
  assert.match(playerSrc, /whitespace-nowrap/);
});

test('parseClipTimeToSeconds and formatSecondsToClipTime handle hh:mm:ss, mm:ss, plain seconds, and validation', () => {
  assert.deepEqual(parseClipTimeToSeconds(''), { ok: true, seconds: undefined });
  assert.deepEqual(parseClipTimeToSeconds('   '), { ok: true, seconds: undefined });

  // hh:mm:ss
  assert.deepEqual(parseClipTimeToSeconds('00:00:00'), { ok: true, seconds: 0 });
  assert.deepEqual(parseClipTimeToSeconds('00:01:30'), { ok: true, seconds: 90 });
  assert.deepEqual(parseClipTimeToSeconds('01:02:03'), { ok: true, seconds: 3723 });
  assert.deepEqual(parseClipTimeToSeconds('2:5:9'), { ok: true, seconds: 7509 });

  // mm:ss (xx:yy -> mm:ss)
  assert.deepEqual(parseClipTimeToSeconds('01:30'), { ok: true, seconds: 90 });
  assert.deepEqual(parseClipTimeToSeconds('00:45'), { ok: true, seconds: 45 });
  assert.deepEqual(parseClipTimeToSeconds('12:05'), { ok: true, seconds: 725 });

  // Plain integer seconds fallback
  assert.deepEqual(parseClipTimeToSeconds('45'), { ok: true, seconds: 45 });
  assert.deepEqual(parseClipTimeToSeconds('0'), { ok: true, seconds: 0 });

  // Invalid inputs
  assert.equal(parseClipTimeToSeconds('01:60').ok, false);
  assert.equal(parseClipTimeToSeconds('00:60:00').ok, false);
  assert.equal(parseClipTimeToSeconds('00:01:60').ok, false);
  assert.equal(parseClipTimeToSeconds('1:2:3:4').ok, false);
  assert.equal(parseClipTimeToSeconds('abc').ok, false);
  assert.equal(parseClipTimeToSeconds('-5').ok, false);

  // formatSecondsToClipTime
  assert.equal(formatSecondsToClipTime(undefined), '');
  assert.equal(formatSecondsToClipTime(-1), '');
  assert.equal(formatSecondsToClipTime(0), '00:00:00');
  assert.equal(formatSecondsToClipTime(8), '00:00:08');
  assert.equal(formatSecondsToClipTime(90), '00:01:30');
  assert.equal(formatSecondsToClipTime(3723), '01:02:03');
});

test('filterSurahsByQuery matches Thai name, English name, Arabic name, and number with exact match first', () => {
  const sampleSurahs = [
    {
      number: 1,
      nameTh: 'อัล-ฟาติฮะฮ์',
      nameEn: 'Al-Fatihah',
      nameAr: 'الفاتحة',
      meaningTh: 'ปฐมบท',
    },
    {
      number: 2,
      nameTh: 'อัล-บะเกาะเราะฮ์',
      nameEn: 'Al-Baqarah',
      nameAr: 'البقرة',
      meaningTh: 'วัวตัวเมีย',
    },
    {
      number: 17,
      nameTh: 'อัล-อิสรออ์',
      nameEn: 'Al-Isra',
      nameAr: 'الإسراء',
      meaningTh: 'การเดินทางกลางคืน',
    },
    {
      number: 21,
      nameTh: 'อัล-อัมบิยาอ์',
      nameEn: 'Al-Anbiya',
      nameAr: 'الأنبياء',
      meaningTh: 'บรรดานบี',
    },
    {
      number: 114,
      nameTh: 'อัน-นาส',
      nameEn: 'An-Nas',
      nameAr: 'الناس',
      meaningTh: 'มนุษยชาติ',
    },
  ];

  assert.equal(filterSurahsByQuery(sampleSurahs, '').length, 5);
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, 'อิสรออ์').map((s) => s.number),
    [17]
  );
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, 'อัลอิสรออ์').map((s) => s.number),
    [17]
  );
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, 'isra').map((s) => s.number),
    [17]
  );
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, 'Al-Baqarah').map((s) => s.number),
    [2]
  );
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, 'baqarah').map((s) => s.number),
    [2]
  );
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, '17').map((s) => s.number),
    [17]
  );
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, '1').map((s) => s.number),
    [1, 17, 114, 21]
  );
  assert.deepEqual(
    filterSurahsByQuery(sampleSurahs, 'الإسراء').map((s) => s.number),
    [17]
  );
});

test('YouTubeClipsModal uses hh:mm:ss/mm:ss time textboxes and searchable Surah picker', () => {
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeClipsModal.tsx'),
    'utf-8'
  );

  assert.match(modalSrc, /parseClipTimeToSeconds/);
  assert.match(modalSrc, /formatSecondsToClipTime/);
  assert.match(modalSrc, /filterSurahsByQuery/);
  assert.match(modalSrc, /hh:mm:ss/);
  assert.match(modalSrc, /ค้นหาหรือเลือกซูเราะฮ์/);
  assert.equal(modalSrc.includes('type="number"'), false);
});

test('groupClipAyahsIntoTranslationChunks interleaves Thai translations whenever Arabic exceeds 2 lines (e.g. Surah 17:22-27)', () => {
  const s17 = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/quran/surah-17.json'), 'utf-8')
  ) as { ayahs: Array<{ number: number; arabic: string }> };
  const s1 = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/quran/surah-1.json'), 'utf-8')
  ) as { ayahs: Array<{ number: number; arabic: string }> };
  const s2 = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/quran/surah-2.json'), 'utf-8')
  ) as { ayahs: Array<{ number: number; arabic: string }> };

  const ayahs17 = s17.ayahs.filter((a) => a.number >= 22 && a.number <= 27);
  const ayah22 = ayahs17[0];
  assert.ok(estimateArabicAyahLines(ayah22.arabic, { containerWidth: 700, fontSize: 28 }) < 1);

  const items17 = ayahs17.map((a) => ({
    ayahNumber: a.number,
    visibleArabicText: a.arabic,
    data: a,
  }));

  // Desktop / iPad width: 22+23 > 2 lines, 24+25 > 2 lines, 26+27 > 2 lines
  const desktopChunks = groupClipAyahsIntoTranslationChunks(items17, {
    containerWidth: 700,
    fontSize: 28,
    maxLines: 2,
  });
  assert.deepEqual(
    desktopChunks.map((c) => c.ayahNumbers),
    [
      [22, 23],
      [24, 25],
      [26, 27],
    ]
  );

  // Narrow mobile width: 22+23 flushes together, while 24, 25, 26, 27 each exceed 2 lines
  const mobileChunks = groupClipAyahsIntoTranslationChunks(items17, {
    containerWidth: 330,
    fontSize: 26,
    maxLines: 2,
  });
  assert.deepEqual(
    mobileChunks.map((c) => c.ayahNumbers),
    [[22, 23], [24], [25], [26], [27]]
  );

  // Short clip <= 2 lines stays in one chunk
  const shortItems = s1.ayahs
    .filter((a) => a.number >= 1 && a.number <= 3)
    .map((a) => ({ ayahNumber: a.number, visibleArabicText: a.arabic, data: a }));
  const shortChunks = groupClipAyahsIntoTranslationChunks(shortItems, {
    containerWidth: 700,
    fontSize: 28,
    maxLines: 2,
  });
  assert.deepEqual(
    shortChunks.map((c) => c.ayahNumbers),
    [[1, 2, 3]]
  );

  // Single long ayah (2:255) flushes cleanly as one chunk > 2 lines
  const ayah255 = s2.ayahs.find((a) => a.number === 255)!;
  const singleLongChunks = groupClipAyahsIntoTranslationChunks(
    [{ ayahNumber: 255, visibleArabicText: ayah255.arabic, data: ayah255 }],
    { containerWidth: 700, fontSize: 28, maxLines: 2 }
  );
  assert.deepEqual(
    singleLongChunks.map((c) => c.ayahNumbers),
    [[255]]
  );
  assert.ok(singleLongChunks[0].estimatedLines > 2);
});

test('MushafView wires interleaved clip translation chunking while preserving continuous Mushaf invariants', () => {
  const mushafSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/MushafView.tsx'),
    'utf-8'
  );

  assert.match(mushafSrc, /groupClipAyahsIntoTranslationChunks/);
  assert.match(mushafSrc, /isInterleavedYtTranslation/);
  assert.match(mushafSrc, /mushafCardRef/);
  assert.match(mushafSrc, /markAyahsRead\(keys,\s*\{\s*countReReads:\s*true\s*\}\)/);
  assert.equal(mushafSrc.includes('whitespace-nowrap'), false);
  assert.equal(mushafSrc.includes('top-1/2 -translate-y-1/2'), false);

  const playerSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeMushafPlayerBar.tsx'),
    'utf-8'
  );
  assert.match(playerSrc, /rangeMarkedComplete/);
  assert.match(playerSrc, /อ่านแล้ว/);
  assert.match(playerSrc, /บันทึกแล้ว/);
  assert.match(playerSrc, /ตั้งจังหวะ/);
  assert.match(playerSrc, /onCaptureSyncAyah/);
});

test('recitation_timeline supports repeated/rewound ayahs, word-length weights, and sync round-trip', () => {
  // 1) Timeline cues with single-ayah repeat and multi-ayah rewind
  let timeline = upsertTimelineCue([], 0, 22);
  timeline = upsertTimelineCue(timeline, 12.4, 23);
  timeline = upsertTimelineCue(timeline, 45.0, 23); // repeated 23
  timeline = upsertTimelineCue(timeline, 70.0, 24);
  timeline = upsertTimelineCue(timeline, 85.0, 22); // rewound back to 22
  timeline = upsertTimelineCue(timeline, 96.0, 23); // followed by 23 again

  const clipWithTimeline = normalizeYouTubeClip({
    id: 'yt_17_22_24_timeline',
    reciter_name: 'เชค ยาซิร อัด-เดาซะรีย์',
    tag: 'Tilawah',
    surah: 17,
    ayah_start: 22,
    ayah_end: 24,
    youtube_id: 'dQw4w9WgXcQ',
    start_sec: 0,
    end_sec: 120,
    recitation_timeline: timeline,
  });
  assert.ok(clipWithTimeline);
  assert.equal(clipWithTimeline.recitation_timeline?.length, 6);

  assert.equal(resolveActiveAyahFromTime(clipWithTimeline, 5, 120).activeAyah, 22);
  assert.equal(resolveActiveAyahFromTime(clipWithTimeline, 20, 120).activeAyah, 23);
  assert.equal(resolveActiveAyahFromTime(clipWithTimeline, 55, 120).activeAyah, 23);
  assert.equal(resolveActiveAyahFromTime(clipWithTimeline, 75, 120).activeAyah, 24);
  assert.deepEqual(resolveActiveAyahFromTime(clipWithTimeline, 90, 120), {
    activeAyah: 22,
    completedAyahs: [23, 24],
    reachedEnd: false,
  });
  assert.deepEqual(resolveActiveAyahFromTime(clipWithTimeline, 100, 120), {
    activeAyah: 23,
    completedAyahs: [22, 24],
    reachedEnd: false,
  });

  // 2) Normalization filters out-of-range ayahs and sorts by sec
  const cleaned = normalizeRecitationTimeline(
    [
      { sec: 30, ayah: 24 },
      { sec: 10, ayah: 22 },
      { sec: 20, ayah: 99 }, // out of range
      { sec: -5, ayah: 23 }, // negative sec
    ],
    22,
    24
  );
  assert.deepEqual(cleaned, [
    { sec: 10, ayah: 22 },
    { sec: 30, ayah: 24 },
  ]);

  // 3) Word-length weighted fallback gives longer ayahs proportionally more time
  const s17 = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/quran/surah-17.json'), 'utf-8')
  ) as { ayahs: Array<{ number: number; arabic: string }> };
  const weights = computeAyahWordWeights(s17.ayahs, 22, 24);
  assert.ok(weights[23] > weights[22] * 2);

  const weightedClip = {
    ayah_start: 22,
    ayah_end: 24,
    start_sec: 0,
    end_sec: 100,
  };
  // With uniform pacing 100s / 3 = 33.3s each, at t=25s active would still be 22.
  // With word weights, short ayah 22 finishes before 25s so active is already 23!
  assert.equal(resolveActiveAyahFromTime(weightedClip, 25, 100).activeAyah, 22);
  assert.equal(resolveActiveAyahFromTime(weightedClip, 25, 100, weights).activeAyah, 23);

  // 4) Sync round-trip preserves recitation_timeline
  const local: LocalSyncState = {
    hifzProgress: {},
    bookmarks: [],
    customYtClips: [],
    readingLog: createEmptyReadingLog(),
    lastRead: { surah: 1, ayah: 1, timestamp: 1 },
    mushafPage: { page: 1, updatedAt: 1 },
    tombstones: {},
  };
  const remoteRec = makeYouTubeClipRecord(
    clipWithTimeline.id,
    clipWithTimeline,
    'dev-b',
    8000
  );
  const merged = mergeRemoteRecords(local, [remoteRec]);
  assert.equal(merged.changed, true);
  assert.deepEqual(
    merged.next.customYtClips?.[0]?.recitation_timeline,
    clipWithTimeline.recitation_timeline
  );

  // 5) Structural wiring across MushafView and YouTubeClipsModal
  const mushafSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/MushafView.tsx'),
    'utf-8'
  );
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeClipsModal.tsx'),
    'utf-8'
  );
  assert.match(mushafSrc, /computeAyahWordWeights/);
  assert.match(mushafSrc, /upsertTimelineCue/);
  assert.match(mushafSrc, /โหมดตั้งจังหวะ/);
  assert.match(mushafSrc, /formatClipTranslationReference/);
  assert.match(modalSrc, /normalizeRecitationTimeline/);
  assert.match(modalSrc, /จังหวะอายะฮ์ \(Timeline/);
  assert.equal(modalSrc.includes('type="number"'), false);

  const playerSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/YouTubeMushafPlayerBar.tsx'),
    'utf-8'
  );
  assert.match(playerSrc, /เริ่มเล่นจากต้น/);
  assert.match(playerSrc, /getTimelineCueRelation/);
  assert.match(playerSrc, /\(ทวน\)/);
  assert.match(playerSrc, /\(ย้อน\)/);
  assert.match(playerSrc, /onUndoSyncCue/);
});

test('formatClipTranslationReference and getTimelineCueRelation format multi-ayah refs and cue relations cleanly', () => {
  assert.equal(formatClipTranslationReference(52, [44, 45, 46]), '(52:44-46)');
  assert.equal(formatClipTranslationReference(52, [44]), '(52:44)');
  assert.equal(formatClipTranslationReference(17, [23, 22]), '(17:22-23)');
  assert.equal(formatClipTranslationReference(17, []), '');

  const cues = [
    { sec: 0, ayah: 44 },
    { sec: 12, ayah: 45 },
    { sec: 25, ayah: 45 },
    { sec: 40, ayah: 44 },
    { sec: 55, ayah: 46 },
  ];
  assert.deepEqual(
    cues.map((_, i) => getTimelineCueRelation(cues, i)),
    ['start', 'next', 'repeat', 'rewind', 'next']
  );
});

test('Hybrid Timeline automatically fills leading, middle, and trailing ayah gaps while preserving repeats and rewinds', () => {
  // 1) Leading + middle + trailing gaps: clip 53..75 (start 10s, end 240s), sparse cues 54, 57, 60
  const sparseClip = {
    ayah_start: 53,
    ayah_end: 75,
    start_sec: 10,
    end_sec: 240,
    recitation_timeline: [
      { sec: 25, ayah: 54 },
      { sec: 60, ayah: 57 },
      { sec: 100, ayah: 60 },
    ],
  };

  assert.equal(resolveActiveAyahFromTime(sparseClip, 10, 240).activeAyah, 53);
  assert.equal(resolveActiveAyahFromTime(sparseClip, 25, 240).activeAyah, 54);
  const mid1 = resolveActiveAyahFromTime(sparseClip, 48, 240).activeAyah;
  assert.ok(mid1 === 55 || mid1 === 56, `expected 55 or 56, got ${mid1}`);
  assert.equal(resolveActiveAyahFromTime(sparseClip, 60, 240).activeAyah, 57);
  const mid2 = resolveActiveAyahFromTime(sparseClip, 86, 240).activeAyah;
  assert.ok(mid2 === 58 || mid2 === 59, `expected 58 or 59, got ${mid2}`);
  const trailing = resolveActiveAyahFromTime(sparseClip, 180, 240).activeAyah;
  assert.ok(trailing > 60 && trailing < 75, `expected trailing 61..74, got ${trailing}`);
  assert.equal(resolveActiveAyahFromTime(sparseClip, 239.6, 240).activeAyah, 75);

  // 2) Single cue starting mid-clip (e.g. set only ayah 58 at 60s for clip 53..75)
  const midOnlyClip = {
    ayah_start: 53,
    ayah_end: 75,
    start_sec: 0,
    end_sec: 230,
    recitation_timeline: [{ sec: 60, ayah: 58 }],
  };
  assert.equal(resolveActiveAyahFromTime(midOnlyClip, 0, 230).activeAyah, 53);
  assert.equal(resolveActiveAyahFromTime(midOnlyClip, 59, 230).activeAyah, 57);
  assert.equal(resolveActiveAyahFromTime(midOnlyClip, 60, 230).activeAyah, 58);
  assert.ok(resolveActiveAyahFromTime(midOnlyClip, 150, 230).activeAyah > 58);

  // 3) First few cues only (53, 54, 55) continues automatically after 55 through 75
  const headOnlyClip = {
    ayah_start: 53,
    ayah_end: 75,
    start_sec: 0,
    end_sec: 220,
    recitation_timeline: [
      { sec: 0, ayah: 53 },
      { sec: 10, ayah: 54 },
      { sec: 20, ayah: 55 },
    ],
  };
  assert.equal(resolveActiveAyahFromTime(headOnlyClip, 21, 220).activeAyah, 55);
  assert.ok(resolveActiveAyahFromTime(headOnlyClip, 120, 220).activeAyah > 60);

  // 4) Repeat & rewind cues are never broken by interpolation
  const repeatRewindClip = {
    ayah_start: 53,
    ayah_end: 65,
    start_sec: 0,
    end_sec: 160,
    recitation_timeline: [
      { sec: 50, ayah: 57 },
      { sec: 70, ayah: 57 }, // repeat 57
      { sec: 90, ayah: 60 }, // interpolates 58, 59 between 70..90
      { sec: 110, ayah: 55 }, // rewind to 55 (stays 60 between 90..110)
    ],
  };
  const expanded = expandRecitationTimeline(repeatRewindClip.recitation_timeline, {
    ayahStart: 53,
    ayahEnd: 65,
    startSec: 0,
    effectiveEnd: 160,
  });
  assert.equal(expanded[0].ayah, 53);
  assert.equal(resolveActiveAyahFromTime(repeatRewindClip, 60, 160).activeAyah, 57);
  assert.equal(resolveActiveAyahFromTime(repeatRewindClip, 75, 160).activeAyah, 57);
  assert.equal(resolveActiveAyahFromTime(repeatRewindClip, 100, 160).activeAyah, 60);
  assert.equal(resolveActiveAyahFromTime(repeatRewindClip, 112, 160).activeAyah, 55);
  assert.ok(resolveActiveAyahFromTime(repeatRewindClip, 145, 160).activeAyah > 55);
});
