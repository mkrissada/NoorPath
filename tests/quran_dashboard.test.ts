import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildDonutSegments,
  computeQuranReadVsHifzSummary,
  pickDailyAyahRef,
  sortQuranBookmarks,
} from '../src/lib/quranDashboard.ts';
import { createEmptyReadingLog } from '../src/lib/storage.ts';
import type { BookmarkItem, HifzProgressEntry, SurahMeta } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeSampleSurahs(): SurahMeta[] {
  return [
    {
      number: 1,
      nameAr: 'الفاتحة',
      nameEn: 'Al-Fatihah',
      nameTh: 'อัล-ฟาติฮะฮ์',
      meaningTh: 'อารัมภบท',
      revelationType: 'Meccan',
      ayahCount: 7,
      hasSheikhAbdallahAudio: true,
      sheikhTrackCount: 1,
      startPage: 1,
      endPage: 1,
    },
    {
      number: 2,
      nameAr: 'البقرة',
      nameEn: 'Al-Baqarah',
      nameTh: 'อัล-บะเกาะเราะฮ์',
      meaningTh: 'วัวตัวเมีย',
      revelationType: 'Medinan',
      ayahCount: 286,
      hasSheikhAbdallahAudio: true,
      sheikhTrackCount: 2,
      startPage: 2,
      endPage: 49,
    },
    {
      number: 112,
      nameAr: 'الإخلاص',
      nameEn: 'Al-Ikhlas',
      nameTh: 'อัล-อิคลาศ',
      meaningTh: 'ความบริสุทธิ์ใจ',
      revelationType: 'Meccan',
      ayahCount: 4,
      hasSheikhAbdallahAudio: true,
      sheikhTrackCount: 1,
      startPage: 604,
      endPage: 604,
    },
  ];
}

test('pickDailyAyahRef is deterministic per date, supports salt re-roll, and resolves valid surah/ayah', () => {
  const surahs = makeSampleSurahs();
  assert.equal(pickDailyAyahRef([], '2026-12-15'), null);

  const a1 = pickDailyAyahRef(surahs, '2026-12-15', 0);
  const a2 = pickDailyAyahRef(surahs, '2026-12-15', 0);
  assert.ok(a1);
  assert.deepEqual(a1, a2);

  const b1 = pickDailyAyahRef(surahs, '2026-12-16', 0);
  const s1 = pickDailyAyahRef(surahs, '2026-12-15', 1);
  assert.ok(b1 && s1);

  for (const picked of [a1, b1, s1]) {
    const meta = surahs.find((s) => s.number === picked.surah);
    assert.ok(meta, `surah ${picked.surah} should exist`);
    assert.ok(picked.ayah >= 1 && picked.ayah <= meta.ayahCount);
    assert.ok(picked.globalNumber >= 1 && picked.globalNumber <= 297);
  }

  assert.notDeepEqual(a1, s1);
});

test('computeQuranReadVsHifzSummary and buildDonutSegments respect khatm resetAt and Hifz statuses', () => {
  const surahs = makeSampleSurahs(); // total = 297
  const readingLog = createEmptyReadingLog();
  readingLog.khatm = {
    count: 1,
    completedAt: [1000],
    resetAt: 2000,
    updatedAt: 2000,
  };
  readingLog.readAyahs = {
    '1:1': 1500, // before resetAt -> ignored
    '1:2': 2500, // counted
    '1:3': 2600, // counted
    '2:1': 2700, // counted
  };

  const hifzProgress: Record<string, HifzProgressEntry> = {
    '1:1': { status: 'memorized', reviewCount: 2, lastReviewedAt: 2000 },
    '1:2': { status: 'memorized', reviewCount: 1, lastReviewedAt: 2100 },
    '1:3': { status: 'learning', reviewCount: 1, lastReviewedAt: 2200 },
    '1:4': { status: 'review', reviewCount: 1, lastReviewedAt: 2300 },
    '1:5': { status: 'none', reviewCount: 0, lastReviewedAt: 2300 },
    '1:6': { status: 'memorized', reviewCount: 1, lastReviewedAt: 2300, deleted: true },
  };

  const summary = computeQuranReadVsHifzSummary({
    readingLog,
    hifzProgress,
    surahsIndex: surahs,
  });

  assert.equal(summary.totalAyahs, 297);
  assert.equal(summary.readAyahs, 3);
  assert.equal(summary.memorizedAyahs, 2);
  assert.equal(summary.learningAyahs, 1);
  assert.equal(summary.reviewAyahs, 1);
  assert.equal(summary.inProgressHifzAyahs, 2);
  assert.equal(summary.khatmCount, 1);
  assert.equal(summary.readPercentOfQuran, 1);
  assert.equal(summary.memorizedPercentOfQuran, 0.7);

  const segments = buildDonutSegments(summary);
  assert.equal(segments.length, 3);
  assert.equal(segments[0].value, 3); // read
  assert.equal(segments[1].value, 2); // memorized
  assert.equal(segments[2].value, 2); // in_progress
  assert.equal(segments[0].percent, 42.9);

  // Empty state produces 0% across all segments
  const emptySummary = computeQuranReadVsHifzSummary({
    readingLog: createEmptyReadingLog(),
    hifzProgress: {},
    surahsIndex: surahs,
  });
  const emptySegments = buildDonutSegments(emptySummary);
  assert.ok(emptySegments.every((s) => s.value === 0 && s.percent === 0));
});

