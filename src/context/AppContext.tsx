import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  athkarItemKey,
  attributeLegacyAthkarStats,
  recordAthkarTap as applyAthkarTap,
  syncAthkarMemoryStatusForQuranRefs,
  syncAthkarMemoryStatusForSiblings,
  updateAthkarMemoryStatus as applyAthkarMemoryStatus,
} from '../lib/athkarStats';
import { bookmarkCoversAyah, normalizeAyahNumbers } from '../lib/bookmarks';
import {
  AWAMM_SEED_VERSION,
  HADITH_IMAN_SERIES_ID,
  KABAIR_SERIES_ID,
  applyBuiltInAwammSeed,
} from '../lib/awammSeed';
import { getJuzIndex, getMushafPages, getSurahsIndex } from '../lib/dataLoader';
import {
  RAMADAN_1448_TOTAL_PAGES,
  applyAutoReadAyahsToRamadan,
  buildRamadanSchedule,
} from '../lib/ramadanKhatm';
import {
  ensureDefaultSavingsGoals,
  validateGoalContribution,
} from '../lib/donationStats';
import {
  getQuranNotesForAyah as filterQuranNotesForAyah,
  sortQuranNotes,
} from '../lib/quranNotes';
import {
  loadCustomYouTubeClips,
  normalizeYouTubeClip,
  saveCustomYouTubeClips,
  sortCustomYouTubeClips,
} from '../lib/ytRecitations';
import { applyQuranAyahsReadToLog } from '../lib/stats';
import {
  CURRENT_SYNC_SCHEMA_VERSION,
  exportUserData,
  getLocalDateKey,
  importUserData,
  loadAwammEntries,
  loadAwammSeedVersion,
  loadBookmarks,
  loadDonationEntries,
  loadHifzProgress,
  loadLastRead,
  loadMushafPage,
  loadQuranNotes,
  loadRamadanKhatm,
  loadRamadanSimulatedDay,
  loadReadingLog,
  loadAthkarStats,
  loadSavingsGoals,
  loadSettings,
  loadSyncConfig,
  loadSyncOutbox,
  loadSyncTombstones,
  normalizeAwammEpisodes,
  normalizeAwammReviews,
  normalizeDurationHms,
  normalizeRamadanSimulatedDay,
  parseDurationToMinutes,
  saveAwammEntries,
  saveAwammSeedVersion,
  saveBookmarks,
  saveDonationEntries,
  saveHifzProgress,
  saveLastRead,
  saveMushafPage,
  saveQuranNotes,
  saveRamadanKhatm,
  saveRamadanSimulatedDay,
  saveReadingLog,
  saveAthkarStats,
  saveSavingsGoals,
  saveSettings,
  saveSyncConfig,
  saveSyncTombstones,
  sortAwammEntries,
  sortDonationEntries,
} from '../lib/storage';
import {
  type LocalSyncState,
  type SyncNowOptions,
  type SyncRunResult,
  buildInitialOutboxFromLocalState,
  enqueueSyncRecords,
  makeAwammRecord,
  makeAthkarDailyRecord,
  makeAthkarMemoryRecord,
  makeAthkarReadRecord,
  makeBookmarkRecord,
  makeDailyRecord,
  makeDonationRecord,
  makeHifzRecord,
  makeKhatmRecord,
  makeLastReadRecord,
  makeMushafPageRecord,
  makeQuranNoteRecord,
  makeRamadanKhatmRecord,
  makeReadAyahRecord,
  makeReadHadithRecord,
  makeSavingsGoalRecord,
  makeYouTubeClipRecord,
  mergeRemoteRecords,
  pingSyncEndpoint,
  syncNow as runSyncNow,
} from '../lib/sync';
import type {
  AppSettings,
  AppTab,
  AthkarCategory,
  AthkarDataset,
  AthkarItem,
  AthkarMemoryStatus,
  AthkarStatsState,
  AwammEntry,
  BookmarkItem,
  DonationEntry,
  HifzProgressEntry,
  HifzStatus,
  JuzInfo,
  LastReadState,
  MushafPageInfo,
  MushafPageState,
  QuranNote,
  QuranViewMode,
  RamadanKhatmState,
  ReadingLog,
  SavingsGoal,
  SurahMeta,
  SyncConfig,
  SyncRecord,
  SyncStateSnapshot,
  YouTubeRecitationClip,
} from '../types/models';

interface ReaderTarget {
  surah: number;
  ayah: number;
  highlightAyahs?: number[];
  nonce: number;
}

interface MushafTarget {
  page: number;
  surah?: number;
  ayah?: number;
  ytClipId?: string;
  nonce: number;
}

interface HifzTarget {
  surah: number;
  startAyah: number;
  endAyah: number;
  nonce: number;
}

export type AwammSubTab = 'learning' | 'donations';
export type SettingsSubTab = 'general' | 'bookmarks' | 'audio';

interface HadithTarget {
  collection: 'nawawi40' | 'hadeethenc';
  id: string;
  nonce: number;
}

export interface TafsirTarget {
  articleId?: string;
  studioArticleId?: string;
  surah?: number;
  ayah?: number;
  categoryId?: string;
  nonce: number;
}

