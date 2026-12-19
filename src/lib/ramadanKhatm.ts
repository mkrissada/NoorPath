import type {
  JuzInfo,
  MushafPageInfo,
  RamadanDaySession,
  RamadanDayType,
  RamadanKhatmState,
  RamadanScheduleDay,
  RamadanStretchGoal,
} from '../types/models.ts';

export const RAMADAN_1448_YEAR_HIJRI = 1448 as const;
export const RAMADAN_1448_BASE_START = '2027-02-08';
export const RAMADAN_1448_TOTAL_PAGES = 604;

export const RAMADAN_1448_SPECIAL_HOLIDAYS: Readonly<Record<string, string>> = {
  '2027-02-22': 'ชดเชยมาฆบูชา',
};

/**
 * Exact end pages of each Juz in the Madinah 604-page Mushaf (matches public/data/juz-index.json).
 */
export const MADINAH_JUZ_END_PAGES: ReadonlyArray<{ juz: number; endPage: number }> = [
  { juz: 1, endPage: 21 },
  { juz: 2, endPage: 41 },
  { juz: 3, endPage: 62 },
  { juz: 4, endPage: 81 },
  { juz: 5, endPage: 101 },
  { juz: 6, endPage: 121 },
  { juz: 7, endPage: 141 },
  { juz: 8, endPage: 161 },
  { juz: 9, endPage: 181 },
  { juz: 10, endPage: 201 },
  { juz: 11, endPage: 221 },
  { juz: 12, endPage: 241 },
  { juz: 13, endPage: 261 },
  { juz: 14, endPage: 281 },
  { juz: 15, endPage: 301 },
  { juz: 16, endPage: 321 },
  { juz: 17, endPage: 341 },
  { juz: 18, endPage: 361 },
  { juz: 19, endPage: 381 },
  { juz: 20, endPage: 401 },
  { juz: 21, endPage: 421 },
  { juz: 22, endPage: 441 },
  { juz: 23, endPage: 461 },
  { juz: 24, endPage: 481 },
  { juz: 25, endPage: 502 },
  { juz: 26, endPage: 521 },
  { juz: 27, endPage: 541 },
  { juz: 28, endPage: 561 },
  { juz: 29, endPage: 581 },
  { juz: 30, endPage: 604 },
];

const THAI_WEEKDAYS_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] as const;
const THAI_WEEKDAYS_FULL = [
  'วันอาทิตย์',
  'วันจันทร์',
  'วันอังคาร',
  'วันพุธ',
  'วันพฤหัสบดี',
  'วันศุกร์',
  'วันเสาร์',
] as const;
const THAI_MONTHS_SHORT = [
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
] as const;

