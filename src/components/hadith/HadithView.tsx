import {
  Bookmark,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getHadeethEncFull, getNawawi40 } from '../../lib/dataLoader';
import {
  getEffectiveHadithReadCount,
  incrementHadithReadCount,
  loadHadithReadCounts,
  orderHadeethEncList,
  sampleRandomUnreadIds,
} from '../../lib/hadithOrdering';
import {
  getHadithPartStatuses,
  hadithPartHifzKey,
  splitHadithArabic,
  type HadithPartKind,
} from '../../lib/hadithParts';
import { usePageDwellTracker } from '../../lib/readingTracker';
import { parseSurahAyahQuery } from '../../lib/surahSearch';
import type { HadithItem, HifzStatus, MaskMode } from '../../types/models';
import { SurahAyahJumpCard } from '../shared/SurahAyahJumpCard';
import { WordMasker } from '../shared/WordMasker';

const MASK_MODES: Array<{ id: MaskMode; label: string }> = [
  { id: 'full', label: 'แสดงเต็ม' },
  { id: 'first-words', label: '3 คำแรก' },
  { id: 'first-letter', label: 'ตัวอักษรแรก' },
  { id: 'cloze-50', label: 'ซ่อน 50%' },
  { id: 'hidden', label: 'ซ่อนทั้งหมด' },
];

/**
 * Renders Hadith Arabic text in Kitab font while switching quoted Quran segments
 * (`{...}` or `﴿...﴾`) to the Uthmanic Hafs Mushaf font with distinct styling.
 */
