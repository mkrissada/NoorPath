import type {
  AppSettings,
  AthkarDailyLog,
  AthkarMemoryStatus,
  AthkarStatsState,
  AwammCategory,
  AwammEntry,
  AwammEpisodeItem,
  AwammEpisodeSession,
  AwammReviewLog,
  BookmarkItem,
  DonationEntry,
  DonationFrequency,
  DonationType,
  EnglishTranslationKey,
  HifzProgressEntry,
  LastReadState,
  MushafPageState,
  QuranNote,
  RamadanKhatmState,
  ReadingLog,
  SavingsGoal,
  SyncConfig,
  SyncRecord,
  TafsirKey,
  TranslationKey,
  UserBackupPayload,
  YouTubeRecitationClip,
} from '../types/models.ts';
import { ensureDefaultSavingsGoals } from './donationStats.ts';
import {
  createDefaultRamadanKhatmState,
  normalizeRamadanKhatmState,
} from './ramadanKhatm.ts';
import { normalizeQuranNotes, sortQuranNotes } from './quranNotes.ts';
import {
  loadCustomYouTubeClips,
  normalizeYouTubeClipList,
  saveCustomYouTubeClips,
  sortCustomYouTubeClips,
} from './ytRecitations.ts';

export const STORAGE_KEYS = {
  SETTINGS: 'noorpath:settings:v1',
  LAST_READ: 'noorpath:lastRead:v1',
  MUSHAF_PAGE: 'noorpath:mushafPage:v1',
  BOOKMARKS: 'noorpath:bookmarks:v1',
  QURAN_NOTES: 'noorpath:quranNotes:v1',
  HIFZ: 'noorpath:hifz:v1',
  READING: 'noorpath:reading:v1',
  ATHKAR_STATS: 'noorpath:athkar-stats:v1',
  AWAMM_LOGS: 'noorpath:awammLogs:v1',
  AWAMM_SEED_VERSION: 'noorpath:awammSeedVersion:v1',
  DONATION_LOGS: 'noorpath:donationLogs:v1',
  SAVINGS_GOALS: 'noorpath:savingsGoals:v1',
  CUSTOM_SURAH_NAMES: 'noorpath:customSurahNamesTh:v1',
  RAMADAN_KHATM: 'noorpath:ramadanKhatm:v1',
  RAMADAN_SIMULATED_DAY: 'noorpath:ramadanSimulatedDay:v1',
  SYNC_CONFIG: 'noorpath:sync:config:v1',
  SYNC_OUTBOX: 'noorpath:sync:outbox:v1',
  SYNC_TOMBSTONES: 'noorpath:sync:tombstones:v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'parchment',
  arabicFontSize: 30,
  thaiFontSize: 16,
  mushafFontSize: 30,
  mushafRenderMode: 'qcf-v2',
  mushafTwoPageSpread: true,
  autoTrackReading: true,
  activeTranslations: ['th_kfgqpc'],
  activeTafsir: 'th_mokhtasar',
  compareTranslations: false,
  englishTranslation: 'en_saheeh',
  showFootnotes: true,
  primaryReciterId: 'sheikh-abdallah-humeid',
  fallbackReciterId: 'alafasy',
  useLocalSheikhAudio: false,
};

export const DEFAULT_LAST_READ: LastReadState = {
  surah: 1,
  ayah: 1,
  timestamp: 0,
};

export const DEFAULT_MUSHAF_PAGE: MushafPageState = {
  page: 1,
  updatedAt: 0,
};

export function createEmptyReadingLog(): ReadingLog {
  return {
    readAyahs: {},
    readHadith: {},
    dailyByDevice: {},
    khatm: {
      count: 0,
      completedAt: [],
      resetAt: 0,
      updatedAt: 0,
    },
  };
}

export function getLocalDateKey(ts = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getStorage(): Storage | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function hasStoredKey(key: string): boolean {
  const ls = getStorage();
  if (!ls) return false;
  try {
    return ls.getItem(key) !== null;
  } catch {
    return false;
  }
}

function readJson<T>(key: string, fallback: T): T {
  const ls = getStorage();
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  const ls = getStorage();
  if (!ls) return;
  try {
    ls.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors cleanly
  }
}

const VALID_ENGLISH_KEYS: EnglishTranslationKey[] = [
  'en_saheeh',
  'en_rowwad',
  'en_hilali_khan',
];

function normalizeSavedSettings(saved: Partial<AppSettings> | undefined): AppSettings {
  const raw = saved ?? {};
  // Legacy settings stored before English comparison support defaulted to 2 Thai translations
  // with compareTranslations=true and had no englishTranslation field.
  const isLegacySettings = raw.englishTranslation === undefined;
  const firstThai: TranslationKey =
    Array.isArray(raw.activeTranslations) && raw.activeTranslations[0] === 'th_rowwad'
      ? 'th_rowwad'
      : 'th_kfgqpc';
  const englishTranslation: EnglishTranslationKey =
    raw.englishTranslation && VALID_ENGLISH_KEYS.includes(raw.englishTranslation)
      ? raw.englishTranslation
      : DEFAULT_SETTINGS.englishTranslation;
  const activeTafsir: TafsirKey =
    raw.activeTafsir === 'th_ibn_kathir' ? 'th_ibn_kathir' : 'th_mokhtasar';

  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    mushafRenderMode: 'qcf-v2',
    mushafFontSize:
      typeof raw.mushafFontSize === 'number'
        ? raw.mushafFontSize
        : raw.arabicFontSize ?? DEFAULT_SETTINGS.mushafFontSize,
    activeTranslations: isLegacySettings ? DEFAULT_SETTINGS.activeTranslations : [firstThai],
    activeTafsir,
    compareTranslations: isLegacySettings ? false : Boolean(raw.compareTranslations),
    englishTranslation,
  };
}

