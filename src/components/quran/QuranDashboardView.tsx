import {
  Bookmark,
  BookOpen,
  BookText,
  Brain,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  Moon,
  Pause,
  Pencil,
  PieChart,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { useAudio } from '../../context/AudioContext';
import { useHeaderSlot } from '../../context/HeaderSlotContext';
import { getSurah, getYouTubeRecitations } from '../../lib/dataLoader';
import {
  buildDonutSegments,
  computeQuranReadVsHifzSummary,
  pickDailyAyahRef,
  sortQuranBookmarks,
  type QuranBookmarkSortMode,
} from '../../lib/quranDashboard';
import { getLocalDateKey } from '../../lib/storage';
import {
  buildClipAyahNumbers,
  buildReciterFilterList,
  filterYouTubeClips,
  mergeYouTubeClips,
  normalizeReciterName,
  type YouTubeRecitationClip,
  type YouTubeRecitationClipView,
} from '../../lib/ytRecitations';
import type { AyahData, SurahMeta, SurahPayload } from '../../types/models';
import { YouTubeClipsModal } from '../mushaf/YouTubeClipsModal';
import { QuranDashboardSearch } from './QuranDashboardSearch';

function formatBookmarkSubtitle(surahMeta: SurahMeta | undefined, ayah?: number, ayahEnd?: number): string {
  const name = surahMeta ? `${surahMeta.number}. ${surahMeta.nameTh}` : 'อัลกุรอาน';
  if (!ayah) return name;
  if (ayahEnd && ayahEnd > ayah) return `${name} • อายะฮ์ ${ayah}–${ayahEnd}`;
  return `${name} • อายะฮ์ ${ayah}`;
}

export function QuranDashboardView() {
  const {
    setActiveTab,
    setQuranViewMode,
    surahsIndex,
    mushafPages,
    mushafPage,
    readingLog,
    hifzProgress,
    bookmarks,
    removeBookmark,
    customYtClips,
    addCustomYtClip,
    removeCustomYtClip,
    settings,
    jumpToMushaf,
    jumpToReader,
    jumpToTafsir,
  } = useApp();

  const {
    reciters,
    playAyah,
    togglePlayPause,
    isPlaying,
    isLoadingAudio,
    currentSurah,
    currentAyah,
  } = useAudio();
  const { headerSlotEl } = useHeaderSlot();

  // 1. Daily Ayah state
  const todayKey = getLocalDateKey();
  const [shuffleSalt, setShuffleSalt] = useState(0);
  const dailyRef = useMemo(
    () => pickDailyAyahRef(surahsIndex, todayKey, shuffleSalt),
    [surahsIndex, todayKey, shuffleSalt]
  );

  const [dailySurahPayload, setDailySurahPayload] = useState<SurahPayload | null>(null);
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [showFullTafsir, setShowFullTafsir] = useState(false);

  useEffect(() => {
    if (!dailyRef) return;
    let active = true;
    setLoadingDaily(true);
    setShowFullTafsir(false);
    getSurah(dailyRef.surah)
      .then((payload) => {
        if (active) {
          setDailySurahPayload(payload);
          setLoadingDaily(false);
        }
      })
      .catch(() => {
        if (active) setLoadingDaily(false);
      });
    return () => {
      active = false;
    };
  }, [dailyRef]);

  const dailySurahMeta = useMemo(
    () => (dailyRef ? surahsIndex.find((s) => s.number === dailyRef.surah) : undefined),
    [surahsIndex, dailyRef]
  );

  const dailyAyahData: AyahData | undefined = useMemo(() => {
    if (!dailyRef || !dailySurahPayload || dailySurahPayload.number !== dailyRef.surah) {
      return undefined;
    }
    return dailySurahPayload.ayahs.find((a) => a.number === dailyRef.ayah);
  }, [dailyRef, dailySurahPayload]);

  const isDailyPlayingThisAyah = Boolean(
    dailyRef && currentSurah === dailyRef.surah && currentAyah === dailyRef.ayah && isPlaying
  );
  const isDailyPausedOnThisAyah = Boolean(
    dailyRef && currentSurah === dailyRef.surah && currentAyah === dailyRef.ayah && !isPlaying
  );

  const handleToggleDailyAudio = () => {
    if (!dailyRef) return;
    if (currentSurah === dailyRef.surah && currentAyah === dailyRef.ayah) {
      togglePlayPause();
    } else {
      playAyah(dailyRef.surah, dailyRef.ayah);
    }
  };

  const activeTranslationKey = settings.activeTranslations[0] ?? 'th_kfgqpc';
  const dailyTranslationText = dailyAyahData
    ? dailyAyahData.translations[activeTranslationKey] || dailyAyahData.translations.th_kfgqpc
    : '';
  const dailyTafsirText = dailyAyahData?.tafsir?.trim() ?? '';

  // 2. Last Read Mushaf Page info
  const currentMushafPageNum = Math.max(1, Math.min(604, mushafPage.page || 1));
  const currentMushafPageInfo = mushafPages[currentMushafPageNum - 1];
  const lastReadSurahNames = useMemo(() => {
    if (!currentMushafPageInfo || currentMushafPageInfo.surahs.length === 0) {
      const first = surahsIndex.find((s) => s.number === 1);
      return first ? first.nameTh : 'อัล-ฟาติฮะฮ์';
    }
    return currentMushafPageInfo.surahs
      .map((num) => surahsIndex.find((s) => s.number === num)?.nameTh ?? `ซูเราะฮ์ที่ ${num}`)
      .join(' • ');
  }, [currentMushafPageInfo, surahsIndex]);
  const mushafProgressPct = Math.round((currentMushafPageNum / 604) * 1000) / 10;

  // 3. Quran Read vs Hifz Donut Chart
  const readVsHifzSummary = useMemo(
    () =>
      computeQuranReadVsHifzSummary({
        readingLog,
        hifzProgress,
        surahsIndex,
      }),
    [readingLog, hifzProgress, surahsIndex]
  );
  const donutSegments = useMemo(
    () => buildDonutSegments(readVsHifzSummary),
    [readVsHifzSummary]
  );
  const donutTotal = donutSegments.reduce((sum, seg) => sum + seg.value, 0);

  // 4. Quran Bookmarks
  const [showAllBookmarks, setShowAllBookmarks] = useState(false);
  const [bookmarkSortMode, setBookmarkSortMode] = useState<QuranBookmarkSortMode>('surah');
  const quranBookmarks = useMemo(
    () => sortQuranBookmarks(bookmarks, bookmarkSortMode),
    [bookmarks, bookmarkSortMode]
  );
  const visibleBookmarks = showAllBookmarks ? quranBookmarks : quranBookmarks.slice(0, 6);

  const surahsByNum = useMemo(() => {
    const map = new Map<number, SurahMeta>();
    for (const s of surahsIndex) map.set(s.number, s);
    return map;
  }, [surahsIndex]);

  // 5. Saved YouTube Clips (search + Sheikh dropdown ordered by most clips first)
  const [seedYtClips, setSeedYtClips] = useState<YouTubeRecitationClip[]>([]);
  const [selectedYtReciter, setSelectedYtReciter] = useState<string>('ALL');
  const [ytSearchQuery, setYtSearchQuery] = useState('');
  const [ytModalOpen, setYtModalOpen] = useState(false);
  const [editingYtClip, setEditingYtClip] = useState<YouTubeRecitationClipView | null>(null);

  useEffect(() => {
    let active = true;
    getYouTubeRecitations()
      .then((list) => {
        if (active) setSeedYtClips(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const allYtClips = useMemo(
    () => mergeYouTubeClips(seedYtClips, customYtClips),
    [seedYtClips, customYtClips]
  );
  const ytReciterFilters = useMemo(
    () => buildReciterFilterList(allYtClips, reciters),
    [allYtClips, reciters]
  );
  const activeYtReciterFilter = useMemo(() => {
    if (selectedYtReciter === 'ALL') return 'ALL';
    return ytReciterFilters.some((r) => r.reciterName === selectedYtReciter)
      ? selectedYtReciter
      : 'ALL';
  }, [selectedYtReciter, ytReciterFilters]);
  const displayedYtClips: YouTubeRecitationClipView[] = useMemo(
    () =>
      filterYouTubeClips(allYtClips, {
        reciter: activeYtReciterFilter,
        query: ytSearchQuery,
        surahsByNum,
      }),
    [allYtClips, activeYtReciterFilter, ytSearchQuery, surahsByNum]
  );

  const donutRadius = 52;
  const donutCircumference = 2 * Math.PI * donutRadius;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {headerSlotEl &&
        createPortal(
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <BookOpen className="h-4 w-4" />
              </div>
              <span className="truncate text-sm sm:text-base font-bold text-[var(--text-primary)]">
                Quran
              </span>
            </div>

            <div
              className="inline-flex shrink-0 items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5"
              role="group"
              aria-label="สลับโหมดอัลกุรอาน"
            >
              <button
                type="button"
                onClick={() => setQuranViewMode('dashboard')}
                aria-pressed={true}
                title="Quran"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-semibold text-white shadow-xs"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">แดชบอร์ด</span>
              </button>
              <button
                type="button"
                onClick={() => setQuranViewMode('ramadan')}
                aria-pressed={false}
                title="แผนคอตัมรอมฎอน 1448"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <Moon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">รอมฎอน</span>
              </button>
              <button
                type="button"
                onClick={() => setQuranViewMode('reader')}
                aria-pressed={false}
                title="อัลกุรอานพร้อมคำแปล"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">คำแปล</span>
              </button>
              <button
                type="button"
                onClick={() => setQuranViewMode('mushaf')}
                aria-pressed={false}
                title="มุศฮัฟ (หน้าเล่มจริง)"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <BookText className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">มุศฮัฟ</span>
              </button>
            </div>
          </div>,
          headerSlotEl
        )}

      {/* Quran Dashboard Search */}
      <QuranDashboardSearch
        surahsIndex={surahsIndex}
        onJumpToReader={(surah, ayah) => jumpToReader(surah, ayah)}
        onJumpToMushaf={(target) => jumpToMushaf(target)}
        onJumpToTafsir={(target) => jumpToTafsir(target)}
      />

      {/* 1. Daily Ayah Card */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--gold-soft)] text-[var(--gold)]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-tight">
                อายะฮ์ประจำวัน
              </h2>
              {dailyRef && (
                <div className="text-[11px] text-[var(--text-muted)]">
                  ซูเราะฮ์ {dailySurahMeta?.nameTh ?? `ที่ ${dailyRef.surah}`} ({dailyRef.surah}:
                  {dailyRef.ayah})
                  {dailyAyahData?.juz ? ` • ญุซอ์ ${dailyAyahData.juz}` : ''}
                  {dailyAyahData?.page ? ` • หน้า ${dailyAyahData.page}` : ''}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShuffleSalt((s) => s + 1)}
              disabled={!dailyRef || loadingDaily}
              title="สุ่มอายะฮ์ใหม่"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingDaily ? 'animate-spin' : ''}`} />
              <span>สุ่มใหม่</span>
            </button>

            <button
              type="button"
              onClick={handleToggleDailyAudio}
              disabled={!dailyRef}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                isDailyPlayingThisAyah
                  ? 'bg-[var(--gold)] text-white shadow-xs'
                  : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
              }`}
            >
              {isDailyPlayingThisAyah ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>หยุดชั่วคราว</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>
                    {isLoadingAudio && isDailyPausedOnThisAyah
                      ? 'กำลังโหลด...'
                      : isDailyPausedOnThisAyah
                        ? 'เล่นต่อ'
                        : 'ฟังอายะฮ์นี้'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                dailyRef && jumpToMushaf({ surah: dailyRef.surah, ayah: dailyRef.ayah })
              }
              disabled={!dailyRef}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90 disabled:opacity-50"
            >
              <BookText className="h-3.5 w-3.5" />
              <span>ไปหน้ามุศฮัฟ</span>
            </button>
          </div>
        </div>

        {loadingDaily || !dailyAyahData ? (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-6 text-center text-xs text-[var(--text-muted)]">
            กำลังโหลดอายะฮ์ประจำวัน...
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-5 sm:px-6">
              <p
                dir="rtl"
                lang="ar"
                className="quran-text text-right text-2xl sm:text-3xl leading-[2.2] text-[var(--text-primary)]"
              >
                {dailyAyahData.arabic}{' '}
                <span className="inline-block text-lg sm:text-xl text-[var(--gold)]">
                  ﴿{dailyAyahData.number}﴾
                </span>
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl border border-[var(--border-color)]/80 bg-[var(--bg-elevated)]/60 p-3.5">
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[var(--accent-text)]">
                  คำแปลภาษาไทย
                </div>
                <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                  {dailyTranslationText}
                </p>
              </div>

              {dailyTafsirText && (
                <div className="rounded-xl border border-[var(--border-color)]/80 bg-[var(--bg-elevated)]/40 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--gold)]">
                      ตัฟซีร (คำอธิบายย่อ)
                    </span>
                    {dailyTafsirText.length > 260 && (
                      <button
                        type="button"
                        onClick={() => setShowFullTafsir((v) => !v)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        <span>{showFullTafsir ? 'ย่อลง' : 'อ่านเพิ่มเติม'}</span>
                        {showFullTafsir ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                  <p
                    className={`text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line ${
                      !showFullTafsir && dailyTafsirText.length > 260 ? 'line-clamp-4' : ''
                    }`}
                  >
                    {dailyTafsirText}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Row 2: Last Read Mushaf + Read vs Hifz Donut Chart */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* 2. Last Read (Mushaf) */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <BookText className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-tight">
                    อ่านล่าสุด (มุศฮัฟ)
                  </h2>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    กลับมาอ่านต่อจากหน้าที่ค้างไว้ได้ทันที
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                    หน้ามุศฮัฟล่าสุด
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--text-primary)]">
                    หน้า {currentMushafPageNum}{' '}
                    <span className="text-sm font-semibold text-[var(--text-muted)]">/ 604</span>
                  </div>
                </div>
                {currentMushafPageInfo && (
                  <span className="rounded-xl bg-[var(--gold-soft)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)] tabular-nums">
                    ญุซอ์ที่ {currentMushafPageInfo.juz}
                  </span>
                )}
              </div>

              <div className="text-xs font-medium text-[var(--text-secondary)]">
                ซูเราะฮ์ในหน้านี้:{' '}
                <strong className="text-[var(--text-primary)]">{lastReadSurahNames}</strong>
              </div>

              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                    style={{ width: `${Math.max(2, mushafProgressPct)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
                  <span>ความคืบหน้าในเล่ม</span>
                  <span>{mushafProgressPct}%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToMushaf({ page: currentMushafPageNum })}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white shadow-xs hover:bg-[var(--accent-hover)]"
            >
              <Play className="h-4 w-4" />
              <span>อ่านต่อ (หน้า {currentMushafPageNum})</span>
            </button>
            <button
              type="button"
              onClick={() => setQuranViewMode('reader')}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              <BookOpen className="h-4 w-4" />
              <span>อ่านคำแปล</span>
            </button>
          </div>
        </section>

        {/* 5. Read vs Hifz Donut Chart */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--gold-soft)] text-[var(--gold)]">
                <PieChart className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-tight">
                  สัดส่วนการอ่านเทียบกับท่องจำ (Hifz)
                </h2>
                <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  จากทั้งหมด {readVsHifzSummary.totalAyahs.toLocaleString()} อายะฮ์ • คอตัม{' '}
                  {readVsHifzSummary.khatmCount} รอบ
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('hifz')}
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
            >
              <Brain className="h-3.5 w-3.5" />
              <span>หน้า Hifz</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
            {/* SVG Donut Chart */}
            <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
              <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140" role="img" aria-label="กราฟวงกลมเปรียบเทียบการอ่านและการท่องจำ">
                <circle
                  cx="70"
                  cy="70"
                  r={donutRadius}
                  fill="none"
                  stroke="var(--bg-subtle)"
                  strokeWidth="20"
                />
                {donutTotal > 0 &&
                  (() => {
                    let accumulated = 0;
                    return donutSegments.map((seg) => {
                      if (seg.value <= 0) return null;
                      const arcLen = (seg.value / donutTotal) * donutCircumference;
                      const dashOffset = -accumulated;
                      accumulated += arcLen;
                      return (
                        <circle
                          key={seg.id}
                          cx="70"
                          cy="70"
                          r={donutRadius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="20"
                          strokeDasharray={`${arcLen} ${donutCircumference}`}
                          strokeDashoffset={dashOffset}
                        />
                      );
                    });
                  })()}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight pointer-events-none">
                <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                  รวมบันทึก
                </span>
                <span className="text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                  {donutTotal.toLocaleString()}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">อายะฮ์</span>
              </div>
            </div>

            {/* Legend & Coverage */}
            <div className="min-w-0 flex-1 w-full space-y-2">
              {donutSegments.map((seg) => (
                <div
                  key={seg.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)]/80 bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {seg.label}
                    </span>
                  </div>
                  <div className="shrink-0 tabular-nums text-right">
                    <strong className="text-[var(--text-primary)]">
                      {seg.value.toLocaleString()}
                    </strong>{' '}
                    <span className="text-[11px] text-[var(--text-muted)]">
                      ({seg.percent}%)
                    </span>
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>
                  อ่านครบเล่ม: <strong className="text-[var(--text-primary)]">{readVsHifzSummary.readPercentOfQuran}%</strong>
                </span>
                <span>
                  จำแม่นครบเล่ม: <strong className="text-[var(--text-primary)]">{readVsHifzSummary.memorizedPercentOfQuran}%</strong>
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Row 3: YouTube Clips (first on iPad/mobile) + Quran Bookmarks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 3. YouTube Clips */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--danger-soft)] text-[var(--danger)]">
                <Youtube className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-tight">
                  คลิป YouTube
                </h2>
                <div className="text-[11px] text-[var(--text-muted)]">
                  ทั้งหมด {allYtClips.length} คลิป • {ytReciterFilters.length} เชค
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingYtClip(null);
                setYtModalOpen(true);
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>เพิ่มคลิป</span>
            </button>
          </div>

          {allYtClips.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="relative sm:col-span-7">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={ytSearchQuery}
                  onChange={(e) => setYtSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อเชค, ซูเราะฮ์, อายะฮ์ หรือแท็ก..."
                  aria-label="ค้นหาคลิป YouTube"
                  className="min-h-[36px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] pl-8 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
                {ytSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setYtSearchQuery('')}
                    aria-label="ล้างคำค้นหา"
                    title="ล้างคำค้นหา"
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="sm:col-span-5">
                <select
                  value={activeYtReciterFilter}
                  onChange={(e) => setSelectedYtReciter(e.target.value)}
                  aria-label="กรองตามชื่อเชค"
                  className="min-h-[36px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="ALL">ทุกเชค ({allYtClips.length})</option>
                  {ytReciterFilters.map((r) => (
                    <option key={r.reciterName} value={r.reciterName}>
                      {r.reciterName} ({r.count})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {displayedYtClips.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-6 text-center space-y-2">
              <Youtube className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                {allYtClips.length === 0
                  ? 'ยังไม่มีรายการคลิป YouTube'
                  : 'ไม่พบคลิปที่ตรงกับเงื่อนไขการค้นหา'}
              </div>
              {allYtClips.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  กดปุ่ม “เพิ่มคลิป” เพื่อบันทึกคลิปอ่านอัลกุรอานที่ชอบและซิงก์ข้ามอุปกรณ์
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setYtSearchQuery('');
                    setSelectedYtReciter('ALL');
                  }}
                  className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  ล้างตัวกรอง
                </button>
              )}
            </div>
          ) : (
            <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
              {displayedYtClips.map((clip) => {
                const sMeta = surahsByNum.get(clip.surah);
                const rangeLabel =
                  clip.ayah_start === clip.ayah_end
                    ? `อายะฮ์ ${clip.ayah_start}`
                    : `อายะฮ์ ${clip.ayah_start}–${clip.ayah_end}`;
                return (
                  <div
                    key={clip.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div>
                        <span className="inline-block max-w-full truncate whitespace-nowrap rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                          {clip.surah}. {sMeta?.nameTh ?? `ซูเราะฮ์ที่ ${clip.surah}`} • {rangeLabel}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                        {clip.reciter_name}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingYtClip(clip);
                          setYtModalOpen(true);
                        }}
                        aria-label="แก้ไขคลิปนี้"
                        title="แก้ไขคลิปนี้"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {clip.isCustom && (
                        <button
                          type="button"
                          onClick={() => removeCustomYtClip(clip.id)}
                          aria-label="ลบคลิปนี้"
                          title="ลบคลิปนี้"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)] hover:opacity-90"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          jumpToReader(
                            clip.surah,
                            clip.ayah_start,
                            buildClipAyahNumbers(clip.ayah_start, clip.ayah_end)
                          )
                        }
                        title="เปิดหน้าคำแปลและตัฟซีร"
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">คำแปล</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          jumpToMushaf({
                            surah: clip.surah,
                            ayah: clip.ayah_start,
                            ytClipId: clip.id,
                          })
                        }
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>เล่นในมุศฮัฟ</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Quran Bookmarks */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <Bookmark className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-tight">
                  บุ๊คมาร์คกุรอาน
                </h2>
                <div className="text-[11px] text-[var(--text-muted)]">
                  บันทึกไว้ทั้งหมด {quranBookmarks.length} รายการ
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div
                className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5 text-[11px]"
                role="group"
                aria-label="เรียงลำดับบุ๊คมาร์คกุรอาน"
              >
                <button
                  type="button"
                  onClick={() => setBookmarkSortMode('surah')}
                  aria-pressed={bookmarkSortMode === 'surah'}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                    bookmarkSortMode === 'surah'
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  ลำดับซูเราะฮ์
                </button>
                <button
                  type="button"
                  onClick={() => setBookmarkSortMode('recent')}
                  aria-pressed={bookmarkSortMode === 'recent'}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                    bookmarkSortMode === 'recent'
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  ล่าสุด
                </button>
              </div>

              {quranBookmarks.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllBookmarks((v) => !v)}
                  className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  {showAllBookmarks ? 'แสดงน้อยลง' : `ดูทั้งหมด (${quranBookmarks.length})`}
                </button>
              )}
            </div>
          </div>

          {quranBookmarks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-6 text-center space-y-2">
              <Bookmark className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                ยังไม่มีบุ๊คมาร์คอัลกุรอาน
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                แตะที่อายะฮ์ในหน้าคำแปลหรือมุศฮัฟเพื่อเพิ่มบุ๊คมาร์คไว้กลับมาทบทวน
              </p>
            </div>
          ) : (
            <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
              {visibleBookmarks.map((bm) => {
                const sMeta = bm.surah ? surahsByNum.get(bm.surah) : undefined;
                const refText = formatBookmarkSubtitle(sMeta, bm.ayah, bm.ayahEnd);
                return (
                  <div
                    key={bm.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                          {bm.title || refText}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">{refText}</div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {bm.surah && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                jumpToMushaf({ surah: bm.surah, ayah: bm.ayah ?? 1 })
                              }
                              className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                            >
                              มุศฮัฟ
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                jumpToReader(bm.surah!, bm.ayah ?? 1, bm.ayahs)
                              }
                              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              คำแปล
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => removeBookmark(bm.id)}
                          aria-label="ลบบุ๊คมาร์ค"
                          title="ลบบุ๊คมาร์ค"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)] hover:opacity-90"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {bm.note && (
                      <p className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] line-clamp-2">
                        {bm.note}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <YouTubeClipsModal
        open={ytModalOpen}
        onClose={() => {
          setYtModalOpen(false);
          setEditingYtClip(null);
        }}
        currentSurah={dailyRef?.surah ?? 1}
        surahsIndex={surahsIndex}
        clips={allYtClips}
        activeClipId={null}
        initialShowAddForm={!editingYtClip}
        initialEditingClip={editingYtClip}
        onSelectClip={(clip) =>
          jumpToMushaf({
            surah: clip.surah,
            ayah: clip.ayah_start,
            ytClipId: clip.id,
          })
        }
        onAddClip={(newClip) => {
          addCustomYtClip(newClip);
          setEditingYtClip(null);
          setSelectedYtReciter(normalizeReciterName(newClip.reciter_name));
          setYtSearchQuery('');
        }}
        onDeleteClip={(id) => removeCustomYtClip(id)}
      />
    </div>
  );
}
