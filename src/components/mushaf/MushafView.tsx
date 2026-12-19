import {
  BookOpen,
  BookOpenText,
  Bookmark,
  Brain,
  Check,
  CheckCircle2,
  Eye,
  Film,
  Focus,
  Headphones,
  Languages,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Moon,
  MoveHorizontal,
  Palette,
  Pencil,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
  SwatchBook,
  X,
} from 'lucide-react';
import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useAudio } from '../../context/AudioContext';
import { useHeaderSlot } from '../../context/HeaderSlotContext';
import {
  buildQuranBookmarkItem,
  formatAyahSelectionLabel,
  normalizeAyahNumbers,
} from '../../lib/bookmarks';
import {
  getMushafQcfPages,
  getSurah,
  getTafsirIbnKathirTh,
  getYouTubeRecitations,
} from '../../lib/dataLoader';
import {
  buildSurahMushafSections,
  resolveSurahFromMushafTarget,
  type SurahMushafSection,
} from '../../lib/mushafSurah';
import {
  ensureQcfPageFont,
  ensureQcfV4PageFont,
  getQcfFontFamily,
  getQcfV4FontFamily,
  getQcfV4FontPalette,
  hasQcfV4PageFontFailed,
  isQcfPageFontLoaded,
  isQcfV4PageFontLoaded,
} from '../../lib/qcfFontLoader';
import {
  applyMushafPageToRamadan,
  buildRamadanSchedule,
  computeRamadanMetrics,
  detectMushafSyncIntent,
  getEffectiveRamadanDateKey,
  type MushafSyncIntent,
} from '../../lib/ramadanKhatm';
import { getLocalDateKey } from '../../lib/storage';
import { loadTajweedMode, saveTajweedMode } from '../../lib/tajweed';
import { useAyahViewportTracker } from '../../lib/readingTracker';
import { parseSurahAyahQuery } from '../../lib/surahSearch';
import {
  buildClipAyahNumbers,
  computeAyahWordWeights,
  formatClipTranslationReference,
  getClipsForSurah,
  getClipAyahWordBounds,
  groupClipAyahsIntoTranslationChunks,
  hasClipPartialAyah,
  mergeYouTubeClips,
  parseAndValidateAyahRange,
  splitTextByHighlight,
  upsertTimelineCue,
  type YouTubeRecitationClip,
  type YouTubeRecitationClipView,
  type YouTubeRecitationCue,
} from '../../lib/ytRecitations';
import {
  TAFSIR_NOT_AVAILABLE_TH,
  formatMissingRangesLabel,
  getIbnKathirArticlesForSurah,
  getIbnKathirEntriesForSurah,
  getIbnKathirSurahCoverage,
} from '../../lib/tafsirIbnKathir';
import type {
  AyahData,
  HifzStatus,
  QcfPageData,
  QuranNote,
  SurahMeta,
  SurahPayload,
  TafsirIbnKathirDataset,
  ThemeMode,
} from '../../types/models';
import { QuranHeaderBar } from '../quran/QuranHeaderBar';
import { QuranNoteModal } from '../quran/QuranNoteModal';
import { ModalDialog } from '../shared/ModalDialog';
import { ReciterSelector } from '../shared/ReciterSelector';
import { SurahAyahJumpCard } from '../shared/SurahAyahJumpCard';
import { TafsirBlocksView } from '../tafsir/TafsirBlocksView';
import { TajweedLegend } from './TajweedLegend';
import { YouTubeClipsModal } from './YouTubeClipsModal';
import {
  type MushafYouTubeFocusMode,
  YouTubeMushafPlayerBar,
} from './YouTubeMushafPlayerBar';

const THEME_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'parchment', label: 'กระดาษ', icon: SwatchBook },
  { id: 'light', label: 'สว่าง', icon: Sun },
  { id: 'night', label: 'กลางคืน', icon: Moon },
];

function toArabicDigits(n: number): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(n)
    .split('')
    .map((d) => digits[Number(d)] ?? d)
    .join('');
}

interface SelectedAyahContext {
  surah: number;
  surahNameTh: string;
  surahNameEn: string;
  surahNameAr: string;
  ayah: AyahData;
}

const HIFZ_PILLS: Array<{ id: HifzStatus; label: string }> = [
  { id: 'learning', label: 'กำลังท่อง' },
  { id: 'memorized', label: 'จำแม่นแล้ว' },
  { id: 'review', label: 'ต้องทบทวน' },
  { id: 'none', label: 'ล้าง' },
];

