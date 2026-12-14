import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildSheikhMissingSurahFallbackReason,
  buildSheikhTrackFallbackReason,
  getSheikhFallbackReciterConfig,
  getSheikhFallbackSurahUrl,
  isTrackSegmentComplete,
  SHEIKH_FALLBACK_CDN_BASE,
  SHEIKH_FALLBACK_RECITER_ID,
  SHEIKH_FALLBACK_RECITER_NAME_EN,
  SHEIKH_FALLBACK_RECITER_NAME_TH,
  SHEIKH_MISSING_SURAHS,
  SURAH_31_LUQMAN_FALLBACK_END_SEC,
} from '../src/lib/sheikhFallbackAudio.ts';
import type { ReciterConfig, SheikhManifest } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('reciters.json configures Ahmad bin Ali Al-Hudhaify on server8.mp3quran.net/ahmad_huth', () => {
  const raw = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'audio', 'reciters.json'), 'utf8')
  ) as { reciters: ReciterConfig[] };

  const hudhaify = raw.reciters.find((r) => r.id === SHEIKH_FALLBACK_RECITER_ID);
  assert.ok(hudhaify, 'ahmad-al-hudhaify must exist in reciters.json');
  assert.equal(hudhaify.nameTh, SHEIKH_FALLBACK_RECITER_NAME_TH);
  assert.equal(hudhaify.nameEn, SHEIKH_FALLBACK_RECITER_NAME_EN);
  assert.equal(hudhaify.mode, 'surah');
  assert.equal(hudhaify.baseUrl, SHEIKH_FALLBACK_CDN_BASE);
  assert.equal(hudhaify.isPartial, false);

  const sheikh = raw.reciters.find((r) => r.id === 'sheikh-abdallah-humeid');
  assert.ok(sheikh);
  assert.ok(sheikh.styleTh.includes(SHEIKH_FALLBACK_RECITER_NAME_TH));
});

test('sheikh-abdallah-humeid.json covers 92 surahs, maps 22 missing surahs to ahmad_huth, and configures Surah 31 segment handoff', () => {
  const manifest = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, 'public', 'data', 'audio', 'sheikh-abdallah-humeid.json'),
      'utf8'
    )
  ) as SheikhManifest;

  const coveredSurahs = Object.keys(manifest.surahs)
    .map(Number)
    .sort((a, b) => a - b);
  assert.equal(coveredSurahs.length, 92);
  assert.equal(manifest.coveredSurahsCount, 92);

  const missing: number[] = [];
  for (let s = 1; s <= 114; s++) {
    if (!coveredSurahs.includes(s)) missing.push(s);
  }
  assert.deepEqual(missing, [...SHEIKH_MISSING_SURAHS]);
  assert.deepEqual(manifest.missingSurahs, [...SHEIKH_MISSING_SURAHS]);
  assert.equal(missing.length, 22);

  assert.equal(manifest.fallbackReciter?.id, SHEIKH_FALLBACK_RECITER_ID);
  assert.equal(manifest.fallbackReciter?.nameTh, SHEIKH_FALLBACK_RECITER_NAME_TH);
  assert.equal(manifest.fallbackReciter?.nameEn, SHEIKH_FALLBACK_RECITER_NAME_EN);
  assert.equal(manifest.fallbackReciter?.baseUrl, SHEIKH_FALLBACK_CDN_BASE);

  for (const s of missing) {
    const expectedUrl = `https://server8.mp3quran.net/ahmad_huth/${String(s).padStart(3, '0')}.mp3`;
    assert.equal(getSheikhFallbackSurahUrl(s), expectedUrl);
  }

  const luqmanTracks = manifest.surahs['31'];
  assert.ok(Array.isArray(luqmanTracks) && luqmanTracks.length === 2);

  const intro = luqmanTracks[0];
  assert.equal(intro.id, '031-fallback-1-11');
  assert.equal(intro.remoteUrl, 'https://server8.mp3quran.net/ahmad_huth/031.mp3');
  assert.equal(intro.startSec, 0);
  assert.equal(intro.endSec, SURAH_31_LUQMAN_FALLBACK_END_SEC);
  assert.equal(intro.isFallback, true);
  assert.equal(intro.fallbackReciterId, SHEIKH_FALLBACK_RECITER_ID);
  assert.equal(intro.fallbackReciterNameTh, SHEIKH_FALLBACK_RECITER_NAME_TH);
  assert.equal(intro.fallbackReciterNameEn, SHEIKH_FALLBACK_RECITER_NAME_EN);

  const main = luqmanTracks[1];
  assert.equal(main.id, '031-1');
  assert.equal(main.filename, '031.-Surat-Luqmaan-2.mp3');
  assert.equal(Boolean(main.isFallback), false);

  assert.equal(isTrackSegmentComplete(intro, 162.5), false);
  assert.equal(isTrackSegmentComplete(intro, 162.6), true);
  assert.equal(isTrackSegmentComplete(main, 300), false);

  const trackReason = buildSheikhTrackFallbackReason(31, intro);
  assert.ok(trackReason && trackReason.includes(SHEIKH_FALLBACK_RECITER_NAME_TH));

  const missingReason = buildSheikhMissingSurahFallbackReason(4);
  assert.ok(missingReason.includes(SHEIKH_FALLBACK_RECITER_NAME_TH));
});

test('AudioContext and UI wire Sheikh fallback audio to Ahmad bin Ali Al-Hudhaify without legacy fallback routing', () => {
  const fallbackRec = getSheikhFallbackReciterConfig([], null);
  assert.equal(fallbackRec.id, SHEIKH_FALLBACK_RECITER_ID);
  assert.equal(fallbackRec.baseUrl, SHEIKH_FALLBACK_CDN_BASE);
  assert.equal(fallbackRec.mode, 'surah');

  const audioCtxSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'context', 'AudioContext.tsx'),
    'utf8'
  );
  assert.ok(audioCtxSrc.includes('getSheikhFallbackSurahUrl'));
  assert.ok(audioCtxSrc.includes('getSheikhFallbackReciterConfig'));
  assert.ok(audioCtxSrc.includes('isTrackSegmentComplete'));
  assert.equal(audioCtxSrc.includes('yasser-dawsari'), false);

  const dockSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'layout', 'AudioDock.tsx'),
    'utf8'
  );
  assert.ok(dockSrc.includes('SHEIKH_FALLBACK_RECITER_NAME_TH'));

  const libSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'audio', 'AudioLibraryView.tsx'),
    'utf8'
  );
  assert.ok(libSrc.includes('SHEIKH_FALLBACK_RECITER_NAME_TH'));

  const viteSrc = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8');
  assert.match(viteSrc, /noorpath-layout-v\d+/);
});
