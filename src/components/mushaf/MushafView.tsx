import {
  BookOpen,
  Bookmark,
  Brain,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Headphones,
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  MoveHorizontal,
  Play,
  Search,
  Settings,
  Square,
  Sun,
  SwatchBook,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useAudio } from '../../context/AudioContext';
import { useHeaderSlot } from '../../context/HeaderSlotContext';
import {
  buildQuranBookmarkItem,
  formatAyahSelectionLabel,
  normalizeAyahNumbers,
} from '../../lib/bookmarks';
import { getMushafQcfPages, getPageSurahPayloads } from '../../lib/dataLoader';
import {
  ensureQcfPageFont,
  getQcfFontFamily,
  isQcfPageFontLoaded,
} from '../../lib/qcfFontLoader';
import { usePageDwellTracker } from '../../lib/readingTracker';
import { parseSurahAyahQuery } from '../../lib/surahSearch';
import type {
  AyahData,
  HifzStatus,
  MushafPageInfo,
  QcfPageData,
  SurahMeta,
  SurahPayload,
  ThemeMode,
} from '../../types/models';
import { QuranHeaderBar } from '../quran/QuranHeaderBar';
import { ReciterSelector } from '../shared/ReciterSelector';
import { SurahAyahJumpCard } from '../shared/SurahAyahJumpCard';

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

interface PageSurahBlock {
  surahNumber: number;
  payload: SurahPayload;
  ayahs: AyahData[];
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

function MushafPageSheet({
  pageInfo,
  qcfPage,
  renderMode,
  surahsByNum,
  payloadMap,
  fontSize,
  selectedKeys,
  activeAudioSurah,
  activeAudioAyah,
  getHifzStatus,
  isQuranAyahBookmarked,
  isAyahRead,
  onSelectAyah,
}: {
  pageInfo: MushafPageInfo;
  qcfPage: QcfPageData | null;
  renderMode: 'qcf-v2' | 'uthmani';
  surahsByNum: Map<number, SurahMeta>;
  payloadMap: Map<number, SurahPayload>;
  fontSize: number;
  selectedKeys: Set<string>;
  activeAudioSurah: number | null;
  activeAudioAyah: number | null;
  getHifzStatus: (key: string) => HifzStatus;
  isQuranAyahBookmarked: (surah: number, ayah: number) => boolean;
  isAyahRead: (surah: number, ayah: number) => boolean;
  onSelectAyah: (ctx: SelectedAyahContext) => void;
}) {
  const widthProbeRef = useRef<HTMLDivElement | null>(null);
  const lastWinWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : 0
  );
  const measuredOnceRef = useRef<boolean>(false);
  const [innerWidth, setInnerWidth] = useState<number>(480);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [fontReady, setFontReady] = useState<boolean>(() =>
    renderMode !== 'qcf-v2' || isQcfPageFontLoaded(pageInfo.page)
  );

