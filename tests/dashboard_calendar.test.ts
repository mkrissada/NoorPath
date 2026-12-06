import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createEmptyAthkarStats } from '../src/lib/athkarStats.ts';
import { HADITH_IMAN_SERIES_SEED } from '../src/lib/awammSeed.ts';
import {
  buildMonthlyActivityCalendar,
  buildUnified14DaySeries,
  formatThaiDateFull,
  parseYearMonth,
  shiftYearMonth,
} from '../src/lib/dashboardCalendar.ts';
import { createEmptyReadingLog } from '../src/lib/storage.ts';
import type { AwammEntry } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('shiftYearMonth and parseYearMonth handle month and year boundaries cleanly', () => {
  assert.deepEqual(parseYearMonth('2026-12-01'), { year: 2026, month: 12 });
  assert.deepEqual(shiftYearMonth(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(shiftYearMonth(2025, 12, 1), { year: 2026, month: 1 });
  assert.deepEqual(shiftYearMonth(2026, 5, -5), { year: 2025, month: 12 });
  assert.equal(formatThaiDateFull('2026-12-01'), '1 ธ.ค. 2569');
});

test('buildMonthlyActivityCalendar aligns Monday-first grid and combines 3 pillars across devices', () => {
  const readingLog = createEmptyReadingLog();
  readingLog.dailyByDevice = {
    '2026-12-01': { ipad: 18, phone: 12 }, // 30 ayahs
    '2026-12-02': { ipad: 5 }, // 5 ayahs
  };

  const athkarStats = createEmptyAthkarStats();
  athkarStats.daily = {
    '2026-12-01': {
      tapCount: 44,
      sabah_completed: true,
      masaa_completed: true,
      completedCategories: ['sabah', 'masaa'],
    },
    '2026-12-03': {
      tapCount: 10,
      sabah_completed: false,
      masaa_completed: false,
    },
  };

  const awammEntries: AwammEntry[] = [
    {
      id: 'w1',
      date: '2026-12-01',
      category: 'live_lecture',
      title: 'คุฏบะฮ์วันศุกร์',
      durationMinutes: 40,
      keyTakeaways: 'ตั๊กวา',
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: 'w2',
      date: '2026-12-04',
      category: 'book_reading',
      title: 'อ่านตัฟซีร',
      durationMinutes: 30,
      keyTakeaways: 'บทฟาติฮะฮ์',
      createdAt: 1100,
      updatedAt: 1100,
    },
  ];

  // December 2026: Dec 1 is Tuesday -> 1 leading padding day (Mon Nov 30)
  const calDec = buildMonthlyActivityCalendar({
    year: 2026,
    month: 12,
    readingLog,
    athkarStats,
    awammEntries,
    todayKey: '2026-12-01',
  });

  assert.equal(calDec.monthLabelTh, 'ธันวาคม 2569');
  assert.equal(calDec.cells.length % 7, 0);
  const inMonthDec = calDec.cells.filter((c) => c.inMonth);
  assert.equal(inMonthDec.length, 31);
  // First cell should be Monday Nov 30 (not in month)
  assert.equal(calDec.cells[0].inMonth, false);
  assert.equal(calDec.cells[0].dateKey, '2026-11-30');
  // Second cell is Tuesday Dec 1
  const dec1 = calDec.cells[1];
  assert.equal(dec1.dateKey, '2026-12-01');
  assert.equal(dec1.isToday, true);
  assert.equal(dec1.quranAyahs, 30);
  assert.equal(dec1.athkarTaps, 44);
  assert.equal(dec1.sabahCompleted, true);
  assert.equal(dec1.masaaCompleted, true);
  assert.equal(dec1.awammCount, 1);
  assert.equal(dec1.awammMinutes, 40);
  assert.deepEqual(dec1.awammTitles, ['คุฏบะฮ์วันศุกร์']);
  assert.equal(dec1.pillarsCount, 3);
  assert.equal(dec1.intensity, 4);

  const dec2 = inMonthDec.find((c) => c.dateKey === '2026-12-02');
  assert.ok(dec2);
  assert.equal(dec2.pillarsCount, 1);
  assert.equal(dec2.intensity, 1);

  const dec5 = inMonthDec.find((c) => c.dateKey === '2026-12-05');
  assert.ok(dec5);
  assert.equal(dec5.pillarsCount, 0);
  assert.equal(dec5.intensity, 0);

  assert.equal(calDec.activeDays, 4);
  assert.equal(calDec.totalQuranAyahs, 35);
  assert.equal(calDec.totalAthkarTaps, 54);
  assert.equal(calDec.totalAwammCount, 2);
  assert.equal(calDec.totalAwammMinutes, 70);

  // February 2026 (non-leap year, 28 days)
  const calFeb = buildMonthlyActivityCalendar({
    year: 2026,
    month: 2,
    readingLog,
    athkarStats,
    awammEntries,
    todayKey: '2026-02-15',
  });
  assert.equal(calFeb.cells.filter((c) => c.inMonth).length, 28);
  assert.equal(calFeb.cells.length % 7, 0);
});

test('buildUnified14DaySeries returns 14 consecutive days ending on todayKey with combined scores', () => {
  const readingLog = createEmptyReadingLog();
  readingLog.dailyByDevice = {
    '2026-12-01': { ipad: 10 },
  };

  const athkarStats = createEmptyAthkarStats();
  athkarStats.daily = {
    '2026-11-30': { tapCount: 20 },
  };

  const awammEntries: AwammEntry[] = [
    {
      id: 'w1',
      date: '2026-12-01',
      category: 'online_study',
      title: 'ตัฟซีรออนไลน์',
      durationMinutes: 25,
      keyTakeaways: '',
      createdAt: 1000,
      updatedAt: 1000,
    },
  ];

  const series = buildUnified14DaySeries({
    readingLog,
    athkarStats,
    awammEntries,
    todayKey: '2026-12-01',
  });

  assert.equal(series.length, 14);
  assert.equal(series[0].dateKey, '2026-11-18');
  assert.equal(series[12].dateKey, '2026-11-30');
  assert.equal(series[12].athkarTaps, 20);
  assert.equal(series[12].pillarsCount, 1);
  assert.equal(series[12].score, 10);

  assert.equal(series[13].dateKey, '2026-12-01');
  assert.equal(series[13].quranAyahs, 10);
  assert.equal(series[13].awammCount, 1);
  assert.equal(series[13].awammMinutes, 25);
  assert.equal(series[13].pillarsCount, 2);
  assert.equal(series[13].score, 30); // 10 quran + 20 awamm
});

test('DashboardView uses renamed tabs and isolates Juz/Surah details to Quran segment', () => {
  const viewPath = path.join(ROOT_DIR, 'src/components/dashboard/DashboardView.tsx');
  const src = fs.readFileSync(viewPath, 'utf-8');

  assert.match(src, /id:\s*'overview',\s*label:\s*'Overview'/);
  assert.match(src, /id:\s*'quran',\s*label:\s*'Quran'/);
  assert.match(src, /id:\s*'hadith',\s*label:\s*'Hadith'/);
  assert.match(src, /id:\s*'athkar',\s*label:\s*'Azkar'/);
  assert.match(src, /id:\s*'awamm',\s*label:\s*'Awamm\+'/);
  assert.match(src, /id:\s*'articles',\s*label:\s*'Articles'/);
  assert.doesNotMatch(src, /ภาพรวมทั้งหมด/);
  assert.doesNotMatch(src, /อัซการ & การท่องจำ/);

  const overviewIdx = src.indexOf("{segment === 'overview' && (");
  const hadithIdx = src.indexOf("{segment === 'hadith' && (");
  const quranIdx = src.indexOf("{segment === 'quran' && (");
  const awammIdx = src.indexOf("{segment === 'awamm' && (");
  const articlesIdx = src.indexOf("{segment === 'articles' && (");
  const juzIdx = src.indexOf('<JuzVisualChart');
  const surahIdx = src.indexOf('แผนภาพ 114 ซูเราะฮ์');
  const calIdx = src.indexOf('<ActivityCalendarCard');

  assert.ok(overviewIdx >= 0 && hadithIdx > overviewIdx && quranIdx > hadithIdx);
  assert.ok(awammIdx > quranIdx && articlesIdx > awammIdx);
  assert.ok(calIdx > overviewIdx && calIdx < quranIdx);
  assert.ok(juzIdx > quranIdx);
  assert.ok(surahIdx > quranIdx);

  // Bookmarks + Donations share a 50/50 row inside overview with total, monthly, and goal %
  assert.match(src, /import\s*\{[^}]*computeDonationSummary[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/donationStats'/);
  const splitRowIdx = src.indexOf('<div className="grid gap-4 md:grid-cols-2">');
  const bookmarkCardIdx = src.indexOf('บุ๊กมาร์ก', splitRowIdx);
  const donationCardIdx = src.indexOf('การบริจาค &amp; เป้าหมาย', bookmarkCardIdx);
  assert.ok(splitRowIdx > overviewIdx && splitRowIdx < hadithIdx);
  assert.ok(bookmarkCardIdx > splitRowIdx && donationCardIdx > bookmarkCardIdx);
  assert.ok(src.includes('donationSummary.grandTotalCombined'));
  assert.ok(src.includes('donationSummary.thisMonthDonations'));
  assert.ok(src.includes('donationSummary.thisMonthGoalSaved'));
  assert.ok(src.includes("gp.goal.id === 'goal-qurban'"));
  assert.ok(src.includes('เป้าหมายอื่นรวมทั้งหมด'));
  assert.ok(src.includes("jumpToAwamm('donations')"));
  assert.ok(src.includes("jumpToSettings('bookmarks')"));

  // SettingsView has Bookmarks tab between General Settings and Audio
  const settingsPath = path.join(ROOT_DIR, 'src/components/settings/SettingsView.tsx');
  const settingsSrc = fs.readFileSync(settingsPath, 'utf-8');
  const tabGeneralIdx = settingsSrc.indexOf('ตั้งค่าทั่วไป');
  const tabBookmarksIdx = settingsSrc.indexOf("setSettingsTab('bookmarks')");
  const tabAudioIdx = settingsSrc.indexOf('เสียงอ่าน (คลังเสียง)');
  assert.ok(tabGeneralIdx >= 0 && tabBookmarksIdx > tabGeneralIdx && tabAudioIdx > tabBookmarksIdx);
});

test('buildMonthlyActivityCalendar credits multi-day episode sessions across days and months', () => {
  const novCal = buildMonthlyActivityCalendar({
    year: 2026,
    month: 11,
    readingLog: createEmptyReadingLog(),
    athkarStats: createEmptyAthkarStats(),
    awammEntries: [HADITH_IMAN_SERIES_SEED],
    todayKey: '2026-12-03',
  });

  const getNovCell = (dateKey: string) => novCal.cells.find((c) => c.dateKey === dateKey)!;

  // 2026-11-04: Ep 64 (102m) + Ep 67 (189m) = 291m
  assert.equal(getNovCell('2026-11-04').awammMinutes, 291);
  assert.equal(getNovCell('2026-11-04').awammCount, 2);

  // 2026-11-23: Ep 2 (71m) + Ep 3 (45m) = 116m
  assert.equal(getNovCell('2026-11-23').awammMinutes, 116);
  assert.equal(getNovCell('2026-11-23').awammCount, 2);

  // Ep 5 splits across 2026-11-30 (100m) and 2026-12-01 (100m)
  assert.equal(getNovCell('2026-11-30').awammMinutes, 100);
  assert.equal(novCal.totalAwammMinutes, 1269);

  const decCal = buildMonthlyActivityCalendar({
    year: 2026,
    month: 12,
    readingLog: createEmptyReadingLog(),
    athkarStats: createEmptyAthkarStats(),
    awammEntries: [HADITH_IMAN_SERIES_SEED],
    todayKey: '2026-12-03',
  });
  const dec1 = decCal.cells.find((c) => c.dateKey === '2026-12-01')!;
  assert.equal(dec1.awammMinutes, 100);
  assert.equal(decCal.totalAwammMinutes, 100);
});