export function loadSettings(): AppSettings {
  const saved = readJson<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS, {});
  return normalizeSavedSettings(saved);
}

export function saveSettings(settings: AppSettings): void {
  writeJson(STORAGE_KEYS.SETTINGS, settings);
}

export function normalizeCustomSurahNames(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const num = Number(k);
    if (!Number.isInteger(num) || num < 1 || num > 114) continue;
    if (typeof v !== 'string') continue;
    const trimmed = v.trim();
    if (trimmed) {
      out[String(num)] = trimmed;
    }
  }
  return out;
}

export function loadCustomSurahNames(): Record<string, string> {
  return normalizeCustomSurahNames(readJson<unknown>(STORAGE_KEYS.CUSTOM_SURAH_NAMES, {}));
}

export function saveCustomSurahNames(map: Record<string, string>): void {
  writeJson(STORAGE_KEYS.CUSTOM_SURAH_NAMES, normalizeCustomSurahNames(map));
}

export function normalizeRamadanKhatm(raw: unknown): RamadanKhatmState {
  return normalizeRamadanKhatmState(raw);
}

export function loadRamadanKhatm(): RamadanKhatmState {
  const saved = readJson<unknown>(STORAGE_KEYS.RAMADAN_KHATM, null);
  return saved ? normalizeRamadanKhatmState(saved) : createDefaultRamadanKhatmState();
}

export function saveRamadanKhatm(state: RamadanKhatmState): void {
  writeJson(STORAGE_KEYS.RAMADAN_KHATM, normalizeRamadanKhatmState(state));
}

export function normalizeRamadanSimulatedDay(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1) return null;
  return Math.max(1, Math.min(30, Math.floor(raw)));
}

export function loadRamadanSimulatedDay(): number | null {
  const saved = readJson<unknown>(STORAGE_KEYS.RAMADAN_SIMULATED_DAY, null);
  return normalizeRamadanSimulatedDay(saved);
}

export function saveRamadanSimulatedDay(day: number | null): void {
  const normalized = normalizeRamadanSimulatedDay(day);
  if (normalized === null) {
    const ls = getStorage();
    if (!ls) return;
    try {
      ls.removeItem(STORAGE_KEYS.RAMADAN_SIMULATED_DAY);
    } catch {
      // Ignore storage errors cleanly
    }
    return;
  }
  writeJson(STORAGE_KEYS.RAMADAN_SIMULATED_DAY, normalized);
}

export function loadLastRead(): LastReadState {
  const saved = readJson<Partial<LastReadState>>(STORAGE_KEYS.LAST_READ, DEFAULT_LAST_READ);
  return {
    surah: typeof saved.surah === 'number' && saved.surah >= 1 && saved.surah <= 114 ? saved.surah : 1,
    ayah: typeof saved.ayah === 'number' && saved.ayah >= 1 ? saved.ayah : 1,
    timestamp: typeof saved.timestamp === 'number' ? saved.timestamp : 0,
  };
}

export function saveLastRead(lastRead: LastReadState): void {
  writeJson(STORAGE_KEYS.LAST_READ, lastRead);
}

export function loadMushafPage(): MushafPageState {
  const saved = readJson<Partial<MushafPageState>>(STORAGE_KEYS.MUSHAF_PAGE, DEFAULT_MUSHAF_PAGE);
  const page = typeof saved.page === 'number' ? Math.max(1, Math.min(604, Math.floor(saved.page))) : 1;
  return {
    page,
    updatedAt: typeof saved.updatedAt === 'number' ? saved.updatedAt : 0,
  };
}

export function saveMushafPage(state: MushafPageState): void {
  writeJson(STORAGE_KEYS.MUSHAF_PAGE, state);
}

export function normalizeBookmarks(items: unknown): BookmarkItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((b): b is BookmarkItem => Boolean(b && typeof b === 'object' && 'id' in b))
    .map((b) => {
      const cleanAyahs = Array.isArray(b.ayahs)
        ? Array.from(
            new Set(
              b.ayahs
                .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 1)
                .map((n) => Math.floor(n))
            )
          ).sort((x, y) => x - y)
        : undefined;
      const cleanAyahEnd =
        typeof b.ayahEnd === 'number' && Number.isFinite(b.ayahEnd) && b.ayahEnd >= 1
          ? Math.floor(b.ayahEnd)
          : undefined;
      const out: BookmarkItem = {
        ...b,
        note: typeof b.note === 'string' ? b.note : '',
        createdAt: typeof b.createdAt === 'number' ? b.createdAt : Date.now(),
        updatedAt:
          typeof b.updatedAt === 'number'
            ? b.updatedAt
            : typeof b.createdAt === 'number'
              ? b.createdAt
              : Date.now(),
      };
      if (cleanAyahs && cleanAyahs.length > 0) {
        out.ayahs = cleanAyahs;
      } else {
        delete out.ayahs;
      }
      if (cleanAyahEnd !== undefined) {
        out.ayahEnd = cleanAyahEnd;
      } else {
        delete out.ayahEnd;
      }
      return out;
    });
}

export function loadBookmarks(): BookmarkItem[] {
  return normalizeBookmarks(readJson<unknown>(STORAGE_KEYS.BOOKMARKS, []));
}

export function saveBookmarks(bookmarks: BookmarkItem[]): void {
  writeJson(STORAGE_KEYS.BOOKMARKS, bookmarks);
}

export function loadQuranNotes(): QuranNote[] {
  return normalizeQuranNotes(readJson<unknown>(STORAGE_KEYS.QURAN_NOTES, []));
}

export function saveQuranNotes(notes: QuranNote[]): void {
  writeJson(STORAGE_KEYS.QURAN_NOTES, sortQuranNotes(notes));
}