interface AppContextValue {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  canGoBack: boolean;
  previousTab: AppTab | null;
  goBack: () => void;
  awammSubTab: AwammSubTab;
  setAwammSubTab: (tab: AwammSubTab) => void;
  jumpToAwamm: (subTab?: AwammSubTab) => void;
  settingsSubTab: SettingsSubTab;
  setSettingsSubTab: (tab: SettingsSubTab) => void;
  jumpToSettings: (subTab?: SettingsSubTab) => void;
  quranViewMode: QuranViewMode;
  setQuranViewMode: (mode: QuranViewMode) => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  exitFullscreen: () => void;
  isFullWidth: boolean;
  toggleFullWidth: () => void;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  lastRead: LastReadState;
  updateLastRead: (surah: number, ayah: number) => void;
  mushafPage: MushafPageState;
  updateMushafPage: (page: number) => void;
  surahsIndex: SurahMeta[];
  mushafPages: MushafPageInfo[];
  juzIndex: JuzInfo[];
  surahsLoading: boolean;
  bookmarks: BookmarkItem[];
  isBookmarked: (id: string) => boolean;
  isQuranAyahBookmarked: (surah: number, ayah: number) => boolean;
  getQuranBookmarksForAyah: (surah: number, ayah: number) => BookmarkItem[];
  toggleBookmark: (item: Omit<BookmarkItem, 'createdAt' | 'note'> & { note?: string }) => void;
  saveBookmark: (item: Omit<BookmarkItem, 'createdAt' | 'note'> & { note?: string }) => void;
  removeBookmark: (id: string) => void;
  updateBookmarkNote: (id: string, note: string) => void;
  quranNotes: QuranNote[];
  getQuranNotesForAyah: (surah: number, ayah: number) => QuranNote[];
  saveQuranNote: (input: {
    id?: string;
    surah: number;
    surahNameTh: string;
    ayahs: number[];
    content: string;
  }) => QuranNote | null;
  removeQuranNote: (id: string) => void;
  customYtClips: YouTubeRecitationClip[];
  addCustomYtClip: (clip: YouTubeRecitationClip) => YouTubeRecitationClip | null;
  removeCustomYtClip: (id: string) => void;
  hifzProgress: Record<string, HifzProgressEntry>;
  getHifzStatus: (key: string) => HifzStatus;
  setHifzStatus: (key: string, status: HifzStatus) => void;
  setHifzStatusBatch: (keys: string[], status: HifzStatus) => void;
  readingLog: ReadingLog;
  athkarStats: AthkarStatsState;
  recordAthkarTap: (
    category: AthkarCategory,
    itemId: number,
    nextRemaining: number,
    allItemsCompleted: boolean,
    dateKey?: string
  ) => void;
  updateAthkarMemoryStatus: (
    categoryId: string,
    item: AthkarItem,
    status: AthkarMemoryStatus,
    dataset: AthkarDataset | null
  ) => void;
  isAyahRead: (surah: number, ayah: number) => boolean;
  markAyahsRead: (
    ayahKeys: string[],
    options?: { countReReads?: boolean; repeatCount?: number; syncRamadan?: boolean }
  ) => void;
  recordQuranAyahsReadFromAzkar: (ayahKeys: string[], repeatCount?: number) => void;
  markSurahRead: (surahNumber: number, ayahCount: number) => void;
  isHadithRead: (collection: 'nawawi40' | 'hadeethenc', id: string) => boolean;
  markHadithRead: (collection: 'nawawi40' | 'hadeethenc', id: string) => void;
  completeKhatmAndReset: () => void;
  ramadanKhatm: RamadanKhatmState;
  ramadanSimulatedDay: number | null;
  setRamadanSimulatedDay: (day: number | null) => void;
  updateRamadanKhatm: (updater: (prev: RamadanKhatmState) => RamadanKhatmState) => void;
  jumpToRamadanKhatm: () => void;
  syncRamadanRoundToGlobalKhatm: () => void;
  awammEntries: AwammEntry[];
  saveAwammEntry: (
    input: Omit<AwammEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => AwammEntry;
  removeAwammEntry: (id: string) => void;
  donationEntries: DonationEntry[];
  savingsGoals: SavingsGoal[];
  saveDonationEntry: (
    input: Omit<DonationEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => { ok: boolean; entry?: DonationEntry; capped?: boolean; error?: string };
  removeDonationEntry: (id: string) => void;
  saveSavingsGoal: (
    input: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => SavingsGoal;
  removeSavingsGoal: (id: string) => void;
  readerTarget: ReaderTarget | null;
  jumpToReader: (surah: number, ayah?: number, highlightAyahs?: number[]) => void;
  mushafTarget: MushafTarget | null;
  jumpToMushaf: (target: {
    page?: number;
    surah?: number;
    ayah?: number;
    ytClipId?: string;
  }) => void;
  hifzTarget: HifzTarget | null;
  jumpToHifz: (surah: number, startAyah: number, endAyah?: number) => void;
  hadithTarget: HadithTarget | null;
  jumpToHadith: (collection: 'nawawi40' | 'hadeethenc', id: string) => void;
  tafsirTarget: TafsirTarget | null;
  jumpToTafsir: (target?: Omit<TafsirTarget, 'nonce'>) => void;
  jumpToArticleStudio: (articleId: string) => void;
  exportBackupJson: () => string;
  importBackupJson: (rawJson: string) => void;
  syncConfig: SyncConfig;
  updateSyncConfig: (patch: Partial<SyncConfig>) => void;
  syncState: SyncStateSnapshot;
  syncNow: (options?: SyncNowOptions) => Promise<SyncRunResult>;
  pingSync: (
    webAppUrl?: string,
    token?: string
  ) => Promise<{ ok: boolean; error?: string; totalRecords?: number }>;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_META_COLOR: Record<AppSettings['theme'], string> = {
  parchment: '#f7f1e3',
  light: '#f4f6f8',
  night: '#0d131a',
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTabState] = useState<AppTab>('dashboard');
  const [tabHistory, setTabHistory] = useState<AppTab[]>([]);
  const activeTabRef = useRef<AppTab>(activeTab);
  activeTabRef.current = activeTab;
  const tabHistoryRef = useRef<AppTab[]>(tabHistory);
  tabHistoryRef.current = tabHistory;
  const [awammSubTab, setAwammSubTab] = useState<AwammSubTab>('learning');
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>('general');
  const [quranViewMode, setQuranViewMode] = useState<QuranViewMode>('dashboard');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFullWidth, setIsFullWidth] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [lastRead, setLastRead] = useState<LastReadState>(() => loadLastRead());
  const [mushafPage, setMushafPage] = useState<MushafPageState>(() => loadMushafPage());
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => loadBookmarks());
  const [quranNotes, setQuranNotes] = useState<QuranNote[]>(() => loadQuranNotes());
  const [customYtClips, setCustomYtClips] = useState<YouTubeRecitationClip[]>(() =>
    loadCustomYouTubeClips()
  );
  const [hifzProgress, setHifzProgress] = useState<Record<string, HifzProgressEntry>>(() =>
    loadHifzProgress()
  );
  const [readingLog, setReadingLog] = useState<ReadingLog>(() => loadReadingLog());
  const [ramadanKhatm, setRamadanKhatm] = useState<RamadanKhatmState>(() => loadRamadanKhatm());
  const [ramadanSimulatedDay, setRamadanSimulatedDayState] = useState<number | null>(() =>
    loadRamadanSimulatedDay()
  );
  const [syncConfig, setSyncConfig] = useState<SyncConfig>(() => loadSyncConfig());
  const [athkarStats, setAthkarStats] = useState<AthkarStatsState>(() => {
    const loaded = loadAthkarStats();
    const cfg = loadSyncConfig();
    const attributed = attributeLegacyAthkarStats(loaded, cfg.deviceId);
    if (attributed !== loaded) {
      saveAthkarStats(attributed);
    }
    return attributed;
  });
  const [awammEntries, setAwammEntries] = useState<AwammEntry[]>(() => loadAwammEntries());
  const [donationEntries, setDonationEntries] = useState<DonationEntry[]>(() =>
    loadDonationEntries()
  );
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>(() => loadSavingsGoals());
  const [syncState, setSyncState] = useState<SyncStateSnapshot>(() => ({
    status:
      typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle',
    pendingCount: Object.keys(loadSyncOutbox()).length,
    lastSyncedAt: loadSyncConfig().lastSyncedAt,
    lastError: null,
  }));

  const [surahsIndex, setSurahsIndex] = useState<SurahMeta[]>([]);
  const [mushafPages, setMushafPages] = useState<MushafPageInfo[]>([]);
  const [juzIndex, setJuzIndex] = useState<JuzInfo[]>([]);
  const [surahsLoading, setSurahsLoading] = useState(true);

  const [readerTarget, setReaderTarget] = useState<ReaderTarget | null>(null);
  const [mushafTarget, setMushafTarget] = useState<MushafTarget | null>(null);
  const [hifzTarget, setHifzTarget] = useState<HifzTarget | null>(null);
  const [hadithTarget, setHadithTarget] = useState<HadithTarget | null>(null);
  const [tafsirTarget, setTafsirTarget] = useState<TafsirTarget | null>(null);

  const syncConfigRef = useRef(syncConfig);
  syncConfigRef.current = syncConfig;

  const donationEntriesRef = useRef(donationEntries);
  donationEntriesRef.current = donationEntries;
  const savingsGoalsRef = useRef(savingsGoals);
  savingsGoalsRef.current = savingsGoals;
  const quranNotesRef = useRef(quranNotes);
  quranNotesRef.current = quranNotes;
  const athkarStatsRef = useRef(athkarStats);
  athkarStatsRef.current = athkarStats;
  const ramadanKhatmRef = useRef(ramadanKhatm);
  ramadanKhatmRef.current = ramadanKhatm;
  const ramadanSimulatedDayRef = useRef<number | null>(ramadanSimulatedDay);
  ramadanSimulatedDayRef.current = ramadanSimulatedDay;
  const mushafPagesRef = useRef<MushafPageInfo[]>(mushafPages);
  mushafPagesRef.current = mushafPages;
  const juzIndexRef = useRef<JuzInfo[]>(juzIndex);
  juzIndexRef.current = juzIndex;

  const localStateRef = useRef<LocalSyncState>({
    hifzProgress,
    bookmarks,
    quranNotes,
    customYtClips,
    readingLog,
    athkarStats,
    awammEntries,
    donationEntries,
    savingsGoals,
    lastRead,
    mushafPage,
    ramadanKhatm,
    tombstones: loadSyncTombstones(),
  });
  localStateRef.current = {
    hifzProgress,
    bookmarks,
    quranNotes,
    customYtClips,
    readingLog,
    athkarStats,
    awammEntries,
    donationEntries,
    savingsGoals,
    lastRead,
    mushafPage,
    ramadanKhatm,
    tombstones: loadSyncTombstones(),
  };

const V7_RESTORE_IDS = [HADITH_IMAN_SERIES_ID, KABAIR_SERIES_ID];

  const syncInFlightRef = useRef(false);
  const queuedFullSyncRef = useRef<Array<(res: SyncRunResult) => void>>([]);
  const syncTimerRef = useRef<number | null>(null);
  const pendingSeedRestoreRef = useRef<boolean>(loadAwammSeedVersion() !== AWAMM_SEED_VERSION);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    setIsFullWidth(false);
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (!next) {
        setIsFullWidth(false);
      }
      if (typeof document !== 'undefined') {
        if (next) {
          void document.documentElement.requestFullscreen?.().catch(() => undefined);
        } else if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
        }
      }
      return next;
    });
  }, []);

  const toggleFullWidth = useCallback(() => {
    setIsFullWidth((prev) => !prev);
  }, []);

  const setActiveTab = useCallback(
    (tab: AppTab) => {
      const normalizedNext: AppTab = tab === 'mushaf' ? 'reader' : tab;
      const currentTab = activeTabRef.current;
      if (normalizedNext !== currentTab) {
        setTabHistory((prev) => [...prev.slice(-29), currentTab]);
      }
      if (tab === 'mushaf') {
        setQuranViewMode('mushaf');
        setActiveTabState('reader');
      } else {
        setActiveTabState(tab);
      }
      if (tab !== 'reader' && tab !== 'mushaf') {
        exitFullscreen();
      }
    },
    [exitFullscreen]
  );

  const goBack = useCallback(() => {
    const history = tabHistoryRef.current;
    if (history.length === 0) return;
    const prevTab = history[history.length - 1];
    setTabHistory(history.slice(0, -1));
    setActiveTabState(prevTab);
    if (prevTab !== 'reader' && prevTab !== 'mushaf') {
      exitFullscreen();
    }
  }, [exitFullscreen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen((prev) => (prev ? false : prev));
        setIsFullWidth(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
        setIsFullWidth(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', THEME_META_COLOR[settings.theme]);
    }
  }, [settings.theme]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getSurahsIndex(),
      getMushafPages().catch(() => [] as MushafPageInfo[]),
      getJuzIndex().catch(() => [] as JuzInfo[]),
    ])
      .then(([surahs, pages, juz]) => {
        if (!mounted) return;
        setSurahsIndex(surahs);
        setMushafPages(pages);
        setJuzIndex(juz);
        setSurahsLoading(false);
      })
      .catch(() => {
        if (mounted) setSurahsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const updateSyncConfig = useCallback((patch: Partial<SyncConfig>) => {
    setSyncConfig((prev) => {
      const next = { ...prev, ...patch };
      saveSyncConfig(next);
      return next;
    });
  }, []);

  const syncNow = useCallback(async (options?: SyncNowOptions): Promise<SyncRunResult> => {
    if (syncInFlightRef.current) {
      if (options?.full) {
        return new Promise<SyncRunResult>((resolve) => {
          queuedFullSyncRef.current.push(resolve);
        });
      }
      return {
        ok: false,
        error: 'กำลังซิงก์อยู่แล้ว',
        pushedCount: 0,
        pulledCount: 0,
        mergedState: localStateRef.current,
        stateChanged: false,
        nextLastPulledAt: syncConfigRef.current.lastPulledAt,
        pendingCount: Object.keys(loadSyncOutbox()).length,
      };
    }

    syncInFlightRef.current = true;
    setSyncState((prev) => ({ ...prev, status: 'syncing', lastError: null }));
    try {
      const res = await runSyncNow(syncConfigRef.current, localStateRef.current, options);
      if (res.ok) {
        let mergedState = res.mergedState;
        let stateChanged = res.stateChanged;

        if (Array.isArray(res.pulledRecords) && res.pulledRecords.length > 0) {
          const remerged = mergeRemoteRecords(
            localStateRef.current,
            res.pulledRecords,
            syncConfigRef.current.deviceId
          );
          mergedState = remerged.next;
          stateChanged = stateChanged || remerged.changed;
        }

        const shouldForceV7Restore = pendingSeedRestoreRef.current;
        const seeded = applyBuiltInAwammSeed(
          mergedState.awammEntries ?? [],
          mergedState.tombstones,
          shouldForceV7Restore ? { restoreIds: V7_RESTORE_IDS } : undefined
        );
        if (seeded.clearedTombstoneKeys.length > 0) {
          const nextTombstones = { ...mergedState.tombstones };
          for (const k of seeded.clearedTombstoneKeys) {
            delete nextTombstones[k];
          }
          mergedState = { ...mergedState, tombstones: nextTombstones };
          saveSyncTombstones(nextTombstones);
        }
        if (seeded.changedEntries.length > 0) {
          mergedState = { ...mergedState, awammEntries: seeded.entries };
          stateChanged = true;
          enqueueSyncRecords(
            seeded.changedEntries.map((entry) =>
              makeAwammRecord(entry.id, entry, syncConfigRef.current.deviceId, entry.updatedAt)
            )
          );
          if (syncConfigRef.current.enabled && syncConfigRef.current.autoSync) {
            if (syncTimerRef.current !== null) {
              window.clearTimeout(syncTimerRef.current);
            }
            syncTimerRef.current = window.setTimeout(() => {
              syncTimerRef.current = null;
              void syncNow();
            }, 1500);
          }
        }
        if (shouldForceV7Restore) {
          pendingSeedRestoreRef.current = false;
          saveAwammSeedVersion(AWAMM_SEED_VERSION);
        }

        localStateRef.current = mergedState;

        if (stateChanged) {
          setHifzProgress(mergedState.hifzProgress);
          saveHifzProgress(mergedState.hifzProgress);
          setBookmarks(mergedState.bookmarks);
          saveBookmarks(mergedState.bookmarks);
          if (mergedState.quranNotes) {
            setQuranNotes(mergedState.quranNotes);
            saveQuranNotes(mergedState.quranNotes);
          }
          if (mergedState.customYtClips) {
            setCustomYtClips(mergedState.customYtClips);
            saveCustomYouTubeClips(mergedState.customYtClips);
          }
          setReadingLog(mergedState.readingLog);
          saveReadingLog(mergedState.readingLog);
          if (mergedState.athkarStats) {
            athkarStatsRef.current = mergedState.athkarStats;
            setAthkarStats(mergedState.athkarStats);
            saveAthkarStats(mergedState.athkarStats);
          }
          if (mergedState.awammEntries) {
            setAwammEntries(mergedState.awammEntries);
            saveAwammEntries(mergedState.awammEntries);
          }
          if (mergedState.donationEntries) {
            setDonationEntries(mergedState.donationEntries);
            saveDonationEntries(mergedState.donationEntries);
          }
          if (mergedState.savingsGoals) {
            setSavingsGoals(mergedState.savingsGoals);
            saveSavingsGoals(mergedState.savingsGoals);
          }
          setLastRead(mergedState.lastRead);
          saveLastRead(mergedState.lastRead);
          setMushafPage(mergedState.mushafPage);
          saveMushafPage(mergedState.mushafPage);
          if (mergedState.ramadanKhatm) {
            ramadanKhatmRef.current = mergedState.ramadanKhatm;
            setRamadanKhatm(mergedState.ramadanKhatm);
            saveRamadanKhatm(mergedState.ramadanKhatm);
          }
        }

        const pendingCount = Object.keys(loadSyncOutbox()).length;
        const syncedAt = res.serverTime ?? Date.now();
        updateSyncConfig({
          lastSyncedAt: syncedAt,
          lastPulledAt: res.nextLastPulledAt,
          syncSchemaVersion: CURRENT_SYNC_SCHEMA_VERSION,
        });
        setSyncState({
          status: 'idle',
          pendingCount,
          lastSyncedAt: syncedAt,
          lastError: null,
        });
        return {
          ...res,
          mergedState,
          stateChanged,
          pendingCount,
        };
      } else {
        setSyncState((prev) => ({
          ...prev,
          status: res.offline ? 'offline' : 'error',
          pendingCount: res.pendingCount,
          lastError: res.error ?? 'ซิงก์ไม่สำเร็จ',
        }));
      }
      return res;
    } finally {
      syncInFlightRef.current = false;
      if (queuedFullSyncRef.current.length > 0) {
        const waiters = queuedFullSyncRef.current.splice(0);
        void syncNow({ full: true }).then((nextRes) => {
          for (const resolve of waiters) resolve(nextRes);
        });
      }
    }
  }, [updateSyncConfig]);

  const queueSync = useCallback(
    (records: SyncRecord[]) => {
      if (records.length === 0) return;
      const pendingCount = enqueueSyncRecords(records);
      setSyncState((prev) => ({ ...prev, pendingCount }));
      const cfg = syncConfigRef.current;
      if (cfg.enabled && cfg.autoSync && cfg.webAppUrl.trim() && cfg.token.trim()) {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
        }
        syncTimerRef.current = window.setTimeout(() => {
          syncTimerRef.current = null;
          void syncNow();
        }, 4000);
      }
    },
    [syncNow]
  );

  // One-shot built-in Awamm+ seed import & v7 targeted recovery (before auto-sync)
  useEffect(() => {
    if (loadAwammSeedVersion() === AWAMM_SEED_VERSION) return;
    const currentEntries = loadAwammEntries();
    const tombstones = loadSyncTombstones();
    const { entries, changedEntries, clearedTombstoneKeys } = applyBuiltInAwammSeed(
      currentEntries,
      tombstones,
      { restoreIds: V7_RESTORE_IDS }
    );
    if (clearedTombstoneKeys.length > 0) {
      const nextTombstones = { ...tombstones };
      for (const k of clearedTombstoneKeys) {
        delete nextTombstones[k];
      }
      saveSyncTombstones(nextTombstones);
      localStateRef.current = { ...localStateRef.current, tombstones: nextTombstones };
    }
    if (changedEntries.length > 0) {
      setAwammEntries(entries);
      saveAwammEntries(entries);
      localStateRef.current = { ...localStateRef.current, awammEntries: entries };
      enqueueSyncRecords(
        changedEntries.map((entry) =>
          makeAwammRecord(entry.id, entry, syncConfigRef.current.deviceId, entry.updatedAt)
        )
      );
      setSyncState((prev) => ({
        ...prev,
        pendingCount: Object.keys(loadSyncOutbox()).length,
      }));
    }
    const cfg = syncConfigRef.current;
    if (!cfg.enabled || !cfg.webAppUrl.trim() || !cfg.token.trim()) {
      pendingSeedRestoreRef.current = false;
      saveAwammSeedVersion(AWAMM_SEED_VERSION);
    }
  }, []);

  // Auto-sync on launch (full reconciliation), reconnect, and tab visibility return
  useEffect(() => {
    const cfg = syncConfigRef.current;
    if (cfg.enabled && cfg.autoSync && cfg.webAppUrl.trim() && cfg.token.trim()) {
      void syncNow({ full: true });
    }

    const handleOnline = () => {
      const c = syncConfigRef.current;
      setSyncState((prev) => ({
        ...prev,
        status: prev.status === 'offline' ? 'idle' : prev.status,
      }));
      if (c.enabled && c.autoSync && c.webAppUrl.trim() && c.token.trim()) {
        void syncNow();
      }
    };

    const handleOffline = () => {
      setSyncState((prev) => ({ ...prev, status: 'offline' }));
    };

    const handleVisibility = () => {
      const c = syncConfigRef.current;
      if (!c.enabled || !c.autoSync || !c.webAppUrl.trim() || !c.token.trim()) return;
      if (!document.hidden || Object.keys(loadSyncOutbox()).length > 0) {
        void syncNow();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [syncNow]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const updateLastRead = useCallback(
    (surah: number, ayah: number) => {
      setLastRead((prev) => {
        if (prev.surah === surah && prev.ayah === ayah && prev.timestamp > 0) {
          return prev;
        }
        const next: LastReadState = { surah, ayah, timestamp: Date.now() };
        saveLastRead(next);
        queueSync([makeLastReadRecord(next, syncConfigRef.current.deviceId)]);
        return next;
      });
    },
    [queueSync]
  );

  const updateMushafPage = useCallback(
    (page: number) => {
      const clamped = Math.max(1, Math.min(604, Math.floor(page)));
      setMushafPage((prev) => {
        if (prev.page === clamped && prev.updatedAt > 0) {
          return prev;
        }
        const next: MushafPageState = { page: clamped, updatedAt: Date.now() };
        saveMushafPage(next);
        queueSync([makeMushafPageRecord(next, syncConfigRef.current.deviceId)]);
        return next;
      });
    },
    [queueSync]
  );

  const isBookmarked = useCallback(
    (id: string) => bookmarks.some((b) => b.id === id),
    [bookmarks]
  );

  const getQuranBookmarksForAyah = useCallback(
    (surah: number, ayah: number) =>
      bookmarks.filter((b) => bookmarkCoversAyah(b, surah, ayah)),
    [bookmarks]
  );

  const isQuranAyahBookmarked = useCallback(
    (surah: number, ayah: number) =>
      bookmarks.some((b) => bookmarkCoversAyah(b, surah, ayah)),
    [bookmarks]
  );

  const toggleBookmark = useCallback(
    (item: Omit<BookmarkItem, 'createdAt' | 'note'> & { note?: string }) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let emittedRecord: SyncRecord | null = null;
      setBookmarks((prev) => {
        const exists = prev.some((b) => b.id === item.id);
        let next: BookmarkItem[];
        if (exists) {
          next = prev.filter((b) => b.id !== item.id);
          emittedRecord = makeBookmarkRecord(item.id, null, devId, now);
        } else {
          const created: BookmarkItem = {
            ...item,
            note: item.note ?? '',
            createdAt: now,
            updatedAt: now,
          };
          next = [created, ...prev];
          emittedRecord = makeBookmarkRecord(item.id, created, devId, now);
        }
        saveBookmarks(next);
        return next;
      });
      if (emittedRecord) queueSync([emittedRecord]);
    },
    [queueSync]
  );

  const saveBookmark = useCallback(
    (item: Omit<BookmarkItem, 'createdAt' | 'note'> & { note?: string }) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let savedItem: BookmarkItem | null = null;
      setBookmarks((prev) => {
        const existing = prev.find((b) => b.id === item.id);
        const nextItem: BookmarkItem = {
          ...item,
          note: item.note !== undefined ? item.note : existing?.note ?? '',
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        savedItem = nextItem;
        const next = existing
          ? prev.map((b) => (b.id === item.id ? nextItem : b))
          : [nextItem, ...prev];
        saveBookmarks(next);
        return next;
      });
      if (savedItem) {
        queueSync([makeBookmarkRecord(item.id, savedItem, devId, now)]);
      }
    },
    [queueSync]
  );

  const removeBookmark = useCallback(
    (id: string) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let removed = false;
      setBookmarks((prev) => {
        if (!prev.some((b) => b.id === id)) return prev;
        removed = true;
        const next = prev.filter((b) => b.id !== id);
        saveBookmarks(next);
        return next;
      });
      if (removed) {
        queueSync([makeBookmarkRecord(id, null, devId, now)]);
      }
    },
    [queueSync]
  );

  const updateBookmarkNote = useCallback(
    (id: string, note: string) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let updatedItem: BookmarkItem | null = null;
      setBookmarks((prev) => {
        const next = prev.map((b) => {
          if (b.id !== id) return b;
          updatedItem = { ...b, note, updatedAt: now };
          return updatedItem;
        });
        saveBookmarks(next);
        return next;
      });
      if (updatedItem) {
        queueSync([makeBookmarkRecord(id, updatedItem, devId, now)]);
      }
    },
    [queueSync]
  );

  const getQuranNotesForAyah = useCallback(
    (surah: number, ayah: number) => filterQuranNotesForAyah(quranNotes, surah, ayah),
    [quranNotes]
  );

  const saveQuranNote = useCallback(
    (input: {
      id?: string;
      surah: number;
      surahNameTh: string;
      ayahs: number[];
      content: string;
    }): QuranNote | null => {
      const content = input.content.trim();
      const ayahs = normalizeAyahNumbers(input.ayahs);
      if (!content || ayahs.length === 0 || input.surah < 1 || input.surah > 114) {
        return null;
      }
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const noteId =
        input.id?.trim() ||
        `qnote-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const existing = quranNotesRef.current.find((n) => n.id === noteId);

      const savedNote: QuranNote = {
        id: noteId,
        surah: Math.floor(input.surah),
        surahNameTh: input.surahNameTh.trim() || `ซูเราะฮ์ที่ ${input.surah}`,
        ayahs,
        content,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      setQuranNotes((prev) => {
        const hasPrev = prev.some((n) => n.id === noteId);
        const next = sortQuranNotes(
          hasPrev
            ? prev.map((n) => (n.id === noteId ? savedNote : n))
            : [savedNote, ...prev]
        );
        saveQuranNotes(next);
        return next;
      });

      queueSync([makeQuranNoteRecord(noteId, savedNote, devId, now)]);
      return savedNote;
    },
    [queueSync]
  );

  const removeQuranNote = useCallback(
    (id: string) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let removed = false;
      setQuranNotes((prev) => {
        if (!prev.some((n) => n.id === id)) return prev;
        removed = true;
        const next = prev.filter((n) => n.id !== id);
        saveQuranNotes(next);
        return next;
      });
      if (removed) {
        queueSync([makeQuranNoteRecord(id, null, devId, now)]);
      }
    },
    [queueSync]
  );

  const addCustomYtClip = useCallback(
    (clip: YouTubeRecitationClip): YouTubeRecitationClip | null => {
      const normalized = normalizeYouTubeClip(clip);
      if (!normalized) return null;
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const savedClip: YouTubeRecitationClip = {
        ...normalized,
        createdAt: normalized.createdAt ?? now,
        updatedAt: now,
      };
      setCustomYtClips((prev) => {
        const next = sortCustomYouTubeClips([
          savedClip,
          ...prev.filter((c) => c.id !== savedClip.id),
        ]);
        saveCustomYouTubeClips(next);
        return next;
      });
      queueSync([makeYouTubeClipRecord(savedClip.id, savedClip, devId, now)]);
      return savedClip;
    },
    [queueSync]
  );

  const removeCustomYtClip = useCallback(
    (id: string) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let removed = false;
      setCustomYtClips((prev) => {
        if (!prev.some((c) => c.id === id)) return prev;
        removed = true;
        const next = prev.filter((c) => c.id !== id);
        saveCustomYouTubeClips(next);
        return next;
      });
      if (removed) {
        queueSync([makeYouTubeClipRecord(id, null, devId, now)]);
      }
    },
    [queueSync]
  );

  const getHifzStatus = useCallback(
    (key: string): HifzStatus => {
      const entry = hifzProgress[key];
      if (!entry || entry.deleted) return 'none';
      return entry.status ?? 'none';
    },
    [hifzProgress]
  );

  const setHifzStatus = useCallback(
    (key: string, status: HifzStatus) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let record: SyncRecord | null = null;
      setHifzProgress((prev) => {
        const next = { ...prev };
        if (status === 'none') {
          delete next[key];
          record = makeHifzRecord(key, null, devId, now);
        } else {
          const existing = next[key];
          const updatedEntry: HifzProgressEntry = {
            status,
            reviewCount: (existing?.reviewCount ?? 0) + 1,
            lastReviewedAt: now,
            updatedAt: now,
          };
          next[key] = updatedEntry;
          record = makeHifzRecord(key, updatedEntry, devId, now);
        }
        saveHifzProgress(next);
        return next;
      });
      if (record) queueSync([record]);
    },
    [queueSync]
  );

  const setHifzStatusBatch = useCallback(
    (keys: string[], status: HifzStatus) => {
      if (keys.length === 0) return;
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const records: SyncRecord[] = [];
      setHifzProgress((prev) => {
        const next = { ...prev };
        for (const key of keys) {
          if (status === 'none') {
            if (key in next) {
              delete next[key];
              records.push(makeHifzRecord(key, null, devId, now));
            }
          } else {
            const existing = next[key];
            const updatedEntry: HifzProgressEntry = {
              status,
              reviewCount: (existing?.reviewCount ?? 0) + 1,
              lastReviewedAt: now,
              updatedAt: now,
            };
            next[key] = updatedEntry;
            records.push(makeHifzRecord(key, updatedEntry, devId, now));
          }
        }
        saveHifzProgress(next);
        return next;
      });
      if (records.length > 0) queueSync(records);
    },
    [queueSync]
  );

  const isAyahRead = useCallback(
    (surah: number, ayah: number) => {
      const resetAt = readingLog.khatm?.resetAt || 0;
      return (readingLog.readAyahs[`${surah}:${ayah}`] ?? 0) > resetAt;
    },
    [readingLog]
  );

  const markAyahsRead = useCallback(
    (
      ayahKeys: string[],
      options?: { countReReads?: boolean; repeatCount?: number; syncRamadan?: boolean }
    ) => {
      if (ayahKeys.length === 0) return;
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const dateKey = getLocalDateKey(now);
      const emitted: SyncRecord[] = [];

      setReadingLog((prev) => {
        emitted.length = 0;
        const result = applyQuranAyahsReadToLog(prev, ayahKeys, {
          deviceId: devId,
          now,
          dateKey,
          countReReads: options?.countReReads,
          repeatCount: options?.repeatCount,
        });
        if (!result.changed) return prev;

        for (const k of result.updatedAyahKeys) {
          emitted.push(makeReadAyahRecord(k, now, devId));
        }
        if (result.addedDailyCount > 0) {
          emitted.push(
            makeDailyRecord(dateKey, devId, result.nextDeviceDailyCount, now)
          );
        }

        saveReadingLog(result.next);
        return result.next;
      });

      const shouldSyncRamadan = options?.syncRamadan ?? !options?.countReReads;
      if (shouldSyncRamadan && mushafPagesRef.current.length > 0) {
        const prevRamadan = ramadanKhatmRef.current;
        const schedule = buildRamadanSchedule({
          offsetDays: prevRamadan.offsetDays,
          ramadanDays: prevRamadan.ramadanDays,
          customHolidays: prevRamadan.customHolidays,
          juzIndex: juzIndexRef.current,
        });
        const overrideDay =
          ramadanSimulatedDayRef.current !== null
            ? Math.max(1, Math.min(schedule.length, ramadanSimulatedDayRef.current))
            : undefined;
        const autoRes = applyAutoReadAyahsToRamadan(
          prevRamadan,
          ayahKeys,
          mushafPagesRef.current,
          schedule,
          dateKey,
          now,
          overrideDay
        );
        if (autoRes.changed) {
          ramadanKhatmRef.current = autoRes.next;
          setRamadanKhatm(autoRes.next);
          saveRamadanKhatm(autoRes.next);
          localStateRef.current = { ...localStateRef.current, ramadanKhatm: autoRes.next };
          queueSync([makeRamadanKhatmRecord(autoRes.next, devId)]);
        }
      }

      if (emitted.length > 0) queueSync(emitted);
    },
    [queueSync]
  );

  const recordQuranAyahsReadFromAzkar = useCallback(
    (ayahKeys: string[], repeatCount = 1) => {
      markAyahsRead(ayahKeys, { countReReads: true, repeatCount });
    },
    [markAyahsRead]
  );

  const recordAthkarTap = useCallback(
    (
      category: AthkarCategory,
      itemId: number,
      nextRemaining: number,
      allItemsCompleted: boolean,
      dateKey = getLocalDateKey()
    ) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const prev = athkarStatsRef.current;
      const next = applyAthkarTap(
        prev,
        category,
        itemId,
        nextRemaining,
        allItemsCompleted,
        dateKey,
        devId
      );
      athkarStatsRef.current = next;
      setAthkarStats(next);
      saveAthkarStats(next);

      const emitted: SyncRecord[] = [];
      const day = next.daily[dateKey];
      if (day) {
        const devTapCount = day.tapCountByDevice?.[devId] ?? day.tapCount ?? 0;
        emitted.push(
          makeAthkarDailyRecord(
            dateKey,
            devId,
            {
              tapCount: devTapCount,
              sabah_completed: day.sabah_completed,
              masaa_completed: day.masaa_completed,
              completedCategories: day.completedCategories,
            },
            now
          )
        );
      }

      if (nextRemaining === 0) {
        const key = athkarItemKey(category.id, itemId);
        const devReadCount =
          next.readCountsByDevice?.[key]?.[devId] ?? next.readCounts[key] ?? 0;
        if (devReadCount > 0) {
          emitted.push(makeAthkarReadRecord(key, devId, devReadCount, now));
        }
      }

      if (emitted.length > 0) queueSync(emitted);
    },
    [queueSync]
  );

  const updateAthkarMemoryStatus = useCallback(
    (
      categoryId: string,
      item: AthkarItem,
      status: AthkarMemoryStatus,
      dataset: AthkarDataset | null
    ) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const prev = athkarStatsRef.current;
      const linkedKeys: string[] = [];
      if (item.quran_refs && item.quran_refs.length > 0) {
        for (const seg of item.quran_refs) {
          const start = Math.max(1, Math.floor(seg.from));
          const end = Math.max(start, Math.floor(seg.to));
          for (let a = start; a <= end; a++) {
            const k = `${seg.surah}:${a}`;
            if (!linkedKeys.includes(k)) linkedKeys.push(k);
          }
        }
      }

      let next = applyAthkarMemoryStatus(prev, categoryId, item.id, status, now);
      next = syncAthkarMemoryStatusForSiblings(next, dataset, categoryId, item.id, status, now);
      if (linkedKeys.length > 0) {
        next = syncAthkarMemoryStatusForQuranRefs(next, dataset, linkedKeys, status, now);
      }

      athkarStatsRef.current = next;
      setAthkarStats(next);
      saveAthkarStats(next);

      const emitted: SyncRecord[] = [];
      const primaryKey = athkarItemKey(categoryId, item.id);
      for (const [k, st] of Object.entries(next.memoryStatus)) {
        if (k === primaryKey || prev.memoryStatus[k] !== st) {
          emitted.push(makeAthkarMemoryRecord(k, st, devId, next.memoryUpdatedAt?.[k] ?? now));
        }
      }
      if (emitted.length > 0) queueSync(emitted);
    },
    [queueSync]
  );

  const markSurahRead = useCallback(
    (surahNumber: number, ayahCount: number) => {
      const keys: string[] = [];
      for (let a = 1; a <= ayahCount; a++) {
        keys.push(`${surahNumber}:${a}`);
      }
      markAyahsRead(keys);
    },
    [markAyahsRead]
  );

  const isHadithRead = useCallback(
    (collection: 'nawawi40' | 'hadeethenc', id: string) =>
      (readingLog.readHadith[`${collection}:${id}`] ?? 0) > 0,
    [readingLog]
  );

  const markHadithRead = useCallback(
    (collection: 'nawawi40' | 'hadeethenc', id: string) => {
      const key = `${collection}:${id}`;
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let emitted: SyncRecord | null = null;

      setReadingLog((prev) => {
        if ((prev.readHadith[key] ?? 0) > 0) return prev;
        const next: ReadingLog = {
          ...prev,
          readHadith: { ...prev.readHadith, [key]: now },
        };
        saveReadingLog(next);
        emitted = makeReadHadithRecord(key, now, devId);
        return next;
      });

      if (emitted) queueSync([emitted]);
    },
    [queueSync]
  );

  const completeKhatmAndReset = useCallback(() => {
    const now = Date.now();
    const devId = syncConfigRef.current.deviceId;
    let record: SyncRecord | null = null;

    setReadingLog((prev) => {
      const nextKhatm = {
        count: (prev.khatm?.count ?? 0) + 1,
        completedAt: [...(prev.khatm?.completedAt ?? []), now],
        resetAt: now,
        updatedAt: now,
      };
      const next: ReadingLog = {
        ...prev,
        khatm: nextKhatm,
      };
      saveReadingLog(next);
      record = makeKhatmRecord(nextKhatm, devId);
      return next;
    });

    if (record) queueSync([record]);
  }, [queueSync]);

  const setRamadanSimulatedDay = useCallback((day: number | null) => {
    const normalized = normalizeRamadanSimulatedDay(day);
    ramadanSimulatedDayRef.current = normalized;
    setRamadanSimulatedDayState(normalized);
    saveRamadanSimulatedDay(normalized);
  }, []);

  const updateRamadanKhatm = useCallback(
    (updater: (prev: RamadanKhatmState) => RamadanKhatmState) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const prev = ramadanKhatmRef.current;
      const rawNext = updater(prev);
      const next: RamadanKhatmState = {
        ...rawNext,
        updatedAt: Math.max(now, rawNext.updatedAt || 0),
      };
      ramadanKhatmRef.current = next;
      setRamadanKhatm(next);
      saveRamadanKhatm(next);
      localStateRef.current = { ...localStateRef.current, ramadanKhatm: next };
      queueSync([makeRamadanKhatmRecord(next, devId)]);
    },
    [queueSync]
  );

  const syncRamadanRoundToGlobalKhatm = useCallback(() => {
    const now = Date.now();
    const devId = syncConfigRef.current.deviceId;
    const prevRamadan = ramadanKhatmRef.current;
    const completedRounds = Math.floor(prevRamadan.totalPagesRead / RAMADAN_1448_TOTAL_PAGES);
    const pendingRounds = Math.max(0, completedRounds - prevRamadan.khatmSyncedRounds);
    if (pendingRounds <= 0) return;

    let khatmRecord: SyncRecord | null = null;
    setReadingLog((prev) => {
      const nextKhatm = {
        count: (prev.khatm?.count ?? 0) + pendingRounds,
        completedAt: [
          ...(prev.khatm?.completedAt ?? []),
          ...Array.from({ length: pendingRounds }, () => now),
        ],
        resetAt: prev.khatm?.resetAt ?? 0,
        updatedAt: now,
      };
      const next: ReadingLog = { ...prev, khatm: nextKhatm };
      saveReadingLog(next);
      khatmRecord = makeKhatmRecord(nextKhatm, devId);
      return next;
    });

    const nextRamadan: RamadanKhatmState = {
      ...prevRamadan,
      khatmSyncedRounds: completedRounds,
      updatedAt: now,
    };
    ramadanKhatmRef.current = nextRamadan;
    setRamadanKhatm(nextRamadan);
    saveRamadanKhatm(nextRamadan);
    localStateRef.current = { ...localStateRef.current, ramadanKhatm: nextRamadan };

    const syncBatch: SyncRecord[] = [makeRamadanKhatmRecord(nextRamadan, devId)];
    if (khatmRecord) syncBatch.push(khatmRecord);
    queueSync(syncBatch);
  }, [queueSync]);

  const saveAwammEntry = useCallback(
    (input: Omit<AwammEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): AwammEntry => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const entryId =
        input.id?.trim() ||
        `awamm-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

      const cleanEpisodes =
        input.studiedEpisodes && input.studiedEpisodes.length > 0
          ? normalizeAwammEpisodes(input.studiedEpisodes)
          : [];
      const cleanReviews =
        input.reviews && input.reviews.length > 0
          ? normalizeAwammReviews(input.reviews)
          : [];
      const cleanPagesRead =
        typeof input.pagesRead === 'number' && Number.isFinite(input.pagesRead) && input.pagesRead > 0
          ? Math.round(input.pagesRead)
          : undefined;
      const cleanTotalPages =
        typeof input.totalPages === 'number' && Number.isFinite(input.totalPages) && input.totalPages > 0
          ? Math.round(input.totalPages)
          : undefined;
      const cleanTotalEpisodes =
        typeof input.totalEpisodes === 'number' &&
        Number.isFinite(input.totalEpisodes) &&
        input.totalEpisodes > 0
          ? Math.round(input.totalEpisodes)
          : undefined;

      const cleanClipDurationHms = normalizeDurationHms(input.clipDurationHms);
      const cleanClipDuration =
        typeof input.clipDurationMinutes === 'number' &&
        Number.isFinite(input.clipDurationMinutes) &&
        input.clipDurationMinutes > 0
          ? Math.round(input.clipDurationMinutes)
          : parseDurationToMinutes(cleanClipDurationHms);

      let savedEntry: AwammEntry = {
        ...input,
        id: entryId,
        title: input.title.trim() || 'บันทึกการเรียนรู้',
        keyTakeaways: input.keyTakeaways.trim(),
        source: input.source?.trim() || undefined,
        clipDurationHms: cleanClipDurationHms,
        clipDurationMinutes: cleanClipDuration,
        durationMinutes:
          typeof input.durationMinutes === 'number' && input.durationMinutes > 0
            ? Math.round(input.durationMinutes)
            : undefined,
        pagesRead: cleanPagesRead,
        totalPages: cleanTotalPages,
        totalEpisodes: cleanTotalEpisodes,
        studiedEpisodes: cleanEpisodes.length > 0 ? cleanEpisodes : undefined,
        reviews: cleanReviews.length > 0 ? cleanReviews : undefined,
        tags:
          input.tags && input.tags.length > 0
            ? Array.from(new Set(input.tags.map((t) => t.trim()).filter(Boolean)))
            : undefined,
        linkedDonationId: input.linkedDonationId?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      setAwammEntries((prev) => {
        const existing = prev.find((e) => e.id === entryId);
        if (existing) {
          savedEntry = { ...savedEntry, createdAt: existing.createdAt };
        }
        const next = sortAwammEntries(
          existing
            ? prev.map((e) => (e.id === entryId ? savedEntry : e))
            : [savedEntry, ...prev]
        );
        saveAwammEntries(next);
        localStateRef.current = { ...localStateRef.current, awammEntries: next };
        return next;
      });

      queueSync([makeAwammRecord(entryId, savedEntry, devId, now)]);
      return savedEntry;
    },
    [queueSync]
  );

  const removeAwammEntry = useCallback(
    (id: string) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let removed = false;
      setAwammEntries((prev) => {
        if (!prev.some((e) => e.id === id)) return prev;
        removed = true;
        const next = prev.filter((e) => e.id !== id);
        saveAwammEntries(next);
        localStateRef.current = { ...localStateRef.current, awammEntries: next };
        return next;
      });
      if (removed) {
        queueSync([makeAwammRecord(id, null, devId, now)]);
      }
    },
    [queueSync]
  );

  const saveDonationEntry = useCallback(
    (
      input: Omit<DonationEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ): { ok: boolean; entry?: DonationEntry; capped?: boolean; error?: string } => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const entryId =
        input.id?.trim() ||
        `don-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const dateKey =
        input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
          ? input.date
          : getLocalDateKey();

      let finalAmount =
        typeof input.amount === 'number' && Number.isFinite(input.amount) && input.amount > 0
          ? Math.round(input.amount)
          : 0;
      let directAmount: number | undefined;
      let foodAmount: number | undefined;
      let capped = false;

      if (input.type === 'mosque_charity') {
        const d =
          typeof input.directAmount === 'number' && input.directAmount > 0
            ? Math.round(input.directAmount)
            : 0;
        const f =
          typeof input.foodAmount === 'number' && input.foodAmount > 0
            ? Math.round(input.foodAmount)
            : 0;
        if (d > 0) directAmount = d;
        if (f > 0) foodAmount = f;
        finalAmount = d + f;
        if (finalAmount <= 0) {
          return {
            ok: false,
            error: 'กรุณาระบุยอดบริจาคโดยตรง หรือยอดซื้ออาหารอย่างน้อย 1 รายการ',
          };
        }
      } else if (finalAmount <= 0) {
        return { ok: false, error: 'กรุณาระบุจำนวนเงินมากกว่า 0 บาท' };
      }

      if (input.type === 'goal_saving') {
        const targetGoal = savingsGoalsRef.current.find((g) => g.id === input.goalId);
        if (!targetGoal) {
          return { ok: false, error: 'ไม่พบเป้าหมายการสะสมที่เลือก' };
        }
        const check = validateGoalContribution(
          targetGoal,
          donationEntriesRef.current,
          finalAmount,
          dateKey,
          input.id
        );
        if (!check.allowed) {
          return { ok: false, error: check.reason || 'ไม่สามารถสะสมเพิ่มได้' };
        }
        if (check.wasCapped) {
          finalAmount = check.acceptedAmount;
          capped = true;
        }
      }

      const existing = donationEntriesRef.current.find((e) => e.id === entryId);
      const savedEntry: DonationEntry = {
        id: entryId,
        date: dateKey,
        type: input.type,
        title: input.title.trim() || 'บันทึกการบริจาค',
        amount: finalAmount,
        ...(directAmount !== undefined ? { directAmount } : {}),
        ...(foodAmount !== undefined ? { foodAmount } : {}),
        ...(input.type === 'other_donation'
          ? { frequency: input.frequency ?? 'one_time' }
          : {}),
        ...(input.type === 'goal_saving' || input.type === 'goal_withdraw'
          ? { goalId: input.goalId }
          : {}),
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        ...(input.linkedAwammId?.trim() ? { linkedAwammId: input.linkedAwammId.trim() } : {}),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      setDonationEntries((prev) => {
        const hasPrev = prev.some((e) => e.id === entryId);
        const next = sortDonationEntries(
          hasPrev
            ? prev.map((e) => (e.id === entryId ? savedEntry : e))
            : [savedEntry, ...prev]
        );
        saveDonationEntries(next);
        return next;
      });

      queueSync([makeDonationRecord(entryId, savedEntry, devId, now)]);
      return { ok: true, entry: savedEntry, capped };
    },
    [queueSync]
  );

  const removeDonationEntry = useCallback(
    (id: string) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      let removed = false;
      setDonationEntries((prev) => {
        if (!prev.some((e) => e.id === id)) return prev;
        removed = true;
        const next = prev.filter((e) => e.id !== id);
        saveDonationEntries(next);
        return next;
      });
      if (removed) {
        queueSync([makeDonationRecord(id, null, devId, now)]);
      }
    },
    [queueSync]
  );

  const saveSavingsGoal = useCallback(
    (
      input: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ): SavingsGoal => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const goalId =
        input.id?.trim() ||
        `goal-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = savingsGoalsRef.current.find((g) => g.id === goalId);
      const savedGoal: SavingsGoal = {
        ...input,
        id: goalId,
        name: input.name.trim() || 'เป้าหมายสะสมใหม่',
        targetAmount: Math.max(1, Math.round(input.targetAmount)),
        description: input.description?.trim() || undefined,
        isPreset: existing?.isPreset ?? input.isPreset,
        milestone: input.milestone ?? existing?.milestone,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      setSavingsGoals((prev) => {
        const hasPrev = prev.some((g) => g.id === goalId);
        const next = ensureDefaultSavingsGoals(
          hasPrev
            ? prev.map((g) => (g.id === goalId ? savedGoal : g))
            : [...prev, savedGoal]
        );
        saveSavingsGoals(next);
        return next;
      });

      queueSync([makeSavingsGoalRecord(goalId, savedGoal, devId, now)]);
      return savedGoal;
    },
    [queueSync]
  );

  const removeSavingsGoal = useCallback(
    (id: string) => {
      const now = Date.now();
      const devId = syncConfigRef.current.deviceId;
      const target = savingsGoalsRef.current.find((g) => g.id === id);
      if (!target || target.isPreset) return;
      setSavingsGoals((prev) => {
        const next = ensureDefaultSavingsGoals(prev.filter((g) => g.id !== id));
        saveSavingsGoals(next);
        return next;
      });
      queueSync([makeSavingsGoalRecord(id, null, devId, now)]);
    },
    [queueSync]
  );

  const jumpToReader = useCallback(
    (surah: number, ayah = 1, highlightAyahs?: number[]) => {
      setReaderTarget({ surah, ayah, highlightAyahs, nonce: Date.now() });
      setQuranViewMode('reader');
      setActiveTab('reader');
    },
    [setActiveTab]
  );

  const jumpToRamadanKhatm = useCallback(() => {
    setQuranViewMode('ramadan');
    setActiveTab('reader');
  }, [setActiveTab]);

  const jumpToMushaf = useCallback(
    (target: { page?: number; surah?: number; ayah?: number; ytClipId?: string }) => {
      let resolvedPage = target.page;
      if (!resolvedPage && target.surah) {
        const ayahNum = target.ayah ?? 1;
        const match = mushafPages.find((p) =>
          p.segments.some(
            (seg) => seg.surah === target.surah && ayahNum >= seg.from && ayahNum <= seg.to
          )
        );
        resolvedPage =
          match?.page ??
          surahsIndex.find((s) => s.number === target.surah)?.startPage ??
          1;
      }
      const page = Math.max(1, Math.min(604, resolvedPage ?? mushafPage.page ?? 1));
      setMushafTarget({
        page,
        surah: target.surah,
        ayah: target.ayah,
        ytClipId: target.ytClipId,
        nonce: Date.now(),
      });
      setQuranViewMode('mushaf');
      setActiveTab('reader');
    },
    [mushafPages, surahsIndex, mushafPage.page, setActiveTab]
  );

  const jumpToHifz = useCallback(
    (surah: number, startAyah: number, endAyah?: number) => {
      setHifzTarget({
        surah,
        startAyah,
        endAyah: endAyah ?? startAyah,
        nonce: Date.now(),
      });
      setActiveTab('hifz');
    },
    [setActiveTab]
  );

  const jumpToHadith = useCallback(
    (collection: 'nawawi40' | 'hadeethenc', id: string) => {
      setHadithTarget({ collection, id, nonce: Date.now() });
      setActiveTab('hadith');
    },
    [setActiveTab]
  );

  const jumpToTafsir = useCallback(
    (target?: Omit<TafsirTarget, 'nonce'>) => {
      setTafsirTarget({ ...(target ?? {}), nonce: Date.now() });
      setActiveTab('tafsir');
    },
    [setActiveTab]
  );

  const jumpToArticleStudio = useCallback(
    (articleId: string) => {
      setTafsirTarget({ studioArticleId: articleId, nonce: Date.now() });
      setActiveTab('tafsir');
    },
    [setActiveTab]
  );

  const jumpToAwamm = useCallback(
    (subTab?: AwammSubTab) => {
      if (subTab) setAwammSubTab(subTab);
      setActiveTab('awamm');
    },
    [setActiveTab]
  );

  const jumpToSettings = useCallback(
    (subTab?: SettingsSubTab) => {
      setSettingsSubTab(subTab ?? 'general');
      setActiveTab('settings');
    },
    [setActiveTab]
  );

  const exportBackupJson = useCallback(() => exportUserData(), []);

  const importBackupJson = useCallback(
    (rawJson: string) => {
      const restored = importUserData(rawJson);
      setSettings(restored.settings);
      setLastRead(restored.lastRead);
      setBookmarks(restored.bookmarks);
      if (restored.quranNotes) setQuranNotes(restored.quranNotes);
      if (restored.customYtClips) setCustomYtClips(restored.customYtClips);
      setHifzProgress(restored.hifzProgress);
      if (restored.mushafPage) setMushafPage(restored.mushafPage);
      if (restored.readingLog) setReadingLog(restored.readingLog);
      const nextAthkar = attributeLegacyAthkarStats(
        restored.athkarStats ?? loadAthkarStats(),
        syncConfigRef.current.deviceId
      );
      if (restored.athkarStats || nextAthkar !== athkarStatsRef.current) {
        athkarStatsRef.current = nextAthkar;
        setAthkarStats(nextAthkar);
        saveAthkarStats(nextAthkar);
      }
      if (restored.awammLogs) setAwammEntries(restored.awammLogs);
      if (restored.donationLogs) setDonationEntries(restored.donationLogs);
      if (restored.savingsGoals) setSavingsGoals(restored.savingsGoals);
      if (restored.ramadanKhatm) {
        ramadanKhatmRef.current = restored.ramadanKhatm;
        setRamadanKhatm(restored.ramadanKhatm);
      }

      const snapshot: LocalSyncState = {
        hifzProgress: restored.hifzProgress,
        bookmarks: restored.bookmarks,
        quranNotes: restored.quranNotes ?? loadQuranNotes(),
        customYtClips: restored.customYtClips ?? loadCustomYouTubeClips(),
        readingLog: restored.readingLog ?? loadReadingLog(),
        athkarStats: nextAthkar,
        awammEntries: restored.awammLogs ?? loadAwammEntries(),
        donationEntries: restored.donationLogs ?? loadDonationEntries(),
        savingsGoals: restored.savingsGoals ?? loadSavingsGoals(),
        lastRead: restored.lastRead,
        mushafPage: restored.mushafPage ?? loadMushafPage(),
        ramadanKhatm: restored.ramadanKhatm ?? loadRamadanKhatm(),
        tombstones: loadSyncTombstones(),
      };
      const records = buildInitialOutboxFromLocalState(
        snapshot,
        syncConfigRef.current.deviceId
      );
      queueSync(records);
    },
    [queueSync]
  );

  const pingSync = useCallback(
    async (webAppUrl?: string, token?: string) =>
      pingSyncEndpoint(
        webAppUrl ?? syncConfigRef.current.webAppUrl,
        token ?? syncConfigRef.current.token
      ),
    []
  );

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        canGoBack: tabHistory.length > 0,
        previousTab: tabHistory[tabHistory.length - 1] ?? null,
        goBack,
        awammSubTab,
        setAwammSubTab,
        jumpToAwamm,
        settingsSubTab,
        setSettingsSubTab,
        jumpToSettings,
        quranViewMode,
        setQuranViewMode,
        isFullscreen,
        toggleFullscreen,
        exitFullscreen,
        isFullWidth,
        toggleFullWidth,
        settings,
        updateSettings,
        lastRead,
        updateLastRead,
        mushafPage,
        updateMushafPage,
        surahsIndex,
        mushafPages,
        juzIndex,
        surahsLoading,
        bookmarks,
        isBookmarked,
        isQuranAyahBookmarked,
        getQuranBookmarksForAyah,
        toggleBookmark,
        saveBookmark,
        removeBookmark,
        updateBookmarkNote,
        quranNotes,
        getQuranNotesForAyah,
        saveQuranNote,
        removeQuranNote,
        customYtClips,
        addCustomYtClip,
        removeCustomYtClip,
        hifzProgress,
        getHifzStatus,
        setHifzStatus,
        setHifzStatusBatch,
        readingLog,
        athkarStats,
        recordAthkarTap,
        updateAthkarMemoryStatus,
        isAyahRead,
        markAyahsRead,
        recordQuranAyahsReadFromAzkar,
        markSurahRead,
        isHadithRead,
        markHadithRead,
        completeKhatmAndReset,
        ramadanKhatm,
        ramadanSimulatedDay,
        setRamadanSimulatedDay,
        updateRamadanKhatm,
        jumpToRamadanKhatm,
        syncRamadanRoundToGlobalKhatm,
        awammEntries,
        saveAwammEntry,
        removeAwammEntry,
        donationEntries,
        savingsGoals,
        saveDonationEntry,
        removeDonationEntry,
        saveSavingsGoal,
        removeSavingsGoal,
        readerTarget,
        jumpToReader,
        mushafTarget,
        jumpToMushaf,
        hifzTarget,
        jumpToHifz,
        hadithTarget,
        jumpToHadith,
        tafsirTarget,
        jumpToTafsir,
        jumpToArticleStudio,
        exportBackupJson,
        importBackupJson,
        syncConfig,
        updateSyncConfig,
        syncState,
        syncNow,
        pingSync,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
