import {
  ArrowRight,
  Award,
  BookCheck,
  BookOpen,
  BookText,
  Bookmark,
  Brain,
  CheckCircle2,
  Cloud,
  CloudOff,
  Flame,
  HandHeart,
  Moon,
  Newspaper,
  NotebookPen,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Settings,
  Sparkles,
  Sun,
  Target,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  loadDraftArticles,
  mergePublishedAndDraftArticles,
} from '../../lib/articles';
import { computeAthkarDashboardStats } from '../../lib/athkarStats';
import {
  AWAMM_CATEGORY_META,
  computeAwammStats,
  formatDurationTh,
  getEffectiveAwammMinutes,
} from '../../lib/awammStats';
import { getBookmarkAyahs } from '../../lib/bookmarks';
import { buildUnified14DaySeries } from '../../lib/dashboardCalendar';
import {
  getAthkarDataset,
  getAudioCatalog,
  getCustomHadiths,
  getHadeethEncIndex,
  getNawawi40,
  getPublishedArticles,
  getTafsirIbnKathirTh,
} from '../../lib/dataLoader';
import { computeDonationSummary, formatBaht } from '../../lib/donationStats';
import { loadHadithReadCounts } from '../../lib/hadithOrdering';
import { getHadithPartStatuses } from '../../lib/hadithParts';
import { computeContentStats, computePersonalStats } from '../../lib/stats';
import type {
  AthkarDataset,
  CustomArticle,
  HadeethEncIndexItem,
  HadithItem,
  TafsirIbnKathirDataset,
} from '../../types/models';
import {
  ActivityCalendarCard,
  AwammVisualCard,
  JuzVisualChart,
  MultiPillarTrendChart,
  ProgressRing,
  StackedRatioBar,
} from './DashboardCharts';
import { DashboardGlobalSearch } from './DashboardGlobalSearch';
import { RamadanKhatmMiniCard } from '../quran/RamadanKhatmMiniCard';

type DashboardSegment = 'overview' | 'quran' | 'hadith' | 'athkar' | 'awamm' | 'articles';

type SurahGridFilter =
  | 'all'
  | 'juz30'
  | 'read_done'
  | 'mem_done'
  | 'in_progress'
  | 'not_started';

type NawawiGridFilter =
  | 'all'
  | 'read_done'
  | 'matn_done'
  | 'needs_sanad'
  | 'not_started';