test('Quran dashboard wiring connects App, HeaderBar, QuranDashboardView, and MushafView ytClipId handoff', () => {
  const appSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf-8');
  const appContextSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/context/AppContext.tsx'),
    'utf-8'
  );
  const headerBarSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/quran/QuranHeaderBar.tsx'),
    'utf-8'
  );
  const dashboardSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/quran/QuranDashboardView.tsx'),
    'utf-8'
  );
  const mushafSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/mushaf/MushafView.tsx'),
    'utf-8'
  );

  assert.match(appSrc, /QuranDashboardView/);
  assert.match(appSrc, /quranViewMode === 'dashboard'/);
  assert.match(appContextSrc, /useState<QuranViewMode>\('dashboard'\)/);
  assert.match(headerBarSrc, /onSelectDashboard/);
  assert.match(dashboardSrc, /อายะฮ์ประจำวัน/);
  assert.match(dashboardSrc, /อ่านล่าสุด/);
  assert.match(dashboardSrc, /บุ๊คมาร์คกุรอาน/);
  assert.match(dashboardSrc, /คลิป YouTube/);
  assert.equal(dashboardSrc.includes('คลิป YouTube ที่บันทึกไว้'), false);
  assert.equal(dashboardSrc.includes('แดชบอร์ดอัลกุรอาน'), false);
  assert.ok(
    dashboardSrc.indexOf('คลิป YouTube') < dashboardSrc.indexOf('บุ๊คมาร์คกุรอาน')
  );
  assert.equal(dashboardSrc.includes('{clip.tag}'), false);
  assert.match(dashboardSrc, /buildReciterFilterList/);
  assert.match(dashboardSrc, /filterYouTubeClips/);
  assert.match(dashboardSrc, /sortQuranBookmarks/);
  assert.match(dashboardSrc, /useState<QuranBookmarkSortMode>\('surah'\)/);
  assert.match(dashboardSrc, /<select[\s\S]*activeYtReciterFilter/);
  assert.equal(dashboardSrc.includes('ytScope'), false);
  assert.equal(dashboardSrc.includes('ของฉัน'), false);
  assert.match(dashboardSrc, /playAyah/);
  assert.match(dashboardSrc, /jumpToMushaf/);
  assert.match(mushafSrc, /pendingYtClipId/);
});

test('sortQuranBookmarks sorts by surah/ayah order by default and by recent when selected', () => {
  const bookmarks: BookmarkItem[] = [
    {
      id: 'b-hadith',
      type: 'hadith',
      title: 'Hadith 1',
      subtitle: 'Nawawi',
      note: '',
      createdAt: 9000,
    },
    {
      id: 'b-112-1',
      type: 'quran',
      title: 'Al-Ikhlas',
      subtitle: '112:1',
      surah: 112,
      ayah: 1,
      note: '',
      createdAt: 3000,
    },
    {
      id: 'b-2-255',
      type: 'quran',
      title: 'Ayat Kursi',
      subtitle: '2:255',
      surah: 2,
      ayah: 255,
      note: '',
      createdAt: 1000,
    },
    {
      id: 'b-2-1',
      type: 'quran',
      title: 'Al-Baqarah start',
      subtitle: '2:1',
      surah: 2,
      ayah: 1,
      note: '',
      createdAt: 2000,
    },
  ];

  const bySurah = sortQuranBookmarks(bookmarks);
  assert.deepEqual(
    bySurah.map((b) => b.id),
    ['b-2-1', 'b-2-255', 'b-112-1']
  );

  const byRecent = sortQuranBookmarks(bookmarks, 'recent');
  assert.deepEqual(
    byRecent.map((b) => b.id),
    ['b-112-1', 'b-2-1', 'b-2-255']
  );
});

test('QuranDashboardView includes QuranDashboardSearch and AppShell omits top-left Back button', () => {
  const quranDashboardSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/quran/QuranDashboardView.tsx'),
    'utf-8'
  );
  const quranSearchSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/quran/QuranDashboardSearch.tsx'),
    'utf-8'
  );
  const appShellSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/layout/AppShell.tsx'),
    'utf-8'
  );

  assert.match(quranDashboardSrc, /<QuranDashboardSearch/);
  assert.match(quranSearchSrc, /parseSurahAyahQuery/);
  assert.match(quranSearchSrc, /filterSurahsByQuery/);
  assert.match(quranSearchSrc, /runGlobalAppSearch/);
  assert.match(quranSearchSrc, /SurahAyahJumpCard/);

  assert.equal(appShellSrc.includes('showBackButton'), false);
  assert.equal(appShellSrc.includes('handleGoBack'), false);
  assert.equal(appShellSrc.includes('>Back<'), false);
});