export function MushafView() {
  const {
    settings,
    updateSettings,
    setQuranViewMode,
    isFullscreen,
    toggleFullscreen,
    isFullWidth,
    toggleFullWidth,
    surahsIndex,
    mushafPages,
    juzIndex,
    lastRead,
    updateLastRead,
    mushafPage,
    updateMushafPage,
    mushafTarget,
    getHifzStatus,
    setHifzStatus,
    isBookmarked,
    isQuranAyahBookmarked,
    bookmarks,
    saveBookmark,
    removeBookmark,
    getQuranNotesForAyah,
    saveQuranNote,
    removeQuranNote,
    customYtClips,
    addCustomYtClip,
    removeCustomYtClip,
    syncConfig,
    isAyahRead,
    markAyahsRead,
    markSurahRead,
    jumpToReader,
    jumpToHifz,
    jumpToTafsir,
    ramadanKhatm,
    ramadanSimulatedDay,
    updateRamadanKhatm,
  } = useApp();

  const {
    playAyah,
    playSurah,
    stopPlayback,
    currentSurah,
    currentAyah,
    currentTrack,
    isPlaying,
    sheikhManifest,
    activeReciterId,
  } = useAudio();

  const initialResolved = useMemo(
    () =>
      resolveSurahFromMushafTarget(
        mushafTarget,
        mushafPages,
        lastRead.surah || 1
      ),
    // Run only for initial state hydration
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [selectedSurah, setSelectedSurah] = useState<number>(initialResolved.surah);
  const [surahData, setSurahData] = useState<SurahPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [qcfPages, setQcfPages] = useState<QcfPageData[] | null>(null);
  const [qcfFontTick, setQcfFontTick] = useState(0);
  const [qcfV4FontTick, setQcfV4FontTick] = useState(0);
  const [renderMode, setRenderMode] = useState<'qcf-v2' | 'uthmani'>(() =>
    settings.mushafRenderMode === 'uthmani' ? 'uthmani' : 'qcf-v2'
  );
  const [tajweedMode, setTajweedMode] = useState<boolean>(loadTajweedMode);

  const toggleTajweedMode = useCallback(() => {
    setTajweedMode((prev) => {
      const next = !prev;
      saveTajweedMode(next);
      return next;
    });
  }, []);

  const [currentVisiblePage, setCurrentVisiblePage] = useState<number>(
    () => mushafTarget?.page ?? (mushafPage.page || 1)
  );
  const [pageInput, setPageInput] = useState<string>(() =>
    String(mushafTarget?.page ?? (mushafPage.page || 1))
  );
  const [scrollToAyah, setScrollToAyah] = useState<number | null>(
    initialResolved.targetAyah
  );
  const [highlightedKey, setHighlightedKey] = useState<string | null>(() =>
    mushafTarget?.surah && mushafTarget?.ayah
      ? `${mushafTarget.surah}:${mushafTarget.ayah}`
      : null
  );

  const [selectedAyah, setSelectedAyah] = useState<SelectedAyahContext | null>(null);
  const [bookmarkPanelOpen, setBookmarkPanelOpen] = useState(false);
  const [selectedAyahNums, setSelectedAyahNums] = useState<number[]>([]);
  const [bookmarkRangeEndInput, setBookmarkRangeEndInput] = useState('');
  const [bookmarkRangeError, setBookmarkRangeError] = useState<string | null>(null);
  const [multiBookmarkNote, setMultiBookmarkNote] = useState('');
  const [showBriefThai, setShowBriefThai] = useState(false);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingQuranNote, setEditingQuranNote] = useState<QuranNote | null>(null);
  const [showSurahTafsir, setShowSurahTafsir] = useState(false);
  const [ibnKathirDataset, setIbnKathirDataset] = useState<TafsirIbnKathirDataset | null>(null);
  const [loadingIbnKathir, setLoadingIbnKathir] = useState(false);

  const [surahPickerOpen, setSurahPickerOpen] = useState(false);
  const [surahSearch, setSurahSearch] = useState('');
  const [gearOpen, setGearOpen] = useState(false);
  const { chromeHidden } = useHeaderSlot();

  // YouTube Emotional Recitation Manager & Focused Player state
  const [seedYtClips, setSeedYtClips] = useState<YouTubeRecitationClip[]>([]);
  const [ytModalOpen, setYtModalOpen] = useState(false);
  const [activeYtClip, setActiveYtClip] = useState<YouTubeRecitationClipView | null>(null);
  const [ytFocusMode, setYtFocusMode] = useState<MushafYouTubeFocusMode>('focused');
  const [ytActiveAyah, setYtActiveAyah] = useState<number>(1);
  const [showYtClipTranslation, setShowYtClipTranslation] = useState(false);
  const [showFullPartialAyah, setShowFullPartialAyah] = useState(false);
  const [ytSyncMode, setYtSyncMode] = useState(false);
  const [ytSyncDraft, setYtSyncDraft] = useState<YouTubeRecitationCue[]>([]);
  const ytGetCurrentTimeRef = useRef<() => number>(() => 0);
  const [editingYtClip, setEditingYtClip] = useState<YouTubeRecitationClipView | null>(null);
  const [pendingYtClipId, setPendingYtClipId] = useState<string | null>(
    () => mushafTarget?.ytClipId ?? null
  );
  const [ytToast, setYtToast] = useState<string | null>(null);
  const ytToastTimerRef = useRef<number | null>(null);
  const [ramadanSyncModalIntent, setRamadanSyncModalIntent] = useState<MushafSyncIntent | null>(
    null
  );

  const ayahRefs = useRef<Map<number, HTMLElement>>(new Map());
  const sectionRefs = useRef<Map<number, HTMLElement>>(new Map());
  const tafsirSectionRef = useRef<HTMLElement | null>(null);
  const mushafCardRef = useRef<HTMLDivElement | null>(null);
  const [mushafContentWidth, setMushafContentWidth] = useState<number>(0);

  const surahsByNum = useMemo(() => {
    const map = new Map<number, SurahMeta>();
    for (const s of surahsIndex) map.set(s.number, s);
    return map;
  }, [surahsIndex]);

  // Load compact QCF 604-page line dataset once (used for BOTH mobile and PC)
  useEffect(() => {
    let active = true;
    getMushafQcfPages()
      .then((list) => {
        if (active) setQcfPages(list);
      })
      .catch(() => {
        // Gracefully falls back to UthmaniHafs if QCF dataset fails
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showSurahTafsir && settings.activeTafsir !== 'th_ibn_kathir') return;
    if (ibnKathirDataset !== null) return;
    let active = true;
    setLoadingIbnKathir(true);
    getTafsirIbnKathirTh()
      .then((ds) => {
        if (!active) return;
        setIbnKathirDataset(ds);
        setLoadingIbnKathir(false);
      })
      .catch(() => {
        if (active) setLoadingIbnKathir(false);
      });
    return () => {
      active = false;
    };
  }, [showSurahTafsir, settings.activeTafsir, ibnKathirDataset]);

  // Load selected Surah JSON (never loads trailing/leading ayahs from other Surahs)
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    ayahRefs.current.clear();
    sectionRefs.current.clear();

    getSurah(selectedSurah)
      .then((data) => {
        if (!active) return;
        setSurahData(data);
        setLoading(false);
        const startPg = data.metadata.startPage ?? 1;
        setCurrentVisiblePage(startPg);
        setPageInput(String(startPg));
        updateMushafPage(startPg);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'โหลดข้อมูลซูเราะฮ์ไม่สำเร็จ');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedSurah, updateMushafPage]);

  // Load seed YouTube recitations (works offline from SW/localStorage cache)
  useEffect(() => {
    let active = true;
    getYouTubeRecitations()
      .then((list) => {
        if (active) setSeedYtClips(list);
      })
      .catch(() => {
        // Gracefully keep custom clips only
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (ytToastTimerRef.current !== null) {
        window.clearTimeout(ytToastTimerRef.current);
      }
    };
  }, []);

  const showYtToast = useCallback((message: string) => {
    setYtToast(message);
    if (ytToastTimerRef.current !== null) {
      window.clearTimeout(ytToastTimerRef.current);
    }
    ytToastTimerRef.current = window.setTimeout(() => {
      setYtToast(null);
    }, 4500);
  }, []);

  const allYtClips = useMemo(
    () => mergeYouTubeClips(seedYtClips, customYtClips),
    [seedYtClips, customYtClips]
  );

  const surahYtClips = useMemo(
    () => getClipsForSurah(allYtClips, selectedSurah),
    [allYtClips, selectedSurah]
  );

  const isYtClipForCurrentSurah = Boolean(
    activeYtClip && activeYtClip.surah === selectedSurah
  );
  const activeClipIsPartial = Boolean(
    isYtClipForCurrentSurah && activeYtClip && hasClipPartialAyah(activeYtClip)
  );

  const { sections, pageNumbers } = useMemo(() => {
    if (!surahData) {
      return { sections: [], pageNumbers: [] as number[] };
    }
    return buildSurahMushafSections(surahData, qcfPages);
  }, [surahData, qcfPages]);

  const displayedSections = useMemo(() => {
    if (!isYtClipForCurrentSurah || !activeYtClip || ytFocusMode !== 'focused') {
      return sections;
    }
    return sections
      .map((sec) => ({
        ...sec,
        ayahs: sec.ayahs.filter(
          (a) => a.number >= activeYtClip.ayah_start && a.number <= activeYtClip.ayah_end
        ),
      }))
      .filter((sec) => sec.ayahs.length > 0);
  }, [sections, isYtClipForCurrentSurah, activeYtClip, ytFocusMode]);

  const ytClipAyahs = useMemo(() => {
    if (!isYtClipForCurrentSurah || !activeYtClip || !surahData) return [];
    return surahData.ayahs.filter(
      (a) => a.number >= activeYtClip.ayah_start && a.number <= activeYtClip.ayah_end
    );
  }, [isYtClipForCurrentSurah, activeYtClip, surahData]);

  const ytAyahWeights = useMemo(() => {
    if (!activeYtClip || ytClipAyahs.length === 0) return undefined;
    return computeAyahWordWeights(
      ytClipAyahs,
      activeYtClip.ayah_start,
      activeYtClip.ayah_end
    );
  }, [activeYtClip, ytClipAyahs]);

  const isInterleavedYtTranslation = Boolean(
    isYtClipForCurrentSurah &&
      activeYtClip &&
      ytFocusMode === 'focused' &&
      showYtClipTranslation
  );

  // Track inner content width of Mushaf card for accurate 2-line Arabic chunking
  useEffect(() => {
    const el = mushafCardRef.current;
    if (!el || typeof window === 'undefined') return;

    const measure = () => {
      const cs = window.getComputedStyle(el);
      const padX =
        (Number.parseFloat(cs.paddingLeft) || 0) +
        (Number.parseFloat(cs.paddingRight) || 0);
      const next = Math.max(0, Math.round(el.clientWidth - padX));
      if (next > 0) {
        setMushafContentWidth((prev) => (Math.abs(next - prev) >= 4 ? next : prev));
      }
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const next = Math.max(0, Math.round(entry.contentRect.width));
        if (next > 0) {
          setMushafContentWidth((prev) => (Math.abs(next - prev) >= 4 ? next : prev));
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, surahData?.number, isFullscreen, isFullWidth]);

  // Progressive QCF V2 font loading for all pages of the current Surah (both Mobile & PC)
  useEffect(() => {
    if (renderMode !== 'qcf-v2' || pageNumbers.length === 0) return;
    let active = true;
    const missing = pageNumbers.filter((p) => !isQcfPageFontLoaded(p));
    if (missing.length === 0) return;

    (async () => {
      const firstBatch = missing.slice(0, 2);
      await Promise.all(
        firstBatch.map((p) => ensureQcfPageFont(p).catch(() => undefined))
      );
      if (!active) return;
      setQcfFontTick((t) => t + 1);

      const rest = missing.slice(2);
      const BATCH_SIZE = 8;
      for (let i = 0; i < rest.length; i += BATCH_SIZE) {
        if (!active) return;
        const chunk = rest.slice(i, i + BATCH_SIZE);
        await Promise.all(chunk.map((p) => ensureQcfPageFont(p).catch(() => undefined)));
        if (!active) return;
        setQcfFontTick((t) => t + 1);
      }
    })();

    return () => {
      active = false;
    };
  }, [pageNumbers, renderMode]);

  // Progressive QCF V4 Tajweed (COLRv1/CPAL) font loading when Tajweed mode is enabled
  useEffect(() => {
    if (!tajweedMode || pageNumbers.length === 0) return;
    let active = true;
    const missing = pageNumbers.filter((p) => !isQcfV4PageFontLoaded(p));
    if (missing.length === 0) return;

    (async () => {
      const firstBatch = missing.slice(0, 2);
      await Promise.all(
        firstBatch.map((p) => ensureQcfV4PageFont(p).catch(() => null))
      );
      if (!active) return;
      setQcfV4FontTick((t) => t + 1);

      const rest = missing.slice(2);
      const BATCH_SIZE = 6;
      for (let i = 0; i < rest.length; i += BATCH_SIZE) {
        if (!active) return;
        const chunk = rest.slice(i, i + BATCH_SIZE);
        await Promise.all(chunk.map((p) => ensureQcfV4PageFont(p).catch(() => null)));
        if (!active) return;
        setQcfV4FontTick((t) => t + 1);
      }
    })();

    return () => {
      active = false;
    };
  }, [pageNumbers, tajweedMode]);

  // Prioritize QCF font loading & current visible page tracking on scroll
  useEffect(() => {
    if (loading || sections.length === 0 || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const pStr = entry.target.getAttribute('data-mushaf-page');
          const pNum = Number(pStr);
          if (!Number.isFinite(pNum) || pNum < 1) continue;

          setCurrentVisiblePage(pNum);
          setPageInput(String(pNum));
          updateMushafPage(pNum);

          if (renderMode === 'qcf-v2') {
            const toEnsure = [pNum, pNum + 1].filter((n) => n >= 1 && n <= 604);
            for (const n of toEnsure) {
              if (!isQcfPageFontLoaded(n)) {
                void ensureQcfPageFont(n)
                  .then(() => setQcfFontTick((t) => t + 1))
                  .catch(() => undefined);
              }
            }
          }

          if (tajweedMode) {
            const toEnsure = [pNum, pNum + 1].filter((n) => n >= 1 && n <= 604);
            for (const n of toEnsure) {
              if (!isQcfV4PageFontLoaded(n)) {
                void ensureQcfV4PageFont(n)
                  .then(() => setQcfV4FontTick((t) => t + 1))
                  .catch(() => undefined);
              }
            }
          }
        }
      },
      { rootMargin: '250px 0px 450px 0px', threshold: 0.05 }
    );

    sectionRefs.current.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [loading, sections, renderMode, tajweedMode, updateMushafPage]);

  const selectSurah = useCallback(
    (surahNum: number, targetAyah: number | null = null) => {
      const clamped = Math.max(1, Math.min(114, Math.floor(surahNum)));
      setSelectedSurah(clamped);
      setSelectedAyah(null);
      setSelectedAyahNums([]);
      setBookmarkPanelOpen(false);
      setBookmarkRangeEndInput('');
      setBookmarkRangeError(null);
      setMultiBookmarkNote('');
      setShowBriefThai(false);
      setNoteModalOpen(false);
      setEditingQuranNote(null);
      setShowSurahTafsir(false);
      setHighlightedKey(targetAyah && targetAyah > 1 ? `${clamped}:${targetAyah}` : null);
      setScrollToAyah(targetAyah && targetAyah > 1 ? targetAyah : null);
      updateLastRead(clamped, targetAyah && targetAyah > 1 ? targetAyah : 1);

      const meta = surahsByNum.get(clamped);
      if (meta?.startPage) {
        updateMushafPage(meta.startPage);
        setCurrentVisiblePage(meta.startPage);
        setPageInput(String(meta.startPage));
      }

      if (!targetAyah || targetAyah <= 1) {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [surahsByNum, updateLastRead, updateMushafPage]
  );

  // Handle cross-module jump into Mushaf
  useEffect(() => {
    if (!mushafTarget) return;
    if (mushafTarget.ytClipId) {
      setPendingYtClipId(mushafTarget.ytClipId);
    }
    const resolved = resolveSurahFromMushafTarget(
      mushafTarget,
      mushafPages,
      selectedSurah
    );
    selectSurah(resolved.surah, resolved.targetAyah);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mushafTarget]);

  // Scroll to specific ayah when requested
  useEffect(() => {
    if (loading || !surahData || scrollToAyah === null) return;
    const timer = window.setTimeout(() => {
      const el = ayahRefs.current.get(scrollToAyah);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setScrollToAyah(null);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [loading, surahData, scrollToAyah]);

  const handleViewportAyahsRead = useCallback(
    (keys: string[]) => {
      markAyahsRead(keys, { syncRamadan: activeYtClip === null });
    },
    [markAyahsRead, activeYtClip]
  );

  // Auto-track ayahs read as user reads vertically through the Surah
  useAyahViewportTracker(
    settings.autoTrackReading && !loading && Boolean(surahData),
    selectedSurah,
    ayahRefs,
    `mushaf:${selectedSurah}:${surahData?.ayahs.length ?? 0}`,
    handleViewportAyahsRead,
    3000
  );

  const commitPageInput = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(pageInput);
    if (Number.isFinite(num) && num >= 1 && num <= 604) {
      const resolved = resolveSurahFromMushafTarget(
        { page: Math.floor(num) },
        mushafPages,
        selectedSurah
      );
      selectSurah(resolved.surah, resolved.targetAyah);
    } else {
      setPageInput(String(currentVisiblePage));
    }
  };

  const currentSurahMeta = surahsByNum.get(selectedSurah) ?? surahData?.metadata;
  const prevSurahMeta = selectedSurah > 1 ? surahsByNum.get(selectedSurah - 1) : undefined;
  const nextSurahMeta = selectedSurah < 114 ? surahsByNum.get(selectedSurah + 1) : undefined;
  const currentJuzInView = useMemo(() => {
    const pInfo = mushafPages[currentVisiblePage - 1];
    return pInfo?.juz ?? surahData?.ayahs[0]?.juz ?? 1;
  }, [mushafPages, currentVisiblePage, surahData]);

  const surahAllRead = useMemo(() => {
    if (!surahData || surahData.ayahs.length === 0) return false;
    return surahData.ayahs.every((a) => isAyahRead(surahData.number, a.number));
  }, [surahData, isAyahRead]);

  const ramadanSchedule = useMemo(
    () =>
      buildRamadanSchedule({
        offsetDays: ramadanKhatm.offsetDays,
        ramadanDays: ramadanKhatm.ramadanDays,
        customHolidays: ramadanKhatm.customHolidays,
        juzIndex,
      }),
    [ramadanKhatm.offsetDays, ramadanKhatm.ramadanDays, ramadanKhatm.customHolidays, juzIndex]
  );

  const todayDateKey = getLocalDateKey();
  const effectiveRamadanOverrideDay =
    ramadanSimulatedDay !== null
      ? Math.max(1, Math.min(ramadanSchedule.length, ramadanSimulatedDay))
      : undefined;
  const effectiveRamadanDateKey = getEffectiveRamadanDateKey(
    ramadanSchedule,
    todayDateKey,
    effectiveRamadanOverrideDay
  );
  const ramadanMetrics = useMemo(
    () =>
      computeRamadanMetrics(
        ramadanKhatm,
        ramadanSchedule,
        todayDateKey,
        effectiveRamadanOverrideDay
      ),
    [ramadanKhatm, ramadanSchedule, todayDateKey, effectiveRamadanOverrideDay]
  );

  const handleSavePageToRamadan = useCallback(() => {
    const intent = detectMushafSyncIntent(ramadanKhatm, currentVisiblePage);
    if (intent.kind === 'same') {
      showYtToast(`แผนรอมฎอนบันทึกไว้ที่หน้า ${currentVisiblePage} อยู่แล้ว`);
      return;
    }
    if (intent.kind === 'advance_current_round') {
      updateRamadanKhatm((prev) =>
        applyMushafPageToRamadan(
          prev,
          currentVisiblePage,
          'current_round',
          effectiveRamadanDateKey,
          ramadanSchedule,
          Date.now(),
          effectiveRamadanOverrideDay
        )
      );
      showYtToast(`🌙 บันทึกแผนรอมฎอนถึงหน้า ${currentVisiblePage} แล้ว`);
      return;
    }
    setRamadanSyncModalIntent(intent);
  }, [
    ramadanKhatm,
    currentVisiblePage,
    updateRamadanKhatm,
    ramadanSchedule,
    effectiveRamadanDateKey,
    effectiveRamadanOverrideDay,
  ]);

  const surahAyahLookup = useMemo(
    () => parseSurahAyahQuery(surahSearch, surahsIndex),
    [surahSearch, surahsIndex]
  );

  const filteredSurahs = useMemo(() => {
    const q = surahSearch.trim().toLowerCase();
    if (!q) return surahsIndex;
    return surahsIndex.filter(
      (s) =>
        String(s.number) === q ||
        s.nameTh.toLowerCase().includes(q) ||
        s.meaningTh.toLowerCase().includes(q) ||
        s.nameEn.toLowerCase().includes(q) ||
        s.nameAr.includes(surahSearch.trim())
    );
  }, [surahsIndex, surahSearch]);

  useEffect(() => {
    if (!surahPickerOpen && !gearOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSurahPickerOpen(false);
        setGearOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [surahPickerOpen, gearOpen]);

  const handleSelectYtClip = useCallback(
    (clip: YouTubeRecitationClipView) => {
      stopPlayback();
      setActiveYtClip(clip);
      setYtFocusMode('focused');
      setShowFullPartialAyah(false);
      setYtSyncMode(false);
      setYtSyncDraft([]);
      setYtActiveAyah(clip.ayah_start);
      if (clip.surah !== selectedSurah) {
        selectSurah(clip.surah, clip.ayah_start);
      } else {
        setScrollToAyah(clip.ayah_start);
      }
    },
    [stopPlayback, selectedSurah, selectSurah]
  );

  useEffect(() => {
    if (!pendingYtClipId) return;
    const match = allYtClips.find((c) => c.id === pendingYtClipId);
    if (!match) return;
    setPendingYtClipId(null);
    handleSelectYtClip(match);
  }, [pendingYtClipId, allYtClips, handleSelectYtClip]);

  const handleYtActiveAyahChange = useCallback(
    (ayahNum: number) => {
      setYtActiveAyah(ayahNum);
      const el = ayahRefs.current.get(ayahNum);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    []
  );

  const handleExitYtClip = useCallback(() => {
    setActiveYtClip(null);
    setShowYtClipTranslation(false);
    setShowFullPartialAyah(false);
    setYtSyncMode(false);
    setYtSyncDraft([]);
  }, []);

  const handleToggleYtSyncMode = useCallback(() => {
    if (!activeYtClip) return;
    setYtSyncMode((prev) => {
      const next = !prev;
      if (next) {
        if (activeYtClip.recitation_timeline && activeYtClip.recitation_timeline.length > 0) {
          setYtSyncDraft(activeYtClip.recitation_timeline);
        } else if (activeYtClip.ayah_timestamps) {
          const fromAnchors: YouTubeRecitationCue[] = Object.entries(
            activeYtClip.ayah_timestamps
          )
            .map(([k, v]) => ({ ayah: Number(k), sec: Number(v) }))
            .filter(
              (c) =>
                Number.isInteger(c.ayah) &&
                Number.isFinite(c.sec) &&
                c.sec >= 0
            )
            .sort((a, b) => a.sec - b.sec);
          setYtSyncDraft(fromAnchors);
        } else {
          setYtSyncDraft([]);
        }
      }
      return next;
    });
  }, [activeYtClip]);

  const handleCaptureSyncAyah = useCallback(
    (ayahNum: number, explicitSec?: number) => {
      const rawSec = explicitSec ?? ytGetCurrentTimeRef.current();
      const safeSec = Math.max(0, Math.round(rawSec * 10) / 10);
      setYtSyncDraft((prev) => upsertTimelineCue(prev, safeSec, ayahNum));
      setYtActiveAyah(ayahNum);
      const mins = Math.floor(safeSec / 60);
      const secs = Math.floor(safeSec % 60);
      showYtToast(
        `จับจังหวะ อายะฮ์ ${ayahNum} (${mins}:${String(secs).padStart(2, '0')})`
      );
    },
    [showYtToast]
  );

  const handleSaveYtSyncTimeline = useCallback(() => {
    if (!activeYtClip) return;
    const updatedClip: YouTubeRecitationClip = {
      id: activeYtClip.id,
      reciter_name: activeYtClip.reciter_name,
      tag: activeYtClip.tag,
      surah: activeYtClip.surah,
      ayah_start: activeYtClip.ayah_start,
      ayah_end: activeYtClip.ayah_end,
      youtube_id: activeYtClip.youtube_id,
      ...(activeYtClip.start_sec !== undefined ? { start_sec: activeYtClip.start_sec } : {}),
      ...(activeYtClip.end_sec !== undefined ? { end_sec: activeYtClip.end_sec } : {}),
      ...(activeYtClip.start_word !== undefined ? { start_word: activeYtClip.start_word } : {}),
      ...(activeYtClip.end_word !== undefined ? { end_word: activeYtClip.end_word } : {}),
      ...(activeYtClip.custom_translations
        ? { custom_translations: activeYtClip.custom_translations }
        : {}),
      ...(ytSyncDraft.length > 0 ? { recitation_timeline: ytSyncDraft } : {}),
      ...(activeYtClip.createdAt ? { createdAt: activeYtClip.createdAt } : {}),
    };
    const saved = addCustomYtClip(updatedClip);
    setActiveYtClip({
      ...(saved ?? updatedClip),
      isCustom: true,
    });
    setYtSyncMode(false);
    showYtToast(
      ytSyncDraft.length > 0
        ? `บันทึกจังหวะ ${ytSyncDraft.length} จุดเรียบร้อยแล้ว`
        : 'ล้างจังหวะกำหนดเองแล้ว'
    );
  }, [activeYtClip, ytSyncDraft, addCustomYtClip, showYtToast]);

  const handleOpenActiveYtClipInReader = useCallback(() => {
    if (!activeYtClip) return;
    jumpToReader(
      activeYtClip.surah,
      ytActiveAyah || activeYtClip.ayah_start,
      buildClipAyahNumbers(activeYtClip.ayah_start, activeYtClip.ayah_end)
    );
  }, [activeYtClip, ytActiveAyah, jumpToReader]);

  const handleEditActiveYtClip = useCallback(() => {
    if (!activeYtClip) return;
    setEditingYtClip(activeYtClip);
    setYtModalOpen(true);
  }, [activeYtClip]);

  const handleSwitchToReader = () => {
    if (selectedAyah) {
      jumpToReader(selectedAyah.surah, selectedAyah.ayah.number);
      return;
    }
    jumpToReader(selectedSurah, 1);
  };

  const selectedKey = selectedAyah
    ? `${selectedAyah.surah}:${selectedAyah.ayah.number}`
    : null;

  const selectedKeys = useMemo(() => {
    const set = new Set<string>();
    if (!selectedAyah) {
      if (highlightedKey) set.add(highlightedKey);
      return set;
    }
    if (selectedAyahNums.length > 0) {
      for (const n of selectedAyahNums) set.add(`${selectedAyah.surah}:${n}`);
    } else {
      set.add(`${selectedAyah.surah}:${selectedAyah.ayah.number}`);
    }
    return set;
  }, [selectedAyah, selectedAyahNums, highlightedKey]);

  const effectiveSelectedNums = useMemo(() => {
    if (!selectedAyah) return [];
    return selectedAyahNums.length > 0
      ? normalizeAyahNumbers(selectedAyahNums)
      : [selectedAyah.ayah.number];
  }, [selectedAyah, selectedAyahNums]);

  const selectedHifzStatus = selectedKey ? getHifzStatus(selectedKey) : 'none';
  const selectedBookmarkId = selectedKey ? `quran:${selectedKey}` : '';
  const selectedSingleBookmarked = selectedBookmarkId
    ? isBookmarked(selectedBookmarkId)
    : false;
  const selectedAnyBookmarked = selectedAyah
    ? isQuranAyahBookmarked(selectedAyah.surah, selectedAyah.ayah.number)
    : false;
  const selectedSurahMaxAyah = selectedAyah
    ? surahsByNum.get(selectedAyah.surah)?.ayahCount ?? 286
    : 286;
  const selectedAyahNotes = useMemo(
    () =>
      selectedAyah
        ? getQuranNotesForAyah(selectedAyah.surah, selectedAyah.ayah.number)
        : [],
    [selectedAyah, getQuranNotesForAyah]
  );

  const handleSelectAyah = useCallback(
    (ayah: AyahData) => {
      if (!surahData) return;
      if (
        ytSyncMode &&
        isYtClipForCurrentSurah &&
        activeYtClip &&
        ayah.number >= activeYtClip.ayah_start &&
        ayah.number <= activeYtClip.ayah_end
      ) {
        handleCaptureSyncAyah(ayah.number);
        return;
      }
      const meta = surahsByNum.get(surahData.number) ?? surahData.metadata;
      const ctx: SelectedAyahContext = {
        surah: surahData.number,
        surahNameTh: meta.nameTh,
        surahNameEn: meta.nameEn,
        surahNameAr: meta.nameAr,
        ayah,
      };
      setHighlightedKey(null);
      updateLastRead(surahData.number, ayah.number);

      if (bookmarkPanelOpen && selectedAyah && ctx.surah === selectedAyah.surah) {
        setSelectedAyahNums((prev) => {
          const exists = prev.includes(ctx.ayah.number);
          const next = exists
            ? prev.filter((n) => n !== ctx.ayah.number)
            : normalizeAyahNumbers([...prev, ctx.ayah.number]);
          if (next.length === 0) {
            setSelectedAyah(null);
            setBookmarkPanelOpen(false);
            setBookmarkRangeEndInput('');
            setBookmarkRangeError(null);
            return [];
          }
          setSelectedAyah(ctx);
          setBookmarkRangeEndInput(next.length > 1 ? String(next[next.length - 1]) : '');
          setBookmarkRangeError(null);
          return next;
        });
        setShowBriefThai(false);
        return;
      }

      setSelectedAyah(ctx);
      setSelectedAyahNums([ctx.ayah.number]);
      setBookmarkRangeEndInput('');
      setBookmarkRangeError(null);
      setShowBriefThai(false);
    },
    [
      surahData,
      surahsByNum,
      bookmarkPanelOpen,
      selectedAyah,
      updateLastRead,
      ytSyncMode,
      isYtClipForCurrentSurah,
      activeYtClip,
      handleCaptureSyncAyah,
    ]
  );

  const handleBookmarkRangeEndInputChange = (raw: string) => {
    if (!selectedAyah) return;
    const digits = raw.replace(/\D/g, '');
    setBookmarkRangeEndInput(digits);
    setBookmarkRangeError(null);
    const minNum = effectiveSelectedNums[0] ?? selectedAyah.ayah.number;
    if (digits === '') {
      setSelectedAyahNums([minNum]);
      return;
    }
    const parsed = Number.parseInt(digits, 10);
    if (Number.isFinite(parsed) && parsed >= minNum && parsed <= selectedSurahMaxAyah) {
      const range: number[] = [];
      for (let a = minNum; a <= parsed; a++) range.push(a);
      setSelectedAyahNums(range);
    }
  };

  const handleSaveMultiBookmark = () => {
    if (!selectedAyah || effectiveSelectedNums.length === 0) return;
    const minNum = effectiveSelectedNums[0] ?? selectedAyah.ayah.number;
    let finalAyahs = effectiveSelectedNums;
    if (bookmarkRangeEndInput.trim() !== '') {
      const validated = parseAndValidateAyahRange(
        String(minNum),
        bookmarkRangeEndInput,
        selectedSurahMaxAyah
      );
      if (!validated.ok) {
        setBookmarkRangeError(validated.error);
        return;
      }
      const range: number[] = [];
      for (let a = validated.ayahStart; a <= validated.ayahEnd; a++) range.push(a);
      finalAyahs = range;
    }
    const payload = buildQuranBookmarkItem({
      surah: selectedAyah.surah,
      surahNameTh: selectedAyah.surahNameTh,
      ayahs: finalAyahs,
      subtitle: selectedAyah.ayah.translations.th_kfgqpc.slice(0, 80),
      note: multiBookmarkNote.trim(),
    });
    saveBookmark(payload);
    setBookmarkPanelOpen(false);
    setBookmarkRangeEndInput('');
    setBookmarkRangeError(null);
    setMultiBookmarkNote('');
  };

  const handleToggleSurahTafsir = () => {
    setShowSurahTafsir((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => {
          tafsirSectionRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 60);
      }
      return next;
    });
  };

  const showBismillah =
    Boolean(surahData) && selectedSurah !== 1 && selectedSurah !== 9;

  const renderAyahSpan = (sec: SurahMushafSection, ayah: AyahData) => {
    if (!surahData) return null;
    const key = `${surahData.number}:${ayah.number}`;
    const isSelected = selectedKeys.has(key);
    const isPlayingAyah =
      currentSurah === surahData.number && currentAyah === ayah.number;
    const isYtActiveAyah =
      isYtClipForCurrentSurah && ytActiveAyah === ayah.number;
    const isYtRangeHighlight =
      isYtClipForCurrentSurah &&
      activeYtClip !== null &&
      ytFocusMode === 'highlight-full' &&
      ayah.number >= activeYtClip.ayah_start &&
      ayah.number <= activeYtClip.ayah_end;
    const hifzStatus = getHifzStatus(key);
    const bookmarked = isQuranAyahBookmarked(surahData.number, ayah.number);
    const qcfTokens = sec.qcfWordsByAyah.get(ayah.number);
    const useQcfV4Tajweed =
      tajweedMode &&
      qcfV4FontTick >= 0 &&
      Boolean(qcfTokens && qcfTokens.length > 0) &&
      qcfTokens!.every((t) => isQcfV4PageFontLoaded(t.page));
    const useQcfAyah =
      !useQcfV4Tajweed &&
      renderMode === 'qcf-v2' &&
      qcfFontTick >= 0 &&
      Boolean(qcfTokens && qcfTokens.length > 0) &&
      qcfTokens!.every((t) => isQcfPageFontLoaded(t.page));

    const qcfNonEndCount = qcfTokens
      ? qcfTokens.filter((w) => !w.isEnd).length
      : 0;
    const plainWords =
      ayah.words && ayah.words.length > 0
        ? ayah.words
        : ayah.arabic.trim().split(/\s+/).filter(Boolean);
    const isWithinActiveYtClip =
      isYtClipForCurrentSurah &&
      activeYtClip !== null &&
      ayah.number >= activeYtClip.ayah_start &&
      ayah.number <= activeYtClip.ayah_end;
    const clipWordCount =
      (useQcfV4Tajweed || useQcfAyah) && qcfTokens
        ? qcfNonEndCount
        : plainWords.length;
    const clipBounds =
      isWithinActiveYtClip && activeYtClip
        ? getClipAyahWordBounds(activeYtClip, ayah.number, clipWordCount)
        : null;
    const isSlicedView = Boolean(
      clipBounds?.isPartial &&
        ytFocusMode === 'focused' &&
        !showFullPartialAyah
    );
    const isPartialFullHighlight = Boolean(
      clipBounds?.isPartial &&
        (showFullPartialAyah || ytFocusMode === 'highlight-full')
    );

    let qcfNonEndCursor = -1;

    return (
      <span
        key={key}
        data-ayah-num={ayah.number}
        ref={(el) => {
          if (el) ayahRefs.current.set(ayah.number, el);
          else ayahRefs.current.delete(ayah.number);
        }}
        role="button"
        tabIndex={0}
        onClick={() => handleSelectAyah(ayah)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleSelectAyah(ayah);
          }
        }}
        className={`cursor-pointer rounded-md px-0.5 transition-colors ${
          isPartialFullHighlight
            ? 'hover:bg-[var(--bg-subtle)]/40'
            : isPlayingAyah || isYtActiveAyah
              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent)]'
              : isSelected
                ? 'bg-[var(--gold-soft)] ring-1 ring-[var(--gold)]'
                : isYtRangeHighlight
                  ? 'bg-[var(--gold-soft)]/50 ring-1 ring-[var(--gold)]/45'
                  : 'hover:bg-[var(--bg-subtle)]/70'
        }`}
      >
        {(useQcfV4Tajweed || useQcfAyah) && qcfTokens ? (
          <>
            {isSlicedView && clipBounds && clipBounds.startWord > 0 && (
              <span className="text-[var(--text-muted)]">… </span>
            )}
            {qcfTokens.map((w, wIdx) => {
              const wordIdx = !w.isEnd ? ++qcfNonEndCursor : -1;
              if (isSlicedView && clipBounds) {
                if (
                  !w.isEnd &&
                  (wordIdx < clipBounds.startWord || wordIdx >= clipBounds.endWord)
                ) {
                  return null;
                }
                if (w.isEnd && !clipBounds.includeEndMarker) {
                  return null;
                }
              }

              const isWordHighlighted =
                isPartialFullHighlight &&
                clipBounds !== null &&
                !w.isEnd &&
                wordIdx >= clipBounds.startWord &&
                wordIdx < clipBounds.endWord;
              const isWordMuted =
                isPartialFullHighlight &&
                showFullPartialAyah &&
                clipBounds !== null &&
                !isWordHighlighted &&
                !w.isEnd;

              const tokenStyle: React.CSSProperties & { fontPalette?: string } =
                useQcfV4Tajweed
                  ? {
                      fontFamily: `"${getQcfV4FontFamily(w.page)}", "${getQcfFontFamily(w.page)}", "UthmanicHafs", serif`,
                      fontPalette: getQcfV4FontPalette(w.page, settings.theme),
                    }
                  : {
                      fontFamily: `"${getQcfFontFamily(w.page)}", "UthmanicHafs", serif`,
                    };
              return (
                <Fragment key={wIdx}>
                  {wIdx > 0 ? ' ' : ''}
                  <span
                    className={
                      w.isEnd
                        ? hifzStatus === 'memorized'
                          ? 'text-[var(--accent)]'
                          : bookmarked
                            ? 'text-[var(--ayah-marker)] underline decoration-[var(--gold)] decoration-2'
                            : 'text-[var(--ayah-marker)]'
                        : isWordHighlighted
                          ? 'rounded bg-[var(--gold-soft)] px-0.5 text-[var(--text-primary)]'
                          : isWordMuted
                            ? 'opacity-50'
                            : undefined
                    }
                    style={tokenStyle}
                  >
                    {w.code}
                  </span>
                </Fragment>
              );
            })}
            {isSlicedView && clipBounds && !clipBounds.includeEndMarker && (
              <span className="text-[var(--text-muted)]"> …</span>
            )}
          </>
        ) : isSlicedView && clipBounds ? (
          <span className="font-arabic">
            {clipBounds.startWord > 0 ? '… ' : ''}
            {plainWords.slice(clipBounds.startWord, clipBounds.endWord).join(' ')}{' '}
            {clipBounds.includeEndMarker ? (
              <span
                className={`mx-0.5 inline-block text-[0.75em] ${
                  hifzStatus === 'memorized'
                    ? 'text-[var(--accent)]'
                    : bookmarked
                      ? 'text-[var(--ayah-marker)] underline decoration-[var(--gold)] decoration-2'
                      : 'text-[var(--ayah-marker)]'
                }`}
              >
                ﴿{toArabicDigits(ayah.number)}﴾
              </span>
            ) : (
              <span className="text-[var(--text-muted)]">…</span>
            )}
          </span>
        ) : isPartialFullHighlight && clipBounds ? (
          <span className="font-arabic">
            {plainWords.map((pw, pIdx) => {
              const inSlice =
                pIdx >= clipBounds.startWord && pIdx < clipBounds.endWord;
              return (
                <Fragment key={pIdx}>
                  {pIdx > 0 ? ' ' : ''}
                  <span
                    className={
                      inSlice
                        ? 'rounded bg-[var(--gold-soft)] px-0.5 text-[var(--text-primary)]'
                        : showFullPartialAyah
                          ? 'opacity-50'
                          : undefined
                    }
                  >
                    {pw}
                  </span>
                </Fragment>
              );
            })}{' '}
            <span
              className={`mx-0.5 inline-block text-[0.75em] ${
                hifzStatus === 'memorized'
                  ? 'text-[var(--accent)]'
                  : bookmarked
                    ? 'text-[var(--ayah-marker)] underline decoration-[var(--gold)] decoration-2'
                    : 'text-[var(--ayah-marker)]'
              }`}
            >
              ﴿{toArabicDigits(ayah.number)}﴾
            </span>
          </span>
        ) : (
          <span className="font-arabic">
            {ayah.arabic}{' '}
            <span
              className={`mx-0.5 inline-block text-[0.75em] ${
                hifzStatus === 'memorized'
                  ? 'text-[var(--accent)]'
                  : bookmarked
                    ? 'text-[var(--ayah-marker)] underline decoration-[var(--gold)] decoration-2'
                    : 'text-[var(--ayah-marker)]'
              }`}
            >
              ﴿{toArabicDigits(ayah.number)}﴾
            </span>
          </span>
        )}{' '}
      </span>
    );
  };

  const renderClipTranslationBlock = (
    ayahs: AyahData[],
    variant: 'inline' | 'panel' = 'inline'
  ) => {
    if (!activeYtClip || ayahs.length === 0) return null;
    const activeKey = settings.activeTranslations[0] ?? 'th_kfgqpc';
    const refLabel = formatClipTranslationReference(
      activeYtClip.surah,
      ayahs.map((a) => a.number)
    );
    const firstAyahNum = ayahs[0].number;
    const unmatchedPartialNotes: Array<{ ayahNum: number; excerpt: string }> = [];

    return (
      <div
        className={`rounded-xl border p-3 sm:p-3.5 space-y-2 ${
          variant === 'inline'
            ? 'border-[var(--accent)]/30 bg-[var(--bg-elevated)]/70'
            : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
        }`}
      >
        <p className="font-thai m-0 text-xs sm:text-sm leading-relaxed text-[var(--text-primary)]">
          {ayahs.map((ayah, idx) => {
            const fullTrans = (
              ayah.translations[activeKey] || ayah.translations.th_kfgqpc
            ).trim();
            const customExcerpt = activeYtClip.custom_translations?.[String(ayah.number)];
            const highlightedSplit =
              customExcerpt && showFullPartialAyah
                ? splitTextByHighlight(fullTrans, customExcerpt)
                : null;
            if (customExcerpt && showFullPartialAyah && !highlightedSplit) {
              unmatchedPartialNotes.push({
                ayahNum: ayah.number,
                excerpt: customExcerpt,
              });
            }
            const isActiveLine = ytActiveAyah === ayah.number;

            return (
              <Fragment key={`trans-${ayah.number}`}>
                {idx > 0 ? ' ' : ''}
                <span
                  className={`rounded px-0.5 transition-colors ${
                    isActiveLine
                      ? 'bg-[var(--accent-soft)]/70 text-[var(--text-primary)]'
                      : ''
                  }`}
                >
                  <strong className="font-bold text-[var(--accent-text)] tabular-nums">
                    ({ayah.number})
                  </strong>{' '}
                  {customExcerpt && !showFullPartialAyah ? (
                    <span>{customExcerpt}</span>
                  ) : highlightedSplit ? (
                    <span className="text-[var(--text-secondary)]">
                      {highlightedSplit.before}
                      <mark className="rounded bg-[var(--gold-soft)] px-1 py-0.5 font-medium text-[var(--text-primary)]">
                        {highlightedSplit.match}
                      </mark>
                      {highlightedSplit.after}
                    </span>
                  ) : (
                    <span>{fullTrans}</span>
                  )}
                </span>
              </Fragment>
            );
          })}
          {refLabel && (
            <button
              type="button"
              onClick={() =>
                jumpToReader(
                  activeYtClip.surah,
                  firstAyahNum,
                  buildClipAyahNumbers(activeYtClip.ayah_start, activeYtClip.ayah_end)
                )
              }
              title="เปิดอ่านตัฟซีรในช่วงนี้"
              className="ml-1.5 inline font-semibold text-[var(--accent-text)] tabular-nums hover:underline"
            >
              {refLabel}
            </button>
          )}
        </p>

        {unmatchedPartialNotes.length > 0 && (
          <div className="space-y-1">
            {unmatchedPartialNotes.map((n) => (
              <div
                key={`partial-note-${n.ayahNum}`}
                className="rounded-lg border border-[var(--gold)]/40 bg-[var(--gold-soft)]/50 px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <span className="font-semibold">
                  ส่วนที่ตัดในคลิป ({n.ayahNum}):{' '}
                </span>
                {n.excerpt}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <QuranHeaderBar
        mode="mushaf"
        surahLabel={
          currentSurahMeta
            ? `${selectedSurah}. ${currentSurahMeta.nameTh}`
            : `ซูเราะฮ์ที่ ${selectedSurah}`
        }
        prevDisabled={selectedSurah <= 1}
        nextDisabled={selectedSurah >= 114}
        prevTitle="ซูเราะฮ์ก่อนหน้า"
        nextTitle="ซูเราะฮ์ถัดไป"
        onPrev={() => selectSurah(selectedSurah - 1)}
        onNext={() => selectSurah(selectedSurah + 1)}
        onOpenSurahPicker={() => {
          setGearOpen(false);
          setSurahPickerOpen((v) => !v);
        }}
        onSelectDashboard={() => setQuranViewMode('dashboard')}
        onSelectRamadan={() => setQuranViewMode('ramadan')}
        onSelectReader={handleSwitchToReader}
        onSelectMushaf={() => undefined}
        onOpenSettings={() => {
          setSurahPickerOpen(false);
          setGearOpen((v) => !v);
        }}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        settingsOpen={gearOpen}
      />

      {/* Fullscreen Floating Controls */}
      {isFullscreen && (
        <div
          className={`fixed right-3 top-3 z-40 safe-top flex items-center gap-1.5 transition-opacity duration-200 ${
            chromeHidden && !gearOpen && !surahPickerOpen
              ? 'pointer-events-none opacity-0'
              : 'opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={toggleFullWidth}
            aria-pressed={isFullWidth}
            title={isFullWidth ? 'กลับสู่เต็มจอปกติ' : 'ขยายเต็มความกว้าง'}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-lg backdrop-blur-md transition-colors ${
              isFullWidth
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-color)] bg-[var(--bg-surface)]/95 text-[var(--text-primary)]'
            }`}
          >
            <MoveHorizontal className="h-4 w-4" />
            <span>{isFullWidth ? 'เต็มจอปกติ' : 'ขยายเต็มความกว้าง'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSurahPickerOpen(false);
              setGearOpen((v) => !v);
            }}
            aria-label="ตั้งค่ามุศฮัฟ"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 text-[var(--text-primary)] shadow-lg backdrop-blur-md"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="ออกจากโหมดเต็มจอ"
            title="ออกจากโหมดเต็มจอ (Esc)"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-white shadow-lg"
          >
            <Minimize2 className="h-4 w-4" />
            <span>ออกจากเต็มจอ</span>
          </button>
        </div>
      )}

      {/* Surah / Page / Juz Selector Drawer */}
      {surahPickerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="ปิดหน้าต่างเลือกซูเราะฮ์"
            onClick={() => setSurahPickerOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
          />

          <aside className="relative z-10 flex h-full w-80 max-w-[85vw] shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl safe-top safe-bottom">
            <div className="space-y-2.5 border-b border-[var(--border-color)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  เลือกซูเราะฮ์ / หน้ามุศฮัฟ
                </span>
                <button
                  type="button"
                  onClick={() => setSurahPickerOpen(false)}
                  aria-label="ปิด"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={surahSearch}
                  onChange={(e) => setSurahSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && surahAyahLookup.kind === 'valid') {
                      e.preventDefault();
                      selectSurah(surahAyahLookup.surah.number, surahAyahLookup.ayah);
                      setSurahPickerOpen(false);
                      setSurahSearch('');
                    }
                  }}
                  placeholder="ค้นหาชื่อซูเราะฮ์ / เลข หรือ ซูเราะฮ์:อายะฮ์ (เช่น 2:285)..."
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <form
                  onSubmit={(e) => {
                    commitPageInput(e);
                    setSurahPickerOpen(false);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
                >
                  <span className="text-[var(--text-muted)]">หน้า</span>
                  <input
                    type="number"
                    min={1}
                    max={604}
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    aria-label="ข้ามไปหน้าที่"
                    className="w-12 bg-transparent text-center font-bold tabular-nums text-[var(--text-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--accent-text)]"
                  >
                    ไป
                  </button>
                </form>

                <select
                  aria-label="เลือกญุซอ์"
                  value={currentJuzInView}
                  onChange={(e) => {
                    const j = juzIndex.find((item) => item.juz === Number(e.target.value));
                    if (j) {
                      const resolved = resolveSurahFromMushafTarget(
                        { page: j.startPage },
                        mushafPages,
                        selectedSurah
                      );
                      selectSurah(resolved.surah, resolved.targetAyah);
                      setSurahPickerOpen(false);
                    }
                  }}
                  className="min-h-[32px] flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-xs font-medium text-[var(--text-primary)]"
                >
                  {(juzIndex.length > 0
                    ? juzIndex
                    : Array.from({ length: 30 }, (_, i) => ({ juz: i + 1, startPage: 1 }))
                  ).map((j) => (
                    <option key={j.juz} value={j.juz}>
                      ญุซอ์ {j.juz} (หน้า {j.startPage})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
              <SurahAyahJumpCard
                lookup={surahAyahLookup}
                onJumpToQuran={(surah, ayah) => {
                  jumpToReader(surah, ayah);
                  setSurahPickerOpen(false);
                  setSurahSearch('');
                }}
                onJumpToMushaf={(surah, ayah) => {
                  selectSurah(surah, ayah);
                  setSurahPickerOpen(false);
                  setSurahSearch('');
                }}
              />
              {filteredSurahs.map((s) => {
                const active = s.number === selectedSurah;
                return (
                  <button
                    key={s.number}
                    type="button"
                    onClick={() => {
                      selectSurah(s.number);
                      setSurahPickerOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-white shadow-sm'
                        : 'hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {s.number}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold">{s.nameTh}</span>
                          {s.hasSheikhAbdallahAudio && (
                            <Headphones
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active ? 'text-white/90' : 'text-[var(--gold)]'
                              }`}
                            />
                          )}
                        </div>
                        <div
                          className={`truncate text-xs ${
                            active ? 'text-white/80' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {s.nameEn} • {s.ayahCount} อายะฮ์
                        </div>
                      </div>
                    </div>
                    <span
                      dir="rtl"
                      className={`font-arabic shrink-0 text-base ${
                        active ? 'text-white' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {s.nameAr.replace('سُورَةُ ', '')}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* Gear Settings Slide-Over Drawer */}
      {gearOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="ปิดเมนูตั้งค่ามุศฮัฟ"
            onClick={() => setGearOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
          />

          <aside
            className="relative z-10 flex h-full w-80 max-w-[88vw] shrink-0 flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl safe-top safe-bottom"
            aria-label="ตั้งค่ามุศฮัฟ"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  ตัวเลือกมุศฮัฟ
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGearOpen(false)}
                aria-label="ปิด"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-5 text-xs">
              {/* Theme Switcher */}
              <div className="space-y-2">
                <div className="font-semibold text-[var(--text-secondary)]">ธีมการอ่าน</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {THEME_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const selected = settings.theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSettings({ theme: opt.id })}
                        className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-2 font-medium transition-colors ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                            : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Size */}
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-secondary)]">
                  ขนาดตัวอักษรมุศฮัฟ
                </span>
                <div className="flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        mushafFontSize: Math.max(20, settings.mushafFontSize - 2),
                      })
                    }
                    className="min-h-[34px] px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    ع-
                  </button>
                  <span className="px-2 tabular-nums text-[var(--text-muted)]">
                    {settings.mushafFontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        mushafFontSize: Math.min(48, settings.mushafFontSize + 2),
                      })
                    }
                    className="min-h-[34px] px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    ع+
                  </button>
                </div>
              </div>

              {/* Arabic Font Style (QCF V2 default across Mobile & PC) */}
              <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">
                  ฟอนต์อักษรอาหรับ (ใช้ได้ทั้งมือถือและคอมพิวเตอร์)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRenderMode('qcf-v2');
                      updateSettings({ mushafRenderMode: 'qcf-v2' });
                    }}
                    className={`min-h-[38px] rounded-xl border px-2.5 font-medium transition-colors ${
                      renderMode === 'qcf-v2'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    มุศฮัฟ (QCF V2)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenderMode('uthmani');
                      updateSettings({ mushafRenderMode: 'uthmani' });
                    }}
                    className={`min-h-[38px] rounded-xl border px-2.5 font-medium transition-colors ${
                      renderMode === 'uthmani'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    Uthmani Hafs
                  </button>
                </div>

                {/* Tajweed Color Font Toggle */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={tajweedMode}
                  onClick={toggleTajweedMode}
                  className={`mt-2 flex w-full min-h-[40px] items-center justify-between rounded-xl border px-3 py-2 text-xs transition-colors ${
                    tajweedMode
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Palette className="h-4 w-4" />
                    <span>สีตัจญวีด (COLR/CPAL)</span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      tajweedMode
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {tajweedMode ? 'เปิด' : 'ปิด'}
                  </span>
                </button>
              </div>

              {/* Jump to Page / Juz */}
              <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">ข้ามไปหน้า / ญุซอ์</div>
                <form
                  onSubmit={(e) => {
                    commitPageInput(e);
                    setGearOpen(false);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="number"
                    min={1}
                    max={604}
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    aria-label="ข้ามไปหน้าที่"
                    className="min-h-[38px] flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-center font-bold tabular-nums text-[var(--text-primary)]"
                  />
                  <span className="text-[var(--text-muted)]">/ 604</span>
                  <button
                    type="submit"
                    className="min-h-[38px] rounded-xl bg-[var(--accent)] px-3.5 font-semibold text-white"
                  >
                    ไป
                  </button>
                </form>

                <select
                  aria-label="เลือกญุซอ์"
                  value={currentJuzInView}
                  onChange={(e) => {
                    const j = juzIndex.find((item) => item.juz === Number(e.target.value));
                    if (j) {
                      const resolved = resolveSurahFromMushafTarget(
                        { page: j.startPage },
                        mushafPages,
                        selectedSurah
                      );
                      selectSurah(resolved.surah, resolved.targetAyah);
                      setGearOpen(false);
                    }
                  }}
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-medium text-[var(--text-primary)]"
                >
                  {(juzIndex.length > 0
                    ? juzIndex
                    : Array.from({ length: 30 }, (_, i) => ({ juz: i + 1, startPage: 1 }))
                  ).map((j) => (
                    <option key={j.juz} value={j.juz}>
                      ญุซอ์ {j.juz} (หน้า {j.startPage})
                    </option>
                  ))}
                </select>
              </div>

              {/* Audio & Actions */}
              <div className="space-y-2.5 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">เสียงอ่านและสถานะ</div>
                <ReciterSelector />

                <button
                  type="button"
                  onClick={() => {
                    playSurah(selectedSurah);
                    setGearOpen(false);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Play className="h-4 w-4 text-[var(--accent)]" />
                  <span>ฟังซูเราะฮ์นี้ทั้งซูเราะฮ์</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGearOpen(false);
                    setYtModalOpen(true);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <span className="flex items-center gap-2">
                    <Film className="h-4 w-4 text-[var(--gold)]" />
                    <span>🎬 คลิปอ่านพิเศษ (YouTube)</span>
                  </span>
                  <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold tabular-nums">
                    {surahYtClips.length}
                  </span>
                </button>

                {surahData && (
                  <button
                    type="button"
                    onClick={() => markSurahRead(surahData.number, surahData.ayahs.length)}
                    className={`flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border px-3 font-semibold transition-colors ${
                      surahAllRead
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{surahAllRead ? 'อ่านซูเราะฮ์นี้แล้ว' : 'บันทึกอ่านจบซูเราะฮ์'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setGearOpen(false);
                    handleSavePageToRamadan();
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 px-3 font-semibold text-[var(--text-primary)] hover:border-[var(--gold)]"
                >
                  <Moon className="h-4 w-4 text-[var(--gold)]" />
                  <span>บันทึกรอมฎอน (หน้า {currentVisiblePage})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGearOpen(false);
                    toggleFullscreen();
                  }}
                  className={`flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border px-3 font-semibold transition-colors ${
                    isFullscreen
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                  <span>{isFullscreen ? 'ออกจากโหมดเต็มจอ' : 'โหมดอ่านเต็มจอ'}</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Continuous Vertical Quran.com-Style Surah Reading Canvas */}
      <div className={`py-3 sm:py-5 ${activeYtClip ? 'pb-72 sm:pb-64' : ''}`}>
        <div
          className={`reading-container ${
            isFullscreen && isFullWidth ? 'is-full-width' : ''
          } space-y-5`}
        >
          {loading && (
            <div className="flex items-center justify-center py-20 text-sm text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              กำลังเปิดซูเราะฮ์...
            </div>
          )}

          {loadError && (
            <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
              {loadError}
            </div>
          )}

          {!loading && surahData && (
            <>
              {/* Surah Ornate Header Card */}
              <div className="rounded-2xl border border-[var(--gold)]/45 bg-[var(--bg-surface)] px-4 sm:px-6 py-4 shadow-[var(--shadow-card)] text-center space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-0.5 font-semibold text-[var(--accent-text)]">
                    ซูเราะฮ์ที่ {surahData.number} • {surahData.metadata.ayahCount} อายะฮ์
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 font-medium tabular-nums">
                      หน้า {currentVisiblePage} • ญุซอ์ {currentJuzInView}
                    </span>
                    <button
                      type="button"
                      onClick={handleSavePageToRamadan}
                      title="บันทึกหน้านี้ลงแผนคอตัมรอมฎอน 1448"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 px-2.5 py-0.5 font-semibold text-[var(--text-primary)] hover:border-[var(--gold)]"
                    >
                      <Moon className="h-3 w-3 text-[var(--gold)]" />
                      <span>บันทึกรอมฎอน</span>
                    </button>
                    {ramadanMetrics.phase === 'active' && (
                      <button
                        type="button"
                        onClick={() => setQuranViewMode('ramadan')}
                        title="เปิดดูแผนคอตัมรอมฎอน 1448"
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 font-semibold tabular-nums transition-colors ${
                          ramadanSimulatedDay !== null
                            ? 'border-[var(--gold)]/50 bg-[var(--gold-soft)]/80 text-[var(--text-primary)] hover:border-[var(--gold)]'
                            : 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/70 text-[var(--accent-text)] hover:border-[var(--accent)]'
                        }`}
                      >
                        <span>
                          {ramadanSimulatedDay !== null
                            ? `จำลองรอมฎอน วันที่ ${ramadanMetrics.currentRamadanDay} • ${ramadanMetrics.primaryBarPages}/604`
                            : `รอมฎอน วันที่ ${ramadanMetrics.currentRamadanDay} • ${ramadanMetrics.primaryBarPages}/604`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setYtModalOpen(true)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 font-semibold transition-colors ${
                        isYtClipForCurrentSurah
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                          : 'border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 text-[var(--text-primary)] hover:border-[var(--gold)]'
                      }`}
                    >
                      <span>🎬 คลิปอ่านพิเศษ (YouTube)</span>
                      <span
                        className={`rounded-md px-1.5 py-0 text-[10px] font-bold tabular-nums ${
                          isYtClipForCurrentSurah
                            ? 'bg-white/20 text-white'
                            : 'bg-[var(--bg-surface)] text-[var(--accent-text)]'
                        }`}
                      >
                        {surahYtClips.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleTajweedMode}
                      aria-pressed={tajweedMode}
                      title="เปิด/ปิดสีตัจญวีดในหน้ามุศฮัฟ"
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 font-semibold transition-colors ${
                        tajweedMode
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                          : 'border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Palette className="h-3 w-3" />
                      <span>สีตัจญวีด</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => playSurah(surahData.number)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-text)] hover:opacity-90"
                    >
                      <Play className="h-3 w-3" />
                      ฟัง
                    </button>
                  </div>
                </div>

                <div
                  dir="rtl"
                  className="font-arabic text-2xl sm:text-3xl font-bold text-[var(--text-primary)]"
                >
                  {surahData.metadata.nameAr}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-[var(--text-secondary)]">
                  {surahData.metadata.nameTh} ({surahData.metadata.nameEn}) —{' '}
                  {surahData.metadata.meaningTh}
                </div>

                {showBismillah && (
                  <div
                    dir="rtl"
                    className="font-arabic pt-2 text-2xl sm:text-[28px] text-[var(--text-primary)]"
                  >
                    بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                  </div>
                )}
              </div>

              {/* Focused Ayah Range Banner (when a YouTube clip is active on this Surah) */}
              {isYtClipForCurrentSurah && activeYtClip && (
                <div className="rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent-soft)]/35 px-3.5 py-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="truncate text-xs sm:text-sm font-bold text-[var(--accent-text)]">
                        🎬 {activeYtClip.surah}. {surahData.metadata.nameTh} • อายะฮ์{' '}
                        {activeYtClip.ayah_start === activeYtClip.ayah_end
                          ? activeYtClip.ayah_start
                          : `${activeYtClip.ayah_start}–${activeYtClip.ayah_end}`}
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-secondary)]">
                        {activeYtClip.reciter_name}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowYtClipTranslation((v) => !v)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 font-semibold transition-colors ${
                        showYtClipTranslation
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                          : 'border-[var(--accent)]/40 bg-[var(--bg-surface)] text-[var(--accent-text)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>{showYtClipTranslation ? 'ซ่อนคำแปล' : 'คำแปลช่วงนี้'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenActiveYtClipInReader}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>หน้าคำแปล / ตัฟซีร</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleEditActiveYtClip}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>แก้ไขคลิป</span>
                    </button>
                    {activeClipIsPartial && (
                      <button
                        type="button"
                        onClick={() => setShowFullPartialAyah((v) => !v)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 font-semibold transition-colors ${
                          showFullPartialAyah
                            ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--accent)]/40 bg-[var(--bg-surface)] text-[var(--accent-text)] hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>
                          {showFullPartialAyah
                            ? 'แสดงเฉพาะส่วนในคลิป'
                            : 'เปิดเต็มอายะฮ์ (ไฮไลต์ส่วนคลิป)'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setYtFocusMode((m) =>
                          m === 'focused' ? 'highlight-full' : 'focused'
                        )
                      }
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-3 font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-elevated)]"
                    >
                      {ytFocusMode === 'focused' ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>แสดงเต็มซูเราะฮ์ (ไฮไลต์ช่วง)</span>
                        </>
                      ) : (
                        <>
                          <Focus className="h-3.5 w-3.5" />
                          <span>แสดงเฉพาะช่วงอายะฮ์ในคลิป</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleExitYtClip}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 font-semibold text-[var(--text-secondary)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>ออกจากโหมดคลิปพิเศษ</span>
                    </button>
                  </div>
                  </div>
                  {ytSyncMode && (
                    <div
                      title='โหมดตั้งจังหวะ: กด "เริ่มเล่นจากต้น" ด้านล่าง แล้วแตะตัวบทหรือเลขอายะฮ์ตามเสียงเชค (แตะซ้ำได้ตอนทวน)'
                      className="w-full truncate rounded-lg bg-[var(--gold-soft)]/55 px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                    >
                      โหมดตั้งจังหวะ: กด &quot;เริ่มเล่นจากต้น&quot; ด้านล่าง แล้วแตะตัวบทหรือเลขอายะฮ์ตามเสียงเชค (แตะซ้ำได้ตอนทวน)
                    </div>
                  )}
                </div>
              )}

              {/* Tajweed Collapsible Legend */}
              {tajweedMode && (
                <TajweedLegend
                  theme={settings.theme}
                  fallbackNotice={
                    qcfV4FontTick >= 0 &&
                    displayedSections.some((sec) => hasQcfV4PageFontFailed(sec.page))
                  }
                />
              )}

              {/* Flowing Surah Sections (Strictly this Surah only, naturally wrapping on Android & PC) */}
              <div
                ref={mushafCardRef}
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 sm:px-7 py-5 sm:py-6 shadow-[var(--shadow-card)] space-y-6"
              >
                {displayedSections.map((sec, secIdx) => {
                  const secAllRead = sec.ayahs.every((a) =>
                    isAyahRead(surahData.number, a.number)
                  );
                  const interleavedChunks =
                    isInterleavedYtTranslation && activeYtClip
                      ? groupClipAyahsIntoTranslationChunks(
                          sec.ayahs.map((ayah) => {
                            const plainWords =
                              ayah.words && ayah.words.length > 0
                                ? ayah.words
                                : ayah.arabic.trim().split(/\s+/).filter(Boolean);
                            const clipBounds = getClipAyahWordBounds(
                              activeYtClip,
                              ayah.number,
                              plainWords.length
                            );
                            const isSlicedView = Boolean(
                              clipBounds.isPartial && !showFullPartialAyah
                            );
                            return {
                              ayahNumber: ayah.number,
                              visibleArabicText: isSlicedView
                                ? plainWords
                                    .slice(clipBounds.startWord, clipBounds.endWord)
                                    .join(' ')
                                : ayah.arabic,
                              includeEndMarker: isSlicedView
                                ? clipBounds.includeEndMarker
                                : true,
                              data: ayah,
                            };
                          }),
                          {
                            containerWidth: mushafContentWidth || undefined,
                            fontSize: settings.mushafFontSize,
                            maxLines: 2,
                          }
                        )
                      : null;

                  return (
                    <section
                      key={`sec-${surahData.number}-${sec.page}`}
                      data-mushaf-page={sec.page}
                      ref={(el) => {
                        if (el) sectionRefs.current.set(sec.page, el);
                        else sectionRefs.current.delete(sec.page);
                      }}
                      className="space-y-3"
                    >
                      {(secIdx > 0 || displayedSections.length > 1) && (
                        <div className="flex items-center gap-3 pt-1">
                          <div className="h-px flex-1 bg-[var(--border-color)]" />
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
                            <span>
                              หน้า {sec.page} • ญุซอ์ {sec.juz}
                            </span>
                            {secAllRead && (
                              <Check className="h-3 w-3 text-[var(--accent)]" />
                            )}
                          </span>
                          <div className="h-px flex-1 bg-[var(--border-color)]" />
                        </div>
                      )}

                      {interleavedChunks ? (
                        <div className="space-y-4">
                          {interleavedChunks.map((chunk) => (
                            <div
                              key={`yt-chunk-${sec.page}-${chunk.ayahNumbers[0]}`}
                              className="space-y-3"
                            >
                              <p
                                dir="rtl"
                                className={`m-0 text-justify text-[var(--text-primary)] select-text ${
                                  tajweedMode
                                    ? 'tajweed-enabled leading-[2.28]'
                                    : 'leading-[2.2]'
                                }`}
                                style={{
                                  fontSize: `${settings.mushafFontSize}px`,
                                  textAlignLast: 'center',
                                }}
                              >
                                {chunk.ayahs.map((ayah) => renderAyahSpan(sec, ayah))}
                              </p>
                              {renderClipTranslationBlock(chunk.ayahs, 'inline')}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p
                          dir="rtl"
                          className={`m-0 text-justify text-[var(--text-primary)] select-text ${
                            tajweedMode ? 'tajweed-enabled leading-[2.28]' : 'leading-[2.2]'
                          }`}
                          style={{
                            fontSize: `${settings.mushafFontSize}px`,
                            textAlignLast: 'center',
                          }}
                        >
                          {sec.ayahs.map((ayah) => renderAyahSpan(sec, ayah))}
                        </p>
                      )}
                    </section>
                  );
                })}
              </div>

              {/* Optional Bottom Translation Panel for Active YouTube Clip Range (when not interleaved inline) */}
              {isYtClipForCurrentSurah &&
                activeYtClip &&
                showYtClipTranslation &&
                !isInterleavedYtTranslation &&
                ytClipAyahs.length > 0 && (
                  <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Languages className="h-4 w-4 text-[var(--accent-text)]" />
                        <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                          คำแปลช่วงอายะฮ์ที่ {activeYtClip.ayah_start}–{activeYtClip.ayah_end}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenActiveYtClipInReader}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>อ่านตัฟซีรในหน้าคำแปล</span>
                      </button>
                    </div>

                    {renderClipTranslationBlock(ytClipAyahs, 'panel')}
                  </div>
                )}

              {/* End-of-Surah Action Card */}
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                    จบซูเราะฮ์ที่ {surahData.number}: {surahData.metadata.nameTh} (
                    {surahData.ayahs.length} อายะฮ์)
                  </div>
                  <button
                    type="button"
                    onClick={() => markSurahRead(surahData.number, surahData.ayahs.length)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      surahAllRead
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{surahAllRead ? 'อ่านครบซูเราะฮ์แล้ว' : 'บันทึกอ่านจบซูเราะฮ์'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSurahTafsir}
                    className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-4 text-xs sm:text-sm font-semibold transition-colors ${
                      showSurahTafsir
                        ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--gold)]'
                    }`}
                  >
                    <BookOpenText className="h-4 w-4 text-[var(--gold)]" />
                    <span>
                      {showSurahTafsir
                        ? 'ซ่อนตัฟซีรของซูเราะฮ์นี้'
                        : 'แสดงตัฟซีรของซูเราะฮ์นี้'}
                    </span>
                  </button>

                  {nextSurahMeta && (
                    <button
                      type="button"
                      onClick={() => selectSurah(nextSurahMeta.number)}
                      className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
                    >
                      <span>
                        ซูเราะฮ์ถัดไป: {nextSurahMeta.number}. {nextSurahMeta.nameTh} →
                      </span>
                    </button>
                  )}

                  {prevSurahMeta && (
                    <button
                      type="button"
                      onClick={() => selectSurah(prevSurahMeta.number)}
                      className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      ← {prevSurahMeta.number}. {prevSurahMeta.nameTh}
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Surah Tafsir Drawer/Panel */}
              {showSurahTafsir && (
                <section
                  ref={tafsirSectionRef}
                  className="rounded-2xl border border-[var(--gold)]/45 bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[var(--gold)]" />
                      <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                        {settings.activeTafsir === 'th_ibn_kathir'
                          ? 'ตัฟซีร อิบนุกะษีร (แปลไทย)'
                          : 'ตัฟซีร อัล-มุคตะศ็อร (ภาษาไทย)'}{' '}
                        — ซูเราะฮ์ที่ {surahData.number}. {surahData.metadata.nameTh}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div
                        className="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5 text-xs"
                        role="group"
                        aria-label="เลือกชุดข้อมูลตัฟซีร"
                      >
                        <button
                          type="button"
                          onClick={() => updateSettings({ activeTafsir: 'th_mokhtasar' })}
                          className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                            settings.activeTafsir === 'th_mokhtasar'
                              ? 'bg-[var(--accent)] text-white'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          อัล-มุคตะศ็อร
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSettings({ activeTafsir: 'th_ibn_kathir' })}
                          className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                            settings.activeTafsir === 'th_ibn_kathir'
                              ? 'bg-[var(--gold)] text-white'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          อิบนุกะษีร
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => jumpToReader(surahData.number, 1)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        เปิดโหมดคำแปลเต็มรูปแบบ →
                      </button>
                    </div>
                  </div>

                  {settings.activeTafsir === 'th_mokhtasar' ? (
                    <div className="space-y-3">
                      {surahData.ayahs.map((ayah) => (
                        <div
                          key={`taf-${surahData.number}-${ayah.number}`}
                          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--accent-text)]">
                              {surahData.number}:{ayah.number}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSelectAyah(ayah)}
                              className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                            >
                              เลือกอายะฮ์นี้
                            </button>
                          </div>
                          <p className="font-thai m-0 text-xs sm:text-sm font-medium text-[var(--text-secondary)]">
                            “{ayah.translations.th_kfgqpc}”
                          </p>
                          <div className="rounded-lg bg-[var(--gold-soft)]/45 p-2.5">
                            <p
                              className="font-thai m-0 text-[var(--text-primary)]"
                              style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                            >
                              {ayah.tafsir || TAFSIR_NOT_AVAILABLE_TH}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : loadingIbnKathir ? (
                    <div className="flex items-center justify-center py-10 text-sm text-[var(--text-muted)]">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      กำลังโหลดตัฟซีร อิบนุกะษีร...
                    </div>
                  ) : (() => {
                    const entries = getIbnKathirEntriesForSurah(
                      ibnKathirDataset,
                      surahData.number
                    );
                    const relatedArticles = getIbnKathirArticlesForSurah(
                      ibnKathirDataset,
                      surahData.number
                    );
                    const coverage = getIbnKathirSurahCoverage(
                      ibnKathirDataset,
                      surahData.number,
                      surahData.metadata.ayahCount
                    );

                    return (
                      <div className="space-y-3">
                        {relatedArticles.length > 0 && (
                          <div className="rounded-xl border border-[var(--gold)]/35 bg-[var(--gold-soft)]/45 p-3 space-y-2">
                            <div className="text-xs font-bold text-[var(--text-primary)]">
                              บทความที่เกี่ยวข้องกับซูเราะฮ์นี้:
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {relatedArticles.map((art) => (
                                <button
                                  key={art.id}
                                  type="button"
                                  onClick={() => jumpToTafsir({ articleId: art.id })}
                                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                                >
                                  {art.titleTh} →
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {entries.length === 0 ? (
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-5 space-y-3">
                            <p
                              className="font-thai m-0 font-medium text-[var(--text-primary)]"
                              style={{ fontSize: `${Math.max(14, settings.thaiFontSize)}px` }}
                            >
                              {TAFSIR_NOT_AVAILABLE_TH}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => updateSettings({ activeTafsir: 'th_mokhtasar' })}
                                className="rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 font-semibold text-[var(--accent-text)] hover:opacity-90"
                              >
                                สลับดูตัฟซีร อัล-มุคตะศ็อร
                              </button>
                              <button
                                type="button"
                                onClick={() => jumpToTafsir()}
                                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                เปิดหมวดบทความตัฟซีร อิบนุกะษีร →
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {entries.map((entry) => {
                              const anchorAyah = surahData.ayahs.find(
                                (a) => a.number === entry.fromAyah
                              );
                              return (
                                <div
                                  key={entry.id}
                                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 sm:p-4 space-y-3"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="rounded-md bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--text-primary)]">
                                      {surahData.number}:{entry.ayahLabel}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      {anchorAyah && (
                                        <button
                                          type="button"
                                          onClick={() => handleSelectAyah(anchorAyah)}
                                          className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                                        >
                                          เลือกอายะฮ์ที่ {entry.fromAyah}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          jumpToTafsir({
                                            surah: surahData.number,
                                            ayah: entry.fromAyah,
                                          })
                                        }
                                        className="text-[11px] font-semibold text-[var(--text-secondary)] hover:underline"
                                      >
                                        เปิดเต็มหน้า →
                                      </button>
                                    </div>
                                  </div>
                                  <div className="rounded-lg bg-[var(--gold-soft)]/35 p-3">
                                    <TafsirBlocksView
                                      blocks={entry.blocks}
                                      thaiFontSize={settings.thaiFontSize}
                                      arabicFontSize={settings.arabicFontSize}
                                      compact
                                    />
                                  </div>
                                </div>
                              );
                            })}

                            {coverage.missingRanges.length > 0 && (
                              <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-1.5">
                                <div className="text-xs font-bold text-[var(--text-primary)]">
                                  {surahData.number}:
                                  {formatMissingRangesLabel(coverage.missingRanges)} (อายะฮ์ที่{' '}
                                  {formatMissingRangesLabel(coverage.missingRanges)})
                                </div>
                                <p className="font-thai m-0 text-sm text-[var(--text-secondary)]">
                                  {TAFSIR_NOT_AVAILABLE_TH}
                                </p>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })()}
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {/* Selected Ayah Action Dock */}
      {selectedAyah && (
        <div className="sticky bottom-0 z-30 safe-bottom border-t border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-4 py-3 shadow-lg">
          <div className="mx-auto max-w-4xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                  {selectedAyah.surah}:{formatAyahSelectionLabel(effectiveSelectedNums)}
                </span>
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  {selectedAyah.surahNameTh}
                  {selectedAyah.surahNameEn && (
                    <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                      ({selectedAyah.surahNameEn})
                    </span>
                  )}
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  หน้า {selectedAyah.ayah.page ?? currentVisiblePage} • ญุซอ์{' '}
                  {selectedAyah.ayah.juz ?? currentJuzInView}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <ReciterSelector compact />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAyah(null);
                    setSelectedAyahNums([]);
                    setBookmarkPanelOpen(false);
                    setBookmarkRangeEndInput('');
                    setBookmarkRangeError(null);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  title="ปิดแถบเครื่องมืออายะฮ์"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() =>
                  playAyah(selectedAyah.surah, selectedAyah.ayah.number)
                }
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl px-3 font-semibold ${
                  currentSurah === selectedAyah.surah &&
                  currentAyah === selectedAyah.ayah.number &&
                  isPlaying
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                }`}
              >
                <Play className="h-3.5 w-3.5" />
                ฟังอายะฮ์นี้
              </button>

              {(() => {
                const sheikhTracks =
                  activeReciterId === 'sheikh-abdallah-humeid'
                    ? sheikhManifest?.surahs[String(selectedAyah.surah)] ?? []
                    : [];
                if (sheikhTracks.length > 0) {
                  return sheikhTracks.map((tr) => {
                    const playingThisTrack =
                      isPlaying && currentTrack?.id === tr.id;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() =>
                          playSurah(selectedAyah.surah, 'sheikh-abdallah-humeid', tr.id)
                        }
                        title={
                          tr.isFallback
                            ? `เสียงสำรอง: ${tr.fallbackReciterNameTh ?? 'เชค อะห์มัด บิน อะลี อัล-หุซัยฟีย์'} (${tr.fallbackReciterNameEn ?? 'Ahmad bin Ali Al-Hudhaify'})`
                            : undefined
                        }
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 font-medium ${
                          playingThisTrack
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                            : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5" />
                        ฟังทั้งซูเราะฮ์ ({tr.partLabel})
                      </button>
                    );
                  });
                }
                return (
                  <button
                    type="button"
                    onClick={() => playSurah(selectedAyah.surah)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-medium text-[var(--text-primary)]"
                  >
                    <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
                    ฟังทั้งซูเราะฮ์
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() =>
                  jumpToReader(selectedAyah.surah, selectedAyah.ayah.number)
                }
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-medium text-[var(--text-primary)]"
              >
                <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                เปิดในหน้าคำแปล
              </button>

              <button
                type="button"
                onClick={() =>
                  jumpToHifz(
                    selectedAyah.surah,
                    selectedAyah.ayah.number,
                    selectedAyah.ayah.number
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-medium text-[var(--text-primary)]"
              >
                <Brain className="h-3.5 w-3.5 text-[var(--accent)]" />
                โหมดท่องจำ
              </button>

              <button
                type="button"
                onClick={() => {
                  setBookmarkPanelOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      if (selectedAyahNums.length === 0) {
                        setSelectedAyahNums([selectedAyah.ayah.number]);
                      }
                      const existing = bookmarks.find((b) => b.id === selectedBookmarkId);
                      setMultiBookmarkNote(existing?.note ?? '');
                      setBookmarkRangeEndInput(
                        effectiveSelectedNums.length > 1
                          ? String(effectiveSelectedNums[effectiveSelectedNums.length - 1])
                          : ''
                      );
                      setBookmarkRangeError(null);
                    } else {
                      setBookmarkRangeEndInput('');
                      setBookmarkRangeError(null);
                    }
                    return next;
                  });
                }}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 font-medium ${
                  bookmarkPanelOpen || selectedAnyBookmarked
                    ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
                title="บุ๊กมาร์ก (เลือกได้หลายอายะฮ์)"
              >
                <Bookmark
                  className="h-3.5 w-3.5 text-[var(--gold)]"
                  fill={bookmarkPanelOpen || selectedAnyBookmarked ? 'currentColor' : 'none'}
                />
                {selectedSingleBookmarked
                  ? 'บุ๊กมาร์กแล้ว'
                  : selectedAnyBookmarked
                    ? 'อยู่ในบุ๊กมาร์ก'
                    : 'บุ๊กมาร์ก'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingQuranNote(
                    selectedAyahNotes.length === 1 ? selectedAyahNotes[0] : null
                  );
                  setNoteModalOpen(true);
                }}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 font-medium ${
                  selectedAyahNotes.length > 0
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
                title="จดโน้ตส่วนตัว / Reflection (ไม่ต้องบุ๊กมาร์กก็จดได้)"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span>
                  โน้ต / Reflection
                  {selectedAyahNotes.length > 0 ? ` (${selectedAyahNotes.length})` : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowBriefThai((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 font-medium ${
                  showBriefThai
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                <Languages className="h-3.5 w-3.5" />
                {showBriefThai ? 'ซ่อนคำแปลย่อ' : 'ดูคำแปลไทยย่อ'}
              </button>
            </div>

            {(bookmarkPanelOpen || effectiveSelectedNums.length > 1) && (() => {
              const minStartNum = effectiveSelectedNums[0] ?? selectedAyah.ayah.number;
              const rangePlaceholder =
                minStartNum < selectedSurahMaxAyah
                  ? `${minStartNum}–${selectedSurahMaxAyah}`
                  : String(selectedSurahMaxAyah);
              return (
                <div className="space-y-2 rounded-xl border border-[var(--gold)]/50 bg-[var(--gold-soft)]/35 p-2.5 text-xs">
                  {bookmarkRangeError && (
                    <div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--danger)]">
                      {bookmarkRangeError}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      เลือก {effectiveSelectedNums.length} อายะฮ์ (
                      {selectedAyah.surah}:{formatAyahSelectionLabel(effectiveSelectedNums)})
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-[var(--text-muted)]">ถึงอายะฮ์:</span>
                      <div className="flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 focus-within:border-[var(--accent)]">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={bookmarkRangeEndInput}
                          onChange={(e) => handleBookmarkRangeEndInputChange(e.target.value)}
                          placeholder={rangePlaceholder}
                          aria-label="ถึงอายะฮ์ที่"
                          className="min-h-[32px] w-20 bg-transparent px-1 text-center font-bold tabular-nums text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-muted)] focus:outline-none"
                        />
                        {bookmarkRangeEndInput !== '' && (
                          <button
                            type="button"
                            onClick={() => handleBookmarkRangeEndInputChange('')}
                            aria-label="ล้างอายะฮ์สิ้นสุด"
                            title="ล้าง"
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={multiBookmarkNote}
                      onChange={(e) => setMultiBookmarkNote(e.target.value)}
                      placeholder="โน้ตบุ๊กมาร์ก (ไม่บังคับ)..."
                      className="min-h-[32px] min-w-[160px] flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveMultiBookmark}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[var(--accent)] px-3 font-semibold text-white hover:bg-[var(--accent-hover)]"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      บันทึกบุ๊กมาร์ก ({effectiveSelectedNums.length} อายะฮ์)
                    </button>
                    {effectiveSelectedNums.length === 1 && selectedSingleBookmarked && (
                      <button
                        type="button"
                        onClick={() => {
                          removeBookmark(selectedBookmarkId);
                          setBookmarkPanelOpen(false);
                          setBookmarkRangeEndInput('');
                          setBookmarkRangeError(null);
                          setMultiBookmarkNote('');
                        }}
                        className="min-h-[32px] rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 font-semibold text-[var(--danger)]"
                      >
                        ลบบุ๊กมาร์ก
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-[var(--text-muted)]">สถานะท่องจำ:</span>
              {HIFZ_PILLS.map((pill) => {
                const active = selectedHifzStatus === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      if (selectedKey) setHifzStatus(selectedKey, pill.id);
                    }}
                    className={`rounded-lg border px-2.5 py-1 font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {selectedAyahNotes.length > 0 && (
              <div className="space-y-1.5">
                {selectedAyahNotes.map((qn) => (
                  <button
                    key={qn.id}
                    type="button"
                    onClick={() => {
                      setEditingQuranNote(qn);
                      setNoteModalOpen(true);
                    }}
                    className="flex w-full items-start justify-between gap-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/30 px-3 py-2 text-left text-xs hover:border-[var(--accent)]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-[11px] font-bold text-[var(--accent-text)] tabular-nums">
                        Reflection {qn.surah}:{formatAyahSelectionLabel(qn.ayahs)}
                      </div>
                      <div className="font-thai line-clamp-2 whitespace-pre-line text-[var(--text-primary)]">
                        {qn.content}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold text-[var(--accent)]">
                      แก้ไข
                    </span>
                  </button>
                ))}
              </div>
            )}

            {showBriefThai && (
              <div className="font-thai rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)]">
                {selectedAyah.ayah.translations.th_kfgqpc}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedAyah && (
        <QuranNoteModal
          open={noteModalOpen}
          surah={selectedAyah.surah}
          surahNameTh={selectedAyah.surahNameTh}
          maxAyah={selectedSurahMaxAyah}
          anchorAyah={selectedAyah.ayah.number}
          initialAyahs={effectiveSelectedNums}
          editingNote={editingQuranNote}
          existingAyahNotes={selectedAyahNotes}
          ayahPreviewText={selectedAyah.ayah.translations.th_kfgqpc}
          onSave={(payload) => {
            saveQuranNote(payload);
          }}
          onDelete={(id) => removeQuranNote(id)}
          onClose={() => {
            setNoteModalOpen(false);
            setEditingQuranNote(null);
          }}
        />
      )}

      <YouTubeClipsModal
        open={ytModalOpen}
        onClose={() => {
          setYtModalOpen(false);
          setEditingYtClip(null);
        }}
        currentSurah={selectedSurah}
        surahsIndex={surahsIndex}
        clips={allYtClips}
        activeClipId={activeYtClip?.id ?? null}
        initialEditingClip={editingYtClip}
        onSelectClip={handleSelectYtClip}
        onAddClip={(newClip) => {
          const isEdit = Boolean(editingYtClip && editingYtClip.id === newClip.id);
          const saved = addCustomYtClip(newClip);
          if (activeYtClip && activeYtClip.id === newClip.id) {
            const updatedView: YouTubeRecitationClipView = {
              ...(saved ?? newClip),
              isCustom: true,
            };
            setActiveYtClip(updatedView);
            if (updatedView.surah !== selectedSurah) {
              selectSurah(updatedView.surah, updatedView.ayah_start);
            } else {
              setYtActiveAyah(updatedView.ayah_start);
              setScrollToAyah(updatedView.ayah_start);
            }
          }
          setEditingYtClip(null);
          showYtToast(
            isEdit
              ? 'อัปเดตข้อมูลคลิป YouTube เรียบร้อยแล้ว'
              : syncConfig.enabled
                ? 'บันทึกคลิป YouTube ใหม่แล้ว และจะซิงก์ข้ามอุปกรณ์อัตโนมัติ'
                : 'บันทึกคลิป YouTube ใหม่ลงในเครื่องเรียบร้อยแล้ว'
          );
        }}
        onDeleteClip={(id) => {
          removeCustomYtClip(id);
          if (activeYtClip?.id === id) {
            setActiveYtClip(null);
            setShowYtClipTranslation(false);
          }
          showYtToast('ลบคลิปที่เลือกแล้ว');
        }}
      />

      {activeYtClip && (
        <YouTubeMushafPlayerBar
          clip={activeYtClip}
          surahNameTh={
            surahsByNum.get(activeYtClip.surah)?.nameTh ??
            `ซูเราะฮ์ที่ ${activeYtClip.surah}`
          }
          activeAyah={ytActiveAyah}
          focusMode={ytFocusMode}
          showTranslation={showYtClipTranslation}
          ayahWeights={ytAyahWeights}
          syncMode={ytSyncMode}
          syncDraft={ytSyncDraft}
          getCurrentTimeRef={ytGetCurrentTimeRef}
          onToggleSyncMode={handleToggleYtSyncMode}
          onCaptureSyncAyah={handleCaptureSyncAyah}
          onUndoSyncCue={() => setYtSyncDraft((prev) => prev.slice(0, -1))}
          onRemoveSyncCue={(idx) =>
            setYtSyncDraft((prev) => prev.filter((_, i) => i !== idx))
          }
          onClearSyncDraft={() => setYtSyncDraft([])}
          onSaveSyncTimeline={handleSaveYtSyncTimeline}
          onToggleFocusMode={() =>
            setYtFocusMode((m) => (m === 'focused' ? 'highlight-full' : 'focused'))
          }
          onToggleTranslation={() => setShowYtClipTranslation((v) => !v)}
          onOpenReader={handleOpenActiveYtClipInReader}
          onEditClip={handleEditActiveYtClip}
          onActiveAyahChange={handleYtActiveAyahChange}
          onMarkAyahsRead={(keys) => markAyahsRead(keys, { countReReads: true })}
          onToast={showYtToast}
          onClose={handleExitYtClip}
        />
      )}

      {ytToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-xl border border-[var(--accent)]/45 bg-[var(--bg-surface)] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] shadow-xl backdrop-blur-md"
        >
          {ytToast}
        </div>
      )}

      <ModalDialog
        open={ramadanSyncModalIntent !== null}
        onClose={() => setRamadanSyncModalIntent(null)}
        title="บันทึกหน้านี้ลงแผนรอมฎอน"
        subtitle={
          ramadanSyncModalIntent
            ? `หน้าปัจจุบันในมุศฮัฟคือ หน้า ${ramadanSyncModalIntent.page} (น้อยกว่ายอดเดิมในรอบนี้)`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        {ramadanSyncModalIntent && (
          <div className="space-y-3 text-xs sm:text-sm">
            <p className="text-[var(--text-secondary)]">
              เลือกความหมายที่ต้องการบันทึก เพื่อไม่ให้ยอดรอบที่ผ่านมาสูญหาย:
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  updateRamadanKhatm((prev) =>
                    applyMushafPageToRamadan(
                      prev,
                      ramadanSyncModalIntent.page,
                      'next_round',
                      effectiveRamadanDateKey,
                      ramadanSchedule,
                      Date.now(),
                      effectiveRamadanOverrideDay
                    )
                  );
                  setRamadanSyncModalIntent(null);
                  showYtToast(
                    `🏆 บันทึกขึ้นรอบที่ ${ramadanSyncModalIntent.currentRounds + 2} (หน้า ${ramadanSyncModalIntent.page}) แล้ว`
                  );
                }}
                className="flex w-full items-center justify-between rounded-xl border border-[var(--gold)]/50 bg-[var(--gold-soft)]/70 px-3.5 py-2.5 text-left font-bold text-[var(--text-primary)] hover:opacity-90"
              >
                <span>
                  ขึ้นรอบที่ {ramadanSyncModalIntent.currentRounds + 2} (อ่านต่อจากรอบก่อน)
                </span>
                <span className="text-xs tabular-nums">
                  รวม {ramadanSyncModalIntent.nextRoundTotal.toLocaleString()} หน้า
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  updateRamadanKhatm((prev) =>
                    applyMushafPageToRamadan(
                      prev,
                      ramadanSyncModalIntent.page,
                      'current_round',
                      effectiveRamadanDateKey,
                      ramadanSchedule,
                      Date.now(),
                      effectiveRamadanOverrideDay
                    )
                  );
                  setRamadanSyncModalIntent(null);
                  showYtToast(
                    `🌙 อัปเดตรอบที่ ${ramadanSyncModalIntent.currentRounds + 1} เป็นหน้า ${ramadanSyncModalIntent.page} แล้ว`
                  );
                }}
                className="flex w-full items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
              >
                <span>
                  แก้ไขยอดในรอบที่ {ramadanSyncModalIntent.currentRounds + 1} เป็นหน้า{' '}
                  {ramadanSyncModalIntent.page}
                </span>
                <span className="text-xs tabular-nums text-[var(--text-muted)]">
                  รวม {ramadanSyncModalIntent.currentRoundTotal.toLocaleString()} หน้า
                </span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
