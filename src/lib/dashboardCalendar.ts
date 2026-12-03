import type {
  AthkarStatsState,
  AwammEntry,
  ReadingLog,
} from '../types/models.ts';
import { getEffectiveAwammMinutes } from './awammStats.ts';
import { shiftDateKey } from './stats.ts';
import { getLocalDateKey } from './storage.ts';

export interface CalendarDayCell {
  dateKey: string;
  dayOfMonth: number;
  inMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
  quranAyahs: number;
  athkarTaps: number;
  sabahCompleted: boolean;
  masaaCompleted: boolean;
  awammCount: number;
  awammMinutes: number;
  awammTitles: string[];
  pillarsCount: 0 | 1 | 2 | 3;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface MonthlyCalendarData {
  year: number;
  month: number; // 1-12
  monthLabelTh: string;
  cells: CalendarDayCell[];
  activeDays: number;
  totalQuranAyahs: number;
  totalAthkarTaps: number;
  totalAwammCount: number;
  totalAwammMinutes: number;
}

export interface UnifiedDailyPoint {
  dateKey: string;
  label: string;
  quranAyahs: number;
  athkarTaps: number;
  awammCount: number;
  awammMinutes: number;
  pillarsCount: 0 | 1 | 2 | 3;
  score: number;
}

const THAI_MONTH_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function formatDateKeyUTC(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseYearMonth(dateKey: string): { year: number; month: number } {
  const [yStr, mStr] = dateKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
    return { year, month };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const ny = Math.floor(totalMonths / 12);
  const nm = (((totalMonths % 12) + 12) % 12) + 1;
  return { year: ny, month: nm };
}

export function formatThaiDateFull(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || m < 1 || m > 12 || !d) return dateKey;
  return `${d} ${THAI_MONTH_SHORT[m - 1]} ${y + 543}`;
}

function sumQuranAyahsForDate(readingLog: ReadingLog, dateKey: string): number {
  const devMap = readingLog.dailyByDevice?.[dateKey];
  if (!devMap || typeof devMap !== 'object') return 0;
  let total = 0;
  for (const val of Object.values(devMap)) {
    if (typeof val === 'number' && val > 0) total += val;
  }
  return total;
}

function buildAwammByDate(entries: AwammEntry[]) {
  const map: Record<string, { count: number; minutes: number; titles: string[] }> = {};
  for (const e of entries) {
    let usedDatedEpisode = false;

    for (const ep of e.studiedEpisodes ?? []) {
      const label = e.title
        ? `${e.title} (ตอนที่ ${ep.episodeNumber})`
        : `ตอนที่ ${ep.episodeNumber}`;
      const validSessions = (ep.sessions ?? []).filter(
        (s) =>
          typeof s.date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(s.date) &&
          typeof s.durationMinutes === 'number' &&
          s.durationMinutes > 0
      );

      if (validSessions.length > 0) {
        usedDatedEpisode = true;
        for (const s of validSessions) {
          const bucket = (map[s.date] ??= { count: 0, minutes: 0, titles: [] });
          bucket.count += 1;
          bucket.minutes += s.durationMinutes;
          if (bucket.titles.length < 5 && !bucket.titles.includes(label)) {
            bucket.titles.push(label);
          }
        }
      } else if (
        typeof ep.studiedDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(ep.studiedDate)
      ) {
        usedDatedEpisode = true;
        const dk = ep.studiedDate;
        const bucket = (map[dk] ??= { count: 0, minutes: 0, titles: [] });
        bucket.count += 1;
        bucket.minutes +=
          typeof ep.durationMinutes === 'number' && ep.durationMinutes > 0
            ? ep.durationMinutes
            : 0;
        if (bucket.titles.length < 5 && !bucket.titles.includes(label)) {
          bucket.titles.push(label);
        }
      }
    }

    if (usedDatedEpisode) continue;

    if (!e.date || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
    const bucket = (map[e.date] ??= { count: 0, minutes: 0, titles: [] });
    bucket.count += 1;
    bucket.minutes += getEffectiveAwammMinutes(e);
    if (e.title && bucket.titles.length < 5) {
      bucket.titles.push(e.title);
    }
  }
  return map;
}

function computeCombinedScore(
  quranAyahs: number,
  athkarTaps: number,
  awammCount: number
): number {
  const qScore = Math.min(40, quranAyahs);
  const aScore = Math.min(40, Math.round(athkarTaps / 2));
  const wScore = Math.min(40, awammCount * 20);
  return qScore + aScore + wScore;
}

function computeIntensity(
  pillarsCount: 0 | 1 | 2 | 3,
  score: number
): 0 | 1 | 2 | 3 | 4 {
  if (pillarsCount === 0 || score <= 0) return 0;
  if (pillarsCount === 3 || score >= 65) return 4;
  if (pillarsCount === 2 && score >= 35) return 3;
  if (pillarsCount === 2 || score >= 25) return 2;
  if (score >= 15) return 2;
  return 1;
}

function buildDayCell(input: {
  dateKey: string;
  dayOfMonth: number;
  inMonth: boolean;
  todayKey: string;
  readingLog: ReadingLog;
  athkarStats: AthkarStatsState;
  awammByDate: Record<string, { count: number; minutes: number; titles: string[] }>;
}): CalendarDayCell {
  const { dateKey, dayOfMonth, inMonth, todayKey, readingLog, athkarStats, awammByDate } = input;
  const quranAyahs = sumQuranAyahsForDate(readingLog, dateKey);
  const athkarDay = athkarStats.daily?.[dateKey];
  const athkarTaps = athkarDay?.tapCount ?? 0;
  const sabahCompleted = Boolean(athkarDay?.sabah_completed);
  const masaaCompleted = Boolean(athkarDay?.masaa_completed);
  const awammDay = awammByDate[dateKey];
  const awammCount = awammDay?.count ?? 0;
  const awammMinutes = awammDay?.minutes ?? 0;
  const awammTitles = awammDay?.titles ?? [];

  const pillarsCount = ((quranAyahs > 0 ? 1 : 0) +
    (athkarTaps > 0 ? 1 : 0) +
    (awammCount > 0 ? 1 : 0)) as 0 | 1 | 2 | 3;

  const score = computeCombinedScore(quranAyahs, athkarTaps, awammCount);
  const intensity = computeIntensity(pillarsCount, score);

  return {
    dateKey,
    dayOfMonth,
    inMonth,
    isToday: dateKey === todayKey,
    isFuture: dateKey > todayKey,
    quranAyahs,
    athkarTaps,
    sabahCompleted,
    masaaCompleted,
    awammCount,
    awammMinutes,
    awammTitles,
    pillarsCount,
    intensity,
  };
}

export function buildMonthlyActivityCalendar(input: {
  year: number;
  month: number; // 1-12
  readingLog: ReadingLog;
  athkarStats: AthkarStatsState;
  awammEntries: AwammEntry[];
  todayKey?: string;
}): MonthlyCalendarData {
  const { year, month, readingLog, athkarStats, awammEntries } = input;
  const todayKey = input.todayKey ?? getLocalDateKey();
  const awammByDate = buildAwammByDate(awammEntries);

  const firstDayUtc = new Date(Date.UTC(year, month - 1, 1));
  const lastDayUtc = new Date(Date.UTC(year, month, 0));
  const daysInMonth = lastDayUtc.getUTCDate();

  // Monday-first grid: Monday=0 .. Sunday=6
  const jsDayFirst = firstDayUtc.getUTCDay(); // 0=Sun, 1=Mon
  const leadingCount = jsDayFirst === 0 ? 6 : jsDayFirst - 1;

  const totalSlots = Math.ceil((leadingCount + daysInMonth) / 7) * 7;
  const cells: CalendarDayCell[] = [];

  let activeDays = 0;
  let totalQuranAyahs = 0;
  let totalAthkarTaps = 0;
  let totalAwammCount = 0;
  let totalAwammMinutes = 0;

  for (let i = 0; i < totalSlots; i++) {
    const dayOffset = i - leadingCount;
    const cellUtc = new Date(Date.UTC(year, month - 1, 1 + dayOffset));
    const dateKey = formatDateKeyUTC(cellUtc);
    const inMonth = cellUtc.getUTCFullYear() === year && cellUtc.getUTCMonth() + 1 === month;
    const cell = buildDayCell({
      dateKey,
      dayOfMonth: cellUtc.getUTCDate(),
      inMonth,
      todayKey,
      readingLog,
      athkarStats,
      awammByDate,
    });
    cells.push(cell);

    if (inMonth) {
      if (cell.pillarsCount > 0) activeDays += 1;
      totalQuranAyahs += cell.quranAyahs;
      totalAthkarTaps += cell.athkarTaps;
      totalAwammCount += cell.awammCount;
      totalAwammMinutes += cell.awammMinutes;
    }
  }

  return {
    year,
    month,
    monthLabelTh: `${THAI_MONTH_FULL[month - 1]} ${year + 543}`,
    cells,
    activeDays,
    totalQuranAyahs,
    totalAthkarTaps,
    totalAwammCount,
    totalAwammMinutes,
  };
}

export function buildUnified14DaySeries(input: {
  readingLog: ReadingLog;
  athkarStats: AthkarStatsState;
  awammEntries: AwammEntry[];
  todayKey?: string;
}): UnifiedDailyPoint[] {
  const { readingLog, athkarStats, awammEntries } = input;
  const todayKey = input.todayKey ?? getLocalDateKey();
  const awammByDate = buildAwammByDate(awammEntries);
  const series: UnifiedDailyPoint[] = [];

  for (let i = 13; i >= 0; i--) {
    const dk = shiftDateKey(todayKey, -i);
    const quranAyahs = sumQuranAyahsForDate(readingLog, dk);
    const athkarTaps = athkarStats.daily?.[dk]?.tapCount ?? 0;
    const awammDay = awammByDate[dk];
    const awammCount = awammDay?.count ?? 0;
    const awammMinutes = awammDay?.minutes ?? 0;
    const pillarsCount = ((quranAyahs > 0 ? 1 : 0) +
      (athkarTaps > 0 ? 1 : 0) +
      (awammCount > 0 ? 1 : 0)) as 0 | 1 | 2 | 3;

    series.push({
      dateKey: dk,
      label: dk.slice(8, 10) + '/' + dk.slice(5, 7),
      quranAyahs,
      athkarTaps,
      awammCount,
      awammMinutes,
      pillarsCount,
      score: computeCombinedScore(quranAyahs, athkarTaps, awammCount),
    });
  }

  return series;
}