export function normalizeHifzProgress(
  raw: unknown
): Record<string, HifzProgressEntry> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, HifzProgressEntry> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const e = v as Partial<HifzProgressEntry>;
    const lastReviewedAt = typeof e.lastReviewedAt === 'number' ? e.lastReviewedAt : 0;
    const updatedAt = typeof e.updatedAt === 'number' ? e.updatedAt : lastReviewedAt;
    if (e.deleted || e.status === 'none') {
      continue;
    }
    if (e.status === 'learning' || e.status === 'memorized' || e.status === 'review') {
      out[k] = {
        status: e.status,
        reviewCount: typeof e.reviewCount === 'number' ? e.reviewCount : 1,
        lastReviewedAt,
        updatedAt,
      };
    }
  }
  return out;
}

export function loadHifzProgress(): Record<string, HifzProgressEntry> {
  return normalizeHifzProgress(readJson<unknown>(STORAGE_KEYS.HIFZ, {}));
}

export function saveHifzProgress(progress: Record<string, HifzProgressEntry>): void {
  writeJson(STORAGE_KEYS.HIFZ, progress);
}

export function normalizeReadingLog(raw: unknown): ReadingLog {
  const empty = createEmptyReadingLog();
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Partial<ReadingLog>;
  const readAyahs: Record<string, number> = {};
  if (r.readAyahs && typeof r.readAyahs === 'object') {
    for (const [k, v] of Object.entries(r.readAyahs)) {
      if (typeof v === 'number' && Number.isFinite(v)) readAyahs[k] = v;
    }
  }
  const readHadith: Record<string, number> = {};
  if (r.readHadith && typeof r.readHadith === 'object') {
    for (const [k, v] of Object.entries(r.readHadith)) {
      if (typeof v === 'number' && Number.isFinite(v)) readHadith[k] = v;
    }
  }
  const dailyByDevice: Record<string, Record<string, number>> = {};
  if (r.dailyByDevice && typeof r.dailyByDevice === 'object') {
    for (const [dateKey, devMap] of Object.entries(r.dailyByDevice)) {
      if (!devMap || typeof devMap !== 'object') continue;
      dailyByDevice[dateKey] = {};
      for (const [devId, count] of Object.entries(devMap)) {
        if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
          dailyByDevice[dateKey][devId] = count;
        }
      }
    }
  }
  const khatmRaw = (r.khatm && typeof r.khatm === 'object' ? r.khatm : {}) as Partial<
    ReadingLog['khatm']
  >;
  return {
    readAyahs,
    readHadith,
    dailyByDevice,
    khatm: {
      count: typeof khatmRaw.count === 'number' ? khatmRaw.count : 0,
      completedAt: Array.isArray(khatmRaw.completedAt)
        ? khatmRaw.completedAt.filter((n): n is number => typeof n === 'number')
        : [],
      resetAt: typeof khatmRaw.resetAt === 'number' ? khatmRaw.resetAt : 0,
      updatedAt: typeof khatmRaw.updatedAt === 'number' ? khatmRaw.updatedAt : 0,
    },
  };
}

export function loadReadingLog(): ReadingLog {
  return normalizeReadingLog(readJson<unknown>(STORAGE_KEYS.READING, {}));
}

export function saveReadingLog(log: ReadingLog): void {
  writeJson(STORAGE_KEYS.READING, log);
}

export function createEmptyAthkarStats(): AthkarStatsState {
  return {
    readCounts: {},
    memoryStatus: {},
    daily: {},
  };
}

const VALID_ATHKAR_MEMORY_STATUSES = new Set<AthkarMemoryStatus>([
  'learning',
  'review',
  'memorized',
]);

export function normalizeAthkarStats(raw: unknown): AthkarStatsState {
  const empty = createEmptyAthkarStats();
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Partial<AthkarStatsState>;

  const readCounts: Record<string, number> = {};
  if (r.readCounts && typeof r.readCounts === 'object') {
    for (const [k, v] of Object.entries(r.readCounts)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        readCounts[k] = Math.floor(v);
      }
    }
  }

  const readCountsByDevice: Record<string, Record<string, number>> = {};
  if (r.readCountsByDevice && typeof r.readCountsByDevice === 'object') {
    for (const [itemKey, devMap] of Object.entries(r.readCountsByDevice)) {
      if (!devMap || typeof devMap !== 'object') continue;
      const cleanDev: Record<string, number> = {};
      let sum = 0;
      for (const [devId, count] of Object.entries(devMap)) {
        if (devId && typeof count === 'number' && Number.isFinite(count) && count > 0) {
          const cleanCount = Math.floor(count);
          cleanDev[devId] = cleanCount;
          sum += cleanCount;
        }
      }
      if (Object.keys(cleanDev).length > 0) {
        readCountsByDevice[itemKey] = cleanDev;
        readCounts[itemKey] = sum;
      }
    }
  }

  const memoryStatus: Record<string, AthkarMemoryStatus> = {};
  if (r.memoryStatus && typeof r.memoryStatus === 'object') {
    for (const [k, v] of Object.entries(r.memoryStatus)) {
      if (typeof v === 'string' && VALID_ATHKAR_MEMORY_STATUSES.has(v as AthkarMemoryStatus)) {
        memoryStatus[k] = v as AthkarMemoryStatus;
      }
    }
  }

  const memoryUpdatedAt: Record<string, number> = {};
  if (r.memoryUpdatedAt && typeof r.memoryUpdatedAt === 'object') {
    for (const [k, v] of Object.entries(r.memoryUpdatedAt)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        memoryUpdatedAt[k] = v;
      }
    }
  }

  const daily: Record<string, AthkarDailyLog> = {};
  if (r.daily && typeof r.daily === 'object') {
    for (const [dateKey, day] of Object.entries(r.daily)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !day || typeof day !== 'object') continue;
      const d = day as Partial<AthkarDailyLog>;
      const byDev: Record<string, number> = {};
      let devSum = 0;
      if (d.tapCountByDevice && typeof d.tapCountByDevice === 'object') {
        for (const [devId, count] of Object.entries(d.tapCountByDevice)) {
          if (devId && typeof count === 'number' && Number.isFinite(count) && count > 0) {
            const cleanCount = Math.floor(count);
            byDev[devId] = cleanCount;
            devSum += cleanCount;
          }
        }
      }
      const rawTap =
        typeof d.tapCount === 'number' && Number.isFinite(d.tapCount) && d.tapCount > 0
          ? Math.floor(d.tapCount)
          : 0;
      const hasByDev = Object.keys(byDev).length > 0;
      const tapCount = hasByDev ? devSum : rawTap;
      const completedCategories = Array.isArray(d.completedCategories)
        ? Array.from(
            new Set(
              d.completedCategories.filter((c): c is string => typeof c === 'string' && c.length > 0)
            )
          )
        : undefined;

      const entry: AthkarDailyLog = {
        tapCount,
        ...(hasByDev ? { tapCountByDevice: byDev } : {}),
        ...(d.sabah_completed ? { sabah_completed: true } : {}),
        ...(d.masaa_completed ? { masaa_completed: true } : {}),
        ...(completedCategories && completedCategories.length > 0 ? { completedCategories } : {}),
      };
      daily[dateKey] = entry;
    }
  }

  return {
    readCounts,
    ...(Object.keys(readCountsByDevice).length > 0 ? { readCountsByDevice } : {}),
    memoryStatus,
    ...(Object.keys(memoryUpdatedAt).length > 0 ? { memoryUpdatedAt } : {}),
    daily,
  };
}

