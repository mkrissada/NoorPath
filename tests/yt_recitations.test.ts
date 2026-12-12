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
  type YouTubeRecitationClip,
} from '../src/lib/ytRecitations.ts';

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
