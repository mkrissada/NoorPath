import type {
  AthkarCategory,
  AthkarDataset,
  AthkarDailyLog,
  AthkarItem,
  AthkarMemoryStatus,
  AthkarStatsState,
  AyahRangeSegment,
  HifzProgressEntry,
} from '../types/models.ts';
import { shiftDateKey } from './stats.ts';
import {
  STORAGE_KEYS,
  createEmptyAthkarStats,
  getLocalDateKey,
  loadAthkarStats,
  normalizeAthkarStats,
  saveAthkarStats,
} from './storage.ts';
import { getAthkarCanonicalKey } from './athkarGroups.ts';

export const ATHKAR_STATS_STORAGE_KEY = STORAGE_KEYS.ATHKAR_STATS;
export const ATHKAR_DAILY_COUNTS_STORAGE_KEY = 'noorpath:athkar-counts';

function getBrowserLocalStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function loadDailyAthkarCounts(
  todayKey = getLocalDateKey(),
  storage: Pick<Storage, 'getItem'> | null = getBrowserLocalStorage()
): Record<string, number> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(ATHKAR_DAILY_COUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as {
      dateKey?: unknown;
      counts?: Record<string, unknown>;
    };
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.dateKey !== todayKey ||
      !parsed.counts ||
      typeof parsed.counts !== 'object'
    ) {
      return {};
    }
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed.counts)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveDailyAthkarCounts(
  counts: Record<string, number>,
  todayKey = getLocalDateKey(),
  storage: Pick<Storage, 'setItem'> | null = getBrowserLocalStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(
      ATHKAR_DAILY_COUNTS_STORAGE_KEY,
      JSON.stringify({ dateKey: todayKey, counts })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export {
  createEmptyAthkarStats,
  loadAthkarStats,
  normalizeAthkarStats,
  saveAthkarStats,
};

export function athkarItemKey(categoryId: string, itemId: number): string {
  return `${categoryId}:${itemId}`;
}

/**
 * Attributes any legacy unattributed daily tapCount / readCounts to the given deviceId
 * so existing local data merges additively with other devices without double-counting.
 */
export function attributeLegacyAthkarStats(
  state: AthkarStatsState,
  deviceId: string
): AthkarStatsState {
  if (!deviceId) return state;
  let dailyChanged = false;
  const nextDaily: Record<string, AthkarDailyLog> = { ...state.daily };

  for (const [dateKey, day] of Object.entries(state.daily)) {
    if (
      (day.tapCount || 0) > 0 &&
      (!day.tapCountByDevice || Object.keys(day.tapCountByDevice).length === 0)
    ) {
      nextDaily[dateKey] = {
        ...day,
        tapCountByDevice: { [deviceId]: day.tapCount },
      };
      dailyChanged = true;
    }
  }

  let readChanged = false;
  const nextReadByDevice: Record<string, Record<string, number>> = {
    ...(state.readCountsByDevice ?? {}),
  };

  for (const [itemKey, count] of Object.entries(state.readCounts)) {
    const existingByDev = nextReadByDevice[itemKey];
    if (count > 0 && (!existingByDev || Object.keys(existingByDev).length === 0)) {
      nextReadByDevice[itemKey] = { [deviceId]: count };
      readChanged = true;
    }
  }

  if (!dailyChanged && !readChanged) return state;

  return {
    ...state,
    ...(dailyChanged ? { daily: nextDaily } : {}),
    ...(readChanged ? { readCountsByDevice: nextReadByDevice } : {}),
  };
}

export function recordAthkarTap(
  state: AthkarStatsState,
  category: AthkarCategory,
  itemId: number,
  nextRemaining: number,
  allItemsCompleted: boolean,
  dateKey = getLocalDateKey(),
  deviceId?: string
): AthkarStatsState {
  const key = athkarItemKey(category.id, itemId);
  const prevDaily: AthkarDailyLog = state.daily[dateKey] ?? { tapCount: 0 };
  const completedCats = new Set(prevDaily.completedCategories ?? []);

  if (allItemsCompleted) {
    completedCats.add(category.id);
  }

  let nextTapCount = (prevDaily.tapCount || 0) + 1;
  let nextTapCountByDevice = prevDaily.tapCountByDevice
    ? { ...prevDaily.tapCountByDevice }
    : undefined;

  if (deviceId) {
    nextTapCountByDevice = { ...(prevDaily.tapCountByDevice ?? {}) };
    if (Object.keys(nextTapCountByDevice).length === 0 && (prevDaily.tapCount || 0) > 0) {
      nextTapCountByDevice[deviceId] = prevDaily.tapCount;
    }
    nextTapCountByDevice[deviceId] = (nextTapCountByDevice[deviceId] ?? 0) + 1;
    nextTapCount = Object.values(nextTapCountByDevice).reduce((sum, n) => sum + n, 0);
  }

  const nextDaily: AthkarDailyLog = {
    ...prevDaily,
    tapCount: nextTapCount,
    ...(nextTapCountByDevice ? { tapCountByDevice: nextTapCountByDevice } : {}),
    completedCategories: Array.from(completedCats),
    ...(category.id === 'sabah' && allItemsCompleted ? { sabah_completed: true } : {}),
    ...(category.id === 'masaa' && allItemsCompleted ? { masaa_completed: true } : {}),
  };

  const nextReadCounts = { ...state.readCounts };
  let nextReadCountsByDevice = state.readCountsByDevice;
  if (nextRemaining === 0) {
    if (deviceId) {
      nextReadCountsByDevice = { ...(state.readCountsByDevice ?? {}) };
      const itemDevMap = { ...(nextReadCountsByDevice[key] ?? {}) };
      if (Object.keys(itemDevMap).length === 0 && (nextReadCounts[key] || 0) > 0) {
        itemDevMap[deviceId] = nextReadCounts[key];
      }
      itemDevMap[deviceId] = (itemDevMap[deviceId] ?? 0) + 1;
      nextReadCountsByDevice[key] = itemDevMap;
      nextReadCounts[key] = Object.values(itemDevMap).reduce((sum, n) => sum + n, 0);
    } else {
      nextReadCounts[key] = (nextReadCounts[key] || 0) + 1;
    }
  }

  return {
    ...state,
    readCounts: nextReadCounts,
    ...(nextReadCountsByDevice ? { readCountsByDevice: nextReadCountsByDevice } : {}),
    daily: {
      ...state.daily,
      [dateKey]: nextDaily,
    },
  };
}

export function updateAthkarMemoryStatus(
  state: AthkarStatsState,
  categoryId: string,
  itemId: number,
  status: AthkarMemoryStatus,
  now = Date.now()
): AthkarStatsState {
  const key = athkarItemKey(categoryId, itemId);
  return {
    ...state,
    memoryStatus: {
      ...state.memoryStatus,
      [key]: status,
    },
    memoryUpdatedAt: {
      ...(state.memoryUpdatedAt ?? {}),
      [key]: now,
    },
  };
}

/**
 * Expands quran_refs segments into deduplicated "surah:ayah" keys.
 */
export function expandQuranRefs(refs?: AyahRangeSegment[]): string[] {
  if (!refs || refs.length === 0) return [];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const seg of refs) {
    const start = Math.max(1, Math.floor(seg.from));
    const end = Math.max(start, Math.floor(seg.to));
    for (let a = start; a <= end; a++) {
      const k = `${seg.surah}:${a}`;
      if (!seen.has(k)) {
        seen.add(k);
        keys.push(k);
      }
    }
  }
  return keys;
}

/**
 * Resolves the effective Azkar memorization status for an item, synchronizing
 * with Quran/Hifz memorization when the item links to full Quran ayahs.
 */
export function getEffectiveAthkarMemoryStatus(
  state: AthkarStatsState,
  categoryId: string,
  item: Pick<AthkarItem, 'id' | 'quran_refs'>,
  hifzProgress?: Record<string, HifzProgressEntry>
): AthkarMemoryStatus {
  const stored = state.memoryStatus[athkarItemKey(categoryId, item.id)] ?? 'learning';
  const linkedKeys = expandQuranRefs(item.quran_refs);
  if (!hifzProgress || linkedKeys.length === 0) {
    return stored;
  }

  let allMemorized = true;
  let anyReview = false;
  for (const k of linkedKeys) {
    const entry = hifzProgress[k];
    const valid = entry && !entry.deleted && entry.status !== 'none';
    if (!valid || entry.status !== 'memorized') {
      allMemorized = false;
    }
    if (valid && entry.status === 'review') {
      anyReview = true;
    }
  }

  if (allMemorized) return 'memorized';
  if (stored === 'memorized') {
    return anyReview ? 'review' : 'learning';
  }
  return stored;
}

/**
 * Synchronizes memoryStatus across all Azkar items in the dataset that share
 * any of the target Quran ayah keys.
 */
export function syncAthkarMemoryStatusForQuranRefs(
  state: AthkarStatsState,
  dataset: AthkarDataset | null,
  targetKeys: string[],
  status: AthkarMemoryStatus,
  now = Date.now()
): AthkarStatsState {
  if (!dataset || targetKeys.length === 0) return state;
  const targetSet = new Set(targetKeys);
  const nextMemoryStatus = { ...state.memoryStatus };
  const nextMemoryUpdatedAt = { ...(state.memoryUpdatedAt ?? {}) };
  let changed = false;

  for (const cat of dataset.categories) {
    for (const it of cat.items) {
      const refs = expandQuranRefs(it.quran_refs);
      if (refs.length > 0 && refs.every((k) => targetSet.has(k))) {
        const key = athkarItemKey(cat.id, it.id);
        if (nextMemoryStatus[key] !== status) {
          nextMemoryStatus[key] = status;
          nextMemoryUpdatedAt[key] = now;
          changed = true;
        }
      }
    }
  }

  return changed
    ? { ...state, memoryStatus: nextMemoryStatus, memoryUpdatedAt: nextMemoryUpdatedAt }
    : state;
}

/**
 * Synchronizes memoryStatus across all identical Azkar items in other categories
 * (e.g., Sayyidul Istighfar in sabah and masaa, or 3 Quls across 4 categories).
 */
export function syncAthkarMemoryStatusForSiblings(
  state: AthkarStatsState,
  dataset: AthkarDataset | null,
  categoryId: string,
  itemId: number,
  status: AthkarMemoryStatus,
  now = Date.now()
): AthkarStatsState {
  if (!dataset) return state;
  const cat = dataset.categories.find((c) => c.id === categoryId);
  const item = cat?.items.find((i) => i.id === itemId);
  if (!item) return state;

  const targetCanon = getAthkarCanonicalKey(item);
  const nextMemoryStatus = { ...state.memoryStatus };
  const nextMemoryUpdatedAt = { ...(state.memoryUpdatedAt ?? {}) };
  let changed = false;

  for (const c of dataset.categories) {
    for (const it of c.items) {
      if (getAthkarCanonicalKey(it) === targetCanon) {
        const key = athkarItemKey(c.id, it.id);
        if (nextMemoryStatus[key] !== status) {
          nextMemoryStatus[key] = status;
          nextMemoryUpdatedAt[key] = now;
          changed = true;
        }
      }
    }
  }

  return changed
    ? { ...state, memoryStatus: nextMemoryStatus, memoryUpdatedAt: nextMemoryUpdatedAt }
    : state;
}

function isDayActive(log: AthkarDailyLog | undefined): boolean {
  if (!log) return false;
  return (
    (log.tapCount || 0) > 0 ||
    Boolean(log.sabah_completed) ||
    Boolean(log.masaa_completed) ||
    (log.completedCategories?.length ?? 0) > 0
  );
}

export interface WeeklyHabitDay {
  dateKey: string;
  dayShort: string;
  dayFull: string;
  dateNum: string;
  isToday: boolean;
  isFuture: boolean;
  sabahCompleted: boolean;
  masaaCompleted: boolean;
  tapCount: number;
}

export interface AthkarCategoryMastery {
  id: string;
  title_th: string;
  title_ar: string;
  totalItems: number;
  memorizedCount: number;
  reviewingCount: number;
  learningCount: number;
  masteryPercent: number;
  completedToday: boolean;
}

export interface AthkarDashboardStats {
  currentStreak: number;
  longestStreak: number;
  todayTapCount: number;
  memorizedCount: number;
  reviewingCount: number;
  learningCount: number;
  totalItems: number;
  memorizedPercent: number;
  weeklyHabit: WeeklyHabitDay[];
  categoryMastery: AthkarCategoryMastery[];
}

const THAI_WEEKDAYS_MON_FIRST = [
  { short: 'จ.', full: 'จันทร์' },
  { short: 'อ.', full: 'อังคาร' },
  { short: 'พ.', full: 'พุธ' },
  { short: 'พฤ.', full: 'พฤหัสบดี' },
  { short: 'ศ.', full: 'ศุกร์' },
  { short: 'ส.', full: 'เสาร์' },
  { short: 'อา.', full: 'อาทิตย์' },
];

export function computeAthkarDashboardStats(
  state: AthkarStatsState,
  dataset: AthkarDataset | null,
  todayKey = getLocalDateKey(),
  hifzProgress?: Record<string, HifzProgressEntry>
): AthkarDashboardStats {
  // 1. Streak calculation
  const activeDates = Object.keys(state.daily)
    .filter((k) => isDayActive(state.daily[k]))
    .sort();

  let currentStreak = 0;
  let cursor = isDayActive(state.daily[todayKey])
    ? todayKey
    : shiftDateKey(todayKey, -1);

  while (isDayActive(state.daily[cursor])) {
    currentStreak++;
    cursor = shiftDateKey(cursor, -1);
  }

  let longestStreak = 0;
  let run = 0;
  let prevDate = '';
  for (const dk of activeDates) {
    if (prevDate && shiftDateKey(prevDate, 1) === dk) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDate = dk;
  }

  const todayLog = state.daily[todayKey];
  const todayTapCount = todayLog?.tapCount ?? 0;

  // 2. Weekly Habit Tracker (Monday - Sunday of current week)
  const [yStr, mStr, dStr] = todayKey.split('-');
  const todayUtc = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)));
  const jsDay = todayUtc.getUTCDay(); // 0=Sun, 1=Mon, ...
  const offsetFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const mondayKey = shiftDateKey(todayKey, -offsetFromMonday);

  const weeklyHabit: WeeklyHabitDay[] = THAI_WEEKDAYS_MON_FIRST.map((wd, idx) => {
    const dk = shiftDateKey(mondayKey, idx);
    const log = state.daily[dk];
    const completedCats = new Set(log?.completedCategories ?? []);
    return {
      dateKey: dk,
      dayShort: wd.short,
      dayFull: wd.full,
      dateNum: dk.slice(8, 10),
      isToday: dk === todayKey,
      isFuture: dk > todayKey,
      sabahCompleted: Boolean(log?.sabah_completed) || completedCats.has('sabah'),
      masaaCompleted: Boolean(log?.masaa_completed) || completedCats.has('masaa'),
      tapCount: log?.tapCount ?? 0,
    };
  });

  // 3. Memorization & Category Mastery
  const categories = dataset?.categories ?? [];
  let totalItems = 0;
  let memorizedCount = 0;
  let reviewingCount = 0;
  let learningCount = 0;

  const todayCompletedCats = new Set(todayLog?.completedCategories ?? []);
  if (todayLog?.sabah_completed) todayCompletedCats.add('sabah');
  if (todayLog?.masaa_completed) todayCompletedCats.add('masaa');

  const categoryMastery: AthkarCategoryMastery[] = categories.map((cat) => {
    let catMem = 0;
    let catRev = 0;
    let catLearn = 0;
    for (const item of cat.items) {
      const status = getEffectiveAthkarMemoryStatus(state, cat.id, item, hifzProgress);
      if (status === 'memorized') catMem++;
      else if (status === 'review') catRev++;
      else catLearn++;
    }
    const catTotal = cat.items.length;
    totalItems += catTotal;
    memorizedCount += catMem;
    reviewingCount += catRev;
    learningCount += catLearn;

    return {
      id: cat.id,
      title_th: cat.title_th,
      title_ar: cat.title_ar,
      totalItems: catTotal,
      memorizedCount: catMem,
      reviewingCount: catRev,
      learningCount: catLearn,
      masteryPercent: catTotal > 0 ? Math.round((catMem / catTotal) * 100) : 0,
      completedToday: todayCompletedCats.has(cat.id),
    };
  });

  const memorizedPercent =
    totalItems > 0 ? Math.round((memorizedCount / totalItems) * 100) : 0;

  return {
    currentStreak,
    longestStreak,
    todayTapCount,
    memorizedCount,
    reviewingCount,
    learningCount,
    totalItems,
    memorizedPercent,
    weeklyHabit,
    categoryMastery,
  };
}