export function loadAthkarStats(): AthkarStatsState {
  return normalizeAthkarStats(readJson<unknown>(STORAGE_KEYS.ATHKAR_STATS, {}));
}

export function saveAthkarStats(state: AthkarStatsState): void {
  writeJson(STORAGE_KEYS.ATHKAR_STATS, state);
}

const VALID_AWAMM_CATEGORIES: AwammCategory[] = [
  'live_lecture',
  'mosque_event',
  'book_reading',
  'online_study',
  'other',
];

export function formatSecondsToHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function normalizeDurationHms(input?: string | number | null): string | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return undefined;
    const totalSeconds = Math.round(input * 60);
    return totalSeconds > 0 ? formatSecondsToHms(totalSeconds) : undefined;
  }
  if (typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const hmsMatch = /^(\d+):(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  if (hmsMatch) {
    const h = Number(hmsMatch[1]);
    const m = Number(hmsMatch[2]);
    const s = Number(hmsMatch[3]);
    if (m >= 60 || s >= 60) return undefined;
    const totalSeconds = h * 3600 + m * 60 + s;
    return totalSeconds > 0 ? formatSecondsToHms(totalSeconds) : undefined;
  }

  const msMatch = /^(\d{1,3}):(\d{1,2})$/.exec(trimmed);
  if (msMatch) {
    const m = Number(msMatch[1]);
    const s = Number(msMatch[2]);
    if (s >= 60) return undefined;
    const totalSeconds = m * 60 + s;
    return totalSeconds > 0 ? formatSecondsToHms(totalSeconds) : undefined;
  }

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const mins = Number(trimmed);
    if (!Number.isFinite(mins) || mins <= 0) return undefined;
    const totalSeconds = Math.round(mins * 60);
    return totalSeconds > 0 ? formatSecondsToHms(totalSeconds) : undefined;
  }

  return undefined;
}

export function parseDurationToSeconds(input?: string | number | null): number | undefined {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return undefined;
    const totalSeconds = Math.round(input * 60);
    return totalSeconds > 0 ? totalSeconds : undefined;
  }
  const normalized = normalizeDurationHms(input);
  if (!normalized) return undefined;
  const [hStr, mStr, sStr] = normalized.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const s = Number(sStr);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : undefined;
}

export function parseDurationToMinutes(input?: string | number | null): number | undefined {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return undefined;
    const totalSeconds = Math.round(input * 60);
    return totalSeconds > 0 ? Math.max(1, Math.round(totalSeconds / 60)) : undefined;
  }
  const normalized = normalizeDurationHms(input);
  if (!normalized) return undefined;
  const [hStr, mStr, sStr] = normalized.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const s = Number(sStr);
  return Math.max(1, Math.round(h * 60 + m + s / 60));
}

export function formatMinutesToHms(minutes?: number): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes)) return '';
  const rounded = Math.round(minutes);
  if (rounded < 1) return '';
  return formatSecondsToHms(rounded * 60);
}

export function sortAwammEntries(entries: AwammEntry[]): AwammEntry[] {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt ?? 0) - (a.createdAt ?? 0);
  });
}

export function normalizeAwammReviews(raw: unknown): AwammReviewLog[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, AwammReviewLog>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<AwammReviewLog>;
    if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
    const cleanHms = normalizeDurationHms(r.durationHms);
    const mins =
      typeof r.durationMinutes === 'number' &&
      Number.isFinite(r.durationMinutes) &&
      r.durationMinutes > 0
        ? Math.round(r.durationMinutes)
        : parseDurationToMinutes(cleanHms) ?? 0;
    const note = typeof r.note === 'string' && r.note.trim() ? r.note.trim() : undefined;
    if (mins <= 0 && !note) continue;
    const id =
      typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `rev-${r.date}-${i}`;
    byId.set(id, {
      id,
      date: r.date,
      durationMinutes: mins,
      ...(cleanHms && mins > 0 ? { durationHms: cleanHms } : {}),
      ...(note ? { note } : {}),
    });
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.id.localeCompare(b.id);
  });
}

