import {
  Bookmark,
  BookOpenText,
  BookText,
  Brain,
  Check,
  CheckCircle2,
  Columns2,
  ExternalLink,
  FileText,
  Headphones,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Moon,
  MoveHorizontal,
  Pencil,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
  SwatchBook,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useAudio } from '../../context/AudioContext';
import { useHeaderSlot } from '../../context/HeaderSlotContext';
import {
  buildQuranBookmarkItem,
  formatAyahSelectionLabel,
  getBookmarkAyahs,
  normalizeAyahNumbers,
} from '../../lib/bookmarks';
import {
  getEnglishTranslation,
  getMushafQcfPages,
  getSurah,
  getTafsirIbnKathirTh,
} from '../../lib/dataLoader';
import {
  ensureQcfPageFont,
  getQcfFontFamily,
  isQcfPageFontLoaded,
} from '../../lib/qcfFontLoader';
import {
  computeScrollTopForTarget,
  pickCurrentReadingAyah,
} from '../../lib/readingScroll';
import { useAyahViewportTracker } from '../../lib/readingTracker';
import { parseSurahAyahQuery } from '../../lib/surahSearch';
import { parseAndValidateAyahRange } from '../../lib/ytRecitations';
import {
  TAFSIR_NOT_AVAILABLE_TH,
  findIbnKathirAyahEntry,
  getIbnKathirArticlesForSurah,
  getIbnKathirSurahCoverage,
} from '../../lib/tafsirIbnKathir';
import type {
  AyahData,
  EnglishTranslationKey,
  EnglishTranslationPayload,
  QcfPageData,
  QuranNote,
  SurahPayload,
  TafsirIbnKathirDataset,
  ThemeMode,
  TranslationKey,
} from '../../types/models';
import { QuranHeaderBar } from '../quran/QuranHeaderBar';
import { QuranNoteModal } from '../quran/QuranNoteModal';
import { ReciterSelector } from '../shared/ReciterSelector';
import { SurahAyahJumpCard } from '../shared/SurahAyahJumpCard';
import { TafsirBlocksView } from '../tafsir/TafsirBlocksView';

const THEME_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'parchment', label: 'กระดาษ', icon: SwatchBook },
  { id: 'light', label: 'สว่าง', icon: Sun },
  { id: 'night', label: 'กลางคืน', icon: Moon },
];

const ENGLISH_TRANSLATION_OPTIONS: Array<{
  id: EnglishTranslationKey;
  label: string;
}> = [
  { id: 'en_saheeh', label: 'EN: Saheeh International' },
  { id: 'en_rowwad', label: 'EN: Rowwad Center' },
  { id: 'en_hilali_khan', label: 'EN: Hilali & Khan' },
];

const JUZ_START_MAP: Array<{ juz: number; surah: number; ayah: number }> = [
  { juz: 1, surah: 1, ayah: 1 },
  { juz: 2, surah: 2, ayah: 142 },
  { juz: 3, surah: 2, ayah: 253 },
  { juz: 4, surah: 3, ayah: 93 },
  { juz: 5, surah: 4, ayah: 24 },
  { juz: 6, surah: 4, ayah: 148 },
  { juz: 7, surah: 5, ayah: 82 },
  { juz: 8, surah: 6, ayah: 111 },
  { juz: 9, surah: 7, ayah: 88 },
  { juz: 10, surah: 8, ayah: 41 },
  { juz: 11, surah: 9, ayah: 93 },
  { juz: 12, surah: 11, ayah: 6 },
  { juz: 13, surah: 12, ayah: 53 },
  { juz: 14, surah: 15, ayah: 1 },
  { juz: 15, surah: 17, ayah: 1 },
  { juz: 16, surah: 18, ayah: 75 },
  { juz: 17, surah: 21, ayah: 1 },
  { juz: 18, surah: 23, ayah: 1 },
  { juz: 19, surah: 25, ayah: 21 },
  { juz: 20, surah: 27, ayah: 56 },
  { juz: 21, surah: 29, ayah: 46 },
  { juz: 22, surah: 33, ayah: 31 },
  { juz: 23, surah: 36, ayah: 28 },
  { juz: 24, surah: 39, ayah: 32 },
  { juz: 25, surah: 41, ayah: 47 },
  { juz: 26, surah: 46, ayah: 1 },
  { juz: 27, surah: 51, ayah: 31 },
  { juz: 28, surah: 58, ayah: 1 },
  { juz: 29, surah: 67, ayah: 1 },
  { juz: 30, surah: 78, ayah: 1 },
];

function toArabicDigits(n: number): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(n)
    .split('')
    .map((d) => digits[Number(d)] ?? d)
    .join('');
}

