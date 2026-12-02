import {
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
  Moon,
  NotebookPen,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  computeAthkarDashboardStats,
  loadAthkarStats,
} from '../../lib/athkarStats';
import { computeAwammStats, formatDurationTh } from '../../lib/awammStats';
import { getBookmarkAyahs } from '../../lib/bookmarks';
import { buildUnified14DaySeries } from '../../lib/dashboardCalendar';
import {
  getAthkarDataset,
  getAudioCatalog,
  getHadeethEncIndex,
  getNawawi40,
} from '../../lib/dataLoader';
import { computeContentStats, computePersonalStats } from '../../lib/stats';
import type { AthkarDataset } from '../../types/models';
import {
  ActivityCalendarCard,
  AwammVisualCard,
  JuzVisualChart,
  MultiPillarTrendChart,
  ProgressRing,
  StackedRatioBar,
} from './DashboardCharts';

type DashboardSegment = 'overview' | 'quran' | 'athkar';

type SurahGridFilter =
  | 'all'
  | 'juz30'
  | 'read_done'
  | 'mem_done'
  | 'in_progress'
  | 'not_started';

export function DashboardView() {
  const {
    surahsIndex,
    mushafPages,
    juzIndex,
    readingLog,
    hifzProgress,
    awammEntries,
    bookmarks,
    lastRead,
    mushafPage,
    jumpToReader,
    jumpToMushaf,
    jumpToHadith,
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
  const [athkarStatsState] = useState(loadAthkarStats);
  const [surahFilter, setSurahFilter] = useState<SurahGridFilter>('all');
  const [confirmKhatm, setConfirmKhatm] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      getNawawi40().catch(() => []),
      getHadeethEncIndex().catch(() => []),
      getAudioCatalog().catch(() => null),
      getAthkarDataset().catch(() => null),
    ]).then(([nawawi, encIdx, audio, athkar]) => {
      if (!active) return;
      setAthkarDataset(athkar);
      setCatalogCounts({
        nawawiCount: nawawi.length || 42,
        hadeethEncCount: encIdx.length || 846,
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

  const awammRingPct = Math.min(
    100,
    Math.round(
      (awammStats.thisMonthCount / Math.max(1, Math.max(awammStats.lastMonthCount, 4))) * 100
    )
  );

  const todayWeeklyHabit = athkarStats.weeklyHabit.find((d) => d.isToday);

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 sm:px-6 py-5">
      {/* Top Segmented Control + Compact Sync Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex w-full sm:w-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
          role="tablist"
          aria-label="มุมมองสถิติ"
        >
          {(
            [
              { id: 'overview', label: 'ภาพรวม' },
              { id: 'quran', label: 'อัลกุรอาน' },
              { id: 'athkar', label: 'อัซการ' },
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
                className={`flex-1 sm:flex-initial min-h-[40px] rounded-xl px-4 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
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
              onClick={() => setActiveTab('hadith')}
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
            onJumpTab={setActiveTab}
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

            {/* Bookmarks Visual Card */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-[var(--gold)]" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    บุ๊กมาร์ก
                  </h3>
                  <div className="flex items-center gap-1 text-[10px]">
                    <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--accent-text)] tabular-nums">
                      กุรอาน {personal.bookmarks.quran}
                    </span>
                    <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                      ฮะดีษ {personal.bookmarks.hadith}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  ทั้งหมด →
                </button>
              </div>

              {bookmarks.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-xl bg-[var(--bg-subtle)]/50 p-4 text-xs text-[var(--text-muted)]">
                  ยังไม่มีบุ๊กมาร์กที่บันทึกไว้
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {bookmarks.slice(0, 4).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        if (b.type === 'quran' && b.surah) {
                          jumpToReader(b.surah, b.ayah ?? 1, getBookmarkAyahs(b));
                        } else if (b.type === 'hadith' && b.collection && b.hadithId) {
                          jumpToHadith(b.collection, b.hadithId);
                        }
                      }}
                      className="flex items-center gap-2 truncate rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          b.type === 'quran' ? 'bg-[var(--accent)]' : 'bg-[var(--gold)]'
                        }`}
                      />
                      <span className="truncate">{b.title}</span>
                    </button>
                  ))}
                </div>
              )}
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
    </div>
  );
}