export function normalizeAwammEpisodes(raw: unknown): AwammEpisodeItem[] {
  if (!Array.isArray(raw)) return [];
  const byNum = new Map<number, AwammEpisodeItem>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const ep = item as Partial<AwammEpisodeItem>;
    const num =
      typeof ep.episodeNumber === 'number' && Number.isFinite(ep.episodeNumber)
        ? Math.floor(ep.episodeNumber)
        : 0;
    if (num < 1) continue;

    const clean: AwammEpisodeItem = { episodeNumber: num };
    if (typeof ep.title === 'string' && ep.title.trim()) {
      clean.title = ep.title.trim();
    }
    const cleanClipHms = normalizeDurationHms(ep.clipDurationHms);
    if (cleanClipHms) {
      clean.clipDurationHms = cleanClipHms;
    }
    if (
      typeof ep.clipDurationMinutes === 'number' &&
      Number.isFinite(ep.clipDurationMinutes) &&
      ep.clipDurationMinutes > 0
    ) {
      clean.clipDurationMinutes = Math.round(ep.clipDurationMinutes);
    } else if (cleanClipHms) {
      clean.clipDurationMinutes = parseDurationToMinutes(cleanClipHms);
    }
    if (
      typeof ep.durationMinutes === 'number' &&
      Number.isFinite(ep.durationMinutes) &&
      ep.durationMinutes > 0
    ) {
      clean.durationMinutes = Math.round(ep.durationMinutes);
    }
    if (typeof ep.studiedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ep.studiedDate)) {
      clean.studiedDate = ep.studiedDate;
    }

    if (Array.isArray(ep.sessions) && ep.sessions.length > 0) {
      const sessByDate = new Map<string, AwammEpisodeSession>();
      for (const s of ep.sessions) {
        if (!s || typeof s !== 'object') continue;
        const sess = s as Partial<AwammEpisodeSession>;
        if (typeof sess.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(sess.date)) continue;
        const cleanHms = normalizeDurationHms(sess.durationHms);
        const mins =
          typeof sess.durationMinutes === 'number' &&
          Number.isFinite(sess.durationMinutes) &&
          sess.durationMinutes > 0
            ? Math.round(sess.durationMinutes)
            : parseDurationToMinutes(cleanHms) ?? 0;
        if (mins <= 0) continue;
        sessByDate.set(sess.date, {
          date: sess.date,
          durationMinutes: mins,
          ...(cleanHms ? { durationHms: cleanHms } : {}),
        });
      }
      const sessions = Array.from(sessByDate.values()).sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      if (sessions.length > 0) {
        clean.sessions = sessions;
        clean.durationMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
        const latestSessionDate = sessions[sessions.length - 1].date;
        if (!clean.studiedDate || latestSessionDate > clean.studiedDate) {
          clean.studiedDate = latestSessionDate;
        }
      }
    }

    if (typeof ep.note === 'string' && ep.note.trim()) {
      clean.note = ep.note.trim();
    }
    const reviews = normalizeAwammReviews(ep.reviews);
    if (reviews.length > 0) {
      clean.reviews = reviews;
      const latestReviewDate = reviews[reviews.length - 1].date;
      if (!clean.studiedDate || latestReviewDate > clean.studiedDate) {
        clean.studiedDate = latestReviewDate;
      }
    }
    byNum.set(num, clean);
  }
  return Array.from(byNum.values()).sort((a, b) => a.episodeNumber - b.episodeNumber);
}

export function normalizeAwammEntries(raw: unknown): AwammEntry[] {
  if (!Array.isArray(raw)) return [];
  const list: AwammEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<AwammEntry>;
    if (typeof e.id !== 'string' || !e.id.trim()) continue;
    const title = typeof e.title === 'string' ? e.title.trim() : '';
    const keyTakeaways = typeof e.keyTakeaways === 'string' ? e.keyTakeaways.trim() : '';
    const studiedEpisodes = normalizeAwammEpisodes(e.studiedEpisodes);
    const hasPages =
      typeof e.pagesRead === 'number' && Number.isFinite(e.pagesRead) && e.pagesRead > 0;
    if (!title && !keyTakeaways && studiedEpisodes.length === 0 && !hasPages) continue;
    const category: AwammCategory =
      e.category && VALID_AWAMM_CATEGORIES.includes(e.category) ? e.category : 'other';
    const date =
      typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
        ? e.date
        : getLocalDateKey();
    const createdAt = typeof e.createdAt === 'number' ? e.createdAt : Date.now();
    const updatedAt = typeof e.updatedAt === 'number' ? e.updatedAt : createdAt;

    const clean: AwammEntry = {
      id: e.id.trim(),
      date,
      category,
      title: title || 'บันทึกการเรียนรู้',
      keyTakeaways,
      createdAt,
      updatedAt,
    };
    if (typeof e.source === 'string' && e.source.trim()) {
      clean.source = e.source.trim();
    }
    const cleanEntryClipHms = normalizeDurationHms(e.clipDurationHms);
    if (cleanEntryClipHms) {
      clean.clipDurationHms = cleanEntryClipHms;
    }
    if (
      typeof e.clipDurationMinutes === 'number' &&
      Number.isFinite(e.clipDurationMinutes) &&
      e.clipDurationMinutes > 0
    ) {
      clean.clipDurationMinutes = Math.round(e.clipDurationMinutes);
    } else if (cleanEntryClipHms) {
      clean.clipDurationMinutes = parseDurationToMinutes(cleanEntryClipHms);
    }
    const cleanEntryDurHms =
      category !== 'book_reading' ? normalizeDurationHms(e.durationHms) : undefined;
    if (cleanEntryDurHms) {
      clean.durationHms = cleanEntryDurHms;
    }
    if (
      typeof e.durationMinutes === 'number' &&
      Number.isFinite(e.durationMinutes) &&
      e.durationMinutes > 0
    ) {
      clean.durationMinutes = Math.round(e.durationMinutes);
    } else if (cleanEntryDurHms) {
      clean.durationMinutes = parseDurationToMinutes(cleanEntryDurHms);
    }
    if (
      typeof e.pagesRead === 'number' &&
      Number.isFinite(e.pagesRead) &&
      e.pagesRead >= 0
    ) {
      const roundedPages = Math.round(e.pagesRead);
      if (roundedPages > 0) clean.pagesRead = roundedPages;
    }
    if (
      typeof e.totalPages === 'number' &&
      Number.isFinite(e.totalPages) &&
      e.totalPages > 0
    ) {
      clean.totalPages = Math.round(e.totalPages);
    }
    if (
      typeof e.totalEpisodes === 'number' &&
      Number.isFinite(e.totalEpisodes) &&
      e.totalEpisodes > 0
    ) {
      clean.totalEpisodes = Math.round(e.totalEpisodes);
    }
    if (studiedEpisodes.length > 0) {
      clean.studiedEpisodes = studiedEpisodes;
    }
    const entryReviews = normalizeAwammReviews(e.reviews);
    if (entryReviews.length > 0) {
      clean.reviews = entryReviews;
    }
    if (Array.isArray(e.tags)) {
      const tags = Array.from(
        new Set(
          e.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean)
        )
      );
      if (tags.length > 0) clean.tags = tags;
    }
    if (typeof e.linkedDonationId === 'string' && e.linkedDonationId.trim()) {
      clean.linkedDonationId = e.linkedDonationId.trim();
    }
    list.push(clean);
  }
  return sortAwammEntries(list);
}