function renderHadithArabicWithQuranQuotes(text: string): ReactNode {
  const parts = text.split(/(\{[^{}]+\}|﴿[^﴾]+﴾)/g);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => {
    if (!part) return null;
    const isBrace = part.startsWith('{') && part.endsWith('}');
    const isOrnate = part.startsWith('﴿') && part.endsWith('﴾');
    if (isBrace || isOrnate) {
      const inner = part.slice(1, -1).trim();
      return (
        <span
          key={idx}
          className="quran-quote-inline font-arabic mx-1 inline rounded-lg border border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 px-2 py-0.5 text-[var(--accent-text)]"
          title="ตัวบทอัลกุรอาน (ฟอนต์มุศฮัฟ)"
        >
          <span className="text-[var(--gold)]">﴿</span>
          {inner}
          <span className="text-[var(--gold)]">﴾</span>
        </span>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function getQuranWordIndices(words: string[]): Set<number> {
  const indices = new Set<number>();
  let inQuran = false;
  words.forEach((w, idx) => {
    const opens = w.includes('{') || w.includes('﴿');
    const closes = w.includes('}') || w.includes('﴾');
    if (opens) inQuran = true;
    if (inQuran) indices.add(idx);
    if (closes) inQuran = false;
  });
  return indices;
}

function matchesGradeFilter(item: HadithItem, gradeFilter: 'all' | 'sahih' | 'hasan'): boolean {
  if (gradeFilter === 'sahih' && !item.gradeTh.includes('เศาะฮีห')) return false;
  if (gradeFilter === 'hasan' && !item.gradeTh.includes('ฮะซัน')) return false;
  return true;
}

export function HadithView() {
  const {
    settings,
    surahsIndex,
    readingLog,
    isBookmarked,
    toggleBookmark,
    getHifzStatus,
    setHifzStatus,
    isHadithRead,
    markHadithRead,
    hadithTarget,
    jumpToReader,
  } = useApp();

  const [collection, setCollection] = useState<'nawawi40' | 'hadeethenc'>('nawawi40');
  const [nawawiItems, setNawawiItems] = useState<HadithItem[]>([]);
  const [encItems, setEncItems] = useState<HadithItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string>('nawawi-1');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'all' | 'sahih' | 'hasan'>('all');
  const [hadithReadCounts, setHadithReadCounts] = useState<Record<string, number>>(() =>
    loadHadithReadCounts()
  );
  const [randomUnreadIds, setRandomUnreadIds] = useState<string[]>([]);

  const [studyMode, setStudyMode] = useState<'read' | 'memorize'>('read');
  const [memorizeScope, setMemorizeScope] = useState<'matn' | 'sanad' | 'all'>('matn');
  const [maskMode, setMaskMode] = useState<MaskMode>('cloze-50');
  const [hideThai, setHideThai] = useState(false);
  const [showEnglish, setShowEnglish] = useState(false);

  const readHadithRef = useRef(readingLog.readHadith);
  readHadithRef.current = readingLog.readHadith;
  const readCountsRef = useRef(hadithReadCounts);
  readCountsRef.current = hadithReadCounts;
  const hadithTargetRef = useRef(hadithTarget);
  hadithTargetRef.current = hadithTarget;
  const gradeFilterRef = useRef(gradeFilter);
  gradeFilterRef.current = gradeFilter;

  // Load Nawawi40 immediately
  useEffect(() => {
    let active = true;
    setLoading(true);
    getNawawi40()
      .then((list) => {
        if (!active) return;
        setNawawiItems(list);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'โหลดฮะดีษนะวาวีย์ไม่สำเร็จ');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Lazy-load HadeethEnc 846 hadiths when switched
  useEffect(() => {
    if (collection !== 'hadeethenc' || encItems !== null) return;
    let active = true;
    setLoading(true);
    getHadeethEncFull()
      .then((list) => {
        if (!active) return;
        setEncItems(list);
        setLoading(false);
        const gradeItems = list.filter((i) => matchesGradeFilter(i, gradeFilterRef.current));
        const sampled = sampleRandomUnreadIds(gradeItems, readHadithRef.current, 3);
        setRandomUnreadIds(sampled);
        const ordered = orderHadeethEncList({
          items: gradeItems,
          readMap: readHadithRef.current,
          readCounts: readCountsRef.current,
          randomUnreadIds: sampled,
        });
        const targetIsEnc = hadithTargetRef.current?.collection === 'hadeethenc';
        if (!targetIsEnc && (!selectedId || selectedId.startsWith('nawawi-'))) {
          const firstItem = ordered.orderedItems[0] ?? list[0];
          if (firstItem) setSelectedId(firstItem.id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'โหลดสารานุกรมฮะดีษไม่สำเร็จ');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [collection, encItems, selectedId]);

  useEffect(() => {
    if (hadithTarget) {
      setCollection(hadithTarget.collection);
      setSelectedId(hadithTarget.id);
    }
  }, [hadithTarget]);

  const activeList = useMemo(
    () => (collection === 'nawawi40' ? nawawiItems : encItems ?? []),
    [collection, nawawiItems, encItems]
  );

  const surahAyahLookup = useMemo(
    () => parseSurahAyahQuery(searchQuery, surahsIndex),
    [searchQuery, surahsIndex]
  );

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeList.filter((item) => {
      if (!matchesGradeFilter(item, gradeFilter)) return false;
      if (!q) return true;
      return (
        String(item.number) === q ||
        item.titleTh.toLowerCase().includes(q) ||
        item.thaiText.toLowerCase().includes(q) ||
        item.arabic.includes(searchQuery.trim())
      );
    });
  }, [activeList, searchQuery, gradeFilter]);

  const isOrderedHadeethEnc = collection === 'hadeethenc' && searchQuery.trim() === '';

  const hadeethEncOrdering = useMemo(() => {
    if (!isOrderedHadeethEnc) return null;
    return orderHadeethEncList({
      items: filteredList,
      readMap: readingLog.readHadith,
      readCounts: hadithReadCounts,
      randomUnreadIds,
    });
  }, [
    isOrderedHadeethEnc,
    filteredList,
    readingLog.readHadith,
    hadithReadCounts,
    randomUnreadIds,
  ]);

  const displayList = useMemo(
    () => (hadeethEncOrdering ? hadeethEncOrdering.orderedItems : filteredList),
    [hadeethEncOrdering, filteredList]
  );

  const currentIdx = displayList.findIndex((h) => h.id === selectedId);
  const currentItem =
    (currentIdx >= 0 ? displayList[currentIdx] : displayList[0]) ?? null;

  const refreshHadeethEncRandom = (
    grade: 'all' | 'sahih' | 'hasan',
    selectFirst: boolean
  ) => {
    if (!encItems || encItems.length === 0) return;
    const gradeItems = encItems.filter((i) => matchesGradeFilter(i, grade));
    const sampled = sampleRandomUnreadIds(gradeItems, readingLog.readHadith, 3);
    setRandomUnreadIds(sampled);
    if (selectFirst) {
      const ordered = orderHadeethEncList({
        items: gradeItems,
        readMap: readingLog.readHadith,
        readCounts: hadithReadCounts,
        randomUnreadIds: sampled,
      });
      if (ordered.orderedItems[0]) {
        setSelectedId(ordered.orderedItems[0].id);
      }
    }
  };

  const handleCollectionSwitch = (next: 'nawawi40' | 'hadeethenc') => {
    setCollection(next);
    setSearchQuery('');
    if (next === 'nawawi40' && nawawiItems[0]) {
      setSelectedId(nawawiItems[0].id);
    } else if (next === 'hadeethenc' && encItems && encItems.length > 0) {
      refreshHadeethEncRandom(gradeFilter, true);
    }
  };

  const handleGradeFilterChange = (nextGrade: 'all' | 'sahih' | 'hasan') => {
    setGradeFilter(nextGrade);
    if (collection === 'hadeethenc' && encItems && encItems.length > 0) {
      refreshHadeethEncRandom(nextGrade, true);
    }
  };

  const handleRecordHadithRead = (
    col: 'nawawi40' | 'hadeethenc',
    id: string
  ) => {
    markHadithRead(col, id);
    setHadithReadCounts(incrementHadithReadCount(col, id));
  };

  const hifzKey = currentItem ? `hadith:${currentItem.collection}:${currentItem.id}` : '';
  const hifzStatus = hifzKey ? getHifzStatus(hifzKey) : 'none';
  const hadithRead = currentItem
    ? isHadithRead(currentItem.collection, currentItem.id)
    : false;
  const currentReadCount = currentItem
    ? getEffectiveHadithReadCount(currentItem, readingLog.readHadith, hadithReadCounts)
    : 0;
  const bookmarkId = currentItem ? `hadith:${currentItem.collection}:${currentItem.id}` : '';
  const bookmarked = bookmarkId ? isBookmarked(bookmarkId) : false;
  const hadithParts = useMemo(
    () => (currentItem ? splitHadithArabic(currentItem.arabic) : null),
    [currentItem]
  );
  const partStatuses = useMemo(
    () =>
      currentItem
        ? getHadithPartStatuses(currentItem.collection, currentItem.id, getHifzStatus)
        : { matn: 'none' as HifzStatus, sanad: 'none' as HifzStatus, details: 'none' as HifzStatus, overall: 'none' as HifzStatus },
    [currentItem, getHifzStatus]
  );

  const cyclePartStatus = (part: HadithPartKind) => {
    if (!currentItem) return;
    const current = partStatuses[part];
    const next: HifzStatus =
      current === 'none'
        ? 'learning'
        : current === 'learning'
          ? 'memorized'
          : 'none';
    setHifzStatus(hadithPartHifzKey(currentItem.collection, currentItem.id, part), next);

    const nextMatn = part === 'matn' ? next : partStatuses.matn;
    const nextSanad = part === 'sanad' ? next : partStatuses.sanad;
    const hasSanad = Boolean(hadithParts?.sanad);
    if (nextMatn === 'memorized' && (!hasSanad || nextSanad === 'memorized')) {
      setHifzStatus(hifzKey, 'memorized');
    } else if (nextMatn !== 'none' || nextSanad !== 'none') {
      setHifzStatus(hifzKey, 'learning');
    } else {
      setHifzStatus(hifzKey, 'none');
    }
  };

  const hasQuranQuotes = currentItem ? /[{﴿]/.test(currentItem.arabic) : false;
  const { activeMaskWords, activeMutedIndices, activeQuranIndices } = useMemo(() => {
    if (!currentItem || !hadithParts) {
      return {
        activeMaskWords: [] as string[],
        activeMutedIndices: undefined as Set<number> | undefined,
        activeQuranIndices: new Set<number>(),
      };
    }
    if (memorizeScope === 'matn' && hadithParts.matnWords.length > 0) {
      return {
        activeMaskWords: hadithParts.matnWords,
        activeMutedIndices: undefined,
        activeQuranIndices: getQuranWordIndices(hadithParts.matnWords),
      };
    }
    if (memorizeScope === 'sanad' && hadithParts.sanadWords.length > 0) {
      return {
        activeMaskWords: hadithParts.sanadWords,
        activeMutedIndices: undefined,
        activeQuranIndices: getQuranWordIndices(hadithParts.sanadWords),
      };
    }
    const combined = [
      ...hadithParts.sanadWords,
      ...hadithParts.matnWords,
      ...hadithParts.takhrijWords,
    ];
    const muted = new Set<number>();
    for (let i = 0; i < hadithParts.sanadWords.length; i++) muted.add(i);
    const tailOffset = hadithParts.sanadWords.length + hadithParts.matnWords.length;
    for (let i = 0; i < hadithParts.takhrijWords.length; i++) muted.add(tailOffset + i);
    return {
      activeMaskWords: combined.length > 0 ? combined : currentItem.words,
      activeMutedIndices: muted.size > 0 ? muted : undefined,
      activeQuranIndices: getQuranWordIndices(combined.length > 0 ? combined : currentItem.words),
    };
  }, [currentItem, hadithParts, memorizeScope]);

  usePageDwellTracker(
    settings.autoTrackReading && !loading && Boolean(currentItem),
    currentItem ? `hadith:${currentItem.collection}:${currentItem.id}` : null,
    8000,
    () => {
      if (currentItem) handleRecordHadithRead(currentItem.collection, currentItem.id);
    }
  );

  return (
    <div className="flex min-w-0 flex-1">
      {/* Mobile / Tablet Sidebar Backdrop */}
      {sidebarOpen && (
        <button
          type="button"
          aria-label="ปิดรายการฮะดีษ"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      {/* Hadith List Sidebar */}
      {sidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-50 flex w-72 sm:w-80 shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl lg:sticky lg:top-0 lg:z-20 lg:h-dvh lg:self-start lg:shadow-none">
          <div className="space-y-2.5 border-b border-[var(--border-color)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleCollectionSwitch('nawawi40')}
                  className={`min-h-[34px] rounded-lg font-semibold ${
                    collection === 'nawawi40'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  นะวาวีย์ (42)
                </button>
                <button
                  type="button"
                  onClick={() => handleCollectionSwitch('hadeethenc')}
                  className={`min-h-[34px] rounded-lg font-semibold ${
                    collection === 'hadeethenc'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  คลังแปลไทย (846)
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] lg:hidden"
              >
                <PanelLeftClose className="h-4 w-4" />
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
                    setSearchQuery('');
                    if (window.innerWidth < 1024) setSidebarOpen(false);
                  }
                }}
                placeholder="ค้นหาฮะดีษ หรือ ซูเราะฮ์:อายะฮ์ (เช่น 2:285)..."
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {collection === 'hadeethenc' && (
              <div className="flex gap-1 text-[11px]">
                {(
                  [
                    { id: 'all', label: 'ทั้งหมด' },
                    { id: 'sahih', label: 'เศาะฮีหฺ' },
                    { id: 'hasan', label: 'ฮะซัน' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleGradeFilterChange(g.id)}
                    className={`flex-1 rounded-lg border py-1 font-medium ${
                      gradeFilter === g.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
            <SurahAyahJumpCard
              lookup={surahAyahLookup}
              onJumpToQuran={(surah, ayah) => {
                jumpToReader(surah, ayah);
                setSearchQuery('');
                if (window.innerWidth < 1024) setSidebarOpen(false);
              }}
            />

            {(() => {
              const renderSidebarItem = (
                item: HadithItem,
                options?: { frequentCount?: number; isRecommended?: boolean }
              ) => {
                const active = currentItem?.id === item.id;
                const memorized =
                  getHifzStatus(`hadith:${item.collection}:${item.id}`) === 'memorized';
                const readDone = isHadithRead(item.collection, item.id);
                const frequentCount = options?.frequentCount ?? 0;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      if (window.innerWidth < 1024) setSidebarOpen(false);
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-white shadow-sm'
                        : 'hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-lg px-1 text-xs font-bold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {item.collection === 'nawawi40' ? item.number : '#'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-xs font-semibold leading-snug">
                        {item.titleTh}
                      </div>
                      {(memorized || readDone || frequentCount > 0 || options?.isRecommended) && (
                        <div className="mt-1 flex flex-wrap gap-2 text-[10px] font-bold">
                          {options?.isRecommended && !readDone && (
                            <span className={active ? 'text-white/90' : 'text-[var(--gold)]'}>
                              ✦ สุ่มแนะนำ
                            </span>
                          )}
                          {memorized && (
                            <span className={active ? 'text-white/90' : 'text-[var(--accent)]'}>
                              ✓ ท่องจำแล้ว
                            </span>
                          )}
                          {frequentCount > 0 ? (
                            <span className={active ? 'text-white/85' : 'text-[var(--accent-text)]'}>
                              อ่านบ่อย • {frequentCount} ครั้ง
                            </span>
                          ) : readDone && !memorized ? (
                            <span className={active ? 'text-white/80' : 'text-[var(--text-muted)]'}>
                              ✓ อ่านแล้ว
                            </span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </button>
                );
              };

              if (hadeethEncOrdering) {
                const { randomUnread, frequentRead, remainingUnread, effectiveCounts } =
                  hadeethEncOrdering;
                const frequentBudget = Math.max(0, 250 - randomUnread.length);
                const visibleFrequent = frequentRead.slice(0, frequentBudget);
                const remainingBudget = Math.max(
                  0,
                  250 - randomUnread.length - visibleFrequent.length
                );
                const visibleRemaining = remainingUnread.slice(0, remainingBudget);

                return (
                  <>
                    {randomUnread.length > 0 && (
                      <div className="space-y-1 pb-2">
                        <div className="flex items-center justify-between px-2 pt-1 text-[11px] font-bold text-[var(--accent-text)]">
                          <span>สุ่มแนะนำ (ยังไม่อ่าน)</span>
                          <button
                            type="button"
                            onClick={() => refreshHadeethEncRandom(gradeFilter, true)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                            title="สุ่มฮะดีษที่ยังไม่อ่านชุดใหม่ 3 บท"
                          >
                            <Shuffle className="h-3 w-3" />
                            สุ่มใหม่
                          </button>
                        </div>
                        {randomUnread.map((item) =>
                          renderSidebarItem(item, {
                            isRecommended: true,
                            frequentCount: effectiveCounts[item.id] ?? 0,
                          })
                        )}
                      </div>
                    )}

                    {visibleFrequent.length > 0 && (
                      <div className="space-y-1 border-t border-[var(--border-color)] pt-2 pb-2">
                        <div className="px-2 text-[11px] font-bold text-[var(--text-secondary)]">
                          ฮะดีษที่อ่านบ่อย ({frequentRead.length})
                        </div>
                        {visibleFrequent.map((item) =>
                          renderSidebarItem(item, {
                            frequentCount: effectiveCounts[item.id] ?? 0,
                          })
                        )}
                      </div>
                    )}

                    {visibleRemaining.length > 0 && (
                      <div className="space-y-1 border-t border-[var(--border-color)] pt-2">
                        <div className="px-2 text-[11px] font-bold text-[var(--text-muted)]">
                          ฮะดีษอื่น ๆ ({remainingUnread.length})
                        </div>
                        {visibleRemaining.map((item) => renderSidebarItem(item))}
                      </div>
                    )}
                  </>
                );
              }

              return displayList.slice(0, 250).map((item) => renderSidebarItem(item));
            })()}

            {displayList.length > 250 && (
              <div className="px-3 py-2 text-center text-xs text-[var(--text-muted)]">
                แสดง 250 จาก {displayList.length} รายการ — พิมพ์คำค้นเพื่อกรองให้แคบลง
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Hadith Reader & Memorizer Pane */}
      <section className="flex min-w-0 flex-1 flex-col">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/80 px-3 sm:px-5 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-medium"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">รายการฮะดีษ</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentIdx <= 0}
                onClick={() => {
                  const prev = displayList[currentIdx - 1];
                  if (prev) setSelectedId(prev.id);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={currentIdx < 0 || currentIdx >= displayList.length - 1}
                onClick={() => {
                  const next = displayList[currentIdx + 1];
                  if (next) setSelectedId(next.id);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Read vs Memorize shared engine switch */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
              <button
                type="button"
                onClick={() => setStudyMode('read')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 font-semibold ${
                  studyMode === 'read'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                อ่านศึกษา
              </button>
              <button
                type="button"
                onClick={() => setStudyMode('memorize')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 font-semibold ${
                  studyMode === 'memorize'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Brain className="h-3.5 w-3.5" />
                โหมดท่องจำ (ซ่อนคำ)
              </button>
            </div>
          </div>
        </div>

        <div className="reading-container py-4 sm:py-6">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              กำลังโหลดคลังฮะดีษ...
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
              {error}
            </div>
          ) : currentItem ? (
            <div className="space-y-4">
              {/* Hadith Card */}
              <article className="reading-item rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-bold text-[var(--accent-text)]">
                        {currentItem.collection === 'nawawi40'
                          ? `40 ฮะดีษ นะวาวีย์ • บทที่ ${currentItem.number}`
                          : `HadeethEnc #${currentItem.number}`}
                      </span>
                      {currentItem.gradeTh && (
                        <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 font-medium text-[var(--text-primary)]">
                          {currentItem.gradeTh}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                      {currentItem.titleTh}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleRecordHadithRead(currentItem.collection, currentItem.id)
                      }
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        hadithRead
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                      {hadithRead
                        ? currentReadCount > 1
                          ? `อ่านแล้ว (${currentReadCount} ครั้ง)`
                          : 'อ่านแล้ว (+1)'
                        : 'บันทึกว่าอ่านแล้ว'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setHifzStatus(
                          hifzKey,
                          hifzStatus === 'memorized' ? 'none' : 'memorized'
                        )
                      }
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        hifzStatus === 'memorized'
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {hifzStatus === 'memorized' ? 'ท่องจำแล้ว' : 'บันทึกว่าจำได้'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        toggleBookmark({
                          id: bookmarkId,
                          type: 'hadith',
                          title: currentItem.titleTh,
                          subtitle: currentItem.thaiText.slice(0, 90),
                          hadithId: currentItem.id,
                          collection: currentItem.collection,
                        })
                      }
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                        bookmarked
                          ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                      }`}
                    >
                      <Bookmark className="h-4 w-4" fill={bookmarked ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                </div>

                {/* 3-Part Hadith Memorization Tracker (Matn / Sanad / Details) */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)]/80 bg-[var(--bg-subtle)]/40 px-3 py-2 text-[11px]">
                  <span className="font-semibold text-[var(--text-muted)]">
                    แยกระดับการจำ (แตะเพื่อสลับ):
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { part: 'matn' as const, label: 'ตัวบท (มัตน์)' },
                        ...(hadithParts?.sanad
                          ? [{ part: 'sanad' as const, label: 'สายรายงาน (สะนัด)' }]
                          : []),
                        { part: 'details' as const, label: 'รายละเอียด/ความเข้าใจ' },
                      ] as const
                    ).map(({ part, label }) => {
                      const st = partStatuses[part];
                      const statusText =
                        st === 'memorized'
                          ? 'จำแล้ว'
                          : st === 'learning'
                            ? 'กำลังฝึก'
                            : 'ยังไม่จำ';
                      return (
                        <button
                          key={part}
                          type="button"
                          onClick={() => cyclePartStatus(part)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-semibold transition-colors ${
                            st === 'memorized'
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                              : st === 'learning'
                                ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:border-[var(--accent)]'
                          }`}
                        >
                          <span>{label}:</span>
                          <span>{statusText}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mask mode toolbar when memorizing */}
                {studyMode === 'memorize' && (
                  <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/70 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1 text-[11px]">
                        <span className="mr-1 font-semibold text-[var(--text-muted)]">
                          ส่วนที่ฝึก:
                        </span>
                        {(
                          [
                            { id: 'matn', label: 'เฉพาะตัวบท (มัตน์)', disabled: !hadithParts?.matnWords.length },
                            { id: 'sanad', label: 'เฉพาะสายรายงาน', disabled: !hadithParts?.sanadWords.length },
                            { id: 'all', label: 'ทั้งบท (แยกสี)', disabled: false },
                          ] as const
                        ).map((sc) => (
                          <button
                            key={sc.id}
                            type="button"
                            disabled={sc.disabled}
                            onClick={() => setMemorizeScope(sc.id)}
                            className={`rounded-lg border px-2.5 py-1 font-semibold disabled:opacity-40 ${
                              memorizeScope === sc.id
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {sc.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setHideThai((v) => !v)}
                        className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                          hideThai
                            ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {hideThai ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {hideThai ? 'ซ่อนคำแปล' : 'แสดงคำแปล'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {MASK_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMaskMode(m.id)}
                          className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-semibold ${
                            maskMode === m.id
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Arabic Text / Shared WordMasker */}
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)]/70 pb-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ayah-marker)]">
                        <span className="h-2 w-2 rounded-full bg-[var(--ayah-marker)]" />
                        ตัวบท (มัตน์) สีเข้ม
                      </span>
                      {hadithParts?.sanad && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-muted)]">
                          <span className="h-2 w-2 rounded-full bg-[var(--text-muted)]" />
                          สายรายงาน/อ้างอิง สีอ่อนกว่า
                        </span>
                      )}
                    </div>
                    {hasQuranQuotes && (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                        <span className="font-arabic text-sm text-[var(--gold)]">﴿...﴾</span>
                        อายะฮ์กุรอาน (ฟอนต์มุศฮัฟ)
                      </span>
                    )}
                  </div>
                  {studyMode === 'memorize' ? (
                    <WordMasker
                      words={activeMaskWords}
                      mode={maskMode}
                      resetKey={`${currentItem.id}-${memorizeScope}`}
                      arabicFontSize={settings.arabicFontSize}
                      fontClassName="font-hadith"
                      quranWordIndices={activeQuranIndices}
                      mutedWordIndices={activeMutedIndices}
                    />
                  ) : (
                    <div
                      dir="rtl"
                      className="font-hadith whitespace-pre-line text-right leading-[2.15]"
                      style={{ fontSize: `${settings.arabicFontSize}px` }}
                    >
                      {hadithParts?.sanad && (
                        <span className="text-[var(--text-muted)]">
                          {hadithParts.sanad}{' '}
                        </span>
                      )}
                      <span className="font-medium text-[var(--ayah-marker)]">
                        {renderHadithArabicWithQuranQuotes(
                          hadithParts?.matn || currentItem.arabic
                        )}
                      </span>
                      {hadithParts?.takhrij && (
                        <div className="mt-2 text-[0.78em] text-[var(--text-muted)]">
                          {hadithParts.takhrij}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Thai Translation */}
                {(!hideThai || studyMode === 'read') ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--accent-text)]">
                        คำแปลภาษาไทย
                      </span>
                      {currentItem.englishText && (
                        <button
                          type="button"
                          onClick={() => setShowEnglish((v) => !v)}
                          className="text-xs text-[var(--text-muted)] hover:text-[var(--accent)]"
                        >
                          {showEnglish ? 'ซ่อนภาษาอังกฤษ' : 'แสดงภาษาอังกฤษควบคู่'}
                        </button>
                      )}
                    </div>
                    <p
                      className="font-thai m-0 rounded-xl bg-[var(--bg-subtle)]/55 p-3.5 text-[var(--text-primary)] whitespace-pre-line"
                      style={{ fontSize: `${settings.thaiFontSize}px` }}
                    >
                      {currentItem.thaiText || 'ไม่มีคำแปลภาษาไทยสำหรับรายการนี้'}
                    </p>
                    {showEnglish && currentItem.englishText && (
                      <p className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                        {currentItem.englishText}
                      </p>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setHideThai(false)}
                    className="w-full rounded-xl border border-dashed border-[var(--border-color)] py-2.5 text-xs font-medium text-[var(--text-muted)] hover:border-[var(--accent)]"
                  >
                    คำแปลถูกซ่อนอยู่ — แตะเพื่อแสดงคำแปลไทย
                  </button>
                )}

                {/* Explanation & Benefits */}
                {currentItem.explanationTh && (
                  <div className="rounded-xl border border-[var(--gold)]/30 bg-[var(--gold-soft)]/45 p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--gold)]">
                      <Sparkles className="h-3.5 w-3.5" />
                      คำอธิบายฮะดีษ
                    </div>
                    <p
                      className="font-thai m-0 whitespace-pre-line text-[var(--text-primary)]"
                      style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                    >
                      {currentItem.explanationTh}
                    </p>
                  </div>
                )}

                {currentItem.benefitsTh && (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/45 p-4 space-y-1.5">
                    <div className="text-xs font-bold text-[var(--accent-text)]">
                      ประโยชน์และบทเรียนที่ได้รับ
                    </div>
                    <p
                      className="font-thai m-0 whitespace-pre-line text-[var(--text-secondary)]"
                      style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                    >
                      {currentItem.benefitsTh}
                    </p>
                  </div>
                )}

                {currentItem.takhrijTh && (
                  <div className="text-xs text-[var(--text-muted)]">
                    <strong>ที่มา (ตัครีจญ์):</strong> {currentItem.takhrijTh}
                  </div>
                )}
              </article>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