export function ReaderView() {
  const {
    settings,
    updateSettings,
    setQuranViewMode,
    isFullscreen,
    toggleFullscreen,
    isFullWidth,
    toggleFullWidth,
    surahsIndex,
    lastRead,
    updateLastRead,
    isBookmarked,
    isQuranAyahBookmarked,
    getQuranBookmarksForAyah,
    saveBookmark,
    removeBookmark,
    bookmarks,
    updateBookmarkNote,
    getQuranNotesForAyah,
    saveQuranNote,
    removeQuranNote,
    getHifzStatus,
    isAyahRead,
    markAyahsRead,
    markSurahRead,
    readerTarget,
    jumpToReader,
    jumpToMushaf,
    jumpToHifz,
    jumpToTafsir,
  } = useApp();

  const {
    playSurah,
    playAyah,
    currentSurah,
    currentAyah,
    currentTrack,
    isPlaying,
    sheikhManifest,
    activeReciterId,
  } = useAudio();

  const [selectedSurah, setSelectedSurah] = useState<number>(
    () => readerTarget?.surah ?? (lastRead.surah || 1)
  );
  const [surahData, setSurahData] = useState<SurahPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [qcfPages, setQcfPages] = useState<QcfPageData[] | null>(null);
  const [qcfFontTick, setQcfFontTick] = useState(0);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [gearOpen, setGearOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlySheikhAudio, setOnlySheikhAudio] = useState(false);
  const { chromeHidden } = useHeaderSlot();

  const [openTafsirAyahs, setOpenTafsirAyahs] = useState<Set<number>>(new Set());
  const [noteModalState, setNoteModalState] = useState<{
    anchorAyah: number;
    initialAyahs?: number[];
    editingNote?: QuranNote | null;
    previewText?: string;
  } | null>(null);
  const [scrollToAyah, setScrollToAyah] = useState<number | null>(
    () => readerTarget?.ayah ?? null
  );
  const [focusedAyah, setFocusedAyah] = useState<number | null>(
    () => readerTarget?.ayah ?? null
  );

  const [bookmarkComposerOpen, setBookmarkComposerOpen] = useState(false);
  const [selectedBookmarkAyahs, setSelectedBookmarkAyahs] = useState<number[]>([]);
  const [rangeStartInput, setRangeStartInput] = useState('');
  const [rangeEndInput, setRangeEndInput] = useState('');
  const [bookmarkRangeError, setBookmarkRangeError] = useState<string | null>(null);
  const [multiBookmarkNote, setMultiBookmarkNote] = useState('');
  const [highlightedAyahs, setHighlightedAyahs] = useState<Set<number>>(() =>
    readerTarget?.highlightAyahs && readerTarget.highlightAyahs.length > 0
      ? new Set(readerTarget.highlightAyahs)
      : new Set()
  );
  const [englishPayload, setEnglishPayload] = useState<EnglishTranslationPayload | null>(null);
  const [loadingEnglish, setLoadingEnglish] = useState(false);
  const [ibnKathirDataset, setIbnKathirDataset] = useState<TafsirIbnKathirDataset | null>(null);
  const [loadingIbnKathir, setLoadingIbnKathir] = useState(false);

  const ayahRefs = useRef<Map<number, HTMLElement>>(new Map());
  const pinnedTargetRef = useRef<{ surah: number; ayah: number } | null>(
    readerTarget ? { surah: readerTarget.surah, ayah: readerTarget.ayah } : null
  );
  const activeJumpRef = useRef<{ surah: number; ayah: number; deadline: number } | null>(null);
  const jumpCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    getMushafQcfPages()
      .then((pages) => {
        if (active) setQcfPages(pages);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const { surahQcfMap, surahQcfPages } = useMemo(() => {
    const map = new Map<number, Array<{ page: number; code: string; isEnd: 0 | 1 }>>();
    const pages: number[] = [];
    if (!qcfPages) return { surahQcfMap: map, surahQcfPages: pages };
    for (const pageObj of qcfPages) {
      let pageUsed = false;
      for (const lineItem of pageObj.lines) {
        if (lineItem.t !== 'words') continue;
        for (const [sNum, aNum, isEnd, code] of lineItem.w) {
          if (sNum !== selectedSurah) continue;
          pageUsed = true;
          let arr = map.get(aNum);
          if (!arr) {
            arr = [];
            map.set(aNum, arr);
          }
          arr.push({ page: pageObj.p, code, isEnd });
        }
      }
      if (pageUsed) pages.push(pageObj.p);
    }
    return { surahQcfMap: map, surahQcfPages: pages };
  }, [qcfPages, selectedSurah]);

  useEffect(() => {
    if (surahQcfPages.length === 0) return;
    let active = true;
    const missing = surahQcfPages.filter((p) => !isQcfPageFontLoaded(p));
    if (missing.length === 0) return;

    (async () => {
      const firstBatch = missing.slice(0, 2);
      await Promise.all(firstBatch.map((p) => ensureQcfPageFont(p).catch(() => undefined)));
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
  }, [surahQcfPages]);

  useEffect(() => {
    if (!settings.compareTranslations) return;
    let active = true;
    setLoadingEnglish(true);
    getEnglishTranslation(settings.englishTranslation)
      .then((payload) => {
        if (!active) return;
        setEnglishPayload(payload);
        setLoadingEnglish(false);
      })
      .catch(() => {
        if (active) setLoadingEnglish(false);
      });
    return () => {
      active = false;
    };
  }, [settings.compareTranslations, settings.englishTranslation]);

  useEffect(() => {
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
  }, [ibnKathirDataset]);

  useAyahViewportTracker(
    settings.autoTrackReading && !loading && Boolean(surahData),
    selectedSurah,
    ayahRefs,
    `${selectedSurah}:${surahData?.ayahs.length ?? 0}`,
    markAyahsRead,
    3000
  );

  const clearJumpStabilizer = useCallback(() => {
    if (jumpCleanupRef.current) {
      jumpCleanupRef.current();
      jumpCleanupRef.current = null;
    }
  }, []);

  const alignTargetAyah = useCallback((ayahNum: number) => {
    const el = ayahRefs.current.get(ayahNum);
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    if (Math.abs(rect.top - 80) > 6) {
      window.scrollTo({
        top: computeScrollTopForTarget(window.scrollY, rect.top, 80),
        behavior: 'auto',
      });
    }
  }, []);

  // Abort automatic scroll stabilization and pinning immediately on user scroll input
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cancelOnUserScroll = () => {
      clearJumpStabilizer();
      activeJumpRef.current = null;
      pinnedTargetRef.current = null;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'PageUp' ||
        e.key === 'PageDown' ||
        e.key === ' '
      ) {
        cancelOnUserScroll();
      }
    };
    window.addEventListener('wheel', cancelOnUserScroll, { passive: true });
    window.addEventListener('touchstart', cancelOnUserScroll, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('wheel', cancelOnUserScroll);
      window.removeEventListener('touchstart', cancelOnUserScroll);
      window.removeEventListener('keydown', onKeyDown);
      clearJumpStabilizer();
    };
  }, [clearJumpStabilizer]);

  // Handle cross-module jumps into Reader
  useEffect(() => {
    if (readerTarget) {
      setSelectedSurah(readerTarget.surah);
      setScrollToAyah(readerTarget.ayah);
      setFocusedAyah(readerTarget.ayah);
      pinnedTargetRef.current = { surah: readerTarget.surah, ayah: readerTarget.ayah };
      updateLastRead(readerTarget.surah, readerTarget.ayah);
      setHighlightedAyahs(
        readerTarget.highlightAyahs && readerTarget.highlightAyahs.length > 0
          ? new Set(readerTarget.highlightAyahs)
          : new Set()
      );
    }
  }, [readerTarget, updateLastRead]);

  // Load Surah JSON
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setOpenTafsirAyahs(new Set());
    setSelectedBookmarkAyahs([]);
    setMultiBookmarkNote('');
    setBookmarkComposerOpen(false);
    setRangeStartInput('');
    setRangeEndInput('');
    setBookmarkRangeError(null);
    if (pinnedTargetRef.current?.surah !== selectedSurah) {
      pinnedTargetRef.current = null;
      activeJumpRef.current = null;
      setFocusedAyah(null);
    }
    setHighlightedAyahs((prev) =>
      readerTarget && readerTarget.surah === selectedSurah ? prev : new Set()
    );
    getSurah(selectedSurah)
      .then((payload) => {
        if (!active) return;
        setSurahData(payload);
        setLoading(false);
        const targetAyah =
          pinnedTargetRef.current?.surah === selectedSurah
            ? pinnedTargetRef.current.ayah
            : 1;
        updateLastRead(selectedSurah, targetAyah);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'โหลดข้อมูลซูเราะฮ์ไม่สำเร็จ');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSurah, updateLastRead]);

  // Layout-stabilized instant scroll to target Ayah (handles content-visibility: auto & QCF fonts)
  useEffect(() => {
    if (scrollToAyah === null || loading || surahData?.number !== selectedSurah) return;
    const targetAyah = scrollToAyah;
    clearJumpStabilizer();
    activeJumpRef.current = {
      surah: selectedSurah,
      ayah: targetAyah,
      deadline: Date.now() + 2000,
    };

    alignTargetAyah(targetAyah);
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      alignTargetAyah(targetAyah);
      raf2 = window.requestAnimationFrame(() => {
        alignTargetAyah(targetAyah);
      });
    });
    const timer = window.setTimeout(() => {
      alignTargetAyah(targetAyah);
    }, 140);

    jumpCleanupRef.current = () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
    };

    setScrollToAyah(null);
  }, [scrollToAyah, loading, surahData, selectedSurah, alignTargetAyah, clearJumpStabilizer]);

  // Re-align jumped target Ayah if QCF V2 page fonts finish loading shortly after jump
  useEffect(() => {
    const activeJump = activeJumpRef.current;
    if (
      !activeJump ||
      activeJump.surah !== selectedSurah ||
      Date.now() > activeJump.deadline
    ) {
      return;
    }
    alignTargetAyah(activeJump.ayah);
  }, [qcfFontTick, selectedSurah, alignTargetAyah]);

  // Smoothly follow currently playing audio Ayah when no manual jump is active
  useEffect(() => {
    if (loading || activeJumpRef.current) return;
    if (currentSurah !== selectedSurah || currentAyah === null) return;
    const el = ayahRefs.current.get(currentAyah);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [currentSurah, currentAyah, selectedSurah, loading]);

  const sheikhCount = useMemo(
    () => surahsIndex.filter((s) => s.hasSheikhAbdallahAudio).length,
    [surahsIndex]
  );

  const surahAyahLookup = useMemo(
    () => parseSurahAyahQuery(searchQuery, surahsIndex),
    [searchQuery, surahsIndex]
  );

  const filteredSurahs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return surahsIndex.filter((s) => {
      if (onlySheikhAudio && !s.hasSheikhAbdallahAudio) return false;
      if (!q) return true;
      return (
        String(s.number) === q ||
        s.nameTh.toLowerCase().includes(q) ||
        s.meaningTh.toLowerCase().includes(q) ||
        s.nameEn.toLowerCase().includes(q) ||
        s.nameAr.includes(searchQuery.trim())
      );
    });
  }, [surahsIndex, searchQuery, onlySheikhAudio]);

  const activeThaiTranslation: TranslationKey =
    settings.activeTranslations[0] === 'th_rowwad' ? 'th_rowwad' : 'th_kfgqpc';

  const selectThaiTranslation = (key: TranslationKey) => {
    updateSettings({ activeTranslations: [key] });
  };

  const toggleEnglishCompare = () => {
    updateSettings({ compareTranslations: !settings.compareTranslations });
  };

  const toggleTafsir = (ayahNum: number) => {
    setOpenTafsirAyahs((prev) => {
      const next = new Set(prev);
      if (next.has(ayahNum)) next.delete(ayahNum);
      else next.add(ayahNum);
      return next;
    });
  };

  const currentMeta =
    surahsIndex.find((s) => s.number === selectedSurah) ?? surahData?.metadata;

  const handleBookmarkAyah = (ayah: AyahData) => {
    if (!surahData) return;
    if (bookmarkComposerOpen) {
      setSelectedBookmarkAyahs((prev) => {
        const next = prev.includes(ayah.number)
          ? prev.filter((n) => n !== ayah.number)
          : normalizeAyahNumbers([...prev, ayah.number]);
        if (next.length === 0) {
          setBookmarkComposerOpen(false);
        }
        return next;
      });
      return;
    }
    const existing = bookmarks.find(
      (b) => b.id === `quran:${surahData.number}:${ayah.number}`
    );
    setSelectedBookmarkAyahs([ayah.number]);
    setRangeStartInput(String(ayah.number));
    setRangeEndInput('');
    setBookmarkRangeError(null);
    setMultiBookmarkNote(existing?.note ?? '');
    setBookmarkComposerOpen(true);
    updateLastRead(surahData.number, ayah.number);
  };

  const toggleSelectBookmarkAyah = (ayahNum: number) => {
    setSelectedBookmarkAyahs((prev) => {
      const next = prev.includes(ayahNum)
        ? prev.filter((n) => n !== ayahNum)
        : normalizeAyahNumbers([...prev, ayahNum]);
      if (next.length === 0) {
        setBookmarkComposerOpen(false);
      }
      return next;
    });
  };

  const applyRangeSelection = () => {
    const maxCount = currentMeta?.ayahCount ?? surahData?.ayahs.length ?? 1;
    const validated = parseAndValidateAyahRange(rangeStartInput, rangeEndInput, maxCount);
    if (!validated.ok) {
      setBookmarkRangeError(validated.error);
      return;
    }
    setBookmarkRangeError(null);
    const range: number[] = [];
    for (let a = validated.ayahStart; a <= validated.ayahEnd; a++) range.push(a);
    setSelectedBookmarkAyahs((prev) => normalizeAyahNumbers([...prev, ...range]));
  };

  const handleSaveMultiBookmark = () => {
    if (!surahData || selectedBookmarkAyahs.length === 0) return;
    const maxCount = currentMeta?.ayahCount ?? surahData.ayahs.length ?? 1;
    let targetAyahs = selectedBookmarkAyahs;
    if (rangeEndInput.trim() !== '') {
      const validated = parseAndValidateAyahRange(rangeStartInput, rangeEndInput, maxCount);
      if (!validated.ok) {
        setBookmarkRangeError(validated.error);
        return;
      }
      const range: number[] = [];
      for (let a = validated.ayahStart; a <= validated.ayahEnd; a++) range.push(a);
      targetAyahs = normalizeAyahNumbers([...selectedBookmarkAyahs, ...range]);
    }
    const norm = normalizeAyahNumbers(targetAyahs);
    const displayNameTh = currentMeta?.nameTh ?? surahData.metadata.nameTh;
    const firstAyah = surahData.ayahs.find((a) => a.number === norm[0]);
    const payload = buildQuranBookmarkItem({
      surah: surahData.number,
      surahNameTh: displayNameTh,
      ayahs: norm,
      subtitle: (firstAyah?.translations.th_kfgqpc ?? '').slice(0, 80),
      note: multiBookmarkNote.trim(),
    });
    saveBookmark(payload);
    updateLastRead(surahData.number, norm[0]);
    setSelectedBookmarkAyahs([]);
    setRangeStartInput('');
    setRangeEndInput('');
    setBookmarkRangeError(null);
    setMultiBookmarkNote('');
    setBookmarkComposerOpen(false);
  };

  useEffect(() => {
    if (!sidebarOpen && !gearOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
        setGearOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen, gearOpen]);

  const getVisibleAyahNumber = (): number => {
    const fallbackAyah = lastRead.surah === selectedSurah ? lastRead.ayah : 1;
    const pinnedAyah =
      pinnedTargetRef.current?.surah === selectedSurah ? pinnedTargetRef.current.ayah : null;
    if (typeof window === 'undefined' || ayahRefs.current.size === 0) {
      return pinnedAyah ?? fallbackAyah;
    }
    const rects = Array.from(ayahRefs.current.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([ayah, el]) => {
        const rect = el.getBoundingClientRect();
        return { ayah, top: rect.top, bottom: rect.bottom };
      });
    return pickCurrentReadingAyah({
      rects,
      scrollY: window.scrollY,
      viewportHeight: window.innerHeight,
      pinnedAyah,
      fallbackAyah,
    });
  };

  return (
    <div className="flex min-w-0 flex-1">
      <QuranHeaderBar
        mode="reader"
        surahLabel={
          currentMeta
            ? `${currentMeta.number}. ${currentMeta.nameTh}`
            : `ซูเราะฮ์ที่ ${selectedSurah}`
        }
        prevDisabled={selectedSurah <= 1}
        nextDisabled={selectedSurah >= 114}
        prevTitle="ซูเราะฮ์ก่อนหน้า"
        nextTitle="ซูเราะฮ์ถัดไป"
        onPrev={() => setSelectedSurah((n) => Math.max(1, n - 1))}
        onNext={() => setSelectedSurah((n) => Math.min(114, n + 1))}
        onOpenSurahPicker={() => {
          setGearOpen(false);
          setSidebarOpen((v) => !v);
        }}
        onSelectDashboard={() => setQuranViewMode('dashboard')}
        onSelectRamadan={() => setQuranViewMode('ramadan')}
        onSelectReader={() => undefined}
        onSelectMushaf={() =>
          jumpToMushaf({ surah: selectedSurah, ayah: getVisibleAyahNumber() })
        }
        onOpenSettings={() => {
          setSidebarOpen(false);
          setGearOpen((v) => !v);
        }}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        settingsOpen={gearOpen}
        hasActiveBadge={settings.compareTranslations}
      />

      {/* Fullscreen Floating Controls */}
      {isFullscreen && (
        <div
          className={`fixed right-3 top-3 z-40 safe-top flex items-center gap-1.5 transition-opacity duration-200 ${
            chromeHidden && !gearOpen && !sidebarOpen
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
              setSidebarOpen(false);
              setGearOpen((v) => !v);
            }}
            aria-label="ตั้งค่าการอ่าน"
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

      {/* Surah Selector Slide-Over Drawer (opened by clicking Surah name in header) */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="ปิดรายชื่อซูเราะฮ์"
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
          />

          <aside className="relative z-10 flex h-full w-80 max-w-[85vw] shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl safe-top safe-bottom">
            <div className="space-y-2.5 border-b border-[var(--border-color)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  เลือกซูเราะฮ์ (114)
                </span>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  aria-label="ปิดหน้าต่างเลือกซูเราะฮ์"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && surahAyahLookup.kind === 'valid') {
                      e.preventDefault();
                      jumpToReader(surahAyahLookup.surah.number, surahAyahLookup.ayah);
                      setSidebarOpen(false);
                      setSearchQuery('');
                    }
                  }}
                  placeholder="ค้นหาชื่อซูเราะฮ์ / เลข หรือ ซูเราะฮ์:อายะฮ์ (เช่น 2:285)..."
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOnlySheikhAudio((v) => !v)}
                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    onlySheikhAudio
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  เฉพาะมีเสียงเชคฯ ({sheikhCount})
                </button>

                <select
                  aria-label="ข้ามไปจุซอ์"
                  defaultValue=""
                  onChange={(e) => {
                    const juzNum = Number(e.target.value);
                    const entry = JUZ_START_MAP.find((j) => j.juz === juzNum);
                    if (entry) {
                      setSelectedSurah(entry.surah);
                      setScrollToAyah(entry.ayah);
                      setSidebarOpen(false);
                    }
                    e.target.value = '';
                  }}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="" disabled>
                    ข้ามไปจุซอ์...
                  </option>
                  {JUZ_START_MAP.map((j) => (
                    <option key={j.juz} value={j.juz}>
                      จุซอ์ {j.juz} ({j.surah}:{j.ayah})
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
                  setSidebarOpen(false);
                  setSearchQuery('');
                }}
              />
              {filteredSurahs.map((s) => {
                const active = s.number === selectedSurah;
                return (
                  <button
                    key={s.number}
                    type="button"
                    onClick={() => {
                      setSelectedSurah(s.number);
                      setSidebarOpen(false);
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
                          {s.nameEn} • {s.meaningTh} • {s.ayahCount} อายะฮ์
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
            aria-label="ปิดเมนูตั้งค่าการอ่าน"
            onClick={() => setGearOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
          />

          <aside
            className="relative z-10 flex h-full w-80 max-w-[88vw] shrink-0 flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl safe-top safe-bottom"
            aria-label="ตั้งค่าการอ่านอัลกุรอาน"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  ตัวเลือกการอ่าน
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

              {/* Font Sizes */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    ขนาดตัวอักษรอาหรับ
                  </span>
                  <div className="flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          arabicFontSize: Math.max(20, settings.arabicFontSize - 2),
                        })
                      }
                      className="min-h-[34px] px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      ع-
                    </button>
                    <span className="px-2 tabular-nums text-[var(--text-muted)]">
                      {settings.arabicFontSize}px
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          arabicFontSize: Math.min(48, settings.arabicFontSize + 2),
                        })
                      }
                      className="min-h-[34px] px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      ع+
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    ขนาดตัวอักษรคำแปลไทย
                  </span>
                  <div className="flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          thaiFontSize: Math.max(13, settings.thaiFontSize - 1),
                        })
                      }
                      className="min-h-[34px] px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      ก-
                    </button>
                    <span className="px-2 tabular-nums text-[var(--text-muted)]">
                      {settings.thaiFontSize}px
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          thaiFontSize: Math.min(26, settings.thaiFontSize + 1),
                        })
                      }
                      className="min-h-[34px] px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      ก+
                    </button>
                  </div>
                </div>
              </div>

              {/* Thai Translation */}
              <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">
                  สำนวนคำแปลภาษาไทย
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectThaiTranslation('th_kfgqpc')}
                    className={`flex min-h-[38px] items-center justify-between rounded-xl border px-3 font-medium transition-colors ${
                      activeThaiTranslation === 'th_kfgqpc'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>กษัตริย์ฟะฮัดฯ (สมาคมศิษย์เก่าฯ)</span>
                    {activeThaiTranslation === 'th_kfgqpc' && <Check className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectThaiTranslation('th_rowwad')}
                    className={`flex min-h-[38px] items-center justify-between rounded-xl border px-3 font-medium transition-colors ${
                      activeThaiTranslation === 'th_rowwad'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>ศูนย์แปลร็อยวาด (Rowwad)</span>
                    {activeThaiTranslation === 'th_rowwad' && <Check className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Thai Tafsir Source */}
              <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">
                  ตัฟซีรภาษาไทย (คำอธิบายอายะฮ์)
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateSettings({ activeTafsir: 'th_mokhtasar' })}
                    className={`flex min-h-[38px] items-center justify-between rounded-xl border px-3 font-medium transition-colors ${
                      settings.activeTafsir === 'th_mokhtasar'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>อัล-มุคตะศ็อร (ครบ 114 ซูเราะฮ์)</span>
                    {settings.activeTafsir === 'th_mokhtasar' && <Check className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ activeTafsir: 'th_ibn_kathir' })}
                    className={`flex min-h-[38px] items-center justify-between rounded-xl border px-3 font-medium transition-colors ${
                      settings.activeTafsir === 'th_ibn_kathir'
                        ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>อิบนุกะษีร (almustofasite)</span>
                    {settings.activeTafsir === 'th_ibn_kathir' && <Check className="h-4 w-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGearOpen(false);
                    jumpToTafsir();
                  }}
                  className="flex min-h-[36px] w-full items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                >
                  <span>เปิดหมวดบทความตัฟซีร อิบนุกะษีร</span>
                  <span>→</span>
                </button>
              </div>

              {/* English Compare & Footnotes */}
              <div className="space-y-2.5 border-t border-[var(--border-color)] pt-4">
                <button
                  type="button"
                  onClick={toggleEnglishCompare}
                  className={`flex min-h-[40px] w-full items-center justify-between rounded-xl border px-3 font-medium ${
                    settings.compareTranslations
                      ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)] font-semibold'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Columns2 className="h-4 w-4" />
                    เทียบคำแปลภาษาอังกฤษ
                  </span>
                  <span>{settings.compareTranslations ? 'เปิด' : 'ปิด'}</span>
                </button>

                {settings.compareTranslations && (
                  <select
                    aria-label="เลือกสำนวนแปลภาษาอังกฤษ"
                    value={settings.englishTranslation}
                    onChange={(e) =>
                      updateSettings({
                        englishTranslation: e.target.value as EnglishTranslationKey,
                      })
                    }
                    className="min-h-[38px] w-full rounded-xl border border-[var(--gold)]/60 bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {ENGLISH_TRANSLATION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => updateSettings({ showFootnotes: !settings.showFootnotes })}
                  className={`flex min-h-[40px] w-full items-center justify-between rounded-xl border px-3 font-medium ${
                    settings.showFootnotes
                      ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]/70 text-[var(--accent-text)] font-semibold'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    แสดงเชิงอรรถ
                  </span>
                  <span>{settings.showFootnotes ? 'เปิด' : 'ปิด'}</span>
                </button>
              </div>

              {/* Reciter */}
              <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">นักอ่านเสียง</div>
                <ReciterSelector />
              </div>

              {/* Tools: Fullscreen */}
              <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">เครื่องมือ</div>
                <button
                  type="button"
                  onClick={() => {
                    setGearOpen(false);
                    toggleFullscreen();
                  }}
                  className={`flex min-h-[40px] w-full items-center justify-between rounded-xl border px-3 font-medium transition-colors ${
                    isFullscreen
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {isFullscreen ? (
                      <Minimize2 className="h-4 w-4" />
                    ) : (
                      <Maximize2 className="h-4 w-4" />
                    )}
                    {isFullscreen ? 'ออกจากโหมดเต็มจอ' : 'โหมดอ่านเต็มจอ'}
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Reader Pane */}
      <section className="flex min-w-0 flex-1 flex-col">
        {/* Native-Scrolling Ayahs Container */}
        <div className="py-3 sm:py-5">
          <div
            className={`reading-container ${
              isFullscreen && isFullWidth ? 'is-full-width' : ''
            } space-y-4`}
          >
            {/* Resume Last Read Pill */}
            {(lastRead.surah !== selectedSurah || lastRead.ayah > 1) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs shadow-sm">
                <span className="text-[var(--text-secondary)]">
                  ตำแหน่งอ่านล่าสุดของคุณ: ซูเราะฮ์ที่{' '}
                  <strong className="text-[var(--text-primary)]">
                    {lastRead.surah}:{lastRead.ayah}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSurah(lastRead.surah);
                    setScrollToAyah(lastRead.ayah);
                  }}
                  className="rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 font-semibold text-[var(--accent-text)] hover:opacity-90"
                >
                  กลับไปจุดเดิม
                </button>
              </div>
            )}

            {/* Surah Hero Card */}
            {currentMeta && (
              <div className="reading-hero rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                        ซูเราะฮ์ที่ {currentMeta.number}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {currentMeta.revelationType === 'Meccan' ? 'มักกียะฮ์' : 'มะดะนียะฮ์'} •{' '}
                        {currentMeta.ayahCount} อายะฮ์
                        {currentMeta.startPage
                          ? ` • หน้า ${currentMeta.startPage}${
                              currentMeta.endPage && currentMeta.endPage !== currentMeta.startPage
                                ? `–${currentMeta.endPage}`
                                : ''
                            }`
                          : ''}
                      </span>
                      {currentMeta.hasSheikhAbdallahAudio && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]">
                          <Headphones className="h-3 w-3 text-[var(--gold)]" />
                          มีเสียงเชค อับดุลลอฮ์ ({currentMeta.sheikhTrackCount} ไฟล์)
                        </span>
                      )}
                      {(() => {
                        if (!ibnKathirDataset) return null;
                        const cov = getIbnKathirSurahCoverage(
                          ibnKathirDataset,
                          currentMeta.number,
                          currentMeta.ayahCount
                        );
                        const relArts = getIbnKathirArticlesForSurah(
                          ibnKathirDataset,
                          currentMeta.number
                        );
                        if (cov.coveredAyahs === 0 && relArts.length === 0) return null;
                        const label =
                          cov.coveredAyahs > 0
                            ? cov.coveredAyahs >= currentMeta.ayahCount
                              ? `ตัฟซีร อิบนุกะษีร (ครบ ${cov.coveredAyahs} อายะฮ์)`
                              : `ตัฟซีร อิบนุกะษีร (${cov.coveredAyahs}/${currentMeta.ayahCount} อายะฮ์${relArts.length > 0 ? ' + บทนำ' : ''})`
                            : `บทความ อิบนุกะษีร (${relArts.length})`;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              cov.coveredAyahs > 0
                                ? jumpToTafsir({ surah: currentMeta.number })
                                : jumpToTafsir({ articleId: relArts[0].id })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                          >
                            <BookOpenText className="h-3 w-3 text-[var(--gold)]" />
                            <span>{label}</span>
                          </button>
                        );
                      })()}
                    </div>
                    <div className="mt-2">
                      <h2 className="text-2xl font-bold text-[var(--text-primary)]">
                        {currentMeta.nameTh}{' '}
                        <span className="text-base font-medium text-[var(--accent-text)]">
                          ({currentMeta.nameEn})
                        </span>{' '}
                        <span className="text-base font-normal text-[var(--text-secondary)]">
                          • {currentMeta.meaningTh}
                        </span>
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      dir="rtl"
                      className="font-arabic mr-2 text-3xl text-[var(--accent)]"
                    >
                      {currentMeta.nameAr}
                    </div>
                    {(() => {
                      const sheikhTracks =
                        activeReciterId === 'sheikh-abdallah-humeid'
                          ? sheikhManifest?.surahs[String(currentMeta.number)] ?? []
                          : [];
                      if (sheikhTracks.length > 1) {
                        return sheikhTracks.map((tr) => {
                          const playingThisTrack =
                            currentSurah === currentMeta.number &&
                            currentTrack?.id === tr.id &&
                            isPlaying;
                          return (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() =>
                                playSurah(currentMeta.number, 'sheikh-abdallah-humeid', tr.id)
                              }
                              title={
                                tr.isFallback
                                  ? `เสียงสำรอง: ${tr.fallbackReciterNameTh ?? 'เชค อะห์มัด บิน อะลี อัล-หุซัยฟีย์'} (${tr.fallbackReciterNameEn ?? 'Ahmad bin Ali Al-Hudhaify'})`
                                  : undefined
                              }
                              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold shadow-sm transition-colors ${
                                playingThisTrack
                                  ? 'bg-[var(--accent-hover)] text-white ring-2 ring-[var(--gold)]'
                                  : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                              }`}
                            >
                              <Play className="h-4 w-4" />
                              ฟัง ({tr.partLabel})
                            </button>
                          );
                        });
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => playSurah(currentMeta.number)}
                          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
                        >
                          <Play className="h-4 w-4" />
                          ฟังทั้งซูเราะฮ์
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() =>
                        jumpToMushaf({
                          page: currentMeta.startPage,
                          surah: currentMeta.number,
                          ayah: 1,
                        })
                      }
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <BookText className="h-4 w-4 text-[var(--gold)]" />
                      เปิดหน้ามุศฮัฟ
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        jumpToHifz(
                          currentMeta.number,
                          1,
                          Math.min(5, currentMeta.ayahCount)
                        )
                      }
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <Brain className="h-4 w-4 text-[var(--accent)]" />
                      เข้าโหมดท่องจำ
                    </button>
                    {(() => {
                      const surahAllRead =
                        Boolean(surahData) &&
                        surahData?.number === currentMeta.number &&
                        surahData.ayahs.every((a) => isAyahRead(currentMeta.number, a.number));
                      return (
                        <button
                          type="button"
                          onClick={() =>
                            markSurahRead(currentMeta.number, currentMeta.ayahCount)
                          }
                          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors ${
                            surahAllRead
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                          }`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {surahAllRead ? 'อ่านจบซูเราะฮ์แล้ว' : 'อ่านจบซูเราะฮ์นี้'}
                        </button>
                      );
                    })()}
                  </div>
                </div>

                {currentMeta.number !== 1 && currentMeta.number !== 9 && (
                  <div
                    dir="rtl"
                    className="font-arabic mt-4 border-t border-[var(--border-color)] pt-4 text-center text-2xl sm:text-3xl text-[var(--text-primary)]"
                  >
                    بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                  </div>
                )}
              </div>
            )}

            {/* Loading / Error */}
            {loading && (
              <div className="flex items-center justify-center py-16 text-[var(--text-muted)]">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                กำลังโหลดตัวบทและตัฟซีร...
              </div>
            )}

            {loadError && (
              <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
                {loadError}
              </div>
            )}

            {/* Highlighted Bookmark Banner */}
            {highlightedAyahs.size > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--gold)]/60 bg-[var(--gold-soft)]/50 px-4 py-2.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  กำลังแสดงอายะฮ์ที่บุ๊กมาร์กไว้:{' '}
                  {selectedSurah}:{formatAyahSelectionLabel(Array.from(highlightedAyahs))} (
                  {highlightedAyahs.size} อายะฮ์)
                </span>
                <button
                  type="button"
                  onClick={() => setHighlightedAyahs(new Set())}
                  className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  ซ่อนไฮไลต์
                </button>
              </div>
            )}

            {/* Ayah List */}
            {!loading && surahData && (
              <div className="reading-list flex flex-col gap-3 lg:gap-4">
                {surahData.ayahs.map((ayah) => {
                  const isActiveAudio =
                    currentSurah === surahData.number && currentAyah === ayah.number;
                  const bookmarkId = `quran:${surahData.number}:${ayah.number}`;
                  const singleBookmarked = isBookmarked(bookmarkId);
                  const ayahBookmarked = isQuranAyahBookmarked(surahData.number, ayah.number);
                  const matchingBookmarks = getQuranBookmarksForAyah(
                    surahData.number,
                    ayah.number
                  );
                  const multiBookmarks = matchingBookmarks.filter(
                    (b) => getBookmarkAyahs(b).length > 1
                  );
                  const ayahNotes = getQuranNotesForAyah(surahData.number, ayah.number);
                  const isSelectedForMulti = selectedBookmarkAyahs.includes(ayah.number);
                  const isHighlighted =
                    highlightedAyahs.has(ayah.number) || focusedAyah === ayah.number;
                  const bookmarkEntry = bookmarks.find((b) => b.id === bookmarkId);
                  const hifzStatus = getHifzStatus(`${surahData.number}:${ayah.number}`);
                  const tafsirOpen = openTafsirAyahs.has(ayah.number);

                  const showEnglishCompare = settings.compareTranslations;
                  const englishAyah =
                    showEnglishCompare &&
                    englishPayload?.id === settings.englishTranslation
                      ? englishPayload.surahs[String(surahData.number)]?.[ayah.number - 1]
                      : undefined;

                  const itemState = isSelectedForMulti
                    ? 'selected'
                    : isActiveAudio
                      ? 'active'
                      : isHighlighted
                        ? 'highlighted'
                        : 'default';

                  return (
                    <article
                      key={ayah.number}
                      data-state={itemState}
                      ref={(el) => {
                        if (el) ayahRefs.current.set(ayah.number, el);
                        else ayahRefs.current.delete(ayah.number);
                      }}
                      className={`ayah-list-item reading-item scroll-mt-20 rounded-2xl border p-4 sm:p-5 transition-colors shadow-[var(--shadow-card)] ${
                        isSelectedForMulti
                          ? 'border-[var(--gold)] bg-[var(--gold-soft)]/35 ring-2 ring-[var(--gold)]'
                          : isActiveAudio
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35 ring-1 ring-[var(--accent)]'
                            : isHighlighted
                              ? 'border-[var(--gold)] bg-[var(--gold-soft)]/25'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)]'
                      }`}
                    >
                    {/* Ayah Top Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {bookmarkComposerOpen && (
                          <button
                            type="button"
                            onClick={() => toggleSelectBookmarkAyah(ayah.number)}
                            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                              isSelectedForMulti
                                ? 'border-[var(--gold)] bg-[var(--gold)] text-white'
                                : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--gold)]'
                            }`}
                            aria-pressed={isSelectedForMulti}
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{isSelectedForMulti ? 'เลือกแล้ว' : 'เลือก'}</span>
                          </button>
                        )}
                        <span className="inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg bg-[var(--bg-subtle)] px-2 text-xs font-bold tabular-nums text-[var(--accent-text)]">
                          {surahData.number}:{ayah.number}
                        </span>

                        {ayah.page && (
                          <button
                            type="button"
                            onClick={() =>
                              jumpToMushaf({
                                page: ayah.page,
                                surah: surahData.number,
                                ayah: ayah.number,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-subtle)]/70 px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent)]"
                            title="เปิดหน้านี้ในโหมดมุศฮัฟอาหรับล้วน"
                          >
                            <BookText className="h-3 w-3" />
                            หน้า {ayah.page} • ญุซอ์ {ayah.juz ?? 1}
                          </button>
                        )}

                        {isAyahRead(surahData.number, ayah.number) && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-soft)]/70 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                            <Check className="h-3 w-3" />
                            อ่านแล้ว
                          </span>
                        )}

                        {hifzStatus !== 'none' && (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              hifzStatus === 'memorized'
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                : hifzStatus === 'learning'
                                  ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                  : 'bg-[var(--danger-soft)] text-[var(--danger)]'
                            }`}
                          >
                            {hifzStatus === 'memorized'
                              ? 'จำแม่นแล้ว'
                              : hifzStatus === 'learning'
                                ? 'กำลังท่อง'
                                : 'ต้องทบทวน'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => playAyah(surahData.number, ayah.number)}
                          className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                            isActiveAudio && isPlaying
                              ? 'bg-[var(--accent)] text-white'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                          }`}
                          title="ฟังอายะฮ์นี้"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>ฟัง</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            jumpToHifz(surahData.number, ayah.number, ayah.number)
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                          title="ส่งเข้าโหมดท่องจำ"
                        >
                          <Brain className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">ท่องจำ</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleTafsir(ayah.number)}
                          className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium ${
                            tafsirOpen
                              ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          <BookOpenText className="h-3.5 w-3.5" />
                          <span>ตัฟซีร</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleBookmarkAyah(ayah)}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                            ayahBookmarked || isSelectedForMulti
                              ? 'bg-[var(--gold-soft)] text-[var(--gold)]'
                              : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                          }`}
                          title={
                            bookmarkComposerOpen
                              ? isSelectedForMulti
                                ? 'เอาอายะฮ์นี้ออกจากที่เลือก'
                                : 'เพิ่มอายะฮ์นี้เข้าบุ๊กมาร์ก'
                              : 'บุ๊กมาร์กอายะฮ์นี้ (เลือกได้หลายอายะฮ์)'
                          }
                        >
                          <Bookmark
                            className="h-4 w-4"
                            fill={ayahBookmarked || isSelectedForMulti ? 'currentColor' : 'none'}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setNoteModalState({
                              anchorAyah: ayah.number,
                              initialAyahs: [ayah.number],
                              editingNote: ayahNotes.length === 1 ? ayahNotes[0] : null,
                              previewText:
                                activeThaiTranslation === 'th_kfgqpc'
                                  ? ayah.translations.th_kfgqpc
                                  : ayah.translations.th_rowwad,
                            })
                          }
                          className={`inline-flex h-9 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors ${
                            ayahNotes.length > 0
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                          }`}
                          title="จดโน้ตส่วนตัว / Reflection (ไม่ต้องบุ๊กมาร์กก็จดได้)"
                          aria-label={`จดโน้ตอายะฮ์ ${surahData.number}:${ayah.number}`}
                        >
                          <MessageSquarePlus className="h-4 w-4" />
                          {ayahNotes.length > 0 && (
                            <span className="text-[11px] font-bold tabular-nums">
                              {ayahNotes.length}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Arabic KFGQPC QCF V2 Text (fallback to UthmanicHafs while page fonts load) */}
                    {(() => {
                      const qcfWords = surahQcfMap.get(ayah.number);
                      const useQcfAyah =
                        qcfFontTick >= 0 &&
                        Boolean(qcfWords && qcfWords.length > 0) &&
                        qcfWords!.every((w) => isQcfPageFontLoaded(w.page));

                      if (useQcfAyah && qcfWords) {
                        return (
                          <div
                            dir="rtl"
                            className="text-right leading-[2.2] text-[var(--text-primary)] select-text"
                            style={{ fontSize: `${settings.arabicFontSize}px` }}
                          >
                            {qcfWords.map((w, idx) => (
                              <Fragment key={idx}>
                                {idx > 0 ? ' ' : ''}
                                <span
                                  className={w.isEnd ? 'text-[var(--ayah-marker)]' : undefined}
                                  style={{
                                    fontFamily: `"${getQcfFontFamily(w.page)}", "UthmanicHafs", serif`,
                                  }}
                                >
                                  {w.code}
                                </span>
                              </Fragment>
                            ))}
                          </div>
                        );
                      }

                      return (
                        <div
                          dir="rtl"
                          className="font-arabic text-right text-[var(--text-primary)]"
                          style={{ fontSize: `${settings.arabicFontSize}px` }}
                        >
                          {ayah.arabic}{' '}
                          <span className="mx-1 inline-block text-[0.78em] text-[var(--ayah-marker)]">
                            ﴿{toArabicDigits(ayah.number)}﴾
                          </span>
                        </div>
                      );
                    })()}

                    {/* Thai Translation (+ Optional English Comparison) */}
                    <div
                      className={`mt-4 grid gap-3 ${
                        showEnglishCompare ? 'md:grid-cols-2' : 'grid-cols-1'
                      }`}
                      style={{ fontSize: `${settings.thaiFontSize}px` }}
                    >
                      <div className="font-thai rounded-xl bg-[var(--bg-subtle)]/45 p-3 lg:bg-[var(--bg-subtle)]/55">
                        <div className="mb-1 text-[11px] font-semibold tracking-wide text-[var(--accent-text)]">
                          {activeThaiTranslation === 'th_kfgqpc'
                            ? 'สำนวนกษัตริย์ฟะฮัดฯ (สมาคมศิษย์เก่าอาหรับฯ)'
                            : 'สำนวนศูนย์แปลร็อยวาด (Rowwad)'}
                        </div>
                        <p className="m-0 text-[var(--text-primary)]">
                          {activeThaiTranslation === 'th_kfgqpc'
                            ? ayah.translations.th_kfgqpc
                            : ayah.translations.th_rowwad}
                        </p>
                      </div>

                      {showEnglishCompare && (
                        <div
                          dir="ltr"
                          className="rounded-xl border border-[var(--border-color)]/70 bg-[var(--bg-elevated)]/70 p-3 text-left leading-relaxed"
                        >
                          <div className="mb-1 text-[11px] font-semibold tracking-wide text-[var(--gold)]">
                            {ENGLISH_TRANSLATION_OPTIONS.find(
                              (o) => o.id === settings.englishTranslation
                            )?.label ?? 'English Translation'}
                          </div>
                          {loadingEnglish && !englishAyah ? (
                            <p className="m-0 text-xs text-[var(--text-muted)]">
                              Loading English translation...
                            </p>
                          ) : (
                            <p className="m-0 text-[var(--text-primary)]">
                              {englishAyah?.t ?? '—'}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Footnotes (Rowwad Thai + Selected English when comparing) */}
                    {settings.showFootnotes && (ayah.footnotes || englishAyah?.f) && (
                      <div className="mt-2.5 space-y-1.5">
                        {ayah.footnotes && (
                          <div className="flex items-start gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 px-3 py-2 text-xs text-[var(--text-secondary)]">
                            <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                            <span className="leading-relaxed">{ayah.footnotes}</span>
                          </div>
                        )}
                        {showEnglishCompare && englishAyah?.f && (
                          <div
                            dir="ltr"
                            className="flex items-start gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 px-3 py-2 text-left text-xs text-[var(--text-secondary)]"
                          >
                            <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--gold)]" />
                            <span className="leading-relaxed whitespace-pre-line">
                              {englishAyah.f}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Collapsible Thai Tafsir (Al-Mokhtasar / Ibn Kathir) */}
                    {tafsirOpen && (
                      <div className="mt-3 rounded-xl border border-[var(--gold)]/35 bg-[var(--gold-soft)]/50 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--gold)]">
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>
                              {settings.activeTafsir === 'th_ibn_kathir'
                                ? 'ตัฟซีร อิบนุกะษีร (แปลไทย)'
                                : 'ตัฟซีร อัล-มุคตะศ็อร (ภาษาไทย)'}
                            </span>
                          </div>

                          <div
                            className="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5 text-[11px]"
                            role="group"
                            aria-label="เลือกชุดข้อมูลตัฟซีร"
                          >
                            <button
                              type="button"
                              onClick={() => updateSettings({ activeTafsir: 'th_mokhtasar' })}
                              className={`rounded-md px-2 py-1 font-semibold transition-colors ${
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
                              className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                                settings.activeTafsir === 'th_ibn_kathir'
                                  ? 'bg-[var(--gold)] text-white'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              อิบนุกะษีร
                            </button>
                          </div>
                        </div>

                        {settings.activeTafsir === 'th_mokhtasar' ? (
                          <p
                            className="font-thai m-0 text-[var(--text-primary)]"
                            style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                          >
                            {ayah.tafsir || TAFSIR_NOT_AVAILABLE_TH}
                          </p>
                        ) : loadingIbnKathir ? (
                          <div className="flex items-center gap-2 py-2 text-xs text-[var(--text-muted)]">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            กำลังโหลดตัฟซีร อิบนุกะษีร...
                          </div>
                        ) : (() => {
                          const entry = findIbnKathirAyahEntry(
                            ibnKathirDataset,
                            surahData.number,
                            ayah.number
                          );
                          const relatedArticles = getIbnKathirArticlesForSurah(
                            ibnKathirDataset,
                            surahData.number
                          );

                          if (entry) {
                            return (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                                  {entry.fromAyah !== entry.toAyah ? (
                                    <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                                      ครอบคลุมอายะฮ์ที่ {entry.ayahLabel}
                                    </span>
                                  ) : (
                                    <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                                      อายะฮ์ที่ {entry.ayahLabel}
                                    </span>
                                  )}
                                  <a
                                    href={entry.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    almustofasite
                                  </a>
                                </div>

                                <TafsirBlocksView
                                  blocks={entry.blocks}
                                  thaiFontSize={settings.thaiFontSize}
                                  arabicFontSize={settings.arabicFontSize}
                                  compact
                                />

                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--gold)]/25 pt-2 text-xs">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      jumpToTafsir({
                                        surah: surahData.number,
                                        ayah: ayah.number,
                                      })
                                    }
                                    className="font-semibold text-[var(--accent-text)] hover:underline"
                                  >
                                    เปิดอ่านในหมวดตัฟซีร อิบนุกะษีร →
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleTafsir(ayah.number)}
                                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  >
                                    ซ่อนตัฟซีร
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div className="space-y-2.5">
                              <p
                                className="font-thai m-0 font-medium text-[var(--text-primary)]"
                                style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                              >
                                {TAFSIR_NOT_AVAILABLE_TH}
                              </p>

                              {relatedArticles.length > 0 && (
                                <div className="space-y-1.5 rounded-lg border border-[var(--gold)]/30 bg-[var(--bg-surface)]/80 p-2.5">
                                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                                    บทความตัฟซีร อิบนุกะษีร ที่เกี่ยวข้องกับซูเราะฮ์นี้:
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {relatedArticles.map((art) => (
                                      <button
                                        key={art.id}
                                        type="button"
                                        onClick={() => jumpToTafsir({ articleId: art.id })}
                                        className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                                      >
                                        {art.titleTh} →
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => updateSettings({ activeTafsir: 'th_mokhtasar' })}
                                  className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 font-semibold text-[var(--accent-text)] border border-[var(--border-color)] hover:border-[var(--accent)]"
                                >
                                  สลับดูตัฟซีร อัล-มุคตะศ็อร
                                </button>
                                <button
                                  type="button"
                                  onClick={() => jumpToTafsir()}
                                  className="font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                                >
                                  เปิดหมวดบทความอิบนุกะษีร →
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Multi-Ayah Bookmarks covering this Ayah */}
                    {multiBookmarks.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {multiBookmarks.map((mb) => {
                          const mbAyahs = getBookmarkAyahs(mb);
                          return (
                            <span
                              key={mb.id}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gold)]/45 bg-[var(--gold-soft)]/60 px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                            >
                              <Bookmark className="h-3 w-3 text-[var(--gold)]" fill="currentColor" />
                              <span>
                                บุ๊กมาร์กชุด {surahData.number}:{formatAyahSelectionLabel(mbAyahs)}
                                {mb.note ? ` • ${mb.note}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeBookmark(mb.id)}
                                className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                                title="ลบบุ๊กมาร์กชุดนี้"
                                aria-label="ลบบุ๊กมาร์กชุดนี้"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Standalone Personal Notes / Reflections */}
                    {ayahNotes.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {ayahNotes.map((qn) => (
                          <div
                            key={qn.id}
                            className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/30 p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent-text)]">
                                <MessageSquarePlus className="h-3.5 w-3.5" />
                                <span>
                                  Reflection {surahData.number}:{formatAyahSelectionLabel(qn.ayahs)}
                                  {qn.ayahs.length > 1 ? ` (${qn.ayahs.length} อายะฮ์)` : ''}
                                </span>
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNoteModalState({
                                      anchorAyah: ayah.number,
                                      editingNote: qn,
                                      previewText:
                                        activeThaiTranslation === 'th_kfgqpc'
                                          ? ayah.translations.th_kfgqpc
                                          : ayah.translations.th_rowwad,
                                    })
                                  }
                                  className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--accent)]"
                                  title="แก้ไขโน้ต"
                                  aria-label="แก้ไขโน้ต"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeQuranNote(qn.id)}
                                  className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                  title="ลบโน้ต"
                                  aria-label="ลบโน้ต"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="font-thai m-0 whitespace-pre-line text-xs sm:text-sm leading-relaxed text-[var(--text-primary)]">
                              {qn.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Legacy Bookmark Personal Note */}
                    {singleBookmarked && bookmarkEntry?.note && (
                      <div className="mt-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2.5">
                        <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                          โน้ตในบุ๊กมาร์ก {surahData.number}:{ayah.number}
                        </label>
                        <input
                          type="text"
                          value={bookmarkEntry.note}
                          onChange={(e) => updateBookmarkNote(bookmarkId, e.target.value)}
                          placeholder="พิมพ์ข้อคิด หรือจุดที่ต้องระวังในการอ่าน..."
                          className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                      </div>
                    )}
                  </article>
                );
              })}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Bookmark Composer Bar (single or multi-ayah) */}
        {bookmarkComposerOpen && (
          <div className="sticky bottom-0 z-30 safe-bottom border-t border-[var(--gold)]/50 bg-[var(--bg-surface)]/95 backdrop-blur-md px-3 sm:px-5 py-3 shadow-lg">
            <div className="mx-auto max-w-4xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2.5 py-1 font-bold text-[var(--text-primary)]">
                    <Bookmark className="h-3.5 w-3.5 text-[var(--gold)]" fill="currentColor" />
                    เลือกแล้ว {selectedBookmarkAyahs.length} อายะฮ์
                  </span>
                  {selectedBookmarkAyahs.length > 0 && (
                    <span className="font-semibold text-[var(--accent-text)]">
                      {selectedSurah}:{formatAyahSelectionLabel(selectedBookmarkAyahs)}
                    </span>
                  )}
                </div>

                {/* Quick Range Picker */}
                {(() => {
                  const maxAyah = currentMeta?.ayahCount ?? 286;
                  const parsedS = rangeStartInput.trim()
                    ? Number.parseInt(rangeStartInput.trim(), 10)
                    : 1;
                  const validS =
                    Number.isFinite(parsedS) && parsedS >= 1
                      ? Math.min(maxAyah, parsedS)
                      : 1;
                  const endHint =
                    validS < maxAyah ? `${validS}–${maxAyah}` : String(maxAyah);
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[var(--text-muted)]">เลือกช่วง:</span>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={rangeStartInput}
                          onChange={(e) => {
                            setRangeStartInput(e.target.value.replace(/\D/g, ''));
                            setBookmarkRangeError(null);
                          }}
                          placeholder="1"
                          aria-label="อายะฮ์เริ่มต้น"
                          className="min-h-[32px] w-20 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] pl-2 pr-6 text-center font-semibold tabular-nums text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        {rangeStartInput !== '' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRangeStartInput('');
                              setBookmarkRangeError(null);
                            }}
                            aria-label="ล้างอายะฮ์เริ่มต้น"
                            title="ล้าง"
                            className="absolute right-1 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <span className="text-[var(--text-muted)]">–</span>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={rangeEndInput}
                          onChange={(e) => {
                            setRangeEndInput(e.target.value.replace(/\D/g, ''));
                            setBookmarkRangeError(null);
                          }}
                          placeholder={endHint}
                          aria-label="อายะฮ์สุดท้าย"
                          className="min-h-[32px] w-24 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] pl-2 pr-6 text-center font-semibold tabular-nums text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        {rangeEndInput !== '' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRangeEndInput('');
                              setBookmarkRangeError(null);
                            }}
                            aria-label="ล้างอายะฮ์สุดท้าย"
                            title="ล้าง"
                            className="absolute right-1 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={applyRangeSelection}
                        className="min-h-[32px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        เพิ่มช่วง
                      </button>
                    </div>
                  );
                })()}
              </div>

              {bookmarkRangeError && (
                <div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--danger)]">
                  {bookmarkRangeError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={multiBookmarkNote}
                  onChange={(e) => setMultiBookmarkNote(e.target.value)}
                  placeholder="โน้ตสำหรับบุ๊กมาร์ก (ไม่บังคับ)..."
                  className="min-h-[38px] min-w-[200px] flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={selectedBookmarkAyahs.length === 0}
                  onClick={handleSaveMultiBookmark}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  บันทึกบุ๊กมาร์ก ({selectedBookmarkAyahs.length} อายะฮ์)
                </button>
                {selectedBookmarkAyahs.length === 1 &&
                  isBookmarked(`quran:${selectedSurah}:${selectedBookmarkAyahs[0]}`) && (
                    <button
                      type="button"
                      onClick={() => {
                        removeBookmark(`quran:${selectedSurah}:${selectedBookmarkAyahs[0]}`);
                        setSelectedBookmarkAyahs([]);
                        setMultiBookmarkNote('');
                        setBookmarkComposerOpen(false);
                      }}
                      className="min-h-[38px] rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 text-xs font-semibold text-[var(--danger)]"
                    >
                      ลบบุ๊กมาร์ก
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => {
                    setBookmarkComposerOpen(false);
                    setSelectedBookmarkAyahs([]);
                    setMultiBookmarkNote('');
                  }}
                  className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  title="ปิดแถบบุ๊กมาร์ก"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        <QuranNoteModal
          open={Boolean(noteModalState)}
          surah={surahData?.number ?? selectedSurah}
          surahNameTh={
            surahData?.metadata.nameTh ??
            currentMeta?.nameTh ??
            `ซูเราะฮ์ที่ ${selectedSurah}`
          }
          maxAyah={surahData?.metadata.ayahCount ?? currentMeta?.ayahCount ?? 286}
          anchorAyah={noteModalState?.anchorAyah ?? 1}
          initialAyahs={noteModalState?.initialAyahs}
          editingNote={noteModalState?.editingNote ?? null}
          existingAyahNotes={
            noteModalState
              ? getQuranNotesForAyah(
                  surahData?.number ?? selectedSurah,
                  noteModalState.anchorAyah
                )
              : []
          }
          ayahPreviewText={noteModalState?.previewText}
          onSave={(payload) => {
            saveQuranNote(payload);
          }}
          onDelete={(id) => removeQuranNote(id)}
          onClose={() => setNoteModalState(null)}
        />
      </section>
    </div>
  );
}