export function loadAwammEntries(): AwammEntry[] {
  return normalizeAwammEntries(readJson<unknown>(STORAGE_KEYS.AWAMM_LOGS, []));
}

export function saveAwammEntries(entries: AwammEntry[]): void {
  writeJson(STORAGE_KEYS.AWAMM_LOGS, sortAwammEntries(entries));
}

export function loadAwammSeedVersion(): string {
  const ls = getStorage();
  if (!ls) return '';
  try {
    return ls.getItem(STORAGE_KEYS.AWAMM_SEED_VERSION) ?? '';
  } catch {
    return '';
  }
}

export function saveAwammSeedVersion(version: string): void {
  const ls = getStorage();
  if (!ls) return;
  try {
    ls.setItem(STORAGE_KEYS.AWAMM_SEED_VERSION, version);
  } catch {
    // Ignore quota errors cleanly
  }
}

const VALID_DONATION_TYPES: DonationType[] = [
  'mosque_charity',
  'other_donation',
  'goal_saving',
  'goal_withdraw',
];

const VALID_DONATION_FREQUENCIES: DonationFrequency[] = ['one_time', 'monthly'];

export function sortDonationEntries(entries: DonationEntry[]): DonationEntry[] {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt ?? 0) - (a.createdAt ?? 0);
  });
}

export function normalizeDonationEntries(raw: unknown): DonationEntry[] {
  if (!Array.isArray(raw)) return [];
  const list: DonationEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<DonationEntry>;
    if (typeof e.id !== 'string' || !e.id.trim()) continue;
    const type: DonationType =
      e.type && VALID_DONATION_TYPES.includes(e.type) ? e.type : 'other_donation';
    const date =
      typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
        ? e.date
        : getLocalDateKey();
    const createdAt = typeof e.createdAt === 'number' ? e.createdAt : Date.now();
    const updatedAt = typeof e.updatedAt === 'number' ? e.updatedAt : createdAt;

    let directAmount: number | undefined;
    let foodAmount: number | undefined;
    let amount =
      typeof e.amount === 'number' && Number.isFinite(e.amount) && e.amount > 0
        ? Math.round(e.amount)
        : 0;

    if (type === 'mosque_charity') {
      const d =
        typeof e.directAmount === 'number' && Number.isFinite(e.directAmount) && e.directAmount > 0
          ? Math.round(e.directAmount)
          : 0;
      const f =
        typeof e.foodAmount === 'number' && Number.isFinite(e.foodAmount) && e.foodAmount > 0
          ? Math.round(e.foodAmount)
          : 0;
      if (d > 0) directAmount = d;
      if (f > 0) foodAmount = f;
      if (d + f > 0) {
        amount = d + f;
      } else if (amount > 0) {
        directAmount = amount;
      }
    }

    if (amount <= 0) continue;

    if ((type === 'goal_saving' || type === 'goal_withdraw') && (!e.goalId || typeof e.goalId !== 'string')) {
      continue;
    }

    const title =
      typeof e.title === 'string' && e.title.trim()
        ? e.title.trim()
        : type === 'mosque_charity'
          ? 'งานมัสยิด / การกุศล'
          : type === 'goal_saving'
            ? 'สะสมตามเป้าหมาย'
            : type === 'goal_withdraw'
              ? 'เบิกใช้จากเป้าหมาย'
              : 'บริจาค';

    const clean: DonationEntry = {
      id: e.id.trim(),
      date,
      type,
      title,
      amount,
      createdAt,
      updatedAt,
    };

    if (directAmount !== undefined) clean.directAmount = directAmount;
    if (foodAmount !== undefined) clean.foodAmount = foodAmount;
    if (type === 'other_donation') {
      clean.frequency =
        e.frequency && VALID_DONATION_FREQUENCIES.includes(e.frequency)
          ? e.frequency
          : 'one_time';
    }
    if ((type === 'goal_saving' || type === 'goal_withdraw') && typeof e.goalId === 'string') {
      clean.goalId = e.goalId.trim();
    }
    if (typeof e.note === 'string' && e.note.trim()) {
      clean.note = e.note.trim();
    }
    if (typeof e.linkedAwammId === 'string' && e.linkedAwammId.trim()) {
      clean.linkedAwammId = e.linkedAwammId.trim();
    }

    list.push(clean);
  }
  return sortDonationEntries(list);
}