export function parseDateKeyParts(dateStr: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${dateStr}`);
  }
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3]),
  };
}

/**
 * Parses YYYY-MM-DD at local midnight (avoids UTC 00:00 -> 07:00 Bangkok shift).
 */
export function parseLocalDateKey(dateStr: string): Date {
  const { y, m, d } = parseDateKeyParts(dateStr);
  return new Date(y, m - 1, d);
}

export function addDaysToDateKey(dateStr: string, deltaDays: number): string {
  const { y, m, d } = parseDateKeyParts(dateStr);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const outY = utc.getUTCFullYear();
  const outM = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const outD = String(utc.getUTCDate()).padStart(2, '0');
  return `${outY}-${outM}-${outD}`;
}

export function diffDateKeys(fromDateStr: string, toDateStr: string): number {
  const a = parseDateKeyParts(fromDateStr);
  const b = parseDateKeyParts(toDateStr);
  const utcA = Date.UTC(a.y, a.m - 1, a.d);
  const utcB = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((utcB - utcA) / 86_400_000);
}

export function getDayOfWeekFromDateKey(dateStr: string): number {
  const { y, m, d } = parseDateKeyParts(dateStr);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatThaiDateShort(dateStr: string, includeYear = false): string {
  const { y, m, d } = parseDateKeyParts(dateStr);
  const dow = getDayOfWeekFromDateKey(dateStr);
  const base = `${THAI_WEEKDAYS_SHORT[dow]} ${d} ${THAI_MONTHS_SHORT[m - 1]}`;
  if (!includeYear) return base;
  const beShort = String((y + 543) % 100).padStart(2, '0');
  return `${base} ${beShort}`;
}

export function formatThaiDateFull(dateStr: string): string {
  const { y, m, d } = parseDateKeyParts(dateStr);
  const dow = getDayOfWeekFromDateKey(dateStr);
  return `${THAI_WEEKDAYS_FULL[dow]}ที่ ${d} ${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

export function createDefaultRamadanKhatmState(): RamadanKhatmState {
  return {
    yearHijri: RAMADAN_1448_YEAR_HIJRI,
    totalPagesRead: 0,
    offsetDays: 0,
    ramadanDays: 29,
    stretchGoalRounds: null,
    customHolidays: [],
    dailyLogs: {},
    forecastActive: false,
    khatmSyncedRounds: 0,
    updatedAt: 0,
  };
}

export function normalizeRamadanKhatmState(raw: unknown): RamadanKhatmState {
  const fallback = createDefaultRamadanKhatmState();
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Partial<RamadanKhatmState>;

  const totalPagesRead =
    typeof r.totalPagesRead === 'number' && Number.isFinite(r.totalPagesRead) && r.totalPagesRead >= 0
      ? Math.floor(r.totalPagesRead)
      : 0;
  const offsetDays: 0 | 1 = r.offsetDays === 1 ? 1 : 0;
  const ramadanDays: 29 | 30 = r.ramadanDays === 30 ? 30 : 29;
  const stretchGoalRounds: RamadanStretchGoal =
    r.stretchGoalRounds === 1.5 || r.stretchGoalRounds === 2.0 ? r.stretchGoalRounds : null;

  const customHolidays = Array.isArray(r.customHolidays)
    ? Array.from(
        new Set(
          r.customHolidays.filter(
            (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
          )
        )
      ).sort()
    : [];

  const dailyLogs: Record<string, number> = {};
  if (r.dailyLogs && typeof r.dailyLogs === 'object') {
    for (const [k, v] of Object.entries(r.dailyLogs)) {
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(k) &&
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v > 0
      ) {
        dailyLogs[k] = Math.floor(v);
      }
    }
  }

  const completedRounds = Math.floor(totalPagesRead / RAMADAN_1448_TOTAL_PAGES);
  const khatmSyncedRounds =
    typeof r.khatmSyncedRounds === 'number' &&
    Number.isFinite(r.khatmSyncedRounds) &&
    r.khatmSyncedRounds >= 0
      ? Math.min(completedRounds, Math.floor(r.khatmSyncedRounds))
      : 0;

  return {
    yearHijri: RAMADAN_1448_YEAR_HIJRI,
    totalPagesRead,
    offsetDays,
    ramadanDays,
    stretchGoalRounds,
    customHolidays,
    dailyLogs,
    forecastActive: Boolean(r.forecastActive),
    khatmSyncedRounds,
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
  };
}

export interface BuildScheduleOptions {
  offsetDays: 0 | 1;
  ramadanDays?: 29 | 30;
  customHolidays?: string[];
  juzIndex?: JuzInfo[];
}

function buildDaySessions(
  type: RamadanDayType,
  target: number,
  start: number
): RamadanDaySession[] {
  if (target <= 0) return [];

  if (type === 'workday') {
    return [
      {
        id: 'subh',
        label: 'ก่อน-หลังซุบฮ์ (จบก่อน 06:00 น.)',
        shortLabel: 'หลังซุบฮ์',
        pages: target,
        time: '05:15',
        durationMinutes: 45,
        startPage: start,
        targetEndPage: start + target - 1,
      },
    ];
  }

  let splits: [number, number, number, number];
  if (target === 45) {
    splits = [15, 10, 10, 10];
  } else if (target === 44) {
    splits = [15, 10, 10, 9];
  } else {
    const subh = Math.min(target, Math.max(1, Math.round(target / 3)));
    const rest = Math.max(0, target - subh);
    const base = Math.floor(rest / 3);
    const rem = rest % 3;
    const morning = base + (rem >= 1 ? 1 : 0);
    const afternoon = base + (rem >= 2 ? 1 : 0);
    const evening = Math.max(0, rest - morning - afternoon);
    splits = [subh, morning, afternoon, evening];
  }

  const templates = [
    { id: 'subh', label: 'หลังซุบฮ์', shortLabel: 'หลังซุบฮ์', time: '05:30', durationMinutes: 45 },
    { id: 'morning', label: 'ช่วงสาย', shortLabel: 'ช่วงสาย', time: '09:30', durationMinutes: 30 },
    { id: 'afternoon', label: 'ช่วงบ่าย', shortLabel: 'ช่วงบ่าย', time: '14:00', durationMinutes: 30 },
    { id: 'evening', label: 'ช่วงค่ำ', shortLabel: 'ช่วงค่ำ', time: '20:30', durationMinutes: 30 },
  ] as const;

  const sessions: RamadanDaySession[] = [];
  let cursor = start;
  for (let i = 0; i < templates.length; i++) {
    const pages = splits[i];
    if (pages <= 0) continue;
    const tpl = templates[i];
    sessions.push({
      id: tpl.id,
      label: tpl.label,
      shortLabel: tpl.shortLabel,
      pages,
      time: tpl.time,
      durationMinutes: tpl.durationMinutes,
      startPage: cursor,
      targetEndPage: cursor + pages - 1,
    });
    cursor += pages;
  }
  return sessions;
}

/**
 * Generates the dynamic 29-day or 30-day schedule aligned to real Gregorian weekends & Thai holidays.
 */
export function buildRamadanSchedule(options: BuildScheduleOptions): RamadanScheduleDay[] {
  const offsetDays: 0 | 1 = options.offsetDays === 1 ? 1 : 0;
  const totalDays: 29 | 30 = options.ramadanDays === 30 ? 30 : 29;
  const customHolidaySet = new Set(options.customHolidays ?? []);
  const startDateStr = addDaysToDateKey(RAMADAN_1448_BASE_START, offsetDays);

  const juzBoundaries =
    options.juzIndex && options.juzIndex.length === 30
      ? options.juzIndex.map((j) => ({ juz: j.juz, endPage: j.endPage }))
      : MADINAH_JUZ_END_PAGES;

  const draftDays: Array<{
    day: number;
    dateStr: string;
    dayOfWeek: number;
    type: RamadanDayType;
    holidayLabel?: string;
    longWeekend?: { index: number; total: number };
  }> = [];

  for (let d = 1; d <= totalDays; d++) {
    const dateStr = addDaysToDateKey(startDateStr, d - 1);
    const dow = getDayOfWeekFromDateKey(dateStr);
    const specialLabel = RAMADAN_1448_SPECIAL_HOLIDAYS[dateStr];
    let type: RamadanDayType = 'workday';
    let holidayLabel: string | undefined;

    if (specialLabel) {
      type = 'special_holiday';
      holidayLabel = specialLabel;
    } else if (dow === 0 || dow === 6) {
      type = 'holiday';
    } else if (customHolidaySet.has(dateStr)) {
      type = 'holiday';
      holidayLabel = 'วันลา/หยุดเพิ่ม';
    }

    draftDays.push({ day: d, dateStr, dayOfWeek: dow, type, holidayLabel });
  }

  // Detect consecutive holiday runs of length >= 3 (e.g. Makha Bucha long weekend)
  let runStart = -1;
  for (let i = 0; i <= draftDays.length; i++) {
    const isHoliday = i < draftDays.length && draftDays[i].type !== 'workday';
    if (isHoliday && runStart === -1) {
      runStart = i;
    } else if (!isHoliday && runStart !== -1) {
      const len = i - runStart;
      if (len >= 3) {
        for (let k = runStart; k < i; k++) {
          draftDays[k].longWeekend = { index: k - runStart + 1, total: len };
        }
      }
      runStart = -1;
    }
  }

  const holidayCount = draftDays.filter((d) => d.type !== 'workday').length;
  const workdayCount = draftDays.length - holidayCount;

  const targets = new Array<number>(draftDays.length).fill(0);
  if (holidayCount === 0) {
    const base = Math.floor(RAMADAN_1448_TOTAL_PAGES / draftDays.length);
    const rem = RAMADAN_1448_TOTAL_PAGES % draftDays.length;
    for (let i = 0; i < draftDays.length; i++) {
      targets[i] = base + (i < rem ? 1 : 0);
    }
  } else {
    const workdayTarget =
      workdayCount * 10 < RAMADAN_1448_TOTAL_PAGES
        ? 10
        : Math.max(1, Math.floor((RAMADAN_1448_TOTAL_PAGES - holidayCount * 20) / Math.max(1, workdayCount)));
    const day1Bonus = draftDays[0]?.type === 'workday' && workdayTarget === 10 ? 1 : 0;
    const remainingForHolidays =
      RAMADAN_1448_TOTAL_PAGES - (workdayCount * workdayTarget + day1Bonus);
    const baseHoliday = Math.floor(remainingForHolidays / holidayCount);
    const remHoliday = remainingForHolidays % holidayCount;

    let holidayIdx = 0;
    for (let i = 0; i < draftDays.length; i++) {
      if (draftDays[i].type === 'workday') {
        targets[i] = workdayTarget + (i === 0 ? day1Bonus : 0);
      } else {
        targets[i] = baseHoliday + (holidayIdx < remHoliday ? 1 : 0);
        holidayIdx++;
      }
    }
  }

  let pageCursor = 1;
  return draftDays.map((d, idx) => {
    const target = targets[idx];
    const start = pageCursor;
    const end = pageCursor + target - 1;
    pageCursor = end + 1;

    const completedJuzNumbers = juzBoundaries
      .filter((j) => j.endPage >= start && j.endPage <= end)
      .map((j) => j.juz);

    let milestone = '';
    if (end === RAMADAN_1448_TOTAL_PAGES) {
      milestone = 'จบเล่ม (604 หน้า)';
    } else if (completedJuzNumbers.length > 0) {
      const lastJuz = completedJuzNumbers[completedJuzNumbers.length - 1];
      milestone = `จบญุซอ์ ${lastJuz}`;
    }

    return {
      ...d,
      target,
      start,
      end,
      completedJuzNumbers,
      milestone,
      sessions: buildDaySessions(d.type, target, start),
    };
  });
}

export type RamadanPhase = 'countdown' | 'active' | 'completed';
export type RamadanPaceStatus = 'ahead' | 'on_track_done' | 'in_progress' | 'behind';
export type RamadanRowStatus = 'done' | 'in_progress' | 'pending';

export interface RamadanMetrics {
  phase: RamadanPhase;
  daysUntilStart: number;
  currentRamadanDay: number;
  todayRow: RamadanScheduleDay;
  completedRounds: number;
  pagesInCurrentRound: number;
  primaryBarPages: number;
  primaryBarPercent: number;
  bonusBarPages: number;
  bonusBarPercent: number;
  lastFinishedMushafPage: number;
  nextPageToRead: number;
  plannedCumulativeYesterday: number;
  plannedCumulativeToday: number;
  remainingToday: number;
  behindFromYesterday: number;
  aheadOfToday: number;
  paceStatus: RamadanPaceStatus;
  paceRatio: number;
  forecastVisible: boolean;
  projectedRounds: number;
  nextRoundNumber: number;
  projectedNextKhatmDay: number | null;
  nextMilestone: number | null;
  remainingDaysAfterToday: number;
  remainingDaysForTarget: number;
  pagesToNextMilestone: number;
  avgPagesPerDayForNextMilestone: number;
  extraPagesPerDayFromPace: number;
  currentAvgPagesPerDay: number;
}

export function resolveForecastVisibility(
  previouslyActive: boolean,
  currentRamadanDay: number,
  paceRatio: number
): boolean {
  if (currentRamadanDay < 5) return false;
  if (paceRatio >= 1.1) return true;
  if (paceRatio < 1.05) return false;
  return previouslyActive;
}

export function getScheduleDayStatus(
  row: RamadanScheduleDay,
  totalPagesRead: number,
  currentRamadanDay: number,
  phase: RamadanPhase
): RamadanRowStatus {
  if (totalPagesRead >= row.end) return 'done';
  if (
    (totalPagesRead >= row.start && totalPagesRead < row.end) ||
    (phase === 'active' && row.day === currentRamadanDay)
  ) {
    return 'in_progress';
  }
  return 'pending';
}

export function computeRamadanMetrics(
  state: RamadanKhatmState,
  schedule: RamadanScheduleDay[],
  todayDateKey: string,
  overrideRamadanDay?: number
): RamadanMetrics {
  const firstDate = schedule[0].dateStr;
  const lastDate = schedule[schedule.length - 1].dateStr;

  let phase: RamadanPhase = 'active';
  let daysUntilStart = 0;
  let currentRamadanDay = 1;

  if (typeof overrideRamadanDay === 'number' && Number.isFinite(overrideRamadanDay)) {
    phase = 'active';
    currentRamadanDay = Math.max(1, Math.min(schedule.length, Math.floor(overrideRamadanDay)));
  } else if (todayDateKey < firstDate) {
    phase = 'countdown';
    daysUntilStart = Math.max(0, diffDateKeys(todayDateKey, firstDate));
    currentRamadanDay = 1;
  } else if (todayDateKey > lastDate) {
    phase = 'completed';
    currentRamadanDay = schedule.length;
  } else {
    phase = 'active';
    currentRamadanDay = Math.max(
      1,
      Math.min(schedule.length, diffDateKeys(firstDate, todayDateKey) + 1)
    );
  }

  const todayRow = schedule[currentRamadanDay - 1];
  const plannedCumulativeYesterday =
    currentRamadanDay > 1 ? schedule[currentRamadanDay - 2].end : 0;
  const plannedCumulativeToday = todayRow.end;

  const totalRead = Math.max(0, Math.floor(state.totalPagesRead));
  const completedRounds = Math.floor(totalRead / RAMADAN_1448_TOTAL_PAGES);
  const pagesInCurrentRound = totalRead % RAMADAN_1448_TOTAL_PAGES;

  const primaryBarPages = Math.min(RAMADAN_1448_TOTAL_PAGES, totalRead);
  const primaryBarPercent = Math.round((primaryBarPages / RAMADAN_1448_TOTAL_PAGES) * 1000) / 10;
  const bonusBarPages = totalRead > RAMADAN_1448_TOTAL_PAGES ? pagesInCurrentRound : 0;
  const bonusBarPercent = Math.round((bonusBarPages / RAMADAN_1448_TOTAL_PAGES) * 1000) / 10;

  const lastFinishedMushafPage =
    totalRead === 0 ? 0 : ((totalRead - 1) % RAMADAN_1448_TOTAL_PAGES) + 1;
  const nextPageToRead = (totalRead % RAMADAN_1448_TOTAL_PAGES) + 1;

  const remainingToday = Math.max(0, plannedCumulativeToday - totalRead);
  const behindFromYesterday = Math.max(0, plannedCumulativeYesterday - totalRead);
  const aheadOfToday = Math.max(0, totalRead - plannedCumulativeToday);

  let paceStatus: RamadanPaceStatus;
  if (totalRead > plannedCumulativeToday) {
    paceStatus = 'ahead';
  } else if (totalRead === plannedCumulativeToday) {
    paceStatus = 'on_track_done';
  } else if (totalRead >= plannedCumulativeYesterday) {
    paceStatus = 'in_progress';
  } else {
    paceStatus = 'behind';
  }

  // Morning Paradox fix: before today's target is met (on days >= 2), benchmark pace against yesterday's cumulative end
  const paceDenominator =
    totalRead >= plannedCumulativeToday || plannedCumulativeYesterday === 0
      ? plannedCumulativeToday
      : plannedCumulativeYesterday;
  const paceRatio = paceDenominator > 0 ? totalRead / paceDenominator : 0;

  const forecastVisible = resolveForecastVisibility(
    state.forecastActive,
    currentRamadanDay,
    paceRatio
  );
  const projectedRounds = Number(paceRatio.toFixed(2));

  const nextRoundNumber = completedRounds + 1;
  const nextRoundTargetPages = nextRoundNumber * RAMADAN_1448_TOTAL_PAGES;
  const projectedMatch = schedule.find((row) => row.end * paceRatio >= nextRoundTargetPages);
  const projectedNextKhatmDay = projectedMatch ? projectedMatch.day : null;

  let nextMilestone: number | null = null;
  if (projectedRounds < 1.5) nextMilestone = 1.5;
  else if (projectedRounds < 2.0) nextMilestone = 2.0;
  else if (projectedRounds < 2.5) nextMilestone = 2.5;
  else if (projectedRounds < 3.0) nextMilestone = 3.0;

  const remainingDaysAfterToday = Math.max(0, schedule.length - currentRamadanDay);
  const remainingDaysForTarget = Math.max(
    1,
    schedule.length - currentRamadanDay + (remainingToday > 0 ? 1 : 0)
  );
  const pagesToNextMilestone = nextMilestone
    ? Math.max(0, Math.ceil(nextMilestone * RAMADAN_1448_TOTAL_PAGES - totalRead))
    : 0;
  const avgPagesPerDayForNextMilestone = nextMilestone
    ? Math.ceil(pagesToNextMilestone / remainingDaysForTarget)
    : 0;
  const extraPagesPerDayFromPace = nextMilestone
    ? Math.max(
        0,
        Math.ceil(
          (nextMilestone * RAMADAN_1448_TOTAL_PAGES - RAMADAN_1448_TOTAL_PAGES * paceRatio) /
            Math.max(1, remainingDaysAfterToday || 1)
        )
      )
    : 0;
  const currentAvgPagesPerDay = Math.round((totalRead / Math.max(1, currentRamadanDay)) * 10) / 10;

  return {
    phase,
    daysUntilStart,
    currentRamadanDay,
    todayRow,
    completedRounds,
    pagesInCurrentRound,
    primaryBarPages,
    primaryBarPercent,
    bonusBarPages,
    bonusBarPercent,
    lastFinishedMushafPage,
    nextPageToRead,
    plannedCumulativeYesterday,
    plannedCumulativeToday,
    remainingToday,
    behindFromYesterday,
    aheadOfToday,
    paceStatus,
    paceRatio,
    forecastVisible,
    projectedRounds,
    nextRoundNumber,
    projectedNextKhatmDay,
    nextMilestone,
    remainingDaysAfterToday,
    remainingDaysForTarget,
    pagesToNextMilestone,
    avgPagesPerDayForNextMilestone,
    extraPagesPerDayFromPace,
    currentAvgPagesPerDay,
  };
}

function finalizeTotalPagesUpdate(
  state: RamadanKhatmState,
  nextTotalPages: number,
  todayDateKey: string,
  schedule: RamadanScheduleDay[],
  now: number,
  overrideRamadanDay?: number
): RamadanKhatmState {
  const clamped = Math.max(0, Math.floor(nextTotalPages));
  const delta = clamped - state.totalPagesRead;
  const nextDailyLogs = { ...state.dailyLogs };
  if (delta !== 0) {
    const updatedDayTotal = Math.max(0, (nextDailyLogs[todayDateKey] ?? 0) + delta);
    if (updatedDayTotal > 0) {
      nextDailyLogs[todayDateKey] = updatedDayTotal;
    } else {
      delete nextDailyLogs[todayDateKey];
    }
  }

  const draft: RamadanKhatmState = {
    ...state,
    totalPagesRead: clamped,
    dailyLogs: nextDailyLogs,
    khatmSyncedRounds: Math.min(
      state.khatmSyncedRounds,
      Math.floor(clamped / RAMADAN_1448_TOTAL_PAGES)
    ),
    updatedAt: now,
  };
  const metrics = computeRamadanMetrics(draft, schedule, todayDateKey, overrideRamadanDay);
  return {
    ...draft,
    forecastActive: metrics.forecastVisible,
  };
}

export function applyRamadanPageDelta(
  state: RamadanKhatmState,
  delta: number,
  todayDateKey: string,
  schedule: RamadanScheduleDay[],
  now = Date.now(),
  overrideRamadanDay?: number
): RamadanKhatmState {
  return finalizeTotalPagesUpdate(
    state,
    state.totalPagesRead + Math.trunc(delta),
    todayDateKey,
    schedule,
    now,
    overrideRamadanDay
  );
}

export function applyRamadanTotalPages(
  state: RamadanKhatmState,
  newTotalPages: number,
  todayDateKey: string,
  schedule: RamadanScheduleDay[],
  now = Date.now(),
  overrideRamadanDay?: number
): RamadanKhatmState {
  return finalizeTotalPagesUpdate(
    state,
    newTotalPages,
    todayDateKey,
    schedule,
    now,
    overrideRamadanDay
  );
}

export interface MushafSyncIntent {
  kind: 'same' | 'advance_current_round' | 'behind_or_next_round';
  page: number;
  currentRoundTotal: number;
  nextRoundTotal: number;
  currentRounds: number;
}

export function detectMushafSyncIntent(
  state: RamadanKhatmState,
  page: number
): MushafSyncIntent {
  const cleanPage = Math.max(1, Math.min(RAMADAN_1448_TOTAL_PAGES, Math.floor(page)));
  const currentRounds = Math.floor(state.totalPagesRead / RAMADAN_1448_TOTAL_PAGES);
  const currentInRound = state.totalPagesRead % RAMADAN_1448_TOTAL_PAGES;

  if (currentInRound === 0 && state.totalPagesRead > 0) {
    // Just finished a full round (e.g. 604, 1208): page 1..604 advances the new round directly
    return {
      kind: 'advance_current_round',
      page: cleanPage,
      currentRoundTotal: currentRounds * RAMADAN_1448_TOTAL_PAGES + cleanPage,
      nextRoundTotal: currentRounds * RAMADAN_1448_TOTAL_PAGES + cleanPage,
      currentRounds,
    };
  }

  const currentRoundTotal = currentRounds * RAMADAN_1448_TOTAL_PAGES + cleanPage;
  const nextRoundTotal = (currentRounds + 1) * RAMADAN_1448_TOTAL_PAGES + cleanPage;

  if (currentRoundTotal === state.totalPagesRead) {
    return {
      kind: 'same',
      page: cleanPage,
      currentRoundTotal,
      nextRoundTotal,
      currentRounds,
    };
  }

  if (currentRoundTotal > state.totalPagesRead) {
    return {
      kind: 'advance_current_round',
      page: cleanPage,
      currentRoundTotal,
      nextRoundTotal,
      currentRounds,
    };
  }

  return {
    kind: 'behind_or_next_round',
    page: cleanPage,
    currentRoundTotal,
    nextRoundTotal,
    currentRounds,
  };
}

export function getEffectiveRamadanDateKey(
  schedule: RamadanScheduleDay[],
  todayDateKey: string,
  overrideRamadanDay?: number
): string {
  if (
    typeof overrideRamadanDay === 'number' &&
    Number.isFinite(overrideRamadanDay) &&
    schedule.length > 0
  ) {
    const day = Math.max(1, Math.min(schedule.length, Math.floor(overrideRamadanDay)));
    return schedule[day - 1].dateStr;
  }
  return todayDateKey;
}

export function applyMushafPageToRamadan(
  state: RamadanKhatmState,
  page: number,
  mode: 'current_round' | 'next_round',
  todayDateKey: string,
  schedule: RamadanScheduleDay[],
  now = Date.now(),
  overrideRamadanDay?: number
): RamadanKhatmState {
  const intent = detectMushafSyncIntent(state, page);
  const targetTotal = mode === 'next_round' ? intent.nextRoundTotal : intent.currentRoundTotal;
  return finalizeTotalPagesUpdate(
    state,
    targetTotal,
    todayDateKey,
    schedule,
    now,
    overrideRamadanDay
  );
}

export function findCompletedMushafPagesFromAyahKeys(
  ayahKeys: string[],
  mushafPages: MushafPageInfo[]
): number[] {
  if (ayahKeys.length === 0 || mushafPages.length === 0) return [];
  const keySet = new Set<string>();
  for (const raw of ayahKeys) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (trimmed) keySet.add(trimmed);
  }
  if (keySet.size === 0) return [];

  const completed = new Set<number>();
  for (const p of mushafPages) {
    if (keySet.has(`${p.end[0]}:${p.end[1]}`)) {
      completed.add(p.page);
    }
  }
  return Array.from(completed).sort((a, b) => a - b);
}

export interface AutoReadRamadanResult {
  next: RamadanKhatmState;
  changed: boolean;
  advancedToPage: number | null;
}

export function applyAutoReadAyahsToRamadan(
  state: RamadanKhatmState,
  ayahKeys: string[],
  mushafPages: MushafPageInfo[],
  schedule: RamadanScheduleDay[],
  todayDateKey: string,
  now = Date.now(),
  overrideRamadanDay?: number,
  maxForwardGap = 2
): AutoReadRamadanResult {
  const metrics = computeRamadanMetrics(state, schedule, todayDateKey, overrideRamadanDay);
  if (metrics.phase !== 'active' || mushafPages.length === 0 || ayahKeys.length === 0) {
    return { next: state, changed: false, advancedToPage: null };
  }

  const completedPages = findCompletedMushafPagesFromAyahKeys(ayahKeys, mushafPages);
  if (completedPages.length === 0) {
    return { next: state, changed: false, advancedToPage: null };
  }

  const baseTotal = Math.max(0, Math.floor(state.totalPagesRead));
  let runningTotal = baseTotal;
  let advancedToPage: number | null = null;
  const clampedGap = Math.max(0, Math.floor(maxForwardGap));

  for (const page of completedPages) {
    const nextExpectedPage = (runningTotal % RAMADAN_1448_TOTAL_PAGES) + 1;
    const maxAllowedPage = Math.min(RAMADAN_1448_TOTAL_PAGES, nextExpectedPage + clampedGap);
    if (page >= nextExpectedPage && page <= maxAllowedPage) {
      runningTotal += page - nextExpectedPage + 1;
      advancedToPage = page;
    }
  }

  if (runningTotal === baseTotal) {
    return { next: state, changed: false, advancedToPage: null };
  }

  const effectiveDateKey = getEffectiveRamadanDateKey(schedule, todayDateKey, overrideRamadanDay);
  const next = finalizeTotalPagesUpdate(
    state,
    runningTotal,
    effectiveDateKey,
    schedule,
    now,
    overrideRamadanDay
  );
  return { next, changed: true, advancedToPage };
}

/**
 * Threshold-based session check avoids double-counting when the user already logged pages via Mushaf or quick input.
 */
export function isSessionCompleted(
  state: RamadanKhatmState,
  dayRow: RamadanScheduleDay,
  session: RamadanDaySession
): boolean {
  const total = Math.max(0, state.totalPagesRead);
  if (total < RAMADAN_1448_TOTAL_PAGES) {
    return total >= session.targetEndPage;
  }
  const mod = total % RAMADAN_1448_TOTAL_PAGES;
  if (mod === 0) {
    return dayRow.end === RAMADAN_1448_TOTAL_PAGES && session.targetEndPage === RAMADAN_1448_TOTAL_PAGES;
  }
  return mod >= session.targetEndPage;
}

export function toggleRamadanSession(
  state: RamadanKhatmState,
  dayRow: RamadanScheduleDay,
  sessionId: string,
  todayDateKey: string,
  schedule: RamadanScheduleDay[],
  now = Date.now(),
  overrideRamadanDay?: number
): RamadanKhatmState {
  const session = dayRow.sessions.find((s) => s.id === sessionId);
  if (!session) return state;

  const completedRounds = Math.floor(state.totalPagesRead / RAMADAN_1448_TOTAL_PAGES);
  const isRoundOne = state.totalPagesRead < RAMADAN_1448_TOTAL_PAGES;
  const currentlyDone = isSessionCompleted(state, dayRow, session);

  if (isRoundOne) {
    const nextTotal = currentlyDone
      ? Math.min(state.totalPagesRead, session.startPage - 1)
      : Math.max(state.totalPagesRead, session.targetEndPage);
    return finalizeTotalPagesUpdate(
      state,
      nextTotal,
      todayDateKey,
      schedule,
      now,
      overrideRamadanDay
    );
  }

  // Round 2+: adjust within the current round or safely add/subtract session pages
  const baseRoundPages = completedRounds * RAMADAN_1448_TOTAL_PAGES;
  const currentInRound = state.totalPagesRead % RAMADAN_1448_TOTAL_PAGES;

  if (!currentlyDone) {
    const targetInRound =
      currentInRound < session.targetEndPage
        ? session.targetEndPage
        : currentInRound + session.pages;
    return finalizeTotalPagesUpdate(
      state,
      baseRoundPages + targetInRound,
      todayDateKey,
      schedule,
      now,
      overrideRamadanDay
    );
  }

  const rolledBack = Math.max(baseRoundPages, baseRoundPages + session.startPage - 1);
  return finalizeTotalPagesUpdate(
    state,
    rolledBack,
    todayDateKey,
    schedule,
    now,
    overrideRamadanDay
  );
}

export function exportRamadanStateJson(state: RamadanKhatmState): string {
  return JSON.stringify(
    {
      app: 'NoorPath',
      module: 'ramadan_khatm_1448',
      version: 1,
      exportedAt: Date.now(),
      state,
    },
    null,
    2
  );
}

export function importRamadanStateJson(rawJson: string): RamadanKhatmState {
  const parsed = JSON.parse(rawJson) as {
    module?: string;
    state?: unknown;
    totalPagesRead?: unknown;
  };
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('รูปแบบไฟล์แผนรอมฎอนไม่ถูกต้อง');
  }
  const candidate = parsed.state ?? parsed;
  if (!candidate || typeof candidate !== 'object' || !('totalPagesRead' in candidate)) {
    throw new Error('ไม่พบข้อมูลความคืบหน้าในไฟล์ JSON');
  }
  const normalized = normalizeRamadanKhatmState(candidate);
  return {
    ...normalized,
    updatedAt: Math.max(Date.now(), normalized.updatedAt),
  };
}
