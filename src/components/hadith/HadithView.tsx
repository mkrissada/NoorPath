import {
  AlertCircle,
  Bookmark,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardEdit,
  ExternalLink,
  Eye,
  EyeOff,
  FolderTree,
  Loader2,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { hasArabicChars } from '../../lib/arabicSearch';
import {
  getHadeethEncDataset,
  getHadeethEncErrata,
  getNawawi40,
} from '../../lib/dataLoader';
import {
  buildCategoryIndex,
  getCategoryPath,
  getHadithCategoryPaths,
  matchesHadithGrade,
  NAWAWI_CATEGORY_ID,
  type HadithGradeFilter,
} from '../../lib/hadithCategories';
import {
  applyHadithErrataToField,
  ERRATA_FIELD_LABELS,
  ERRATA_STATUS_LABELS,
  loadLocalHadithErrata,
  mergeHadithErrata,
  saveLocalHadithErrata,
} from '../../lib/hadithErrata';
import {
  getEffectiveHadithReadCount,
  incrementHadithReadCount,
  loadHadithReadCounts,
  orderHadeethEncList,
  sampleRandomUnreadIds,
} from '../../lib/hadithOrdering';
import {
  getHadithNotesForItem,
  loadHadithNotes,
  makeHadithNoteKey,
  saveHadithNotes,
} from '../../lib/hadithNotes';
import {
  getHadithPartStatuses,
  hadithPartHifzKey,
  splitHadithArabic,
  splitHadithThai,
  type HadithPartKind,
} from '../../lib/hadithParts';
import {
  buildHadithSearchSuggestionsIndex,
  getInlineGhostCompletion,
  getSearchSuggestions,
  searchAllHadiths,
  type SearchSuggestion,
} from '../../lib/hadithSearchSuggest';
import { applyTypoFixesPreview, formatTypoFixFields } from '../../lib/hadithTypos';
import { usePageDwellTracker } from '../../lib/readingTracker';
import { parseSurahAyahQuery } from '../../lib/surahSearch';
import type {
  HadeethEncDataset,
  HadithErrataEntry,
  HadithErrataField,
  HadithErrataStatus,
  HadithItem,
  HadithNote,
  HifzStatus,
  MaskMode,
} from '../../types/models';
import { SurahAyahJumpCard } from '../shared/SurahAyahJumpCard';
import { WordMasker } from '../shared/WordMasker';
import { HadithErrataModal } from './HadithErrataModal';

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

function filterEncPool(
  items: HadithItem[],
  grade: HadithGradeFilter,
  categoryId: string | null
): HadithItem[] {
  return items.filter((item) => {
    if (!matchesHadithGrade(item.gradeTh, grade)) return false;
    if (categoryId && !(item.categoryIds ?? []).includes(categoryId)) return false;
    return true;
  });
}

const DEFAULT_VISIBLE_LIMIT = 120;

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

  const [nawawiItems, setNawawiItems] = useState<HadithItem[]>([]);
  const [encDataset, setEncDataset] = useState<HadeethEncDataset | null>(null);
  const encItems = encDataset?.items ?? null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string>('nawawi-1');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const [gradeFilter, setGradeFilter] = useState<HadithGradeFilter>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [categoryBrowserOpen, setCategoryBrowserOpen] = useState<boolean>(true);
  const [visibleLimit, setVisibleLimit] = useState<number>(DEFAULT_VISIBLE_LIMIT);
  const [previewTypoFix, setPreviewTypoFix] = useState<boolean>(false);

  const [builtinErrata, setBuiltinErrata] = useState<HadithErrataEntry[]>([]);
  const [localErrata, setLocalErrata] = useState<HadithErrataEntry[]>(() =>
    loadLocalHadithErrata()
  );
  const [showOriginalBeforeErrata, setShowOriginalBeforeErrata] = useState<boolean>(false);
  const [errataModalOpen, setErrataModalOpen] = useState<boolean>(false);
  const [errataModalMode, setErrataModalMode] = useState<'form' | 'list'>('list');
  const [editingErrata, setEditingErrata] = useState<HadithErrataEntry | null>(null);

  const [hadithNotes, setHadithNotes] = useState<HadithNote[]>(() =>
    loadHadithNotes()
  );
  const [noteComposerOpen, setNoteComposerOpen] = useState<boolean>(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');

  const [hadithReadCounts, setHadithReadCounts] = useState<Record<string, number>>(() =>
    loadHadithReadCounts()
  );
  const [randomUnreadIds, setRandomUnreadIds] = useState<string[]>([]);

  const [studyMode, setStudyMode] = useState<'read' | 'memorize'>('read');
  const [memorizeScope, setMemorizeScope] = useState<'matn' | 'sanad' | 'all'>('matn');
  const [maskMode, setMaskMode] = useState<MaskMode>('cloze-50');
  const [hideThai, setHideThai] = useState(false);
  const [showEnglish, setShowEnglish] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const readHadithRef = useRef(readingLog.readHadith);
  readHadithRef.current = readingLog.readHadith;

  // Load unified Hadith collections (Nawawi 40 + HadeethEnc + errata) immediately on mount
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([getNawawi40(), getHadeethEncDataset(), getHadeethEncErrata()])
      .then(([nawawi, enc, errata]) => {
        if (!active) return;
        setNawawiItems(nawawi);
        setEncDataset(enc);
        setBuiltinErrata(errata);
        const sampled = sampleRandomUnreadIds(enc.items, readHadithRef.current, 3);
        setRandomUnreadIds(sampled);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'โหลดคลังฮะดีษไม่สำเร็จ');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (hadithTarget) {
      setSelectedCategoryId(null);
      setGradeFilter('all');
      setSearchQuery('');
      setSelectedId(hadithTarget.id);
    }
  }, [hadithTarget]);

  const allItems = useMemo(
    () => [...nawawiItems, ...(encItems ?? [])],
    [nawawiItems, encItems]
  );

  const gradeFilteredItems = useMemo(
    () => allItems.filter((item) => matchesHadithGrade(item.gradeTh, gradeFilter)),
    [allItems, gradeFilter]
  );

  const categoryIndex = useMemo(
    () => buildCategoryIndex(encDataset?.categories ?? [], gradeFilteredItems),
    [encDataset, gradeFilteredItems]
  );

  const selectedCategoryPath = useMemo(
    () =>
      selectedCategoryId
        ? getCategoryPath(selectedCategoryId, categoryIndex.byId)
        : [],
    [selectedCategoryId, categoryIndex.byId]
  );

  const visibleCategories = useMemo(() => {
    const raw = selectedCategoryId
      ? categoryIndex.childrenByParent.get(selectedCategoryId) ?? []
      : categoryIndex.roots;
    return raw.filter((cat) => (categoryIndex.itemCountById.get(cat.id) ?? 0) > 0);
  }, [selectedCategoryId, categoryIndex]);

  const surahAyahLookup = useMemo(
    () => parseSurahAyahQuery(searchQuery, surahsIndex),
    [searchQuery, surahsIndex]
  );

  const isSearching = searchQuery.trim() !== '';

  const hadithNoteTextsByKey = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const note of hadithNotes) {
      const key = makeHadithNoteKey(note.collection, note.hadithId);
      const list = map.get(key) ?? [];
      list.push(note.content);
      map.set(key, list);
    }
    return map;
  }, [hadithNotes]);

  const browseList = useMemo(() => {
    return gradeFilteredItems.filter((item) => {
      if (!selectedCategoryId) return true;
      if (selectedCategoryId === NAWAWI_CATEGORY_ID) {
        return (
          item.collection === 'nawawi40' ||
          (item.categoryIds ?? []).includes(NAWAWI_CATEGORY_ID)
        );
      }
      return (item.categoryIds ?? []).includes(selectedCategoryId);
    });
  }, [gradeFilteredItems, selectedCategoryId]);

  const unifiedSearch = useMemo(() => {
    if (!isSearching) return null;
    return searchAllHadiths(
      nawawiItems,
      encItems ?? [],
      searchQuery,
      categoryIndex.byId,
      (item) => hadithNoteTextsByKey.get(makeHadithNoteKey(item.collection, item.id))
    );
  }, [
    isSearching,
    nawawiItems,
    encItems,
    searchQuery,
    categoryIndex.byId,
    hadithNoteTextsByKey,
  ]);

  const allIndexedCategories = useMemo(
    () => Array.from(categoryIndex.byId.values()),
    [categoryIndex.byId]
  );

  const suggestionIndex = useMemo(
    () =>
      buildHadithSearchSuggestionsIndex(
        allItems,
        allIndexedCategories,
        categoryIndex.itemCountById
      ),
    [allItems, allIndexedCategories, categoryIndex.itemCountById]
  );

  const suggestions = useMemo(
    () => (isSearching ? getSearchSuggestions(searchQuery, suggestionIndex, 7) : []),
    [isSearching, searchQuery, suggestionIndex]
  );

  const ghostSuffix = useMemo(
    () =>
      suggestOpen && !hasArabicChars(searchQuery)
        ? getInlineGhostCompletion(searchQuery, suggestions)
        : null,
    [suggestOpen, searchQuery, suggestions]
  );

  const isOrderedHadeethEnc =
    !isSearching && selectedCategoryId !== NAWAWI_CATEGORY_ID;

  const hadeethEncOrdering = useMemo(() => {
    if (!isOrderedHadeethEnc) return null;
    return orderHadeethEncList({
      items: browseList,
      readMap: readingLog.readHadith,
      readCounts: hadithReadCounts,
      randomUnreadIds,
    });
  }, [
    isOrderedHadeethEnc,
    browseList,
    readingLog.readHadith,
    hadithReadCounts,
    randomUnreadIds,
  ]);

  const displayList = useMemo(() => {
    if (unifiedSearch) return unifiedSearch.combined;
    return hadeethEncOrdering ? hadeethEncOrdering.orderedItems : browseList;
  }, [unifiedSearch, hadeethEncOrdering, browseList]);

  const currentIdx = displayList.findIndex((h) => h.id === selectedId);
  const currentItem =
    (currentIdx >= 0 ? displayList[currentIdx] : displayList[0]) ?? null;

  const currentItemNotes = useMemo(
    () =>
      currentItem
        ? getHadithNotesForItem(hadithNotes, currentItem.collection, currentItem.id)
        : [],
    [hadithNotes, currentItem]
  );

  useEffect(() => {
    setNoteComposerOpen(false);
    setEditingNoteId(null);
    setNoteDraft('');
  }, [currentItem?.id, currentItem?.collection]);

  const refreshHadeethEncRandom = (
    grade: HadithGradeFilter,
    categoryId: string | null,
    selectFirst: boolean
  ) => {
    if (categoryId === NAWAWI_CATEGORY_ID) {
      const nawawiFiltered = nawawiItems.filter((item) =>
        matchesHadithGrade(item.gradeTh, grade)
      );
      if (selectFirst && nawawiFiltered[0]) {
        setSelectedId(nawawiFiltered[0].id);
      }
      return;
    }
    const basePool = categoryId ? encItems ?? [] : allItems;
    if (basePool.length === 0) return;
    const pool = filterEncPool(basePool, grade, categoryId);
    const sampled = sampleRandomUnreadIds(pool, readingLog.readHadith, 3);
    setRandomUnreadIds(sampled);
    if (selectFirst) {
      const ordered = orderHadeethEncList({
        items: pool,
        readMap: readingLog.readHadith,
        readCounts: hadithReadCounts,
        randomUnreadIds: sampled,
      });
      if (ordered.orderedItems[0]) {
        setSelectedId(ordered.orderedItems[0].id);
      }
    }
  };

  const applySuggestion = (s: SearchSuggestion) => {
    setSearchQuery(s.text);
    setSuggestOpen(false);
    setActiveSuggestIdx(-1);
    setVisibleLimit(DEFAULT_VISIBLE_LIMIT);
    if (s.hadithId) {
      setSelectedCategoryId(null);
      setSelectedId(s.hadithId);
    } else if (s.categoryId) {
      setSelectedCategoryId(s.categoryId);
    }
  };

  const handleGradeFilterChange = (nextGrade: HadithGradeFilter) => {
    setGradeFilter(nextGrade);
    setVisibleLimit(DEFAULT_VISIBLE_LIMIT);
    refreshHadeethEncRandom(nextGrade, selectedCategoryId, true);
  };

  const handleCategorySelect = (
    nextCategoryId: string | null,
    preserveCurrentIfIncluded = false
  ) => {
    setSelectedCategoryId(nextCategoryId);
    setVisibleLimit(DEFAULT_VISIBLE_LIMIT);
    const isIncluded =
      !nextCategoryId ||
      (nextCategoryId === NAWAWI_CATEGORY_ID
        ? currentItem?.collection === 'nawawi40'
        : Boolean(
            currentItem &&
              (currentItem.categoryIds ?? []).includes(nextCategoryId)
          ));
    const keepCurrent = preserveCurrentIfIncluded && isIncluded;
    refreshHadeethEncRandom(gradeFilter, nextCategoryId, !keepCurrent);
  };

  const handleRecordHadithRead = (
    col: 'nawawi40' | 'hadeethenc',
    id: string
  ) => {
    markHadithRead(col, id);
    setHadithReadCounts(incrementHadithReadCount(col, id));
  };

  const allErrata = useMemo(
    () => mergeHadithErrata(builtinErrata, localErrata),
    [builtinErrata, localErrata]
  );

  const currentItemErrata = useMemo(
    () =>
      currentItem
        ? allErrata.filter(
            (e) =>
              e.collection === currentItem.collection &&
              e.hadithId === currentItem.id
          )
        : [],
    [allErrata, currentItem]
  );

  const appliedErrataCount = useMemo(
    () => currentItemErrata.filter((e) => e.status !== 'resolved').length,
    [currentItemErrata]
  );

  const errataItemsById = useMemo(() => {
    const map = new Map<string, HadithItem>();
    for (const item of nawawiItems) {
      map.set(`nawawi40:${item.id}`, item);
      map.set(item.id, item);
    }
    for (const item of encItems ?? []) {
      map.set(`hadeethenc:${item.id}`, item);
      map.set(item.id, item);
    }
    return map;
  }, [nawawiItems, encItems]);

  const handleSaveErrataEntry = (entry: HadithErrataEntry) => {
    setLocalErrata((prev) => {
      const idx = prev.findIndex((x) => x.id === entry.id);
      const next =
        idx >= 0
          ? prev.map((x, i) => (i === idx ? entry : x))
          : [...prev, entry];
      saveLocalHadithErrata(next);
      return next;
    });
    setEditingErrata(null);
  };

  const handleDeleteErrataEntry = (id: string) => {
    setLocalErrata((prev) => {
      const next = prev.filter((x) => x.id !== id);
      saveLocalHadithErrata(next);
      return next;
    });
  };

  const handleUpdateErrataStatus = (id: string, status: HadithErrataStatus) => {
    setLocalErrata((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      let next: HadithErrataEntry[];
      if (idx >= 0) {
        next = prev.map((x, i) => (i === idx ? { ...x, status } : x));
      } else {
        const base = allErrata.find((x) => x.id === id);
        if (!base) return prev;
        next = [...prev, { ...base, status, source: 'local' }];
      }
      saveLocalHadithErrata(next);
      return next;
    });
  };

  const handleImportErrataEntries = (imported: HadithErrataEntry[]) => {
    setLocalErrata((prev) => {
      const next = mergeHadithErrata(prev, imported);
      saveLocalHadithErrata(next);
      return next;
    });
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

  const effectiveArabic = useMemo(() => {
    if (!currentItem) return '';
    if (showOriginalBeforeErrata || currentItemErrata.length === 0) {
      return currentItem.arabic;
    }
    return applyHadithErrataToField(
      currentItem.arabic,
      'arabic',
      currentItemErrata
    ).text;
  }, [currentItem, showOriginalBeforeErrata, currentItemErrata]);

  const hadithParts = useMemo(
    () => (effectiveArabic ? splitHadithArabic(effectiveArabic) : null),
    [effectiveArabic]
  );
  const partStatuses = useMemo(
    () =>
      currentItem
        ? getHadithPartStatuses(currentItem.collection, currentItem.id, getHifzStatus)
        : { matn: 'none' as HifzStatus, sanad: 'none' as HifzStatus, details: 'none' as HifzStatus, overall: 'none' as HifzStatus },
    [currentItem, getHifzStatus]
  );
  const itemCategoryPaths = useMemo(
    () =>
      currentItem ? getHadithCategoryPaths(currentItem, categoryIndex.byId) : [],
    [currentItem, categoryIndex.byId]
  );

  const handleSaveHadithNote = () => {
    if (!currentItem) return;
    const trimmed = noteDraft.trim();
    if (!trimmed) return;
    const now = Date.now();
    setHadithNotes((prev) => {
      const next = editingNoteId
        ? prev.map((n) =>
            n.id === editingNoteId ? { ...n, content: trimmed, updatedAt: now } : n
          )
        : [
            {
              id: `hnote-${now}-${Math.random().toString(36).slice(2, 7)}`,
              collection: currentItem.collection,
              hadithId: currentItem.id,
              hadithTitleTh: currentItem.titleTh,
              content: trimmed,
              createdAt: now,
              updatedAt: now,
            },
            ...prev,
          ];
      return saveHadithNotes(next);
    });
    setNoteDraft('');
    setEditingNoteId(null);
    setNoteComposerOpen(false);
  };

  const handleDeleteHadithNote = (noteId: string) => {
    setHadithNotes((prev) => saveHadithNotes(prev.filter((n) => n.id !== noteId)));
    if (editingNoteId === noteId) {
      setEditingNoteId(null);
      setNoteDraft('');
      setNoteComposerOpen(false);
    }
  };
  const displayText = (raw: string, field?: HadithErrataField): string => {
    let out = raw;
    if (!showOriginalBeforeErrata && field && currentItemErrata.length > 0) {
      out = applyHadithErrataToField(out, field, currentItemErrata).text;
    }
    if (previewTypoFix && currentItem?.typoFixes?.length) {
      out = applyTypoFixesPreview(out, currentItem.typoFixes);
    }
    return out;
  };
  const displayedThai = currentItem?.thaiText
    ? displayText(currentItem.thaiText, 'hadeeth')
    : '';
  const thaiParts = useMemo(
    () => splitHadithThai(displayedThai),
    [displayedThai]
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

  const hasQuranQuotes = effectiveArabic ? /[{﴿]/.test(effectiveArabic) : false;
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
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                  คลังฮะดีษทั้งหมด
                </span>
                <span className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--accent-text)]">
                  {allItems.length} บท
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] lg:hidden"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            <div ref={searchContainerRef} className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <div className="relative flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] focus-within:border-[var(--accent)]">
                {ghostSuffix && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre py-2 pl-9 pr-10 text-sm"
                  >
                    <span className="invisible">{searchQuery}</span>
                    <span className="text-[var(--text-muted)]/60">{ghostSuffix}</span>
                  </div>
                )}
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => {
                    if (searchQuery.trim()) setSuggestOpen(true);
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    setSuggestOpen(val.trim().length > 0);
                    setActiveSuggestIdx(-1);
                    setVisibleLimit(DEFAULT_VISIBLE_LIMIT);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' && suggestions.length > 0) {
                      e.preventDefault();
                      setSuggestOpen(true);
                      setActiveSuggestIdx((i) =>
                        i < suggestions.length - 1 ? i + 1 : 0
                      );
                      return;
                    }
                    if (e.key === 'ArrowUp' && suggestions.length > 0) {
                      e.preventDefault();
                      setSuggestOpen(true);
                      setActiveSuggestIdx((i) =>
                        i > 0 ? i - 1 : suggestions.length - 1
                      );
                      return;
                    }
                    if (
                      e.key === 'Tab' &&
                      ghostSuffix &&
                      suggestions.length > 0
                    ) {
                      e.preventDefault();
                      applySuggestion(suggestions[0]);
                      return;
                    }
                    if (
                      e.key === 'ArrowRight' &&
                      ghostSuffix &&
                      suggestions.length > 0 &&
                      e.currentTarget.selectionStart === searchQuery.length
                    ) {
                      e.preventDefault();
                      applySuggestion(suggestions[0]);
                      return;
                    }
                    if (e.key === 'Escape') {
                      setSuggestOpen(false);
                      setActiveSuggestIdx(-1);
                      return;
                    }
                    if (e.key === 'Enter') {
                      if (
                        suggestOpen &&
                        activeSuggestIdx >= 0 &&
                        suggestions[activeSuggestIdx]
                      ) {
                        e.preventDefault();
                        applySuggestion(suggestions[activeSuggestIdx]);
                        return;
                      }
                      if (surahAyahLookup.kind === 'valid') {
                        e.preventDefault();
                        jumpToReader(
                          surahAyahLookup.surah.number,
                          surahAyahLookup.ayah
                        );
                        setSearchQuery('');
                        setSuggestOpen(false);
                        if (window.innerWidth < 1024) setSidebarOpen(false);
                        return;
                      }
                      setSuggestOpen(false);
                    }
                  }}
                  placeholder="ค้นหาทุกคลัง (ไทย/อาหรับ) หรือ 2:285..."
                  className="relative z-10 w-full bg-transparent py-2 pl-9 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSuggestOpen(false);
                      setActiveSuggestIdx(-1);
                      setVisibleLimit(DEFAULT_VISIBLE_LIMIT);
                      searchInputRef.current?.focus();
                    }}
                    aria-label="ล้างคำค้นหา"
                    title="ล้างคำค้นหา"
                    className="absolute right-2 top-1/2 z-20 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-red-500 text-white shadow-sm transition-transform hover:scale-105 hover:bg-red-600"
                  >
                    <X className="h-3.5 w-3.5 stroke-[2.75]" />
                  </button>
                )}
              </div>

              {suggestOpen && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1 shadow-xl">
                  {suggestions.map((s, idx) => {
                    const isActive = idx === activeSuggestIdx;
                    const qClean = searchQuery.trim();
                    const matchIdx = qClean
                      ? s.text.toLowerCase().indexOf(qClean.toLowerCase())
                      : -1;
                    const kindLabel =
                      s.kind === 'category'
                        ? 'หมวด'
                        : s.kind === 'arabic'
                          ? 'อาหรับ'
                          : s.kind === 'phrase'
                            ? 'คำค้น'
                            : 'ฮะดีษ';
                    return (
                      <button
                        key={`${s.kind}-${s.text}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applySuggestion(s);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                          isActive
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-1.5">
                          <Search className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                          <span className="truncate">
                            {matchIdx >= 0 ? (
                              <>
                                {s.text.slice(0, matchIdx)}
                                <span className="font-bold text-[var(--accent-text)]">
                                  {s.text.slice(matchIdx, matchIdx + qClean.length)}
                                </span>
                                {s.text.slice(matchIdx + qClean.length)}
                              </>
                            ) : (
                              s.text
                            )}
                          </span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-[var(--text-muted)]">
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-medium">
                            {kindLabel}
                          </span>
                          {typeof s.count === 'number' && s.count > 0 && (
                            <span className="tabular-nums font-bold">
                              {s.count}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

              <>
                <div className="grid grid-cols-4 gap-1 text-[11px]">
                  {(
                    [
                      { id: 'all', label: 'ทั้งหมด' },
                      { id: 'sahih', label: 'เศาะฮีหฺ' },
                      { id: 'hasan', label: 'ฮะซัน' },
                      { id: 'daif', label: 'เฎาะอีฟ' },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleGradeFilterChange(g.id)}
                      className={`rounded-lg border py-1 font-medium ${
                        gradeFilter === g.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>

                {/* Hierarchical Category Browser (Nawawi 40 first, followed by HadeethEnc categories) */}
                {categoryIndex.roots.length > 0 && (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/80">
                    <div className="flex items-center justify-between gap-1 px-2.5 py-1.5">
                      <button
                        type="button"
                        onClick={() => setCategoryBrowserOpen((v) => !v)}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-bold text-[var(--text-primary)]"
                      >
                        <FolderTree className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                        <span className="truncate">
                          {selectedCategoryPath.length > 0
                            ? selectedCategoryPath[selectedCategoryPath.length - 1].title
                            : 'หมวดหมู่ทั้งหมด'}
                        </span>
                        {categoryBrowserOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        )}
                      </button>
                      {selectedCategoryId && (
                        <button
                          type="button"
                          onClick={() => handleCategorySelect(null)}
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                          title="ล้างการกรองหมวดหมู่"
                        >
                          <X className="h-3 w-3" />
                          ล้างหมวด
                        </button>
                      )}
                    </div>

                    {categoryBrowserOpen && (
                      <div className="max-h-52 space-y-1 overflow-y-auto border-t border-[var(--border-color)]/70 p-2">
                        {selectedCategoryPath.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pb-1 text-[10px]">
                            <button
                              type="button"
                              onClick={() => handleCategorySelect(null)}
                              className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 font-semibold text-[var(--accent-text)] hover:underline"
                            >
                              ทั้งหมด
                            </button>
                            {selectedCategoryPath.map((cat, idx) => {
                              const isLast = idx === selectedCategoryPath.length - 1;
                              return (
                                <Fragment key={cat.id}>
                                  <span className="text-[var(--text-muted)]">›</span>
                                  <button
                                    type="button"
                                    onClick={() => handleCategorySelect(cat.id, true)}
                                    className={`max-w-[160px] truncate rounded-md px-1.5 py-0.5 font-medium ${
                                      isLast
                                        ? 'bg-[var(--accent)] text-white'
                                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent-text)]'
                                    }`}
                                    title={cat.title}
                                  >
                                    {cat.title}
                                  </button>
                                </Fragment>
                              );
                            })}
                          </div>
                        )}

                        {visibleCategories.length > 0 ? (
                          <div className="space-y-0.5">
                            {visibleCategories.map((cat) => {
                              const count = categoryIndex.itemCountById.get(cat.id) ?? 0;
                              const isNawawiCat = cat.id === NAWAWI_CATEGORY_ID;
                              const isSelectedCat = selectedCategoryId === cat.id;
                              const hasChildren = (
                                categoryIndex.childrenByParent.get(cat.id) ?? []
                              ).some((ch) => (categoryIndex.itemCountById.get(ch.id) ?? 0) > 0);
                              return (
                                <button
                                  key={cat.id}
                                  type="button"
                                  onClick={() => handleCategorySelect(cat.id)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] transition-colors ${
                                    isSelectedCat
                                      ? 'bg-[var(--accent-soft)] font-bold text-[var(--accent-text)]'
                                      : isNawawiCat
                                        ? 'font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <span className="min-w-0 flex-1 truncate">
                                    {cat.title}
                                  </span>
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--text-muted)]">
                                    {count}
                                    {hasChildren && <ChevronRight className="h-2.5 w-2.5" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : selectedCategoryId ? (
                          <div className="px-1.5 py-1 text-[10px] text-[var(--text-muted)]">
                            ไม่มีหมวดย่อยเพิ่มเติมในระดับนี้
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                )}
              </>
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
                    key={`${item.collection}-${item.id}`}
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
                      {(unifiedSearch || item.collection === 'nawawi40' || item.isCustom || memorized || readDone || frequentCount > 0 || options?.isRecommended) && (
                        <div className="mt-1 flex flex-wrap gap-2 text-[10px] font-bold">
                          {(unifiedSearch || item.collection === 'nawawi40') && (
                            <span
                              className={
                                active
                                  ? 'rounded bg-white/20 px-1.5 py-0.2 text-white'
                                  : 'rounded bg-[var(--bg-subtle)] px-1.5 py-0.2 text-[var(--text-secondary)]'
                              }
                            >
                              {item.collection === 'nawawi40'
                                ? `นะวาวีย์ #${item.number}`
                                : item.sourceName || 'HadeethEnc'}
                            </span>
                          )}
                          {item.isCustom && item.sourceName && !unifiedSearch && (
                            <span className={active ? 'text-white/90' : 'text-[var(--accent-text)]'}>
                              ★ {item.sourceName}
                            </span>
                          )}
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
                const frequentBudget = Math.max(0, visibleLimit - randomUnread.length);
                const visibleFrequent = frequentRead.slice(0, frequentBudget);
                const remainingBudget = Math.max(
                  0,
                  visibleLimit - randomUnread.length - visibleFrequent.length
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
                            onClick={() =>
                              refreshHadeethEncRandom(gradeFilter, selectedCategoryId, true)
                            }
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

              if (displayList.length === 0) {
                return (
                  <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                    ไม่พบฮะดีษที่ตรงกับเงื่อนไข
                  </div>
                );
              }

              return (
                <>
                  {unifiedSearch && (
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--accent-soft)]/50 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent-text)]">
                      <span>
                        ค้นทุกคลัง: พบ {unifiedSearch.combined.length} บท
                      </span>
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        นะวาวีย์ {unifiedSearch.nawawiMatches.length} • คลังแปลไทย{' '}
                        {unifiedSearch.encMatches.length}
                      </span>
                    </div>
                  )}
                  {displayList.slice(0, visibleLimit).map((item) => renderSidebarItem(item))}
                </>
              );
            })()}

            {displayList.length > visibleLimit && (
              <div className="px-2 py-2 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => v + DEFAULT_VISIBLE_LIMIT)}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                >
                  แสดงเพิ่มอีก {Math.min(DEFAULT_VISIBLE_LIMIT, displayList.length - visibleLimit)} รายการ (แสดงแล้ว {visibleLimit}/{displayList.length})
                </button>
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
            <button
              type="button"
              onClick={() => {
                setEditingErrata(null);
                setErrataModalMode('list');
                setErrataModalOpen(true);
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
              title="ดูรายการปรับปรุงแก้ไขคำแปลและส่งออกรายงานให้ HadeethEnc"
            >
              <ClipboardEdit className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>รายการแก้ไข ({allErrata.length})</span>
            </button>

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
                {/* Interactive Breadcrumbs */}
                <nav
                  aria-label="เส้นทางหมวดหมู่ฮะดีษ"
                  className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-color)]/80 bg-[var(--bg-elevated)]/70 px-3 py-2 text-xs"
                >
                  <FolderTree className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                  <button
                    type="button"
                    onClick={() => handleCategorySelect(null, true)}
                    className={`font-semibold hover:text-[var(--accent)] hover:underline ${
                      selectedCategoryId === null
                        ? 'text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    คลังฮะดีษ
                  </button>
                  {(itemCategoryPaths[0] ?? []).map((cat) => (
                    <Fragment key={cat.id}>
                      <span className="text-[var(--text-muted)]">›</span>
                      <button
                        type="button"
                        onClick={() => handleCategorySelect(cat.id, true)}
                        className={`font-medium hover:text-[var(--accent)] hover:underline ${
                          selectedCategoryId === cat.id
                            ? 'font-bold text-[var(--accent-text)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {cat.title}
                      </button>
                    </Fragment>
                  ))}
                  <span className="text-[var(--text-muted)]">›</span>
                  <span className="font-bold text-[var(--text-primary)]">
                    {currentItem.collection === 'nawawi40'
                      ? `บทที่ ${currentItem.number}`
                      : `#${currentItem.number}`}
                  </span>
                </nav>

                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-bold text-[var(--accent-text)]">
                        {currentItem.collection === 'nawawi40'
                          ? `40 ฮะดีษ นะวาวีย์ • บทที่ ${currentItem.number}`
                          : currentItem.isCustom && currentItem.sourceName
                            ? `${currentItem.sourceName} • ${currentItem.number}`
                            : `HadeethEnc #${currentItem.number}`}
                      </span>
                      {currentItem.sourceBook && (
                        <span className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                          {currentItem.sourceBook}
                        </span>
                      )}
                      {currentItem.gradeTh && (
                        <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 font-medium text-[var(--text-primary)]">
                          {displayText(currentItem.gradeTh, 'grade')}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                      {displayText(currentItem.titleTh, 'title')}
                    </h2>
                    {itemCategoryPaths.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          หมวดอื่นที่เกี่ยวข้อง:
                        </span>
                        {itemCategoryPaths.slice(1).map((path, pIdx) => (
                          <div
                            key={pIdx}
                            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px]"
                          >
                            {path.map((cat, cIdx) => (
                              <Fragment key={cat.id}>
                                {cIdx > 0 && (
                                  <span className="text-[var(--text-muted)]">›</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleCategorySelect(cat.id, true)}
                                  className={`hover:text-[var(--accent)] hover:underline ${
                                    selectedCategoryId === cat.id
                                      ? 'font-bold text-[var(--accent-text)]'
                                      : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {cat.title}
                                </button>
                              </Fragment>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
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
                      onClick={() => {
                        setEditingErrata(null);
                        setErrataModalMode('form');
                        setErrataModalOpen(true);
                      }}
                      title="แจ้ง/แก้ไขคำแปลหะดีษนี้"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                    >
                      <ClipboardEdit className="h-4 w-4" />
                      <span className="hidden sm:inline">แจ้ง/แก้ไขคำแปล</span>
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
                          hadithParts?.matn || effectiveArabic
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

                {/* Thai Translation (Sunnah.com-style Narrator / Matn separation) */}
                {(!hideThai || studyMode === 'read') ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[var(--accent-text)]">
                          คำแปลภาษาไทย
                        </span>
                        {thaiParts.narrator && (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            • ผู้รายงานสีอ่อน / ตัวบทคำแปลสีเข้ม
                          </span>
                        )}
                      </div>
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
                    <div
                      className="font-thai rounded-xl bg-[var(--bg-subtle)]/55 p-3.5 whitespace-pre-line space-y-1.5"
                      style={{ fontSize: `${settings.thaiFontSize}px` }}
                    >
                      {displayedThai ? (
                        thaiParts.narrator ? (
                          <>
                            <div className="text-[0.94em] text-[var(--text-muted)]">
                              {thaiParts.narrator}
                            </div>
                            <div className="text-[var(--text-primary)] leading-relaxed">
                              {thaiParts.matn}
                            </div>
                          </>
                        ) : (
                          <p className="m-0 text-[var(--text-primary)]">
                            {thaiParts.matn}
                          </p>
                        )
                      ) : (
                        <p className="m-0 text-[var(--text-muted)]">
                          ไม่มีคำแปลภาษาไทยสำหรับรายการนี้
                        </p>
                      )}
                    </div>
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

                {/* Curated / Local Errata Notice Card */}
                {currentItemErrata.length > 0 && (
                  <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/55 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
                        <ClipboardEdit className="h-4 w-4 shrink-0" />
                        <span>ปรับปรุงคำแปลเฉพาะในแอป (บันทึกสำหรับส่ง HadeethEnc)</span>
                        <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold">
                          {appliedErrataCount > 0
                            ? `แก้ไขแล้ว ${appliedErrataCount} รายการ`
                            : `${currentItemErrata.length} รายการ (ต้นทางแก้แล้ว)`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {appliedErrataCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowOriginalBeforeErrata((v) => !v)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                              showOriginalBeforeErrata
                                ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                            }`}
                          >
                            {showOriginalBeforeErrata
                              ? 'แสดงฉบับที่แก้ไขแล้ว'
                              : 'ดูต้นฉบับก่อนแก้'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingErrata(null);
                            setErrataModalMode('list');
                            setErrataModalOpen(true);
                          }}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                        >
                          ดูรายการทั้งหมด
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {currentItemErrata.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                                {ERRATA_FIELD_LABELS[entry.field]}
                              </span>
                              <span className="text-[var(--text-muted)] line-through">
                                {entry.originalText}
                              </span>
                              <span className="text-[var(--text-muted)]">→</span>
                              <span className="font-bold text-[var(--accent-text)]">
                                {entry.correctedText}
                              </span>
                              <span className="rounded bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                                {ERRATA_STATUS_LABELS[entry.status]}
                              </span>
                            </div>
                            {entry.reason && (
                              <div className="text-[11px] text-[var(--text-muted)]">
                                เหตุผล: {entry.reason}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingErrata(entry);
                              setErrataModalMode('form');
                              setErrataModalOpen(true);
                            }}
                            className="shrink-0 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                          >
                            แก้ไข
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Non-destructive Typo Fix Callout */}
                {currentItem.typoFixes && currentItem.typoFixes.length > 0 && (
                  <div className="rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/55 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <AlertCircle className="h-4 w-4 shrink-0 text-[var(--gold)]" />
                        <span>หมายเหตุการสะกดคำทับศัพท์ (ห→ฮ / ส→ซ)</span>
                        <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                          พบ {currentItem.typoFixes.length} คำ
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewTypoFix((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          previewTypoFix
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                            : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]'
                        }`}
                      >
                        {previewTypoFix
                          ? 'กลับไปแสดงข้อความต้นฉบับ'
                          : 'พรีวิวแบบปรับคำสะกด'}
                      </button>
                    </div>
                    <p className="m-0 text-[11px] leading-relaxed text-[var(--text-muted)]">
                      คงข้อความต้นฉบับจาก HadeethEnc.com โดยไม่แก้ไข และแสดงรายการปรับคำทับศัพท์กำกับไว้เพื่อให้ผู้อ่านตรวจสอบได้ชัดเจน
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {currentItem.typoFixes.map((fix) => (
                        <div
                          key={fix.from}
                          className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs"
                        >
                          <span className="text-[var(--text-muted)] line-through">
                            {fix.from}
                          </span>
                          <span className="text-[var(--text-muted)]">→</span>
                          <span className="font-bold text-[var(--accent-text)]">
                            {fix.to}
                          </span>
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                            {fix.rule}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            ({formatTypoFixFields(fix.fields)} ×{fix.count})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Explanation & Benefits / Hints */}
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
                      {displayText(currentItem.explanationTh, 'explanation')}
                    </p>
                  </div>
                )}

                {currentItem.hints && currentItem.hints.length > 0 ? (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/45 p-4 space-y-2">
                    <div className="text-xs font-bold text-[var(--accent-text)]">
                      ข้อคิดและประโยชน์ที่ได้รับ ({currentItem.hints.length} ข้อ)
                    </div>
                    <ol
                      className="font-thai m-0 list-decimal space-y-1.5 pl-5 text-[var(--text-secondary)]"
                      style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                    >
                      {currentItem.hints.map((hint, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {displayText(hint, 'hints')}
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : currentItem.benefitsTh ? (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/45 p-4 space-y-1.5">
                    <div className="text-xs font-bold text-[var(--accent-text)]">
                      ประโยชน์และบทเรียนที่ได้รับ
                    </div>
                    <p
                      className="font-thai m-0 whitespace-pre-line text-[var(--text-secondary)]"
                      style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                    >
                      {displayText(currentItem.benefitsTh, 'hints')}
                    </p>
                  </div>
                ) : null}

                {/* Scholarly Notes & Editable Personal Notes (บันทึกเพิ่มเติม) */}
                <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/55 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
                      <NotebookPen className="h-3.5 w-3.5" />
                      <span>บันทึกเพิ่มเติม</span>
                      {currentItemNotes.length > 0 && (
                        <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                          {currentItemNotes.length}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(null);
                        setNoteDraft('');
                        setNoteComposerOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-white transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      เพิ่มบันทึก
                    </button>
                  </div>

                  {currentItem.appNotes && currentItem.appNotes.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-[var(--border-color)]/60 bg-[var(--bg-surface)]/75 p-3">
                      <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                        หมายเหตุทางวิชาการจากคลัง
                      </div>
                      <ul
                        className="font-thai m-0 list-disc space-y-1 pl-5 text-[var(--text-primary)]"
                        style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                      >
                        {currentItem.appNotes.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {noteComposerOpen && (
                    <div className="space-y-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] p-3">
                      <textarea
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        rows={3}
                        placeholder="จดข้อคิด สรุปบทเรียน คำอธิบายเพิ่มเติมจากครูผู้สอน หรือจุดที่ต้องทบทวน..."
                        className="font-thai w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setNoteComposerOpen(false);
                            setEditingNoteId(null);
                            setNoteDraft('');
                          }}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          disabled={!noteDraft.trim()}
                          onClick={handleSaveHadithNote}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {editingNoteId ? 'บันทึกการแก้ไข' : 'บันทึก'}
                        </button>
                      </div>
                    </div>
                  )}

                  {currentItemNotes.length > 0 ? (
                    <div className="space-y-2">
                      {currentItemNotes.map((note) => (
                        <div
                          key={note.id}
                          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 space-y-1.5"
                        >
                          <p
                            className="font-thai m-0 whitespace-pre-line text-[var(--text-primary)] leading-relaxed"
                            style={{ fontSize: `${Math.max(14, settings.thaiFontSize - 1)}px` }}
                          >
                            {note.content}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[var(--text-muted)]">
                            <span>
                              อัปเดต{' '}
                              {new Date(note.updatedAt || note.createdAt).toLocaleString('th-TH', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNoteId(note.id);
                                  setNoteDraft(note.content);
                                  setNoteComposerOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                              >
                                <Pencil className="h-3 w-3" />
                                แก้ไข
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteHadithNote(note.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger-soft)]/50 px-2 py-0.5 text-[11px] font-semibold text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white transition-colors"
                              >
                                <Trash2 className="h-3 w-3" />
                                ลบ
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    !noteComposerOpen &&
                    !(currentItem.appNotes && currentItem.appNotes.length > 0) && (
                      <p className="m-0 text-xs text-[var(--text-muted)]">
                        ยังไม่มีบันทึกเพิ่มเติมสำหรับฮะดีษนี้ — กด &ldquo;+ เพิ่มบันทึก&rdquo; เพื่อจดข้อคิดหรือสรุปบทเรียน
                      </p>
                    )
                  )}
                </div>

                {(currentItem.takhrijTh || currentItem.referenceTh || currentItem.collection === 'hadeethenc') && (
                  <div className="space-y-1 border-t border-[var(--border-color)]/70 pt-3 text-xs text-[var(--text-muted)]">
                    {currentItem.takhrijTh && (
                      <div>
                        <strong>ผู้บันทึกหะดีษ (ตัครีจญ์):</strong> {displayText(currentItem.takhrijTh, 'attribution')}
                      </div>
                    )}
                    {currentItem.referenceTh && (
                      <div>
                        <strong>เลขอ้างอิง:</strong> {displayText(currentItem.referenceTh, 'reference')}
                      </div>
                    )}
                    {currentItem.collection === 'hadeethenc' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        <span>
                          {currentItem.sourceName
                            ? `ที่มาข้อมูล: ${currentItem.sourceName}${
                                currentItem.sourceBook ? ` — ${currentItem.sourceBook}` : ''
                              }`
                            : `ที่มาข้อมูล: ${encDataset?.source || 'HadeethEnc.com'} (ต้นฉบับภาษาไทย)${
                                encDataset?.updatedAt ? ` • อัปเดต ${encDataset.updatedAt}` : ''
                              }`}
                        </span>
                        {currentItem.link && (
                          <a
                            href={currentItem.link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
                          >
                            ดูต้นฉบับบน {currentItem.sourceName || 'HadeethEnc'}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            </div>
          ) : null}
        </div>
      </section>

      <HadithErrataModal
        open={errataModalOpen}
        initialMode={errataModalMode}
        currentItem={currentItem}
        editingEntry={editingErrata}
        allEntries={allErrata}
        itemsById={errataItemsById}
        onClose={() => {
          setErrataModalOpen(false);
          setEditingErrata(null);
        }}
        onSaveEntry={handleSaveErrataEntry}
        onDeleteEntry={handleDeleteErrataEntry}
        onUpdateStatus={handleUpdateErrataStatus}
        onImportEntries={handleImportErrataEntries}
        onJumpToHadith={(_col, id) => {
          setSelectedCategoryId(null);
          setGradeFilter('all');
          setSelectedId(id);
          setSearchQuery('');
        }}
      />
    </div>
  );
}