export function loadDonationEntries(): DonationEntry[] {
  return normalizeDonationEntries(readJson<unknown>(STORAGE_KEYS.DONATION_LOGS, []));
}

export function saveDonationEntries(entries: DonationEntry[]): void {
  writeJson(STORAGE_KEYS.DONATION_LOGS, sortDonationEntries(entries));
}

export function normalizeSavingsGoals(raw: unknown): SavingsGoal[] {
  if (!Array.isArray(raw)) return ensureDefaultSavingsGoals([]);
  const list: SavingsGoal[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Partial<SavingsGoal>;
    if (typeof g.id !== 'string' || !g.id.trim()) continue;
    const name = typeof g.name === 'string' ? g.name.trim() : '';
    const targetAmount =
      typeof g.targetAmount === 'number' && Number.isFinite(g.targetAmount) && g.targetAmount > 0
        ? Math.round(g.targetAmount)
        : 0;
    if (!name || targetAmount <= 0) continue;
    const createdAt = typeof g.createdAt === 'number' ? g.createdAt : Date.now();
    const updatedAt = typeof g.updatedAt === 'number' ? g.updatedAt : createdAt;

    const clean: SavingsGoal = {
      id: g.id.trim(),
      name,
      targetAmount,
      isAnnual: Boolean(g.isAnnual),
      stopWhenReached: Boolean(g.stopWhenReached),
      createdAt,
      updatedAt,
    };
    if (typeof g.description === 'string' && g.description.trim()) {
      clean.description = g.description.trim();
    }
    if (typeof g.perPerson === 'number' && g.perPerson > 0) {
      clean.perPerson = Math.round(g.perPerson);
    }
    if (typeof g.peopleCount === 'number' && g.peopleCount > 0) {
      clean.peopleCount = Math.round(g.peopleCount);
    }
    if (g.isPreset) clean.isPreset = true;
    if (
      g.milestone &&
      typeof g.milestone === 'object' &&
      typeof g.milestone.label === 'string' &&
      g.milestone.label.trim() &&
      typeof g.milestone.amount === 'number' &&
      g.milestone.amount > 0
    ) {
      clean.milestone = {
        label: g.milestone.label.trim(),
        amount: Math.round(g.milestone.amount),
        ...(typeof g.milestone.perPerson === 'number' && g.milestone.perPerson > 0
          ? { perPerson: Math.round(g.milestone.perPerson) }
          : {}),
        ...(typeof g.milestone.peopleCount === 'number' && g.milestone.peopleCount > 0
          ? { peopleCount: Math.round(g.milestone.peopleCount) }
          : {}),
      };
    }
    list.push(clean);
  }
  return ensureDefaultSavingsGoals(list);
}

export function loadSavingsGoals(): SavingsGoal[] {
  return normalizeSavingsGoals(readJson<unknown>(STORAGE_KEYS.SAVINGS_GOALS, []));
}

export function saveSavingsGoals(goals: SavingsGoal[]): void {
  writeJson(STORAGE_KEYS.SAVINGS_GOALS, ensureDefaultSavingsGoals(goals));
}

function generateDeviceId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function detectDefaultDeviceName(): string {
  try {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/Android/i.test(ua)) return 'Android';
    if (/Mac/i.test(ua)) return 'Mac';
    if (/Windows/i.test(ua)) return 'Windows';
  } catch {
    // Ignore
  }
  return 'อุปกรณ์ของฉัน';
}

export const CURRENT_SYNC_SCHEMA_VERSION = 7;

export function loadSyncConfig(): SyncConfig {
  const saved = readJson<Partial<SyncConfig>>(STORAGE_KEYS.SYNC_CONFIG, {});
  const hasDeviceId = typeof saved.deviceId === 'string' && saved.deviceId.trim().length > 0;
  const savedVersion =
    typeof saved.syncSchemaVersion === 'number' && Number.isFinite(saved.syncSchemaVersion)
      ? saved.syncSchemaVersion
      : 1;
  const needsSchemaMigration = savedVersion < CURRENT_SYNC_SCHEMA_VERSION;

  const config: SyncConfig = {
    enabled: Boolean(saved.enabled),
    autoSync: saved.autoSync !== undefined ? Boolean(saved.autoSync) : true,
    webAppUrl: typeof saved.webAppUrl === 'string' ? saved.webAppUrl : '',
    token: typeof saved.token === 'string' ? saved.token : '',
    deviceId: hasDeviceId ? saved.deviceId! : generateDeviceId(),
    deviceName:
      typeof saved.deviceName === 'string' && saved.deviceName.trim()
        ? saved.deviceName
        : detectDefaultDeviceName(),
    lastSyncedAt: typeof saved.lastSyncedAt === 'number' ? saved.lastSyncedAt : 0,
    lastPulledAt: needsSchemaMigration
      ? 0
      : typeof saved.lastPulledAt === 'number'
        ? saved.lastPulledAt
        : 0,
    syncSchemaVersion: CURRENT_SYNC_SCHEMA_VERSION,
  };
  if ((!hasDeviceId || needsSchemaMigration) && getStorage()) {
    writeJson(STORAGE_KEYS.SYNC_CONFIG, config);
  }
  return config;
}

export function saveSyncConfig(config: SyncConfig): void {
  writeJson(STORAGE_KEYS.SYNC_CONFIG, config);
}

export function loadSyncOutbox(): Record<string, SyncRecord> {
  const raw = readJson<unknown>(STORAGE_KEYS.SYNC_OUTBOX, {});
  if (!raw || typeof raw !== 'object') return {};
  return raw as Record<string, SyncRecord>;
}