  useEffect(() => {
    const el = widthProbeRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const w = Math.floor(el.clientWidth);
      if (w <= 0) return;
      const winW = typeof window !== 'undefined' ? window.innerWidth : 0;
      const winChanged = Math.abs(winW - lastWinWidthRef.current) >= 2;
      setInnerWidth((prev) => {
        // Ignore <=24px scrollbar appearance/disappearance deltas when window width hasn't changed
        if (!measuredOnceRef.current || winChanged || Math.abs(w - prev) > 24) {
          measuredOnceRef.current = true;
          lastWinWidthRef.current = winW;
          return w;
        }
        return prev;
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (renderMode !== 'qcf-v2') {
      setFontReady(true);
      return;
    }
    if (isQcfPageFontLoaded(pageInfo.page)) {
      setFontReady(true);
      return;
    }
    let active = true;
    setFontReady(false);
    ensureQcfPageFont(pageInfo.page)
      .then(() => {
        if (active) setFontReady(true);
      })
      .catch(() => {
        if (active) setFontReady(true);
      });
    return () => {
      active = false;
    };
  }, [pageInfo.page, renderMode]);

  const blocks: PageSurahBlock[] = useMemo(() => {
    const out: PageSurahBlock[] = [];
    for (const seg of pageInfo.segments) {
      const payload = payloadMap.get(seg.surah);
      if (!payload) continue;
      const ayahs = payload.ayahs.filter(
        (a) => a.number >= seg.from && a.number <= seg.to
      );
      if (ayahs.length > 0) {
        out.push({ surahNumber: seg.surah, payload, ayahs });
      }
    }
    return out;
  }, [pageInfo, payloadMap]);

  const headerSurahNames = useMemo(() => {
    return pageInfo.surahs
      .map((s) => surahsByNum.get(s)?.nameAr ?? payloadMap.get(s)?.metadata.nameAr ?? '')
      .filter(Boolean)
      .join(' • ');
  }, [pageInfo.surahs, surahsByNum, payloadMap]);

  const pageAllRead = useMemo(() => {
    if (pageInfo.segments.length === 0) return false;
    return pageInfo.segments.every((seg) => {
      for (let a = seg.from; a <= seg.to; a++) {
        if (!isAyahRead(seg.surah, a)) return false;
      }
      return true;
    });
  }, [pageInfo.segments, isAyahRead]);

  const handleWordClick = useCallback(
    (sNum: number, aNum: number) => {
      const payload = payloadMap.get(sNum);
      const ayah = payload?.ayahs.find((x) => x.number === aNum);
      if (!payload || !ayah) return;
      const sMeta = surahsByNum.get(sNum) ?? payload.metadata;
      onSelectAyah({
        surah: sNum,
        surahNameTh: sMeta.nameTh,
        surahNameEn: sMeta.nameEn,
        surahNameAr: sMeta.nameAr,
        ayah,
      });
    },
    [payloadMap, surahsByNum, onSelectAyah]
  );

  const isOpeningPage = pageInfo.page === 1 || pageInfo.page === 2;
  const qcfFamily = getQcfFontFamily(pageInfo.page);
  // Fit 15-line QCF lines cleanly inside actual sheet width while respecting user zoom ratio
  const zoomRatio = fontSize / 30;
  const baseFitPx = innerWidth / (isOpeningPage ? 15.8 : 19.5);
  const qcfLineFontPx = Math.max(14, Math.min(64, Math.floor(baseFitPx * zoomRatio)));

  const useQcf = renderMode === 'qcf-v2' && qcfPage !== null;

  return (
    <div className="mushaf-sheet flex flex-col rounded-2xl border-2 border-[var(--border-color)] bg-[var(--bg-surface)] px-3 sm:px-6 py-4 sm:py-5 shadow-[var(--shadow-card)]">
      <div ref={widthProbeRef} className="h-0 w-full pointer-events-none" aria-hidden="true" />
      {/* Ornate Mushaf Header */}
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-1.5">
          <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
            ญุซอ์ {pageInfo.juz}
          </span>
          <span className="hidden sm:inline text-[var(--text-muted)]">
            ฮิซบ์ {pageInfo.hizb}
          </span>
          {pageAllRead && (
            <span
              className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]"
              title="บันทึกว่าอ่านหน้านี้แล้ว"
            >
              <Check className="h-3 w-3" />
              อ่านแล้ว
            </span>
          )}
        </div>
        <div dir="rtl" className="font-arabic truncate text-base sm:text-lg text-[var(--accent)]">
          {headerSurahNames}
        </div>
      </div>

      {/* Main Sheet Body */}
      <div
        className={`flex flex-1 flex-col justify-center ${
          useQcf ? 'overflow-x-auto' : ''
        }`}
      >
        {useQcf ? (
          !fontReady ? (
            <div className="flex min-h-[420px] items-center justify-center text-xs text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
              กำลังโหลดฟอนต์มุศฮัฟหน้า {pageInfo.page}...
            </div>
          ) : (
            <div
              className={`flex flex-col justify-between ${
                isOpeningPage
                  ? 'my-auto rounded-2xl border-2 border-[var(--gold)]/45 bg-[var(--bg-elevated)]/45 px-3 sm:px-6 py-6 gap-2.5'
                  : 'gap-1 sm:gap-1.5 py-1'
              }`}
            >
              {qcfPage.lines.map((lineItem, idx) => {
                if (lineItem.t === 'surah') {
                  const sMeta =
                    surahsByNum.get(lineItem.s) ?? payloadMap.get(lineItem.s)?.metadata;
                  return (
                    <div
                      key={`s-${lineItem.s}-${idx}`}
                      className="my-0.5 flex items-center justify-between rounded-xl border border-[var(--gold)]/55 bg-[var(--gold-soft)]/55 px-3 py-1 text-center"
                    >
                      <span className="text-[10px] sm:text-[11px] font-semibold text-[var(--text-secondary)]">
                        {lineItem.s}. {sMeta?.nameTh ?? ''}
                        {sMeta?.nameEn ? ` (${sMeta.nameEn})` : ''}
                      </span>
                      <span
                        dir="rtl"
                        className="font-arabic text-base sm:text-xl font-bold leading-snug text-[var(--text-primary)]"
                      >
                        {sMeta?.nameAr ?? `سورة ${toArabicDigits(lineItem.s)}`}
                      </span>
                      <span className="text-[10px] sm:text-[11px] text-[var(--text-muted)]">
                        {sMeta ? `${sMeta.ayahCount} อายะฮ์` : ''}
                      </span>
                    </div>
                  );
                }

                if (lineItem.t === 'bismillah') {
                  return (
                    <div
                      key={`b-${lineItem.s}-${idx}`}
                      dir="rtl"
                      className="font-arabic py-0.5 text-center leading-[1.65] text-[var(--text-primary)]"
                      style={{ fontSize: `${Math.round(qcfLineFontPx * 0.96)}px` }}
                    >
                      بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                    </div>
                  );
                }

                const centeredLine = isOpeningPage || lineItem.w.length <= 2;
                return (
                  <div
                    key={`l-${lineItem.l}-${idx}`}
                    dir="rtl"
                    className={`flex items-center whitespace-nowrap select-none leading-[1.72] ${
                      centeredLine ? 'justify-center gap-2' : 'justify-between'
                    }`}
                    style={{
                      fontFamily: `"${qcfFamily}", "UthmanicHafs", serif`,
                      fontSize: `${qcfLineFontPx}px`,
                    }}
                  >
                    {lineItem.w.map((wt, wIdx) => {
                      const [sNum, aNum, isEnd, glyph] = wt;
                      const key = `${sNum}:${aNum}`;
                      const isPlayingAyah =
                        activeAudioSurah === sNum && activeAudioAyah === aNum;
                      const isSelected = selectedKeys.has(key);
                      const isHovered = hoveredKey === key;
                      const hifzStatus = isEnd ? getHifzStatus(key) : 'none';
                      const bookmarked = isEnd ? isQuranAyahBookmarked(sNum, aNum) : false;

                      return (
                        <span
                          key={`${lineItem.l}-${wIdx}`}
                          role="button"
                          tabIndex={0}
                          onMouseEnter={() => setHoveredKey(key)}
                          onMouseLeave={() =>
                            setHoveredKey((prev) => (prev === key ? null : prev))
                          }
                          onClick={() => handleWordClick(sNum, aNum)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleWordClick(sNum, aNum);
                            }
                          }}
                          className={`cursor-pointer rounded px-0.5 transition-colors ${
                            isPlayingAyah
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              : isSelected
                                ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                : isHovered
                                  ? 'bg-[var(--bg-subtle)]/85'
                                  : ''
                          } ${
                            isEnd
                              ? hifzStatus === 'memorized'
                                ? 'text-[var(--accent)]'
                                : bookmarked
                                  ? 'text-[var(--ayah-marker)] underline decoration-[var(--gold)] decoration-2'
                                  : 'text-[var(--ayah-marker)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {glyph}
                        </span>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* Fallback Flowing Uthmani Mode */
          <div className="space-y-5">
            {blocks.map((block) => {
              const startsAtFirst = block.ayahs[0]?.number === 1;
              const showBismillah =
                startsAtFirst && block.surahNumber !== 1 && block.surahNumber !== 9;
              const sMeta = surahsByNum.get(block.surahNumber) ?? block.payload.metadata;

              return (
                <div key={`${pageInfo.page}-${block.surahNumber}`} className="space-y-3">
                  {startsAtFirst && (
                    <div className="rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)]/50 px-4 py-2.5 text-center">
                      <div
                        dir="rtl"
                        className="font-arabic text-xl sm:text-2xl font-bold text-[var(--text-primary)]"
                      >
                        {sMeta.nameAr}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        ซูเราะฮ์ที่ {block.surahNumber}: {sMeta.nameTh}
                        {sMeta.nameEn ? ` (${sMeta.nameEn})` : ''} ({sMeta.ayahCount} อายะฮ์)
                      </div>
                    </div>
                  )}

                  {showBismillah && (
                    <div
                      dir="rtl"
                      className="font-arabic pt-1 text-center text-2xl sm:text-[26px] text-[var(--text-primary)]"
                    >
                      بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                    </div>
                  )}

                  <p
                    dir="rtl"
                    className="font-arabic m-0 text-justify leading-[2.2] text-[var(--text-primary)] select-text"
                    style={{ fontSize: `${fontSize}px`, textAlignLast: 'center' }}
                  >
                    {block.ayahs.map((ayah) => {
                      const key = `${block.surahNumber}:${ayah.number}`;
                      const isSelected = selectedKeys.has(key);
                      const isPlayingAyah =
                        activeAudioSurah === block.surahNumber &&
                        activeAudioAyah === ayah.number;
                      const hifzStatus = getHifzStatus(key);
                      const bookmarked = isQuranAyahBookmarked(block.surahNumber, ayah.number);

                      return (
                        <span
                          key={key}
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            onSelectAyah({
                              surah: block.surahNumber,
                              surahNameTh: sMeta.nameTh,
                              surahNameEn: sMeta.nameEn,
                              surahNameAr: sMeta.nameAr,
                              ayah,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectAyah({
                                surah: block.surahNumber,
                                surahNameTh: sMeta.nameTh,
                                surahNameEn: sMeta.nameEn,
                                surahNameAr: sMeta.nameAr,
                                ayah,
                              });
                            }
                          }}
                          className={`cursor-pointer rounded-md px-0.5 transition-colors ${
                            isPlayingAyah
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent)]'
                              : isSelected
                                ? 'bg-[var(--gold-soft)] ring-1 ring-[var(--gold)]'
                                : 'hover:bg-[var(--bg-subtle)]/70'
                          }`}
                        >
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
                          </span>{' '}
                        </span>
                      );
                    })}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Page Number */}
      <div className="mt-4 flex items-center justify-center border-t border-[var(--border-color)] pt-2 text-xs font-semibold text-[var(--text-muted)]">
        <span>
          —{' '}
          <span className="font-arabic text-sm text-[var(--text-primary)]">
            {toArabicDigits(pageInfo.page)}
          </span>{' '}
          ({pageInfo.page} / 604) —
        </span>
      </div>
    </div>
  );
}

export function MushafView() {
  const {
    settings,
    updateSettings,
    isFullscreen,
    toggleFullscreen,
    isFullWidth,
    toggleFullWidth,
    surahsIndex,
    mushafPages,
    juzIndex,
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
    isAyahRead,
    markAyahsRead,
    jumpToReader,
    jumpToMushaf,
    jumpToHifz,
  } = useApp();

  const {
    playAyah,
    playSurah,
    currentSurah,
    currentAyah,
    currentTrack,
    isPlaying,
    sheikhManifest,
    activeReciterId,
  } = useAudio();

  const [currentPage, setCurrentPage] = useState<number>(
    () => mushafTarget?.page ?? (mushafPage.page || 1)
  );
  const [pageInput, setPageInput] = useState<string>(() =>
    String(mushafTarget?.page ?? (mushafPage.page || 1))
  );
  const [highlightedKey, setHighlightedKey] = useState<string | null>(() =>
    mushafTarget?.surah && mushafTarget?.ayah
      ? `${mushafTarget.surah}:${mushafTarget.ayah}`
      : null
  );
  const [qcfPages, setQcfPages] = useState<QcfPageData[] | null>(null);
  const [payloadMap, setPayloadMap] = useState<Map<number, SurahPayload>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedAyah, setSelectedAyah] = useState<SelectedAyahContext | null>(null);
  const [bookmarkPanelOpen, setBookmarkPanelOpen] = useState(false);
  const [selectedAyahNums, setSelectedAyahNums] = useState<number[]>([]);
  const [multiBookmarkNote, setMultiBookmarkNote] = useState('');
  const [showBriefThai, setShowBriefThai] = useState(false);

  const [isLargeViewport, setIsLargeViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [layoutMode, setLayoutMode] = useState<'auto' | 'qcf-v2' | 'uthmani'>('auto');
  const [surahPickerOpen, setSurahPickerOpen] = useState(false);
  const [surahSearch, setSurahSearch] = useState('');
  const [gearOpen, setGearOpen] = useState(false);
  const { chromeHidden } = useHeaderSlot();

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const surahsByNum = useMemo(() => {
    const map = new Map<number, SurahMeta>();
    for (const s of surahsIndex) map.set(s.number, s);
    return map;
  }, [surahsIndex]);

  useEffect(() => {
    const onResize = () => {
      setIsLargeViewport(window.innerWidth >= 1024);
      setIsMobileViewport(window.innerWidth < 640);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Load compact QCF 604-page line dataset once
  useEffect(() => {
    let active = true;
    getMushafQcfPages()
      .then((list) => {
        if (active) setQcfPages(list);
      })
      .catch(() => {
        // Gracefully falls back to flowing Uthmani if unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  // Handle cross-module jump into Mushaf
  useEffect(() => {
    if (mushafTarget) {
      const clamped = Math.max(1, Math.min(604, mushafTarget.page));
      setCurrentPage(clamped);
      setPageInput(String(clamped));
      setSelectedAyah(null);
      setHighlightedKey(
        mushafTarget.surah && mushafTarget.ayah
          ? `${mushafTarget.surah}:${mushafTarget.ayah}`
          : null
      );
    }
  }, [mushafTarget]);

  const twoPageMode = isLargeViewport && settings.mushafTwoPageSpread;
  const effectiveRenderMode: 'qcf-v2' | 'uthmani' =
    layoutMode === 'auto' ? (isMobileViewport ? 'uthmani' : 'qcf-v2') : layoutMode;

  const visiblePages: MushafPageInfo[] = useMemo(() => {
    if (mushafPages.length === 0) return [];
    if (!twoPageMode) {
      const single = mushafPages[currentPage - 1];
      return single ? [single] : [];
    }
    const oddPageNum = currentPage % 2 === 1 ? currentPage : Math.max(1, currentPage - 1);
    const evenPageNum = oddPageNum + 1 <= 604 ? oddPageNum + 1 : null;
    const list: MushafPageInfo[] = [];
    if (mushafPages[oddPageNum - 1]) list.push(mushafPages[oddPageNum - 1]);
    if (evenPageNum && mushafPages[evenPageNum - 1]) {
      list.push(mushafPages[evenPageNum - 1]);
    }
    return list;
  }, [mushafPages, currentPage, twoPageMode]);

  const primaryPageInfo = visiblePages[0] ?? null;
  const activePageInfo = mushafPages[currentPage - 1] ?? primaryPageInfo;

  // Persist current page
  useEffect(() => {
    updateMushafPage(currentPage);
    setPageInput(String(currentPage));
  }, [currentPage, updateMushafPage]);

  // Load surah payloads + prefetch neighbor fonts & payloads
  useEffect(() => {
    if (visiblePages.length === 0) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    Promise.all(visiblePages.map((p) => getPageSurahPayloads(p)))
      .then((maps) => {
        if (!active) return;
        const merged = new Map<number, SurahPayload>();
        for (const m of maps) {
          m.forEach((v, k) => merged.set(k, v));
        }
        setPayloadMap(merged);
        setLoading(false);

        const lastVis = visiblePages[visiblePages.length - 1]?.page ?? currentPage;
        const firstVis = visiblePages[0]?.page ?? currentPage;
        const neighborNums = [firstVis - 1, lastVis + 1, lastVis + 2].filter(
          (n) => n >= 1 && n <= 604
        );
        for (const n of neighborNums) {
          const pInfo = mushafPages[n - 1];
          if (pInfo) void getPageSurahPayloads(pInfo).catch(() => undefined);
          void ensureQcfPageFont(n).catch(() => undefined);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'โหลดหน้ามุศฮัฟไม่สำเร็จ');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visiblePages, currentPage, mushafPages]);

  const goToPage = useCallback((pageNum: number) => {
    const clamped = Math.max(1, Math.min(604, Math.floor(pageNum)));
    setCurrentPage(clamped);
    setSelectedAyah(null);
    setHighlightedKey(null);
    setSelectedAyahNums([]);
    setBookmarkPanelOpen(false);
    setMultiBookmarkNote('');
    setShowBriefThai(false);
  }, []);

  const stepPage = useCallback(
    (delta: number) => {
      const step = twoPageMode ? 2 : 1;
      const base = twoPageMode
        ? currentPage % 2 === 1
          ? currentPage
          : currentPage - 1
        : currentPage;
      goToPage(base + delta * step);
    },
    [twoPageMode, currentPage, goToPage]
  );

  // Keyboard navigation: ArrowLeft = next page (RTL book), ArrowRight = prev page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPage(1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPage(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepPage]);

  const visibleAyahKeys = useMemo(() => {
    const keys: string[] = [];
    for (const p of visiblePages) {
      for (const seg of p.segments) {
        for (let a = seg.from; a <= seg.to; a++) {
          keys.push(`${seg.surah}:${a}`);
        }
      }
    }
    return keys;
  }, [visiblePages]);

  const allVisibleRead = useMemo(() => {
    if (visibleAyahKeys.length === 0) return false;
    return visibleAyahKeys.every((k) => {
      const [s, a] = k.split(':').map(Number);
      return isAyahRead(s, a);
    });
  }, [visibleAyahKeys, isAyahRead]);

  const handleMarkPageRead = useCallback(() => {
    if (visibleAyahKeys.length > 0) {
      markAyahsRead(visibleAyahKeys);
    }
  }, [visibleAyahKeys, markAyahsRead]);

  const dwellKey =
    !loading && visiblePages.length > 0
      ? `mushaf:${visiblePages.map((p) => p.page).join('-')}`
      : null;

  const mushafDwellMs = Math.max(1, visiblePages.length) * 90_000;

  usePageDwellTracker(
    settings.autoTrackReading && !loading,
    dwellKey,
    mushafDwellMs,
    handleMarkPageRead
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx > 0) stepPage(1);
    else stepPage(-1);
  };

  const commitPageInput = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(pageInput);
    if (Number.isFinite(num) && num >= 1 && num <= 604) {
      goToPage(num);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const currentSurahInView = activePageInfo?.surahs[0] ?? 1;
  const currentSurahMeta = surahsByNum.get(currentSurahInView);
  const currentJuzInView = activePageInfo?.juz ?? 1;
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

  const handleSwitchToReader = () => {
    if (selectedAyah) {
      jumpToReader(selectedAyah.surah, selectedAyah.ayah.number);
      return;
    }
    if (highlightedKey) {
      const [sStr, aStr] = highlightedKey.split(':');
      const sNum = Number(sStr);
      const aNum = Number(aStr);
      const onVisiblePage = visiblePages.some((p) =>
        p.segments.some((seg) => seg.surah === sNum && aNum >= seg.from && aNum <= seg.to)
      );
      if (onVisiblePage && Number.isFinite(sNum) && Number.isFinite(aNum)) {
        jumpToReader(sNum, aNum);
        return;
      }
    }
    const firstSeg = activePageInfo?.segments[0];
    jumpToReader(firstSeg?.surah ?? currentSurahInView, firstSeg?.from ?? 1);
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
  const selectedSingleBookmarked = selectedBookmarkId ? isBookmarked(selectedBookmarkId) : false;
  const selectedAnyBookmarked = selectedAyah
    ? isQuranAyahBookmarked(selectedAyah.surah, selectedAyah.ayah.number)
    : false;
  const selectedSurahMaxAyah = selectedAyah
    ? surahsByNum.get(selectedAyah.surah)?.ayahCount ?? 286
    : 286;

  const handleSelectAyahFromSheet = useCallback(
    (ctx: SelectedAyahContext) => {
      setHighlightedKey(null);
      if (bookmarkPanelOpen && selectedAyah && ctx.surah === selectedAyah.surah) {
        setSelectedAyahNums((prev) => {
          const exists = prev.includes(ctx.ayah.number);
          const next = exists
            ? prev.filter((n) => n !== ctx.ayah.number)
            : normalizeAyahNumbers([...prev, ctx.ayah.number]);
          if (next.length === 0) {
            setSelectedAyah(null);
            setBookmarkPanelOpen(false);
            return [];
          }
          setSelectedAyah(ctx);
          return next;
        });
        setShowBriefThai(false);
        return;
      }
      setSelectedAyah(ctx);
      setSelectedAyahNums([ctx.ayah.number]);
      setShowBriefThai(false);
    },
    [bookmarkPanelOpen, selectedAyah]
  );

  const handleRangeEndChange = (targetEnd: number) => {
    if (!selectedAyah) return;
    const minNum = effectiveSelectedNums[0] ?? selectedAyah.ayah.number;
    const clampedEnd = Math.max(minNum, Math.min(selectedSurahMaxAyah, Math.floor(targetEnd) || minNum));
    const range: number[] = [];
    for (let a = minNum; a <= clampedEnd; a++) range.push(a);
    setSelectedAyahNums(range);
  };

  const handleSaveMultiBookmark = () => {
    if (!selectedAyah || effectiveSelectedNums.length === 0) return;
    const payload = buildQuranBookmarkItem({
      surah: selectedAyah.surah,
      surahNameTh: selectedAyah.surahNameTh,
      ayahs: effectiveSelectedNums,
      subtitle: selectedAyah.ayah.translations.th_kfgqpc.slice(0, 80),
      note: multiBookmarkNote.trim(),
    });
    saveBookmark(payload);
    setBookmarkPanelOpen(false);
    setMultiBookmarkNote('');
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <QuranHeaderBar
        mode="mushaf"
        surahLabel={
          currentSurahMeta
            ? `${currentSurahMeta.number}. ${currentSurahMeta.nameTh} • หน้า ${currentPage}`
            : `หน้า ${currentPage} / 604`
        }
        prevDisabled={(visiblePages[0]?.page ?? currentPage) <= 1}
        nextDisabled={(visiblePages[visiblePages.length - 1]?.page ?? currentPage) >= 604}
        prevTitle="หน้าก่อนหน้า"
        nextTitle="หน้าถัดไป"
        onPrev={() => stepPage(-1)}
        onNext={() => stepPage(1)}
        onOpenSurahPicker={() => {
          setGearOpen(false);
          setSurahPickerOpen((v) => !v);
        }}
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
                      jumpToReader(surahAyahLookup.surah.number, surahAyahLookup.ayah);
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
                      goToPage(j.startPage);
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
                  jumpToMushaf({ surah, ayah });
                  setSurahPickerOpen(false);
                  setSurahSearch('');
                }}
              />
              {filteredSurahs.map((s) => {
                const active = s.number === currentSurahInView;
                return (
                  <button
                    key={s.number}
                    type="button"
                    onClick={() => {
                      if (s.startPage) goToPage(s.startPage);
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
                          {s.nameEn} • หน้า {s.startPage ?? 1}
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

              {/* Layout & Spread */}
              <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <div className="font-semibold text-[var(--text-secondary)]">รูปแบบหน้ามุศฮัฟ</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLayoutMode('qcf-v2')}
                    className={`min-h-[38px] rounded-xl border px-2.5 font-medium transition-colors ${
                      effectiveRenderMode === 'qcf-v2'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    15 บรรทัด (QCF)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode('uthmani')}
                    className={`min-h-[38px] rounded-xl border px-2.5 font-medium transition-colors ${
                      effectiveRenderMode === 'uthmani'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    ตัดบรรทัดอัตโนมัติ
                  </button>
                </div>

                {isLargeViewport && (
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({ mushafTwoPageSpread: !settings.mushafTwoPageSpread })
                    }
                    className={`flex min-h-[40px] w-full items-center justify-between rounded-xl border px-3 font-medium ${
                      settings.mushafTwoPageSpread
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {settings.mushafTwoPageSpread ? (
                        <Columns2 className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                      มุมมอง 2 หน้าคู่
                    </span>
                    <span>{settings.mushafTwoPageSpread ? 'เปิด' : 'ปิด'}</span>
                  </button>
                )}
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
                    ไปหน้านี้
                  </button>
                </form>

                <select
                  aria-label="เลือกญุซอ์"
                  value={currentJuzInView}
                  onChange={(e) => {
                    const j = juzIndex.find((item) => item.juz === Number(e.target.value));
                    if (j) {
                      goToPage(j.startPage);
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
                    playSurah(currentSurahInView);
                    setGearOpen(false);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Play className="h-4 w-4 text-[var(--accent)]" />
                  <span>ฟังซูเราะฮ์ในหน้านี้</span>
                </button>

                <button
                  type="button"
                  onClick={handleMarkPageRead}
                  className={`flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border px-3 font-semibold transition-colors ${
                    allVisibleRead
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{allVisibleRead ? 'อ่านหน้านี้แล้ว' : 'บันทึกอ่านหน้านี้'}</span>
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

      {/* Native-Scrolling Mushaf Canvas */}
      <div
        className="relative py-3 sm:py-5"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Left / Right Side Page-Turn Buttons (RTL book: Left = Next Page, Right = Previous Page) */}
        {!loading && !loadError && visiblePages.length > 0 && !surahPickerOpen && !gearOpen && (
          <>
            <button
              type="button"
              disabled={(visiblePages[visiblePages.length - 1]?.page ?? currentPage) >= 604}
              onClick={() => stepPage(1)}
              aria-label="หน้าถัดไป"
              title="หน้าถัดไป (ลูกศรซ้าย / ปัดขวา)"
              className="fixed left-1.5 sm:left-3 md:left-4 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center justify-center gap-0.5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/90 px-1.5 py-3 sm:px-2.5 sm:py-3.5 text-[var(--text-primary)] shadow-lg backdrop-blur-md transition-all hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-95 disabled:pointer-events-none disabled:opacity-25"
            >
              <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
              <span className="hidden sm:block text-[10px] font-semibold leading-none">
                ถัดไป
              </span>
            </button>

            <button
              type="button"
              disabled={(visiblePages[0]?.page ?? currentPage) <= 1}
              onClick={() => stepPage(-1)}
              aria-label="หน้าก่อนหน้า"
              title="หน้าก่อนหน้า (ลูกศรขวา / ปัดซ้าย)"
              className="fixed right-1.5 sm:right-3 md:right-4 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center justify-center gap-0.5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/90 px-1.5 py-3 sm:px-2.5 sm:py-3.5 text-[var(--text-primary)] shadow-lg backdrop-blur-md transition-all hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-95 disabled:pointer-events-none disabled:opacity-25"
            >
              <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" />
              <span className="hidden sm:block text-[10px] font-semibold leading-none">
                ก่อนหน้า
              </span>
            </button>
          </>
        )}

        <div
          className={`${
            twoPageMode
              ? isFullscreen && isFullWidth
                ? 'mx-auto max-w-none px-4 sm:px-16'
                : 'mx-auto max-w-6xl px-4 sm:px-16'
              : `reading-container ${
                  isFullscreen && isFullWidth ? 'is-full-width' : ''
                } sm:px-14`
          } space-y-4`}
        >
          {loading && (
            <div className="flex items-center justify-center py-20 text-sm text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              กำลังเปิดหน้ามุศฮัฟ...
            </div>
          )}

          {loadError && (
            <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
              {loadError}
            </div>
          )}

          {!loading && !loadError && visiblePages.length > 0 && (
            <div
              className={`grid gap-4 sm:gap-5 ${
                twoPageMode && visiblePages.length === 2 ? 'lg:grid-cols-2' : 'grid-cols-1'
              }`}
              style={
                twoPageMode && visiblePages.length === 2
                  ? { direction: 'rtl' }
                  : undefined
              }
            >
              {visiblePages.map((pageInfo) => (
                <div key={pageInfo.page} style={{ direction: 'ltr' }}>
                  <MushafPageSheet
                    pageInfo={pageInfo}
                    qcfPage={qcfPages ? qcfPages[pageInfo.page - 1] ?? null : null}
                    renderMode={effectiveRenderMode}
                    surahsByNum={surahsByNum}
                    payloadMap={payloadMap}
                    fontSize={settings.mushafFontSize}
                    selectedKeys={selectedKeys}
                    activeAudioSurah={currentSurah}
                    activeAudioAyah={currentAyah}
                    getHifzStatus={getHifzStatus}
                    isQuranAyahBookmarked={isQuranAyahBookmarked}
                    isAyahRead={isAyahRead}
                    onSelectAyah={handleSelectAyahFromSheet}
                  />
                </div>
              ))}
            </div>
          )}

          <div className="pb-2 text-center text-[11px] text-[var(--text-muted)]">
            หน้า {visiblePages.length === 2 ? `${visiblePages[0].page}–${visiblePages[1].page}` : currentPage} / 604 • ฟอนต์มุศฮัฟ QCF V2 • แตะคำ/อายะฮ์เพื่อฟังเสียงหรือเปิดคำแปล • กดปุ่มซ้าย-ขวาหรือปัดเพื่อเปลี่ยนหน้า
          </div>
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
                  หน้า {selectedAyah.ayah.page ?? currentPage} • ญุซอ์{' '}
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
                if (sheikhTracks.length > 1) {
                  return sheikhTracks.map((tr) => {
                    const playingThisTrack =
                      currentSurah === selectedAyah.surah &&
                      currentTrack?.id === tr.id &&
                      isPlaying;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() =>
                          playSurah(selectedAyah.surah, 'sheikh-abdallah-humeid', tr.id)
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

            {(bookmarkPanelOpen || effectiveSelectedNums.length > 1) && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--gold)]/50 bg-[var(--gold-soft)]/35 p-2.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  เลือก {effectiveSelectedNums.length} อายะฮ์ (
                  {selectedAyah.surah}:{formatAyahSelectionLabel(effectiveSelectedNums)})
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[var(--text-muted)]">ถึงอายะฮ์:</span>
                  <input
                    type="number"
                    min={effectiveSelectedNums[0] ?? 1}
                    max={selectedSurahMaxAyah}
                    value={effectiveSelectedNums[effectiveSelectedNums.length - 1] ?? 1}
                    onChange={(e) => handleRangeEndChange(Number(e.target.value))}
                    aria-label="ถึงอายะฮ์ที่"
                    className="min-h-[32px] w-16 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 text-center font-bold tabular-nums"
                  />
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
                      setMultiBookmarkNote('');
                    }}
                    className="min-h-[32px] rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 font-semibold text-[var(--danger)]"
                  >
                    ลบบุ๊กมาร์ก
                  </button>
                )}
              </div>
            )}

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

            {showBriefThai && (
              <div className="font-thai rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)]">
                {selectedAyah.ayah.translations.th_kfgqpc}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