export function DashboardView() {
  const {
    surahsIndex,
    mushafPages,
    juzIndex,
    readingLog,
    athkarStats: athkarStatsState,
    hifzProgress,
    getHifzStatus,
    isHadithRead,
    awammEntries,
    donationEntries,
    savingsGoals,
    bookmarks,
    quranNotes,
    lastRead,
    mushafPage,
    jumpToReader,
    jumpToMushaf,
    jumpToTafsir,
    jumpToHadith,
    jumpToAwamm,
    jumpToSettings,
    setActiveTab,
    completeKhatmAndReset,
    syncConfig,
    syncState,
    syncNow,
  } = useApp();

  const [catalogCounts, setCatalogCounts] = useState({
    nawawiCount: 42,
    hadeethEncCount: 846,
    recitersCount: 5,
    sheikhCoveredSurahs: 91,
    sheikhTotalTracks: 103,
  });
  const [segment, setSegment] = useState<DashboardSegment>('overview');
  const [athkarDataset, setAthkarDataset] = useState<AthkarDataset | null>(null);
  const [nawawiItems, setNawawiItems] = useState<HadithItem[]>([]);
  const [encIndex, setEncIndex] = useState<HadeethEncIndexItem[]>([]);
  const [customHadiths, setCustomHadiths] = useState<HadithItem[]>([]);
  const [hadithReadCounts] = useState<Record<string, number>>(() => loadHadithReadCounts());
  const [surahFilter, setSurahFilter] = useState<SurahGridFilter>('all');
  const [nawawiFilter, setNawawiFilter] = useState<NawawiGridFilter>('all');
  const [confirmKhatm, setConfirmKhatm] = useState(false);
  const [tafsirDataset, setTafsirDataset] = useState<TafsirIbnKathirDataset | null>(null);
  const [publishedArticles, setPublishedArticles] = useState<CustomArticle[]>([]);
  const [draftArticles, setDraftArticles] = useState<CustomArticle[]>(() => loadDraftArticles());
  const [articlesLoaded, setArticlesLoaded] = useState(false);

  useEffect(() => {
    if (segment !== 'articles') return;
    setDraftArticles(loadDraftArticles());
    if (articlesLoaded) return;
    let active = true;
    Promise.all([
      getTafsirIbnKathirTh().catch(() => null),
      getPublishedArticles().catch(() => []),
    ]).then(([tafsir, published]) => {
      if (!active) return;
      setTafsirDataset(tafsir);
      setPublishedArticles(published);
      setArticlesLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [segment, articlesLoaded]);

  const mergedArticles = useMemo(
    () => mergePublishedAndDraftArticles(publishedArticles, draftArticles),
    [publishedArticles, draftArticles]
  );

  const recentAwammEntries = useMemo(
    () =>
      [...awammEntries]
        .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
        .slice(0, 6),
    [awammEntries]
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      getNawawi40().catch(() => []),
      getHadeethEncIndex().catch(() => []),
      getCustomHadiths().catch(() => []),
      getAudioCatalog().catch(() => null),
      getAthkarDataset().catch(() => null),
    ]).then(([nawawi, encIdx, customList, audio, athkar]) => {
      if (!active) return;
      setNawawiItems(nawawi);
      setEncIndex(encIdx);
      setCustomHadiths(customList);
      setAthkarDataset(athkar);
      setCatalogCounts({
        nawawiCount: nawawi.length || 42,
        hadeethEncCount: (encIdx.length || 846) + customList.length,
        recitersCount: audio?.reciters.length || 5,
        sheikhCoveredSurahs: audio?.sheikhManifest.coveredSurahsCount || 91,
        sheikhTotalTracks: audio?.sheikhManifest.totalTracksCount || 103,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const athkarStats = useMemo(
    () =>
      computeAthkarDashboardStats(
        athkarStatsState,
        athkarDataset,
        undefined,
        hifzProgress
      ),
    [athkarStatsState, athkarDataset, hifzProgress]
  );

  const awammStats = useMemo(() => computeAwammStats(awammEntries), [awammEntries]);

  const donationSummary = useMemo(
    () => computeDonationSummary(donationEntries, savingsGoals),
    [donationEntries, savingsGoals]
  );
  const thisMonthDonationTotal =
    donationSummary.thisMonthDonations + donationSummary.thisMonthGoalSaved;
  const currentMonthShortLabel =
    donationSummary.monthlySeries[donationSummary.monthlySeries.length - 1]?.label ?? 'เดือนนี้';
  const qurbanGoal = donationSummary.goalProgressList.find(
    (gp) => gp.goal.id === 'goal-qurban'
  );
  const otherGoals = donationSummary.goalProgressList.filter(
    (gp) => gp.goal.id !== 'goal-qurban'
  );
  const otherGoalsSaved = otherGoals.reduce((sum, gp) => sum + gp.savedAmount, 0);
  const otherGoalsTarget = otherGoals.reduce((sum, gp) => sum + gp.goal.targetAmount, 0);
  const otherGoalsPercent =
    otherGoalsTarget > 0
      ? Math.min(100, Math.round((otherGoalsSaved / otherGoalsTarget) * 100))
      : 0;

  const contentStats = useMemo(
    () =>
      computeContentStats({
        surahsIndex,
        mushafPagesCount: mushafPages.length || 604,
        juzCount: juzIndex.length || 30,
        ...catalogCounts,
      }),
    [surahsIndex, mushafPages.length, juzIndex.length, catalogCounts]
  );

  const personal = useMemo(
    () =>
      computePersonalStats({
        readingLog,
        hifzProgress,
        surahsIndex,
        mushafPages,
        juzIndex,
        bookmarks,
      }),
    [readingLog, hifzProgress, surahsIndex, mushafPages, juzIndex, bookmarks]
  );

  const unified14Day = useMemo(
    () =>
      buildUnified14DaySeries({
        readingLog,
        athkarStats: athkarStatsState,
        awammEntries,
      }),
    [readingLog, athkarStatsState, awammEntries]
  );

  const filteredSurahs = useMemo(() => {
    return personal.perSurah.filter((s) => {
      if (surahFilter === 'juz30') return s.number >= 78;
      if (surahFilter === 'read_done') return s.isFullyRead;
      if (surahFilter === 'mem_done') return s.isFullyMemorized;
      if (surahFilter === 'in_progress') {
        return (
          !s.isFullyMemorized &&
          (s.readCount > 0 ||
            s.memorizedCount > 0 ||
            s.learningCount > 0 ||
            s.reviewCount > 0)
        );
      }
      if (surahFilter === 'not_started') {
        return (
          s.readCount === 0 &&
          s.memorizedCount === 0 &&
          s.learningCount === 0 &&
          s.reviewCount === 0
        );
      }
      return true;
    });
  }, [personal.perSurah, surahFilter]);

  const lastReadSurahMeta = surahsIndex.find((s) => s.number === lastRead.surah);

  const hadithReadPct =
    contentStats.totalHadith > 0
      ? Math.round((personal.hadith.totalRead / contentStats.totalHadith) * 100)
      : 0;

  const hadithDetailStats = useMemo(() => {
    let nawawiMatnDone = 0;
    let nawawiSanadDone = 0;
    let nawawiDetailsDone = 0;
    let nawawiNeedsSanad = 0;

    const nawawiRows = nawawiItems.map((item) => {
      const readDone = isHadithRead('nawawi40', item.id);
      const parts = getHadithPartStatuses('nawawi40', item.id, getHifzStatus);
      const needsSanad =
        parts.matn === 'memorized' &&
        (parts.sanad !== 'memorized' || parts.details !== 'memorized');

      if (parts.matn === 'memorized') nawawiMatnDone++;
      if (parts.sanad === 'memorized') nawawiSanadDone++;
      if (parts.details === 'memorized') nawawiDetailsDone++;
      if (needsSanad) nawawiNeedsSanad++;

      return {
        item,
        readDone,
        parts,
        needsSanad,
      };
    });

    const nawawiById = new Map(nawawiItems.map((n) => [n.id, n]));
    const encById = new Map<string, string>([
      ...encIndex.map((e): [string, string] => [e.id, e.titleTh]),
      ...customHadiths.map((c): [string, string] => [c.id, c.titleTh]),
    ]);

    const frequentHadiths = Object.entries(hadithReadCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([compositeKey, count]) => {
        const idx = compositeKey.indexOf(':');
        const col = (idx > 0 ? compositeKey.slice(0, idx) : 'nawawi40') as
          | 'nawawi40'
          | 'hadeethenc';
        const id = idx > 0 ? compositeKey.slice(idx + 1) : compositeKey;
        const title =
          col === 'nawawi40'
            ? nawawiById.get(id)?.titleTh ?? id
            : encById.get(id) ?? `#${id}`;
        const label =
          col === 'nawawi40'
            ? `นะวาวีย์ #${nawawiById.get(id)?.number ?? id}`
            : `คลังแปลไทย #${id}`;
        return {
          key: compositeKey,
          collection: col,
          id,
          title,
          label,
          count,
        };
      });

    const nawawiMatnPct =
      catalogCounts.nawawiCount > 0
        ? Math.round((nawawiMatnDone / catalogCounts.nawawiCount) * 100)
        : 0;

    return {
      nawawiRows,
      nawawiMatnDone,
      nawawiSanadDone,
      nawawiDetailsDone,
      nawawiNeedsSanad,
      nawawiMatnPct,
      frequentHadiths,
    };
  }, [
    nawawiItems,
    encIndex,
    customHadiths,
    hadithReadCounts,
    isHadithRead,
    getHifzStatus,
    catalogCounts.nawawiCount,
  ]);

  const filteredNawawiRows = useMemo(() => {
    return hadithDetailStats.nawawiRows.filter((row) => {
      if (nawawiFilter === 'read_done') return row.readDone;
      if (nawawiFilter === 'matn_done') return row.parts.matn === 'memorized';
      if (nawawiFilter === 'needs_sanad') return row.needsSanad;
      if (nawawiFilter === 'not_started') {
        return (
          !row.readDone &&
          row.parts.matn === 'none' &&
          row.parts.sanad === 'none' &&
          row.parts.details === 'none'
        );
      }
      return true;
    });
  }, [hadithDetailStats.nawawiRows, nawawiFilter]);

  const awammRingPct = Math.min(
    100,
    Math.round(
      (awammStats.thisMonthCount / Math.max(1, Math.max(awammStats.lastMonthCount, 4))) * 100
    )
  );

  const todayWeeklyHabit = athkarStats.weeklyHabit.find((d) => d.isToday);

  const { hadithBookmarks, quranBookmarks } = useMemo(() => {
    const sorted = [...bookmarks].sort((a, b) => {
      const diff = (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0);
      if (diff !== 0) return diff;
      return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    });
    return {
      hadithBookmarks: sorted.filter((b) => b.type === 'hadith'),
      quranBookmarks: sorted.filter((b) => b.type === 'quran'),
    };
  }, [bookmarks]);

  const handleJumpToAthkarCategory = (categoryId: string) => {
    try {
      const raw = localStorage.getItem('noorpath:athkar-prefs');
      const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      localStorage.setItem(
        'noorpath:athkar-prefs',
        JSON.stringify({
          showTransliteration: true,
          showTranslation: true,
          ...prev,
          selectedCategoryId: categoryId,
        })
      );
    } catch {
      // Ignore storage errors
    }
    setActiveTab('athkar');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 sm:px-6 py-5">
      {/* Global App Search (Quran + Hadith + Athkar + Notes) */}
      <DashboardGlobalSearch
        surahsIndex={surahsIndex}
        nawawiItems={nawawiItems}
        athkarDataset={athkarDataset}
        quranNotes={quranNotes}
        bookmarks={bookmarks}
        awammEntries={awammEntries}
        onJumpToQuran={(surah, ayah) => jumpToReader(surah, ayah)}
        onJumpToTafsir={(target) => jumpToTafsir(target)}
        onJumpToHadith={(collection, id) => jumpToHadith(collection, id)}
        onJumpToAthkar={handleJumpToAthkarCategory}
        onJumpToAwamm={() => jumpToAwamm()}
      />

      {/* Top Segmented Control + Compact Sync Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex w-full sm:w-auto max-w-full overflow-x-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
          role="tablist"
          aria-label="Dashboard sections"
        >
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'quran', label: 'Quran' },
              { id: 'hadith', label: 'Hadith' },
              { id: 'athkar', label: 'Azkar' },
              { id: 'awamm', label: 'Awamm+' },
              { id: 'articles', label: 'Articles' },
            ] as const
          ).map((tab) => {
            const active = segment === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSegment(tab.id)}
                className={`shrink-0 whitespace-nowrap min-h-[40px] rounded-xl px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Compact Sync Status Pill */}
        <div className="flex w-full sm:w-auto flex-col items-stretch sm:items-end gap-1">
          <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  syncConfig.enabled
                    ? syncState.status === 'error'
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {syncState.status === 'offline' ? (
                  <CloudOff className="h-3.5 w-3.5" />
                ) : (
                  <Cloud className="h-3.5 w-3.5" />
                )}
              </span>
              <span
                className="truncate max-w-[180px] text-xs font-medium text-[var(--text-secondary)]"
                title={syncState.lastError || syncConfig.deviceName || undefined}
              >
                {syncConfig.enabled
                  ? syncState.lastError
                    ? 'ซิงก์ขัดข้อง'
                    : syncState.lastSyncedAt > 0
                      ? `ซิงก์ ${new Date(syncState.lastSyncedAt).toLocaleTimeString('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : syncConfig.deviceName || 'ซิงก์เปิดอยู่'
                  : 'ยังไม่เชื่อมซิงก์'}
              </span>
            </div>

            {syncConfig.enabled ? (
              <button
                type="button"
                disabled={syncState.status === 'syncing'}
                onClick={() => void syncNow({ full: true })}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-xl bg-[var(--accent)] px-2.5 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${syncState.status === 'syncing' ? 'animate-spin' : ''}`}
                />
                {syncState.status === 'syncing' ? 'ซิงก์...' : 'ซิงก์'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
              >
                <Settings className="h-3 w-3 text-[var(--accent)]" />
                ตั้งค่า
              </button>
            )}
          </div>
          {syncConfig.enabled && syncState.lastError && (
            <div className="max-w-full sm:max-w-[320px] rounded-xl bg-[var(--danger-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--danger)] break-words">
              {syncState.lastError}
            </div>
          )}
        </div>
      </div>

      {/* ================= OVERVIEW SEGMENT ================= */}
      {segment === 'overview' && (
        <div className="space-y-5">
          {/* Ramadan 1448 Khatm Tracker Compact Strip */}
          <RamadanKhatmMiniCard />

          {/* Top Bookmarks Visual Strip + Donations 50/50 Row */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* Bookmarks Visual Card */}
            <section className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-[var(--gold)]" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    บุ๊กมาร์ก ({bookmarks.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToSettings('bookmarks')}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  ทั้งหมด →
                </button>
              </div>

              {bookmarks.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-xl bg-[var(--bg-subtle)]/50 p-3.5 text-xs text-[var(--text-muted)]">
                  ยังไม่มีบุ๊กมาร์กที่บันทึกไว้
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Left: Hadith Bookmarks */}
                  <div className="flex flex-col rounded-xl border border-[var(--border-color)]/70 bg-[var(--bg-elevated)]/60 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-1.5 px-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <span className="h-2 w-2 rounded-full bg-[var(--gold)]" />
                        ฮะดีษ
                      </span>
                      <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] tabular-nums">
                        {hadithBookmarks.length}
                      </span>
                    </div>

                    {hadithBookmarks.length === 0 ? (
                      <div className="flex min-h-[76px] items-center justify-center rounded-lg bg-[var(--bg-subtle)]/40 px-2 py-3 text-[11px] text-[var(--text-muted)]">
                        ยังไม่มีบุ๊กมาร์กฮะดีษ
                      </div>
                    ) : (
                      <div className="max-h-44 overflow-y-auto pr-1 space-y-1.5">
                        {hadithBookmarks.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            title={b.note || b.title}
                            onClick={() => {
                              if (b.collection && b.hadithId) {
                                jumpToHadith(b.collection, b.hadithId);
                              }
                            }}
                            className="flex w-full items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)]"
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--gold)]" />
                            <span className="truncate">{b.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Right: Quran Bookmarks */}
                  <div className="flex flex-col rounded-xl border border-[var(--border-color)]/70 bg-[var(--bg-elevated)]/60 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-1.5 px-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                        กุรอาน
                      </span>
                      <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] tabular-nums">
                        {quranBookmarks.length}
                      </span>
                    </div>

                    {quranBookmarks.length === 0 ? (
                      <div className="flex min-h-[76px] items-center justify-center rounded-lg bg-[var(--bg-subtle)]/40 px-2 py-3 text-[11px] text-[var(--text-muted)]">
                        ยังไม่มีบุ๊กมาร์กกุรอาน
                      </div>
                    ) : (
                      <div className="max-h-44 overflow-y-auto pr-1 space-y-1.5">
                        {quranBookmarks.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            title={b.note || b.title}
                            onClick={() => {
                              if (b.surah) {
                                jumpToReader(b.surah, b.ayah ?? 1, getBookmarkAyahs(b));
                              }
                            }}
                            className="flex w-full items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                            <span className="truncate">{b.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Donations & Savings Goals Summary Card */}
            <section className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HandHeart className="h-4 w-4 text-[var(--accent)]" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    การบริจาค &amp; เป้าหมาย
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToAwamm('donations')}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  ทั้งหมด →
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    ยอดรวมทั้งหมด
                  </div>
                  <div className="mt-0.5 text-sm sm:text-base font-bold tabular-nums text-[var(--text-primary)]">
                    {formatBaht(donationSummary.grandTotalCombined)}
                  </div>
                  <div className="text-[10px] tabular-nums text-[var(--text-muted)]">
                    บริจาคตรง {formatBaht(donationSummary.totalDirectDonations)}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    เดือนนี้ ({currentMonthShortLabel})
                  </div>
                  <div className="mt-0.5 text-sm sm:text-base font-bold tabular-nums text-[var(--accent-text)]">
                    {formatBaht(thisMonthDonationTotal)}
                  </div>
                  <div className="text-[10px] tabular-nums text-[var(--text-muted)]">
                    ปีนี้{' '}
                    {formatBaht(
                      donationSummary.thisYearDonations + donationSummary.thisYearGoalSaved
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {qurbanGoal && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 min-w-0 truncate font-semibold text-[var(--text-primary)]">
                        <Target className="h-3 w-3 shrink-0 text-[var(--gold)]" />
                        <span className="truncate">{qurbanGoal.goal.name}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">
                        {qurbanGoal.savedAmount.toLocaleString('th-TH')}/
                        {qurbanGoal.goal.targetAmount.toLocaleString('th-TH')} ฿{' '}
                        <strong className="text-[var(--accent-text)]">
                          ({qurbanGoal.percent}%)
                        </strong>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${Math.min(100, qurbanGoal.percent)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 min-w-0 truncate font-semibold text-[var(--text-primary)]">
                      <Target className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                      <span className="truncate">เป้าหมายอื่นรวมทั้งหมด</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">
                      {otherGoalsSaved.toLocaleString('th-TH')}/
                      {otherGoalsTarget.toLocaleString('th-TH')} ฿{' '}
                      <strong className="text-[var(--accent-text)]">
                        ({otherGoalsPercent}%)
                      </strong>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--gold)] transition-all"
                      style={{ width: `${otherGoalsPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Row 1: 4-Pillar Visual Rings */}
          <section className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            {/* Pillar 1: Quran */}
            <button
              type="button"
              onClick={() => setSegment('quran')}
              className="group flex flex-col sm:flex-row items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-[var(--accent)]"
            >
              <ProgressRing
                size="sm"
                percent={personal.ayahsReadPercent}
                colorVar="var(--accent)"
                label={`${personal.ayahsReadPercent}%`}
                sublabel="อ่าน"
              />
              <div className="min-w-0 w-full text-center sm:text-left space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                  อัลกุรอาน
                </div>
                <div className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                  <strong>{personal.ayahsReadCount.toLocaleString()}</strong> /{' '}
                  {contentStats.totalAyahs.toLocaleString()}
                </div>
                <div className="flex flex-wrap justify-center sm:justify-start gap-1 text-[10px]">
                  <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                    จำ {personal.memorizedPercent}%
                  </span>
                  <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--accent-text)] tabular-nums">
                    คอตัม {personal.khatmCount}
                  </span>
                </div>
              </div>
            </button>

            {/* Pillar 2: Azkar */}
            <button
              type="button"
              onClick={() => setSegment('athkar')}
              className="group flex flex-col sm:flex-row items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-[var(--gold)]"
            >
              <ProgressRing
                size="sm"
                percent={athkarStats.memorizedPercent}
                colorVar="var(--gold)"
                label={`${athkarStats.memorizedPercent}%`}
                sublabel="จำได้"
              />
              <div className="min-w-0 w-full text-center sm:text-left space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
                  อัซการ
                </div>
                <div className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                  <strong>{athkarStats.memorizedCount}</strong> / {athkarStats.totalItems} บท
                </div>
                <div className="flex flex-wrap justify-center sm:justify-start gap-1 text-[10px]">
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                    <Flame className="h-2.5 w-2.5 text-[var(--gold)]" />
                    {athkarStats.currentStreak} วัน
                  </span>
                  <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-semibold tabular-nums">
                    {todayWeeklyHabit?.sabahCompleted ? '☀️' : '○'}{' '}
                    {todayWeeklyHabit?.masaaCompleted ? '🌙' : '○'}
                  </span>
                </div>
              </div>
            </button>

            {/* Pillar 3: Hadith */}
            <button
              type="button"
              onClick={() => setSegment('hadith')}
              className="group flex flex-col sm:flex-row items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-[var(--accent)]"
            >
              <ProgressRing
                size="sm"
                percent={hadithReadPct}
                colorVar="var(--accent)"
                label={`${hadithReadPct}%`}
                sublabel="อ่าน"
              />
              <div className="min-w-0 w-full text-center sm:text-left space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <ScrollText className="h-3.5 w-3.5 text-[var(--accent)]" />
                  ฮะดีษ
                </div>
                <div className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                  <strong>{personal.hadith.totalRead}</strong> / {contentStats.totalHadith} บท
                </div>
                <div className="flex flex-wrap justify-center sm:justify-start gap-1 text-[10px]">
                  <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--accent-text)] tabular-nums">
                    จำ {personal.hadith.totalMemorized}
                  </span>
                  <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-semibold text-[var(--text-secondary)] tabular-nums">
                    นะวาวีย์ {personal.hadith.nawawiRead}/{contentStats.nawawiCount}
                  </span>
                </div>
              </div>
            </button>

            {/* Pillar 4: Awamm+ */}
            <button
              type="button"
              onClick={() => setActiveTab('awamm')}
              className="group flex flex-col sm:flex-row items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-sky-500"
            >
              <ProgressRing
                size="sm"
                percent={awammRingPct}
                colorVar="#0ea5e9"
                label={`${awammStats.thisMonthCount}`}
                sublabel="เดือนนี้"
              />
              <div className="min-w-0 w-full text-center sm:text-left space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <NotebookPen className="h-3.5 w-3.5 text-sky-500" />
                  Awamm+
                </div>
                <div className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                  สะสม <strong>{awammStats.totalEntries}</strong> ครั้ง
                </div>
                <div className="flex flex-wrap justify-center sm:justify-start gap-1 text-[10px]">
                  <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 font-semibold text-sky-600 dark:text-sky-300 tabular-nums">
                    {formatDurationTh(awammStats.totalMinutes)}
                  </span>
                  {awammStats.monthDelta !== 0 && (
                    <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--accent-text)] tabular-nums">
                      {awammStats.monthDelta > 0
                        ? `+${awammStats.monthDelta}`
                        : awammStats.monthDelta}
                    </span>
                  )}
                </div>
              </div>
            </button>
          </section>

          {/* Row 2: Interactive Monthly Activity Calendar */}
          <ActivityCalendarCard
            readingLog={readingLog}
            athkarStats={athkarStatsState}
            awammEntries={awammEntries}
            surahsIndex={surahsIndex}
            athkarDataset={athkarDataset}
            nawawiItems={nawawiItems}
            onJumpTab={setActiveTab}
            onJumpToReader={(surah, ayah) => jumpToReader(surah, ayah)}
            onJumpToMushaf={(target) => jumpToMushaf(target)}
            onJumpToAthkar={handleJumpToAthkarCategory}
            onJumpToHadith={(collection, id) => jumpToHadith(collection, id)}
          />

          {/* Row 3: Visual Charts Grid */}
          <section className="grid gap-4 lg:grid-cols-2">
            <MultiPillarTrendChart
              series={unified14Day}
              quranStreak={personal.currentStreak}
              athkarStreak={athkarStats.currentStreak}
              activeDays={personal.totalActiveDays}
            />
            <AwammVisualCard
              awammStats={awammStats}
              onOpenAwamm={() => setActiveTab('awamm')}
            />
          </section>

          {/* Row 4: Quick Resume + Hifz Ratio & Bookmarks Visual Strip */}
          <section className="grid gap-4 lg:grid-cols-2">
            {/* Quick Resume + Hifz Stacked Ratio */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => jumpToReader(lastRead.surah, lastRead.ayah)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-left transition-colors hover:border-[var(--accent)]"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-[var(--text-muted)]">
                      คำแปลล่าสุด
                    </div>
                    <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                      {lastReadSurahMeta
                        ? `${lastRead.surah}. ${lastReadSurahMeta.nameTh}`
                        : `ซูเราะฮ์ ${lastRead.surah}`}{' '}
                      :{lastRead.ayah}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-bold text-[var(--accent-text)]">
                    ต่อ →
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => jumpToMushaf({ page: mushafPage.page })}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-left transition-colors hover:border-[var(--gold)]"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-[var(--text-muted)]">
                      มุศฮัฟล่าสุด
                    </div>
                    <div className="truncate text-xs font-bold text-[var(--text-primary)] tabular-nums">
                      หน้า {mushafPage.page} / 604
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[var(--gold-soft)] px-2 py-1 text-[11px] font-bold text-[var(--text-primary)]">
                    เปิด →
                  </span>
                </button>
              </div>

              <div className="border-t border-[var(--border-color)] pt-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                  <span className="flex items-center gap-1.5">
                    <Brain className="h-3.5 w-3.5 text-[var(--gold)]" />
                    สัดส่วนการท่องจำอัลกุรอาน
                  </span>
                  <button
                    type="button"
                    onClick={() => setSegment('quran')}
                    className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                  >
                    รายละเอียด 30 ญุซอ์ →
                  </button>
                </div>
                <StackedRatioBar
                  emptyLabel="ยังไม่มีข้อมูลท่องจำอัลกุรอาน"
                  segments={[
                    {
                      label: 'จำแม่น',
                      value: personal.memorizedAyahs,
                      color: 'var(--accent)',
                    },
                    {
                      label: 'กำลังท่อง',
                      value: personal.learningAyahs,
                      color: 'var(--gold)',
                    },
                    {
                      label: 'ทบทวน',
                      value: personal.reviewAyahs,
                      color: 'var(--danger)',
                    },
                  ]}
                />
              </div>
            </div>

            {/* Hadith Details Card (4th card completing the 4-slot grid) */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ScrollText className="h-4 w-4 text-[var(--accent)]" />
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      รายละเอียดฮะดีษ
                    </h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSegment('hadith')}
                      className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent)]"
                    >
                      ดูสถิติฮะดีษ →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('hadith')}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      ไปหน้าฮะดีษ →
                    </button>
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {/* Nawawi 40 */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('hadith')}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-left transition-colors hover:border-[var(--accent)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                        40 ฮะดีษ นะวาวีย์
                      </span>
                      <span className="shrink-0 rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] tabular-nums">
                        จำ {personal.hadith.nawawiMemorized}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--text-secondary)]">
                      <span>
                        อ่าน <strong>{personal.hadith.nawawiRead}</strong> /{' '}
                        {contentStats.nawawiCount} บท
                      </span>
                      <span className="font-semibold text-[var(--accent-text)]">
                        {contentStats.nawawiCount > 0
                          ? Math.round(
                              (personal.hadith.nawawiRead / contentStats.nawawiCount) * 100
                            )
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{
                          width: `${
                            contentStats.nawawiCount > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (personal.hadith.nawawiRead /
                                      contentStats.nawawiCount) *
                                      100
                                  )
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </button>

                  {/* HadeethEnc */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('hadith')}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-left transition-colors hover:border-[var(--gold)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                        คลังฮะดีษแปลไทย
                      </span>
                      <span className="shrink-0 rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] tabular-nums">
                        จำ {personal.hadith.encMemorized}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--text-secondary)]">
                      <span>
                        อ่าน <strong>{personal.hadith.encRead}</strong> /{' '}
                        {contentStats.hadeethEncCount} บท
                      </span>
                      <span className="font-semibold text-[var(--gold)]">
                        {contentStats.hadeethEncCount > 0
                          ? Math.round(
                              (personal.hadith.encRead / contentStats.hadeethEncCount) *
                                100
                            )
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--gold)] transition-all"
                        style={{
                          width: `${
                            contentStats.hadeethEncCount > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (personal.hadith.encRead /
                                      contentStats.hadeethEncCount) *
                                      100
                                  )
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </button>
                </div>
              </div>

              <div className="border-t border-[var(--border-color)] pt-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                  <span className="flex items-center gap-1.5">
                    <Brain className="h-3.5 w-3.5 text-[var(--accent)]" />
                    สัดส่วนการท่องจำฮะดีษ
                  </span>
                  <span className="text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
                    อ่านรวม {personal.hadith.totalRead}/{contentStats.totalHadith} บท
                  </span>
                </div>
                <StackedRatioBar
                  emptyLabel="ยังไม่มีข้อมูลท่องจำฮะดีษ"
                  segments={[
                    {
                      label: 'จำแม่น',
                      value: personal.hadith.totalMemorized,
                      color: 'var(--accent)',
                    },
                    {
                      label: 'กำลังท่อง',
                      value: personal.hadith.learning,
                      color: 'var(--gold)',
                    },
                    {
                      label: 'ทบทวน',
                      value: personal.hadith.review,
                      color: 'var(--danger)',
                    },
                  ]}
                />
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================= ATHKAR SEGMENT ================= */}
      {segment === 'athkar' && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              สถิติอัซการ
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('athkar')}
              className="rounded-xl bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
            >
              ไปหน้าอัซการ →
            </button>
          </div>

          {/* 3 Visual KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-3">
            {/* KPI 1: Streak */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>ต่อเนื่อง (Streak)</span>
                <Flame className="h-5 w-5 text-[var(--gold)]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                  {athkarStats.currentStreak}
                </span>
                <span className="text-sm font-semibold text-[var(--text-secondary)]">วัน</span>
                <span className="ml-auto rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                  สูงสุด {athkarStats.longestStreak} วัน
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--gold)] transition-all duration-300"
                  style={{
                    width: `${
                      athkarStats.longestStreak > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (athkarStats.currentStreak / athkarStats.longestStreak) * 100
                            )
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            {/* KPI 2: Memorized Ring + Ratio Bar */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProgressRing
                  size="sm"
                  percent={athkarStats.memorizedPercent}
                  colorVar="var(--accent)"
                  label={`${athkarStats.memorizedPercent}%`}
                  sublabel="จำได้"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-muted)]">การท่องจำ</div>
                  <div className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                    {athkarStats.memorizedCount}{' '}
                    <span className="text-xs font-normal text-[var(--text-muted)]">
                      / {athkarStats.totalItems} บท
                    </span>
                  </div>
                </div>
              </div>
              <StackedRatioBar
                emptyLabel="ยังไม่ได้เริ่มท่องจำ"
                segments={[
                  {
                    label: 'จำได้',
                    value: athkarStats.memorizedCount,
                    color: 'var(--accent)',
                  },
                  {
                    label: 'ทบทวน',
                    value: athkarStats.reviewingCount,
                    color: 'var(--gold)',
                  },
                  {
                    label: 'กำลังฝึก',
                    value: athkarStats.learningCount,
                    color: '#0ea5e9',
                  },
                ]}
              />
            </div>

            {/* KPI 3: Today's Taps + Morning/Evening Visual Badges */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>รอบวันนี้</span>
                <Sparkles className="h-5 w-5 text-[var(--gold)]" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                  {athkarStats.todayTapCount.toLocaleString()}
                </span>
                <span className="text-sm font-semibold text-[var(--text-secondary)]">รอบ</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-1.5 font-semibold ${
                    todayWeeklyHabit?.sabahCompleted
                      ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-subtle)]/50 text-[var(--text-muted)]'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5 text-[var(--gold)]" />
                  เช้า {todayWeeklyHabit?.sabahCompleted ? '✓' : '—'}
                </div>
                <div
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-1.5 font-semibold ${
                    todayWeeklyHabit?.masaaCompleted
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-subtle)]/50 text-[var(--text-muted)]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 text-[var(--accent)]" />
                  เย็น {todayWeeklyHabit?.masaaCompleted ? '✓' : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Weekly Habit Tracker (Monday - Sunday) */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                รายสัปดาห์ (จันทร์ – อาทิตย์)
              </h3>
              <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <Sun className="h-3.5 w-3.5 text-[var(--gold)]" />
                  เช้า
                </span>
                <span className="inline-flex items-center gap-1">
                  <Moon className="h-3.5 w-3.5 text-[var(--accent)]" />
                  เย็น
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2">
              {athkarStats.weeklyHabit.map((day) => (
                <div
                  key={day.dateKey}
                  title={`${day.dayFull} (${day.dateKey}): ${day.tapCount} รอบ`}
                  className={`flex flex-col items-center justify-between gap-2 rounded-xl border p-2.5 text-center transition-colors ${
                    day.isToday
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/30'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
                  } ${day.isFuture ? 'opacity-50' : ''}`}
                >
                  <div>
                    <div
                      className={`text-xs font-bold ${
                        day.isToday
                          ? 'text-[var(--accent-text)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {day.dayShort}
                    </div>
                    <div className="text-[10px] tabular-nums text-[var(--text-muted)]">
                      {day.dateNum}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs ${
                        day.sabahCompleted
                          ? 'border-[var(--gold)]/50 bg-[var(--gold-soft)] text-[var(--gold)]'
                          : 'border-[var(--border-color)]/60 bg-[var(--bg-subtle)]/50 text-[var(--text-muted)]/40'
                      }`}
                      title={day.sabahCompleted ? 'อัซการยามเช้าครบ 100%' : 'ยังไม่ครบช่วงเช้า'}
                    >
                      ☀️
                    </div>
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs ${
                        day.masaaCompleted
                          ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)]/60 bg-[var(--bg-subtle)]/50 text-[var(--text-muted)]/40'
                      }`}
                      title={day.masaaCompleted ? 'อัซการยามเย็นครบ 100%' : 'ยังไม่ครบช่วงเย็น'}
                    >
                      🌙
                    </div>
                  </div>

                  <div className="text-[10px] tabular-nums text-[var(--text-muted)]">
                    {day.tapCount > 0 ? `${day.tapCount}` : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Category Mastery */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                ความคืบหน้าแยกตามหมวด
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                  จำได้
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[var(--gold)]" />
                  ทบทวน
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-sky-500" />
                  ฝึกอยู่
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {athkarStats.categoryMastery.map((cat) => {
                const total = Math.max(1, cat.totalItems);
                const memW = (cat.memorizedCount / total) * 100;
                const revW = (cat.reviewingCount / total) * 100;
                const lrnW = (cat.learningCount / total) * 100;

                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                          {cat.title_th}
                        </span>
                        {cat.completedToday && (
                          <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                            ✓ วันนี้
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
                        <span className="text-[var(--text-muted)]">
                          {cat.memorizedCount}/{cat.totalItems}
                        </span>
                        <span className="font-bold text-[var(--accent-text)]">
                          {cat.masteryPercent}%
                        </span>
                      </div>
                    </div>

                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      {memW > 0 && (
                        <div
                          className="h-full bg-[var(--accent)]"
                          style={{ width: `${memW}%` }}
                        />
                      )}
                      {revW > 0 && (
                        <div
                          className="h-full bg-[var(--gold)]"
                          style={{ width: `${revW}%` }}
                        />
                      )}
                      {lrnW > 0 && (
                        <div
                          className="h-full bg-sky-500"
                          style={{ width: `${lrnW}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ================= HADITH SEGMENT ================= */}
      {segment === 'hadith' && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <ScrollText className="h-4 w-4 text-[var(--accent)]" />
              สถิติฮะดีษ
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('hifz')}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
              >
                ฝึกท่องจำฮะดีษ →
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('hadith')}
                className="rounded-xl bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
              >
                ไปหน้าฮะดีษ →
              </button>
            </div>
          </div>

          {/* 3 Visual KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-3">
            {/* KPI 1: Total Hadith Read */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProgressRing
                  size="sm"
                  percent={hadithReadPct}
                  colorVar="var(--accent)"
                  label={`${hadithReadPct}%`}
                  sublabel="อ่าน"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-muted)]">
                    การอ่านฮะดีษรวม
                  </div>
                  <div className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                    {personal.hadith.totalRead}{' '}
                    <span className="text-xs font-normal text-[var(--text-muted)]">
                      / {contentStats.totalHadith} บท
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                <span className="rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                  นะวาวีย์ {personal.hadith.nawawiRead}/{contentStats.nawawiCount}
                </span>
                <span className="rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                  คลังแปลไทย {personal.hadith.encRead}/{contentStats.hadeethEncCount}
                </span>
              </div>
            </div>

            {/* KPI 2: Nawawi 3-Part Memorization */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProgressRing
                  size="sm"
                  percent={hadithDetailStats.nawawiMatnPct}
                  colorVar="var(--gold)"
                  label={`${hadithDetailStats.nawawiMatnPct}%`}
                  sublabel="ตัวบท"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-muted)]">
                    ท่องจำแยกส่วน (นะวาวีย์)
                  </div>
                  <div className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                    {hadithDetailStats.nawawiMatnDone}{' '}
                    <span className="text-xs font-normal text-[var(--text-muted)]">
                      / {contentStats.nawawiCount} ตัวบท
                    </span>
                  </div>
                </div>
              </div>
              <StackedRatioBar
                emptyLabel="ยังไม่ได้เริ่มท่องจำแยกส่วน"
                segments={[
                  {
                    label: 'ตัวบท (มัตน์)',
                    value: hadithDetailStats.nawawiMatnDone,
                    color: 'var(--accent)',
                  },
                  {
                    label: 'สายรายงาน',
                    value: hadithDetailStats.nawawiSanadDone,
                    color: 'var(--gold)',
                  },
                  {
                    label: 'รายละเอียด',
                    value: hadithDetailStats.nawawiDetailsDone,
                    color: '#0ea5e9',
                  },
                ]}
              />
            </div>

            {/* KPI 3: Frequent & Bookmarked Hadith */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>อ่านบ่อย &amp; บุ๊คมาร์ค</span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
                  <Bookmark className="h-3 w-3 text-[var(--gold)]" />
                  {personal.bookmarks.hadith} บท
                </span>
              </div>

              {hadithDetailStats.frequentHadiths.length > 0 ? (
                <div className="space-y-1">
                  {hadithDetailStats.frequentHadiths.slice(0, 3).map((fh) => (
                    <button
                      key={fh.key}
                      type="button"
                      onClick={() => jumpToHadith(fh.collection, fh.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-left text-[11px] hover:bg-[var(--bg-subtle)]"
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {fh.label}: {fh.title}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-[var(--accent-text)]">
                        {fh.count}x
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-[var(--bg-subtle)]/45 p-3 text-xs text-[var(--text-muted)]">
                  เมื่อเปิดอ่านฮะดีษบ่อย ๆ ระบบจะสรุปอันดับที่อ่านซ้ำมากที่สุดที่นี่
                </div>
              )}
            </div>
          </div>

          {/* Collection Breakdown */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    40 ฮะดีษ อิมามอัน-นะวาวีย์
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    อ่านแล้ว {personal.hadith.nawawiRead} / {contentStats.nawawiCount} • จำตัวบท{' '}
                    {hadithDetailStats.nawawiMatnDone} • จำสายรายงาน{' '}
                    {hadithDetailStats.nawawiSanadDone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('hadith')}
                  className="shrink-0 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)]"
                >
                  เปิดอ่าน →
                </button>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all"
                  style={{
                    width: `${
                      contentStats.nawawiCount > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (personal.hadith.nawawiRead / contentStats.nawawiCount) * 100
                            )
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    คลังฮะดีษแปลไทย (HadeethEnc)
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    อ่านแล้ว {personal.hadith.encRead} / {contentStats.hadeethEncCount} • จำได้{' '}
                    {personal.hadith.encMemorized} บท
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('hadith')}
                  className="shrink-0 rounded-xl bg-[var(--gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
                >
                  เปิดคลัง →
                </button>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--gold)] transition-all"
                  style={{
                    width: `${
                      contentStats.hadeethEncCount > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (personal.hadith.encRead / contentStats.hadeethEncCount) * 100
                            )
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* 42 Nawawi Hadith Heatmap */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                <ScrollText className="h-4 w-4 text-[var(--accent)]" />
                แผนภาพ 42 ฮะดีษ นะวาวีย์ (ตัวบท • สายรายงาน • รายละเอียด)
              </h3>
              <div className="flex flex-wrap items-center gap-1 text-xs">
                {(
                  [
                    { id: 'all', label: `ทั้งหมด (${contentStats.nawawiCount})` },
                    { id: 'read_done', label: 'อ่านแล้ว' },
                    { id: 'matn_done', label: 'จำตัวบทแล้ว' },
                    {
                      id: 'needs_sanad',
                      label: `ขาดสายฯ/รายละเอียด (${hadithDetailStats.nawawiNeedsSanad})`,
                    },
                    { id: 'not_started', label: 'ยังไม่เริ่ม' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setNawawiFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      nawawiFilter === f.id
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {filteredNawawiRows.map(({ item, readDone, parts }) => {
                const allMemorized =
                  parts.matn === 'memorized' &&
                  parts.sanad === 'memorized' &&
                  parts.details === 'memorized';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => jumpToHadith('nawawi40', item.id)}
                    className={`rounded-xl border p-3 text-left transition-colors hover:border-[var(--accent)] ${
                      allMemorized
                        ? 'border-[var(--gold)] bg-[var(--gold-soft)]/50'
                        : parts.matn === 'memorized'
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/40'
                          : readDone
                            ? 'border-[var(--accent)]/40 bg-[var(--bg-elevated)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold tabular-nums text-[var(--accent-text)]">
                        บทที่ {item.number}
                      </span>
                      <div className="flex items-center gap-1">
                        {readDone && (
                          <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                            ✓ อ่าน
                          </span>
                        )}
                        {allMemorized && (
                          <Award className="h-3.5 w-3.5 text-[var(--gold)]" />
                        )}
                      </div>
                    </div>

                    <div className="mt-1 line-clamp-1 text-xs font-semibold text-[var(--text-primary)]">
                      {item.titleTh}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1 text-[10px] font-semibold">
                      <span
                        className={`rounded px-1.5 py-0.5 ${
                          parts.matn === 'memorized'
                            ? 'bg-[var(--accent)] text-white'
                            : parts.matn === 'learning'
                              ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        ตัวบท
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 ${
                          parts.sanad === 'memorized'
                            ? 'bg-[var(--accent)] text-white'
                            : parts.sanad === 'learning'
                              ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        สายฯ
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 ${
                          parts.details === 'memorized'
                            ? 'bg-[var(--accent)] text-white'
                            : parts.details === 'learning'
                              ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        รายละเอียด
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ================= QURAN SEGMENT ================= */}
      {segment === 'quran' && (
        <section className="space-y-5">
          {/* Quick Resume Row */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  อ่านล่าสุด (หน้าคำแปล)
                </div>
                <div className="mt-0.5 truncate text-sm font-bold text-[var(--text-primary)]">
                  {lastReadSurahMeta
                    ? `${lastRead.surah}. ${lastReadSurahMeta.nameTh} (${lastReadSurahMeta.nameEn})`
                    : `ซูเราะฮ์ที่ ${lastRead.surah}`}{' '}
                  • อายะฮ์ {lastRead.ayah}
                </div>
              </div>
              <button
                type="button"
                onClick={() => jumpToReader(lastRead.surah, lastRead.ayah)}
                className="shrink-0 rounded-xl bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
              >
                อ่านต่อ →
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  หน้ามุศฮัฟล่าสุด (อาหรับล้วน)
                </div>
                <div className="mt-0.5 truncate text-sm font-bold text-[var(--text-primary)]">
                  หน้า {mushafPage.page} / 604
                </div>
              </div>
              <button
                type="button"
                onClick={() => jumpToMushaf({ page: mushafPage.page })}
                className="shrink-0 rounded-xl bg-[var(--gold-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90"
              >
                เปิดมุศฮัฟ →
              </button>
            </div>
          </div>

          {/* Reading, Hifz & Streak Summary Row */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Reading Card */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
              <div className="flex items-center gap-4">
                <ProgressRing
                  percent={personal.ayahsReadPercent}
                  colorVar="var(--accent)"
                  label={`${personal.ayahsReadPercent}%`}
                  sublabel="อ่านแล้ว"
                />
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                    <BookCheck className="h-4 w-4 text-[var(--accent)]" />
                    การอ่านอัลกุรอาน
                  </div>
                  <div className="text-xs tabular-nums text-[var(--text-secondary)]">
                    <strong>{personal.ayahsReadCount.toLocaleString()}</strong> /{' '}
                    {contentStats.totalAyahs.toLocaleString()} อายะฮ์
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold tabular-nums">
                      {personal.surahsCompletedRead}/114 ซูเราะฮ์
                    </span>
                    <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold tabular-nums">
                      {personal.mushafPagesCompleted}/604 หน้า
                    </span>
                    <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 font-bold text-[var(--text-primary)] tabular-nums">
                      คอตัม {personal.khatmCount}
                    </span>
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--border-color)] pt-3">
                {!confirmKhatm ? (
                  <button
                    type="button"
                    onClick={() => setConfirmKhatm(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-[var(--accent)]" />
                    บันทึกจบคอตัม & เริ่มรอบใหม่
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[var(--text-secondary)]">
                      เพิ่มคอตัมเป็น {personal.khatmCount + 1} รอบ?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        completeKhatmAndReset();
                        setConfirmKhatm(false);
                      }}
                      className="rounded-lg bg-[var(--accent)] px-2.5 py-1 font-semibold text-white"
                    >
                      ยืนยัน
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmKhatm(false)}
                      className="rounded-lg border border-[var(--border-color)] px-2.5 py-1 font-medium text-[var(--text-secondary)]"
                    >
                      ยกเลิก
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Hifz Card */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
              <div className="flex items-center gap-4">
                <ProgressRing
                  percent={personal.memorizedPercent}
                  colorVar="var(--gold)"
                  label={`${personal.memorizedPercent}%`}
                  sublabel="จำได้แล้ว"
                />
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                    <Brain className="h-4 w-4 text-[var(--gold)]" />
                    การท่องจำ (Hifz)
                  </div>
                  <div className="text-xs tabular-nums text-[var(--text-secondary)]">
                    <strong>{personal.memorizedAyahs.toLocaleString()}</strong> /{' '}
                    {contentStats.totalAyahs.toLocaleString()} อายะฮ์
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                      ครบ {personal.surahsFullyMemorized}/114 ซูเราะฮ์
                    </span>
                    <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold tabular-nums">
                      เริ่ม {personal.startedSurahs} ซูเราะฮ์
                    </span>
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--border-color)] pt-3">
                <StackedRatioBar
                  emptyLabel="ยังไม่ได้เริ่มท่องจำ"
                  segments={[
                    {
                      label: 'จำแม่น',
                      value: personal.memorizedAyahs,
                      color: 'var(--accent)',
                    },
                    {
                      label: 'กำลังท่อง',
                      value: personal.learningAyahs,
                      color: 'var(--gold)',
                    },
                    {
                      label: 'ทบทวน',
                      value: personal.reviewAyahs,
                      color: 'var(--danger)',
                    },
                  ]}
                />
              </div>
            </div>

            {/* Streak & Quran Mini Bar */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                  <Flame className="h-4 w-4 text-[var(--gold)]" />
                  สถิติรายวัน (14 วัน)
                </div>
                <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                  <span className="rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 font-bold text-[var(--text-primary)]">
                    {personal.currentStreak} วันติด
                  </span>
                  <span className="rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold text-[var(--text-secondary)]">
                    สูงสุด {personal.longestStreak}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex h-24 items-end gap-1 rounded-xl bg-[var(--bg-subtle)]/50 px-2 pt-3 pb-1.5">
                  {personal.dailySeries.map((pt) => {
                    const maxDaily = Math.max(
                      1,
                      ...personal.dailySeries.map((d) => d.count)
                    );
                    const pct =
                      pt.count > 0
                        ? Math.max(12, Math.round((pt.count / maxDaily) * 100))
                        : 5;
                    return (
                      <div
                        key={pt.dateKey}
                        className="flex h-full flex-1 flex-col items-center justify-end"
                        title={`${pt.label}: ${pt.count} อายะฮ์`}
                      >
                        <div
                          className={`w-full rounded-t ${
                            pt.count > 0 ? 'bg-[var(--accent)]' : 'bg-[var(--border-color)]/70'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
                  <span>{personal.dailySeries[0]?.label}</span>
                  <span>วันนี้: {personal.todayCount} อายะฮ์</span>
                </div>
              </div>
            </div>
          </div>

          {/* 30 Juz Visual Chart + Interactive Grid (Quran segment only) */}
          <JuzVisualChart
            perJuz={personal.perJuz}
            onOpenJuz={(page) => jumpToMushaf({ page })}
          />

          {/* 114 Surah Heatmap (Quran segment only) */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                <BookText className="h-4 w-4 text-[var(--accent)]" />
                แผนภาพ 114 ซูเราะฮ์
              </h3>
              <div className="flex flex-wrap items-center gap-1 text-xs">
                {(
                  [
                    { id: 'all', label: 'ทั้งหมด (114)' },
                    { id: 'juz30', label: 'ญุซอ์ 30' },
                    { id: 'read_done', label: 'อ่านครบ' },
                    { id: 'mem_done', label: 'จำครบ' },
                    { id: 'in_progress', label: 'กำลังทำ' },
                    { id: 'not_started', label: 'ยังไม่เริ่ม' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSurahFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      surahFilter === f.id
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {filteredSurahs.map((s) => {
                const readPct = Math.round((s.readCount / (s.ayahCount || 1)) * 100);
                const memPct = Math.round((s.memorizedCount / (s.ayahCount || 1)) * 100);
                const hasActivity =
                  s.readCount > 0 ||
                  s.memorizedCount > 0 ||
                  s.learningCount > 0 ||
                  s.reviewCount > 0;

                return (
                  <div
                    key={s.number}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      s.isFullyMemorized
                        ? 'border-[var(--gold)] bg-[var(--gold-soft)]/55'
                        : s.isFullyRead
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                          : hasActivity
                            ? 'border-[var(--accent)]/40 bg-[var(--bg-elevated)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-[var(--text-muted)]">
                        {s.number}.
                      </span>
                      <div className="flex items-center gap-1">
                        {s.isFullyRead && (
                          <span title="อ่านครบแล้ว">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                          </span>
                        )}
                        {s.isFullyMemorized && (
                          <span title="จำครบแล้ว">
                            <Award className="h-3.5 w-3.5 text-[var(--gold)]" />
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => jumpToReader(s.number, 1)}
                      className="mt-0.5 block w-full truncate text-left text-xs font-bold text-[var(--text-primary)] hover:text-[var(--accent)]"
                      title={`${s.nameTh} (${s.nameEn})`}
                    >
                      {s.nameTh}
                    </button>
                    <div className="truncate text-[10px] text-[var(--text-muted)]">
                      {s.nameEn}
                    </div>

                    <div className="mt-1.5 space-y-1">
                      <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${readPct}%` }}
                        />
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--gold)]"
                          style={{ width: `${memPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
                      <span>อ่าน {readPct}%</span>
                      <span>จำ {memPct}%</span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => jumpToReader(s.number, 1)}
                        className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        คำแปล
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpToMushaf({ page: s.startPage })}
                        className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        มุศฮัฟ
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ==================== AWAMM+ SEGMENT ==================== */}
      {segment === 'awamm' && (
        <section className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-1">
              <div className="text-xs font-semibold text-[var(--text-muted)]">บันทึกการเรียนรู้สะสม</div>
              <div className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {awammStats.totalEntries} ครั้ง
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                เวลารวม {formatDurationTh(awammStats.totalMinutes)}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-1">
              <div className="text-xs font-semibold text-[var(--text-muted)]">กิจกรรมเดือนนี้</div>
              <div className="text-2xl font-bold tabular-nums text-[var(--accent-text)]">
                {awammStats.thisMonthCount} ครั้ง
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {awammStats.monthDelta >= 0
                  ? `+${awammStats.monthDelta} เทียบเดือนก่อน`
                  : `${awammStats.monthDelta} เทียบเดือนก่อน`}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-1">
              <div className="text-xs font-semibold text-[var(--text-muted)]">การบริจาค &amp; ออมเป้าหมาย</div>
              <div className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {formatBaht(donationSummary.grandTotalCombined)}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                เดือนนี้ {formatBaht(thisMonthDonationTotal)}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] flex flex-col justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--text-muted)]">ทางลัด Awamm+</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => jumpToAwamm()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  เปิดหน้า Awamm+
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToAwamm('donations')}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                >
                  การบริจาค
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <AwammVisualCard
              awammStats={awammStats}
              onOpenAwamm={() => setActiveTab('awamm')}
            />

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <NotebookPen className="h-4 w-4 text-sky-500" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    บันทึกล่าสุดใน Awamm+
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToAwamm()}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  ดูทั้งหมด →
                </button>
              </div>

              {recentAwammEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center text-xs text-[var(--text-muted)]">
                  ยังไม่มีบันทึกใน Awamm+
                </div>
              ) : (
                <div className="space-y-2">
                  {recentAwammEntries.map((entry) => {
                    const catMeta = AWAMM_CATEGORY_META.find((c) => c.id === entry.category);
                    const mins = getEffectiveAwammMinutes(entry);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => jumpToAwamm()}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2.5 text-left transition-colors hover:border-[var(--accent)]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {entry.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                            <span>{catMeta?.shortLabel ?? entry.category}</span>
                            <span>•</span>
                            <span className="tabular-nums">{entry.date}</span>
                          </div>
                        </div>
                        {mins > 0 && (
                          <span className="shrink-0 rounded-lg bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-600 dark:text-sky-300 tabular-nums">
                            {formatDurationTh(mins)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== ARTICLES SEGMENT ==================== */}
      {segment === 'articles' && (
        <section className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-1">
              <div className="text-xs font-semibold text-[var(--text-muted)]">บทความทั้งหมด</div>
              <div className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {1 + mergedArticles.length} หมวดบทความ
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                ตัฟซีร อิบนุกะษีร + บทความเพิ่มเติม
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-1">
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                ความคืบหน้าตัฟซีร อิบนุกะษีร
              </div>
              <div className="text-2xl font-bold tabular-nums text-[var(--accent-text)]">
                {tafsirDataset?.coverage.coveredSurahs.length ?? 2}/114 ซูเราะฮ์
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                ครอบคลุม {(tafsirDataset?.coverage.totalCoveredAyahs ?? 130).toLocaleString()} อายะฮ์
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-1">
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                บทความที่เขียนเอง &amp; ฉบับร่าง
              </div>
              <div className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {mergedArticles.length} บทความ
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                เผยแพร่ {publishedArticles.length} • ฉบับร่าง {draftArticles.length}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Featured Article 1: Tafsir Ibn Kathir */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
                    บทความที่ 1
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-[var(--accent-text)]">
                    {tafsirDataset?.coverage.coveredSurahs.length ?? 2}/114 ซูเราะฮ์
                  </span>
                </div>

                <div>
                  <h3 className="m-0 text-base sm:text-lg font-bold text-[var(--text-primary)]">
                    ตัฟซีร อิบนุกะษีร (تفسير القرآن العظيم)
                  </h3>
                  <p className="font-thai mt-1 mb-0 text-xs sm:text-sm text-[var(--text-secondary)]">
                    รวมบทนำ ซูเราะฮ์อัล-ฟาติฮะฮ์ และตัฟซีรรายซูเราะฮ์พร้อมแหล่งอ้างอิงและเครื่องมือแก้ไข
                  </p>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)]"
                    style={{
                      width: `${Math.min(
                        100,
                        ((tafsirDataset?.coverage.coveredSurahs.length ?? 2) / 114) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex justify-end border-t border-[var(--border-color)] pt-3">
                <button
                  type="button"
                  onClick={() => jumpToTafsir()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
                >
                  เปิดอ่านตัฟซีร อิบนุกะษีร
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Custom & Draft Articles List */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Newspaper className="h-4 w-4 text-[var(--accent)]" />
                    <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                      บทความเพิ่มเติม &amp; ฉบับร่าง
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('tafsir')}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    ไปหน้าบทความ →
                  </button>
                </div>

                {mergedArticles.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center text-xs text-[var(--text-muted)]">
                    ยังไม่มีบทความเพิ่มเติม — กดเข้า Studio เพื่อสร้างบทความใหม่ได้เลย
                  </div>
                ) : (
                  <div className="space-y-2">
                    {mergedArticles.slice(0, 5).map((art) => {
                      const isDraft = art.source === 'draft' || art.source === 'edited-draft';
                      return (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => setActiveTab('tafsir')}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2.5 text-left transition-colors hover:border-[var(--accent)]"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                              {art.title}
                            </div>
                            {art.category && (
                              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                {art.category}
                              </div>
                            )}
                          </div>
                          <span
                            className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              isDraft
                                ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            }`}
                          >
                            {isDraft ? 'ฉบับร่าง' : 'เผยแพร่'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end border-t border-[var(--border-color)] pt-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('tafsir')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-bold text-[var(--accent-text)] hover:border-[var(--accent)]"
                >
                  เปิดหมวดบทความ / Studio
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