export function saveSyncOutbox(outbox: Record<string, SyncRecord>): void {
  writeJson(STORAGE_KEYS.SYNC_OUTBOX, outbox);
}

export function loadSyncTombstones(): Record<string, number> {
  const raw = readJson<unknown>(STORAGE_KEYS.SYNC_TOMBSTONES, {});
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export function saveSyncTombstones(tombstones: Record<string, number>): void {
  writeJson(STORAGE_KEYS.SYNC_TOMBSTONES, tombstones);
}

export function exportUserData(): string {
  const payload: UserBackupPayload = {
    version: 2,
    exportedAt: Date.now(),
    settings: loadSettings(),
    lastRead: loadLastRead(),
    bookmarks: loadBookmarks(),
    quranNotes: loadQuranNotes(),
    customYtClips: loadCustomYouTubeClips(),
    hifzProgress: loadHifzProgress(),
    mushafPage: loadMushafPage(),
    readingLog: loadReadingLog(),
    athkarStats: loadAthkarStats(),
    awammLogs: loadAwammEntries(),
    donationLogs: loadDonationEntries(),
    savingsGoals: loadSavingsGoals(),
    customSurahNamesTh: loadCustomSurahNames(),
    ramadanKhatm: loadRamadanKhatm(),
  };
  return JSON.stringify(payload, null, 2);
}

export function importUserData(rawJson: string): UserBackupPayload {
  const parsed = JSON.parse(rawJson) as Partial<UserBackupPayload>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed.version !== 1 && parsed.version !== 2)
  ) {
    throw new Error('รูปแบบไฟล์สำรองข้อมูล NoorPath ไม่ถูกต้อง');
  }

  const nextSettings: AppSettings = normalizeSavedSettings(parsed.settings);
  const nextLastRead: LastReadState = parsed.lastRead
    ? {
        surah: parsed.lastRead.surah ?? 1,
        ayah: parsed.lastRead.ayah ?? 1,
        timestamp: parsed.lastRead.timestamp ?? Date.now(),
      }
    : DEFAULT_LAST_READ;
  const nextBookmarks = normalizeBookmarks(parsed.bookmarks);
  const nextQuranNotes: QuranNote[] = Array.isArray(parsed.quranNotes)
    ? normalizeQuranNotes(parsed.quranNotes)
    : loadQuranNotes();
  const nextCustomYtClips: YouTubeRecitationClip[] = Array.isArray(parsed.customYtClips)
    ? sortCustomYouTubeClips(normalizeYouTubeClipList(parsed.customYtClips))
    : loadCustomYouTubeClips();
  const nextHifz = normalizeHifzProgress(parsed.hifzProgress);
  const nextMushafPage: MushafPageState = parsed.mushafPage
    ? {
        page: Math.max(1, Math.min(604, Math.floor(parsed.mushafPage.page ?? 1))),
        updatedAt: parsed.mushafPage.updatedAt ?? Date.now(),
      }
    : loadMushafPage();
  const nextReadingLog: ReadingLog = parsed.readingLog
    ? normalizeReadingLog(parsed.readingLog)
    : loadReadingLog();
  const nextAthkarStats: AthkarStatsState = parsed.athkarStats
    ? normalizeAthkarStats(parsed.athkarStats)
    : loadAthkarStats();
  const nextAwammLogs: AwammEntry[] = Array.isArray(parsed.awammLogs)
    ? normalizeAwammEntries(parsed.awammLogs)
    : loadAwammEntries();
  const nextDonationLogs: DonationEntry[] = Array.isArray(parsed.donationLogs)
    ? normalizeDonationEntries(parsed.donationLogs)
    : loadDonationEntries();
  const nextSavingsGoals: SavingsGoal[] = Array.isArray(parsed.savingsGoals)
    ? normalizeSavingsGoals(parsed.savingsGoals)
    : loadSavingsGoals();
  const nextCustomSurahNames: Record<string, string> =
    parsed.customSurahNamesTh && typeof parsed.customSurahNamesTh === 'object'
      ? normalizeCustomSurahNames(parsed.customSurahNamesTh)
      : loadCustomSurahNames();
  const nextRamadanKhatm: RamadanKhatmState =
    parsed.ramadanKhatm && typeof parsed.ramadanKhatm === 'object'
      ? normalizeRamadanKhatmState(parsed.ramadanKhatm)
      : loadRamadanKhatm();

  saveSettings(nextSettings);
  saveLastRead(nextLastRead);
  saveBookmarks(nextBookmarks);
  saveQuranNotes(nextQuranNotes);
  saveCustomYouTubeClips(nextCustomYtClips);
  saveHifzProgress(nextHifz);
  saveMushafPage(nextMushafPage);
  saveReadingLog(nextReadingLog);
  saveAthkarStats(nextAthkarStats);
  saveAwammEntries(nextAwammLogs);
  saveDonationEntries(nextDonationLogs);
  saveSavingsGoals(nextSavingsGoals);
  saveCustomSurahNames(nextCustomSurahNames);
  saveRamadanKhatm(nextRamadanKhatm);

  return {
    version: 2,
    exportedAt: parsed.exportedAt ?? Date.now(),
    settings: nextSettings,
    lastRead: nextLastRead,
    bookmarks: nextBookmarks,
    quranNotes: nextQuranNotes,
    customYtClips: nextCustomYtClips,
    hifzProgress: nextHifz,
    mushafPage: nextMushafPage,
    readingLog: nextReadingLog,
    athkarStats: nextAthkarStats,
    awammLogs: nextAwammLogs,
    donationLogs: nextDonationLogs,
    savingsGoals: nextSavingsGoals,
    customSurahNamesTh: nextCustomSurahNames,
    ramadanKhatm: nextRamadanKhatm,
  };
}
