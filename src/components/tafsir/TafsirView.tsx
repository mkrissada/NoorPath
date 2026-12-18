import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  BookOpen,
  BookOpenText,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  ImagePlus,
  Loader2,
  PenLine,
  Replace,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { hasArabicChars, matchesArabicQuery } from '../../lib/arabicSearch';
import {
  applyBlockWrapFormat,
  applyLinePrefixFormat,
  insertSnippetAtSelection,
  type EditorSelectionResult,
} from '../../lib/articleEditorFormat';
import { getTafsirIbnKathirTh, getTafsirOverrides } from '../../lib/dataLoader';
import { matchesThaiQuery } from '../../lib/hadithSearchSuggest';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import {
  TAFSIR_NOT_AVAILABLE_TH,
  findIbnKathirAyahEntry,
  formatMissingRangesLabel,
  getIbnKathirArticlesForSurah,
  getIbnKathirEntriesForSurah,
  getIbnKathirPlainText,
  getIbnKathirSurahCoverage,
} from '../../lib/tafsirIbnKathir';
import {
  TAFSIR_OVERRIDES_STORAGE_KEY,
  buildTafsirOverridesExportPayload,
  deleteLocalTafsirOverride,
  loadLocalTafsirOverrides,
  mergeTafsirOverrides,
  tafsirBlocksToEditableText,
  upsertLocalTafsirOverride,
} from '../../lib/tafsirOverrides';
import type {
  TafsirIbnKathirArticle,
  TafsirIbnKathirAyahEntry,
  TafsirIbnKathirDataset,
  TafsirItemOverride,
} from '../../types/models';
import { ArticleContentRenderer } from '../articles/ArticleContentRenderer';
import { FindReplaceBar } from '../articles/FindReplaceBar';
import { InsertReferenceModal } from '../articles/InsertReferenceModal';
import { SpecialSymbolsBar } from '../articles/SpecialSymbolsBar';
import { TafsirBlocksView } from './TafsirBlocksView';

type TafsirViewTab = 'intro' | 'fatihah' | 'surahs';

type SelectedReaderItem =
  | { kind: 'article'; article: TafsirIbnKathirArticle }
  | { kind: 'ayah'; entry: TafsirIbnKathirAyahEntry };

function matchesQuery(text: string, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  if (hasArabicChars(q)) {
    return matchesArabicQuery(text, q);
  }
  return matchesThaiQuery(text, q);
}

export function TafsirView({ onBack }: { onBack?: () => void } = {}) {
  const {
    settings,
    updateSettings,
    surahsIndex,
    tafsirTarget,
    jumpToReader,
  } = useApp();

  const [dataset, setDataset] = useState<TafsirIbnKathirDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TafsirViewTab>('intro');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedSurah, setSelectedSurah] = useState<number>(12);
  const [selectedAyahFilter, setSelectedAyahFilter] = useState<number | null>(null);

  const [selectedItemKey, setSelectedItemKey] = useState<string>('article:ibn-kathir-intro');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [publishedOverrides, setPublishedOverrides] = useState<Record<string, TafsirItemOverride>>(
    {}
  );
  const [localOverrides, setLocalOverrides] = useState<Record<string, TafsirItemOverride>>(() =>
    loadLocalTafsirOverrides()
  );
  const [showOriginalVersion, setShowOriginalVersion] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [editSourceName, setEditSourceName] = useState('');
  const [editSourceUrl, setEditSourceUrl] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editPreviewOpen, setEditPreviewOpen] = useState(false);
  const [editRefModalOpen, setEditRefModalOpen] = useState(false);
  const [editImagePanelOpen, setEditImagePanelOpen] = useState(false);
  const [editFindReplaceOpen, setEditFindReplaceOpen] = useState(false);
  const [editSymbolsPanelOpen, setEditSymbolsPanelOpen] = useState(false);
  const [inlineImgSrc, setInlineImgSrc] = useState('');
  const [inlineImgCaption, setInlineImgCaption] = useState('');
  const [editFeedback, setEditFeedback] = useState<string | null>(null);
  const [exportTipOpen, setExportTipOpen] = useState(false);
  const [editRestoreNonce, setEditRestoreNonce] = useState(0);

  const readingPaneRef = useRef<HTMLDivElement | null>(null);
  const handledTargetNonceRef = useRef<number | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineImgFileRef = useRef<HTMLInputElement | null>(null);
  const editLastSelectionRef = useRef<{
    start: number;
    end: number;
    scrollTop: number;
  } | null>(null);
  const editPendingRestoreRef = useRef<{
    start: number;
    end: number;
    scrollTop: number;
    windowX: number;
    windowY: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    Promise.all([getTafsirIbnKathirTh(), getTafsirOverrides()])
      .then(([data, overrides]) => {
        if (!active) return;
        setDataset(data);
        setPublishedOverrides(overrides);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลตัฟซีร อิบนุกะษีรได้'
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const mergedOverrides = useMemo(
    () => mergeTafsirOverrides(publishedOverrides, localOverrides),
    [publishedOverrides, localOverrides]
  );

  // Open an article in the tab where it belongs (surah intros live inside the surah tab)
  const openArticle = (art: TafsirIbnKathirArticle) => {
    if (art.categoryId === 'surah-intro' && art.relatedSurah) {
      setActiveTab('surahs');
      setSelectedSurah(art.relatedSurah);
      setSelectedAyahFilter(null);
    } else {
      setActiveTab(art.categoryId === 'fatihah' ? 'fatihah' : 'intro');
    }
    setSelectedItemKey(`article:${art.id}`);
    setMobileDetailOpen(true);
  };

  // Respond to external jumpToTafsir(...) navigation
  useEffect(() => {
    if (!dataset || !tafsirTarget) return;
    if (handledTargetNonceRef.current === tafsirTarget.nonce) return;
    handledTargetNonceRef.current = tafsirTarget.nonce;

    setSearchQuery('');
    if (tafsirTarget.articleId) {
      const art = dataset.articles.find((a) => a.id === tafsirTarget.articleId);
      if (art) {
        openArticle(art);
        return;
      }
    }

    if (tafsirTarget.surah) {
      setActiveTab('surahs');
      setSelectedSurah(tafsirTarget.surah);
      setSelectedAyahFilter(tafsirTarget.ayah ?? null);
      if (tafsirTarget.ayah) {
        const entry = findIbnKathirAyahEntry(
          dataset,
          tafsirTarget.surah,
          tafsirTarget.ayah
        );
        if (entry) {
          setSelectedItemKey(`ayah:${entry.id}`);
          setMobileDetailOpen(true);
          return;
        }
      }
      const surahIntro = dataset.articles.find(
        (a) => a.categoryId === 'surah-intro' && a.relatedSurah === tafsirTarget.surah
      );
      const surahEntries = getIbnKathirEntriesForSurah(dataset, tafsirTarget.surah);
      if (surahIntro && !tafsirTarget.ayah) {
        setSelectedItemKey(`article:${surahIntro.id}`);
        setMobileDetailOpen(false);
      } else if (surahEntries.length > 0) {
        setSelectedItemKey(`ayah:${surahEntries[0].id}`);
        setMobileDetailOpen(Boolean(tafsirTarget.ayah));
      } else {
        setSelectedItemKey('');
        setMobileDetailOpen(false);
      }
      return;
    }

    if (tafsirTarget.categoryId) {
      const catTab: TafsirViewTab =
        tafsirTarget.categoryId === 'fatihah' ? 'fatihah' : 'intro';
      setActiveTab(catTab);
      const first = dataset.articles.find((a) => a.categoryId === tafsirTarget.categoryId);
      if (first) {
        setSelectedItemKey(`article:${first.id}`);
      }
    }
  }, [dataset, tafsirTarget]);

  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const surahMetaMap = useMemo(() => {
    const m = new Map<number, (typeof surahsIndex)[number]>();
    for (const s of surahsIndex) m.set(s.number, s);
    return m;
  }, [surahsIndex]);

  const currentSurahMeta = surahMetaMap.get(selectedSurah);
  const currentSurahEntries = useMemo(
    () => getIbnKathirEntriesForSurah(dataset, selectedSurah),
    [dataset, selectedSurah]
  );
  const currentSurahArticles = useMemo(
    () => getIbnKathirArticlesForSurah(dataset, selectedSurah),
    [dataset, selectedSurah]
  );
  const currentSurahCoverage = useMemo(
    () =>
      getIbnKathirSurahCoverage(
        dataset,
        selectedSurah,
        currentSurahMeta?.ayahCount ?? 0
      ),
    [dataset, selectedSurah, currentSurahMeta]
  );

  // Build visible navigation items for the left list
  const navItems = useMemo<SelectedReaderItem[]>(() => {
    if (!dataset) return [];

    if (isSearching) {
      const hits: SelectedReaderItem[] = [];
      for (const art of dataset.articles) {
        const hay = `${art.titleTh}\n${art.subtitleTh ?? ''}\n${getIbnKathirPlainText(art.blocks)}`;
        if (matchesQuery(hay, trimmedQuery)) {
          hits.push({ kind: 'article', article: art });
        }
      }
      for (const entry of dataset.ayahEntries) {
        const sMeta = surahMetaMap.get(entry.surah);
        const hay = `${entry.titleTh}\n${sMeta?.nameTh ?? ''}\n${entry.surah}:${entry.ayahLabel}\n${getIbnKathirPlainText(entry.blocks)}`;
        if (matchesQuery(hay, trimmedQuery)) {
          hits.push({ kind: 'ayah', entry });
        }
      }
      return hits;
    }

    if (activeTab === 'surahs') {
      if (selectedAyahFilter !== null) {
        const match = findIbnKathirAyahEntry(dataset, selectedSurah, selectedAyahFilter);
        return match ? [{ kind: 'ayah' as const, entry: match }] : [];
      }
      const introArticles = dataset.articles
        .filter((a) => a.categoryId === 'surah-intro' && a.relatedSurah === selectedSurah)
        .map((article) => ({ kind: 'article' as const, article }));
      return [
        ...introArticles,
        ...currentSurahEntries.map((entry) => ({ kind: 'ayah' as const, entry })),
      ];
    }

    const filteredArticles = dataset.articles.filter((a) => a.categoryId === activeTab);
    return filteredArticles.map((article) => ({ kind: 'article' as const, article }));
  }, [
    dataset,
    isSearching,
    trimmedQuery,
    activeTab,
    selectedSurah,
    selectedAyahFilter,
    currentSurahEntries,
    surahMetaMap,
  ]);

  const itemKeyOf = (item: SelectedReaderItem): string =>
    item.kind === 'article' ? `article:${item.article.id}` : `ayah:${item.entry.id}`;

  // Ensure selectedItemKey points to a valid item when switching tabs
  useEffect(() => {
    if (!dataset || navItems.length === 0) return;
    const exists = navItems.some((item) => itemKeyOf(item) === selectedItemKey);
    if (!exists) {
      setSelectedItemKey(itemKeyOf(navItems[0]));
    }
  }, [dataset, navItems, selectedItemKey]);

  const activeItemIndex = useMemo(
    () => navItems.findIndex((item) => itemKeyOf(item) === selectedItemKey),
    [navItems, selectedItemKey]
  );

  const activeItem: SelectedReaderItem | null = useMemo(() => {
    if (activeItemIndex >= 0) return navItems[activeItemIndex];
    return navItems[0] ?? null;
  }, [navItems, activeItemIndex]);

  const activeItemKey = activeItem ? itemKeyOf(activeItem) : '';
  const activeOverride = activeItemKey ? mergedOverrides[activeItemKey] : undefined;

  useEffect(() => {
    setIsEditing(false);
    setShowOriginalVersion(false);
    setEditImagePanelOpen(false);
    setEditFindReplaceOpen(false);
    setEditSymbolsPanelOpen(false);
    setEditPreviewOpen(false);
    setEditFeedback(null);
  }, [activeItemKey]);

  const openEditorForActiveItem = () => {
    if (!activeItem || !dataset) return;
    const key = itemKeyOf(activeItem);
    const existing = mergedOverrides[key];
    const originalBlocks =
      activeItem.kind === 'article' ? activeItem.article.blocks : activeItem.entry.blocks;
    const originalUrl =
      activeItem.kind === 'article' ? activeItem.article.sourceUrl : activeItem.entry.sourceUrl;

    setEditContent(existing ? existing.content : tafsirBlocksToEditableText(originalBlocks));
    setEditSourceName(existing?.sourceName ?? dataset.sourceName);
    setEditSourceUrl(existing?.sourceUrl ?? originalUrl);
    setEditNote(existing?.editedNote ?? '');
    setEditPreviewOpen(false);
    setEditImagePanelOpen(false);
    setEditFindReplaceOpen(false);
    setEditSymbolsPanelOpen(false);
    setEditFeedback(null);
    editLastSelectionRef.current = null;
    editPendingRestoreRef.current = null;
    setIsEditing(true);
  };

  const syncEditSelectionFromTextarea = () => {
    const ta = editTextareaRef.current;
    if (!ta) return;
    editLastSelectionRef.current = {
      start: ta.selectionStart ?? 0,
      end: ta.selectionEnd ?? 0,
      scrollTop: ta.scrollTop,
    };
  };

  useLayoutEffect(() => {
    const pending = editPendingRestoreRef.current;
    const ta = editTextareaRef.current;
    if (!pending || !ta) return;
    editPendingRestoreRef.current = null;

    const maxLen = ta.value.length;
    const start = Math.max(0, Math.min(pending.start, maxLen));
    const end = Math.max(start, Math.min(pending.end, maxLen));

    ta.focus({ preventScroll: true });
    ta.setSelectionRange(start, end);
    ta.scrollTop = pending.scrollTop;

    if (
      typeof window !== 'undefined' &&
      (window.scrollX !== pending.windowX || window.scrollY !== pending.windowY)
    ) {
      window.scrollTo(pending.windowX, pending.windowY);
    }

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        if (editTextareaRef.current === ta) {
          ta.scrollTop = pending.scrollTop;
        }
        if (
          window.scrollX !== pending.windowX ||
          window.scrollY !== pending.windowY
        ) {
          window.scrollTo(pending.windowX, pending.windowY);
        }
      });
    }
  }, [editContent, editRestoreNonce]);

  const applyEditTransform = (
    transform: (content: string, start: number, end: number) => EditorSelectionResult
  ) => {
    const ta = editTextareaRef.current;
    const isFocused = typeof document !== 'undefined' && document.activeElement === ta;
    const cached = editLastSelectionRef.current;

    const rawStart =
      ta && isFocused
        ? ta.selectionStart ?? editContent.length
        : cached?.start ?? ta?.selectionStart ?? editContent.length;
    const rawEnd =
      ta && isFocused
        ? ta.selectionEnd ?? rawStart
        : cached?.end ?? ta?.selectionEnd ?? rawStart;

    const start = Math.max(0, Math.min(rawStart, editContent.length));
    const end = Math.max(start, Math.min(rawEnd, editContent.length));
    const scrollTop = ta ? ta.scrollTop : cached?.scrollTop ?? 0;

    const result = transform(editContent, start, end);

    editPendingRestoreRef.current = {
      start: result.selectionStart,
      end: result.selectionEnd,
      scrollTop,
      windowX: typeof window !== 'undefined' ? window.scrollX : 0,
      windowY: typeof window !== 'undefined' ? window.scrollY : 0,
    };
    editLastSelectionRef.current = {
      start: result.selectionStart,
      end: result.selectionEnd,
      scrollTop,
    };

    setEditContent(result.content);
    setEditRestoreNonce((n) => n + 1);
  };

  const insertAtEditCursor = (snippet: string) => {
    applyEditTransform((content, start, end) =>
      insertSnippetAtSelection(content, start, end, snippet)
    );
  };

  const preventEditToolbarBlur = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const handleSaveOverride = () => {
    if (!activeItemKey || !editContent.trim()) return;
    const nextLocal = upsertLocalTafsirOverride({
      itemKey: activeItemKey,
      content: editContent,
      sourceName: editSourceName.trim() || undefined,
      sourceUrl: editSourceUrl.trim() || undefined,
      editedNote: editNote.trim() || undefined,
      updatedAt: Date.now(),
    });
    setLocalOverrides(nextLocal);
    setShowOriginalVersion(false);
    setEditFeedback(`บันทึกการแก้ไขในเครื่องแล้ว (${TAFSIR_OVERRIDES_STORAGE_KEY})`);
    window.setTimeout(() => setEditFeedback(null), 3500);
  };

  const handleRestoreOriginal = () => {
    if (!activeItemKey) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm('ต้องการลบการแก้ไขในเครื่องของหัวข้อนี้และกลับไปใช้ต้นฉบับเดิมใช่หรือไม่?')
    ) {
      return;
    }
    const nextLocal = deleteLocalTafsirOverride(activeItemKey);
    setLocalOverrides(nextLocal);
    setIsEditing(false);
    setShowOriginalVersion(false);
  };

  const handleExportOverridesJson = () => {
    let workingLocal = localOverrides;
    if (isEditing && activeItemKey && editContent.trim()) {
      workingLocal = upsertLocalTafsirOverride({
        itemKey: activeItemKey,
        content: editContent,
        sourceName: editSourceName.trim() || undefined,
        sourceUrl: editSourceUrl.trim() || undefined,
        editedNote: editNote.trim() || undefined,
        updatedAt: Date.now(),
      });
      setLocalOverrides(workingLocal);
    }

    const payload = buildTafsirOverridesExportPayload(publishedOverrides, workingLocal);
    const jsonStr = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ibn-kathir-overrides.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setExportTipOpen(true);
    setEditFeedback('ส่งออก ibn-kathir-overrides.json เรียบร้อยแล้ว');
    window.setTimeout(() => setEditFeedback(null), 4000);
  };

  const handleInlineImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setInlineImgSrc(dataUrl);
    } catch {
      // Ignore upload failure
    }
  };

  const handleInsertImageBlock = () => {
    const src = inlineImgSrc.trim();
    if (!src) return;
    const caption = inlineImgCaption.trim();
    insertAtEditCursor(`\n![${caption}](${src})\n`);
    setInlineImgSrc('');
    setInlineImgCaption('');
    setEditImagePanelOpen(false);
  };

  const handleSelectItem = (item: SelectedReaderItem) => {
    setSelectedItemKey(itemKeyOf(item));
    setMobileDetailOpen(true);
    window.setTimeout(() => {
      readingPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const handleSwitchTab = (tab: TafsirViewTab) => {
    setActiveTab(tab);
    setMobileDetailOpen(false);
    if (tab !== 'surahs') {
      setSelectedAyahFilter(null);
    }
  };

  const handleStepItem = (delta: number) => {
    if (navItems.length === 0) return;
    const cur = activeItemIndex >= 0 ? activeItemIndex : 0;
    const nextIdx = cur + delta;
    if (nextIdx < 0 || nextIdx >= navItems.length) return;
    setSelectedItemKey(itemKeyOf(navItems[nextIdx]));
    readingPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const tabCounts = useMemo(() => {
    if (!dataset) {
      return { intro: 0, fatihah: 0, surahs: 0 };
    }
    return {
      intro: dataset.articles.filter((a) => a.categoryId === 'intro').length,
      fatihah: dataset.articles.filter((a) => a.categoryId === 'fatihah').length,
      surahs: dataset.ayahEntries.length,
    };
  }, [dataset]);

  const categoryTitleMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of dataset?.categories ?? []) m.set(c.id, c.titleTh);
    return m;
  }, [dataset]);

  if (loading) {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center py-20 text-[var(--text-muted)]">
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin" />
        กำลังโหลดตัฟซีร อิบนุกะษีร (แปลไทย)...
      </div>
    );
  }

  if (loadError || !dataset) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-6 text-center text-sm text-[var(--danger)]">
          {loadError ?? 'ไม่พบข้อมูลตัฟซีร อิบนุกะษีร'}
        </div>
      </div>
    );
  }

  const showUncoveredNotice =
    !isSearching &&
    activeTab === 'surahs' &&
    ((selectedAyahFilter !== null &&
      findIbnKathirAyahEntry(dataset, selectedSurah, selectedAyahFilter) === null) ||
      currentSurahEntries.length === 0);

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 sm:px-6 py-4 sm:py-6">
      {onBack && (
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs sm:text-sm font-semibold text-[var(--text-secondary)] shadow-xs transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>กลับไปหน้ารวมบทความ</span>
          </button>
        </div>
      )}

      {/* Hero Header Card */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
                ตัฟซีร อิบนุกะษีร (แปลไทย)
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                แหล่งอ้างอิง: {dataset.sourceName}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
              อรรถาธิบายอัลกุรอาน — อิมามอิบนุกะษีร (تفسير القرآن العظيم)
            </h2>
            <p className="font-thai m-0 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
              รวมบทนำ วิธีอรรถาธิบายอัลกุรอาน ความประเสริฐซูเราะฮ์อัล-ฟาติฮะฮ์ อิสติอาซะฮ์
              และตัฟซีรรายอายะฮ์ที่แปลไว้บนเว็บไซต์ พร้อมสลับใช้งานได้โดยตรงในหน้าอ่านอัลกุรอานและมุศฮัฟ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => updateSettings({ activeTafsir: 'th_ibn_kathir' })}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                settings.activeTafsir === 'th_ibn_kathir'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
              }`}
            >
              <BookOpenText className="h-3.5 w-3.5" />
              {settings.activeTafsir === 'th_ibn_kathir'
                ? 'ใช้เป็นตัฟซีรหลักในหน้าอ่านอยู่'
                : 'ตั้งเป็นตัฟซีรหลักในหน้าอ่าน'}
            </button>

            <a
              href={dataset.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>เว็บต้นทาง</span>
            </a>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาในบทความบทนำ หะดีษ หรือเนื้อหาตัฟซีร อิบนุกะษีร (ไทย/อาหรับ)..."
            aria-label="ค้นหาในตัฟซีร อิบนุกะษีร"
            className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] pl-10 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          {isSearching && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Category & Surah Navigation Tabs (single row below Search) */}
        {!isSearching && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="หมวดตัฟซีร อิบนุกะษีร">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'intro'}
              onClick={() => handleSwitchTab('intro')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
                activeTab === 'intro'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                  : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>บทนำ</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                  activeTab === 'intro'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {tabCounts.intro}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'fatihah'}
              onClick={() => handleSwitchTab('fatihah')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
                activeTab === 'fatihah'
                  ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)] ring-2 ring-[var(--gold)]/60 shadow-xs'
                  : 'border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 text-[var(--text-primary)] hover:border-[var(--gold)]'
              }`}
            >
              <span>ซูเราะฮ์อัล-ฟาติฮะฮ์</span>
              <span className="rounded-md bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-[11px] tabular-nums text-[var(--text-primary)]">
                {tabCounts.fatihah} บท
              </span>
            </button>

            {dataset.coverage.coveredSurahs.map((sNum) => {
              const meta = surahMetaMap.get(sNum);
              const cov = getIbnKathirSurahCoverage(dataset, sNum, meta?.ayahCount ?? 0);
              const totalAyahs = meta?.ayahCount ?? 0;
              const isComplete = totalAyahs > 0 && cov.coveredAyahs >= totalAyahs;
              const active = activeTab === 'surahs' && selectedSurah === sNum;

              let colorClass: string;
              if (isComplete) {
                colorClass = active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                  : 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/75 text-[var(--accent-text)] hover:border-[var(--accent)]';
              } else {
                colorClass = active
                  ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)] ring-2 ring-[var(--gold)]/60 shadow-xs'
                  : 'border-[var(--gold)]/45 bg-[var(--gold-soft)]/70 text-[var(--text-primary)] hover:border-[var(--gold)]';
              }

              return (
                <button
                  key={sNum}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab('surahs');
                    setSelectedSurah(sNum);
                    setSelectedAyahFilter(null);
                    setMobileDetailOpen(false);
                  }}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${colorClass}`}
                >
                  <span>ซูเราะฮ์{meta?.nameTh ?? `ที่ ${sNum}`}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                      isComplete && active
                        ? 'bg-white/20 text-white'
                        : 'bg-black/5 dark:bg-white/10 text-current'
                    }`}
                  >
                    {isComplete
                      ? `ครบ ${cov.coveredAyahs}/${totalAyahs}`
                      : `${cov.coveredAyahs}/${totalAyahs > 0 ? totalAyahs : '?'} อายะฮ์`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Surah / Ayah Filter Bar when in 'surahs' mode */}
      {!isSearching && activeTab === 'surahs' && (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto">
              <span className="text-xs font-semibold text-[var(--text-muted)] mr-1">
                ซูเราะฮ์ที่มีเนื้อหา ({dataset.coverage.coveredSurahs.length}/114):
              </span>
              {dataset.coverage.coveredSurahs.map((sNum) => {
                const meta = surahMetaMap.get(sNum);
                const active = selectedSurah === sNum;
                return (
                  <button
                    key={sNum}
                    type="button"
                    onClick={() => {
                      setSelectedSurah(sNum);
                      setSelectedAyahFilter(null);
                      setMobileDetailOpen(false);
                    }}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {sNum}. {meta?.nameTh ?? `ซูเราะฮ์ที่ ${sNum}`}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="เลือกซูเราะฮ์"
                value={selectedSurah}
                onChange={(e) => {
                  setSelectedSurah(Number(e.target.value));
                  setSelectedAyahFilter(null);
                  setMobileDetailOpen(false);
                }}
                className="min-h-[38px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {surahsIndex.map((s) => {
                  const hasIbnKathir = dataset.coverage.coveredSurahs.includes(s.number);
                  return (
                    <option key={s.number} value={s.number}>
                      {s.number}. {s.nameTh} {hasIbnKathir ? '★' : ''}
                    </option>
                  );
                })}
              </select>

              {currentSurahMeta && (
                <select
                  aria-label="กรองตามอายะฮ์"
                  value={selectedAyahFilter ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedAyahFilter(val ? Number(val) : null);
                  }}
                  className="min-h-[38px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="">ทุกอายะฮ์ ({currentSurahMeta.ayahCount})</option>
                  {Array.from({ length: currentSurahMeta.ayahCount }, (_, idx) => idx + 1).map(
                    (ayahNum) => (
                      <option key={ayahNum} value={ayahNum}>
                        อายะฮ์ที่ {ayahNum}
                      </option>
                    )
                  )}
                </select>
              )}
            </div>
          </div>

          {currentSurahMeta && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2.5 text-xs text-[var(--text-secondary)]">
              <div>
                ซูเราะฮ์ที่ {currentSurahMeta.number}.{' '}
                <strong className="text-[var(--text-primary)]">{currentSurahMeta.nameTh}</strong> —{' '}
                มีคำอธิบายอิบนุกะษีร {currentSurahCoverage.coveredAyahs}/{currentSurahMeta.ayahCount}{' '}
                อายะฮ์
                {currentSurahCoverage.coveredAyahs > 0 &&
                  currentSurahCoverage.missingRanges.length > 0 && (
                    <span className="ml-1.5 text-[var(--text-muted)]">
                      (อายะฮ์ {formatMissingRangesLabel(currentSurahCoverage.missingRanges)}{' '}
                      ยังไม่มีคำอธิบาย)
                    </span>
                  )}
              </div>
              <button
                type="button"
                onClick={() => jumpToReader(selectedSurah, selectedAyahFilter ?? 1)}
                className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5" />
                เปิดอ่านซูเราะฮ์นี้ในอัลกุรอาน →
              </button>
            </div>
          )}
        </section>
      )}

      {/* Search result count banner */}
      {isSearching && (
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs sm:text-sm text-[var(--text-secondary)]">
          <span>
            ผลการค้นหา “<strong className="text-[var(--text-primary)]">{trimmedQuery}</strong>” — พบ{' '}
            <strong className="text-[var(--accent-text)]">{navItems.length}</strong> รายการ
          </span>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="font-semibold text-[var(--accent)] hover:underline"
          >
            ล้างตัวกรอง
          </button>
        </div>
      )}

      {/* Main Split Content */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left List */}
        <aside
          className={`space-y-2.5 lg:col-span-4 ${
            mobileDetailOpen ? 'hidden lg:block' : 'block'
          }`}
        >
          {navItems.length === 0 && !showUncoveredNotice && (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
              ไม่พบรายการที่ตรงกับคำค้นหา
            </div>
          )}

          {navItems.map((item) => {
            const key = itemKeyOf(item);
            const isSelected = activeItem ? itemKeyOf(activeItem) === key : false;
            if (item.kind === 'article') {
              const art = item.article;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/65 shadow-sm'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 text-[var(--accent-text)]">
                      <FileText className="h-3 w-3" />
                      {categoryTitleMap.get(art.categoryId) ?? art.categoryId}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {mergedOverrides[key] && (
                        <span className="rounded bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
                          แก้ไขแล้ว
                        </span>
                      )}
                      <span>{art.blocks.length} ย่อหน้า</span>
                    </div>
                  </div>
                  <div className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                    {art.titleTh}
                  </div>
                  {art.subtitleTh && (
                    <div className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {art.subtitleTh}
                    </div>
                  )}
                </button>
              );
            }

            const entry = item.entry;
            const sMeta = surahMetaMap.get(entry.surah);
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectItem(item)}
                className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/65 shadow-sm'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--text-primary)]">
                      {entry.surah}:{entry.ayahLabel}
                    </span>
                    {mergedOverrides[key] && (
                      <span className="rounded bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
                        แก้ไขแล้ว
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {sMeta?.nameTh ?? `ซูเราะฮ์ ${entry.surah}`}
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-bold text-[var(--text-primary)]">
                  อายะฮ์ที่ {entry.ayahLabel}
                </div>
                <div className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                  {entry.blocks.find((b) => b.type === 'paragraph')?.text ?? entry.titleTh}
                </div>
              </button>
            );
          })}

          {/* Missing ayahs notice in Surah list (e.g. Surah 67 ayahs 20-30) */}
          {!isSearching &&
            activeTab === 'surahs' &&
            selectedAyahFilter === null &&
            currentSurahCoverage.coveredAyahs > 0 &&
            currentSurahCoverage.missingRanges.length > 0 && (
              <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)]/80 p-3.5 text-xs text-[var(--text-secondary)] space-y-1">
                <div className="font-bold text-[var(--text-primary)]">
                  อายะฮ์ที่ {formatMissingRangesLabel(currentSurahCoverage.missingRanges)}
                </div>
                <div>{TAFSIR_NOT_AVAILABLE_TH}</div>
              </div>
            )}

          {/* Broken source link note in intro / all */}
          {!isSearching &&
            activeTab === 'intro' &&
            dataset.unavailableLinks &&
            dataset.unavailableLinks.length > 0 && (
              <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)]/80 p-3.5 text-xs text-[var(--text-muted)] space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>หมายเหตุจากสารบัญเว็บต้นทาง</span>
                </div>
                {dataset.unavailableLinks.map((u, idx) => (
                  <div key={idx}>
                    “{u.titleTh}” — {u.reasonTh}
                  </div>
                ))}
              </div>
            )}
        </aside>

        {/* Right Reading Pane */}
        <section
          ref={readingPaneRef}
          className={`lg:col-span-8 ${
            !mobileDetailOpen && !showUncoveredNotice ? 'hidden lg:block' : 'block'
          }`}
        >
          {showUncoveredNotice ? (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-[var(--shadow-card)] space-y-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--gold)]" />
                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-[var(--text-primary)]">
                    ซูเราะฮ์ที่ {selectedSurah}. {currentSurahMeta?.nameTh ?? ''}{' '}
                    {selectedAyahFilter ? `อายะฮ์ที่ ${selectedAyahFilter}` : ''}
                  </h3>
                  <p className="font-thai m-0 text-sm sm:text-base font-medium text-[var(--text-primary)]">
                    {TAFSIR_NOT_AVAILABLE_TH}
                  </p>
                  <p className="font-thai m-0 text-xs sm:text-sm text-[var(--text-secondary)]">
                    ปัจจุบันมีข้อมูลตัฟซีร อิบนุกะษีร {dataset.coverage.coveredSurahs.length}/114 ซูเราะฮ์ (
                    {dataset.coverage.totalCoveredAyahs.toLocaleString()} อายะฮ์) และกำลังทยอยเพิ่มซูเราะฮ์อื่นให้ครบ
                    114 ซูเราะฮ์ สามารถอ่านตัฟซีร อัล-มุคตะศ็อร ภาษาไทยครบทุกอายะฮ์ได้ในหน้าอัลกุรอาน
                  </p>
                </div>
              </div>

              {currentSurahArticles.length > 0 && (
                <div className="rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)]/50 p-4 space-y-2">
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    บทความที่เกี่ยวข้องกับซูเราะฮ์นี้ในตัฟซีร อิบนุกะษีร:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {currentSurahArticles.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => openArticle(art)}
                        className="rounded-lg border border-[var(--gold)]/50 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        {art.titleTh} →
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    updateSettings({ activeTafsir: 'th_mokhtasar' });
                    jumpToReader(selectedSurah, selectedAyahFilter ?? 1);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  <BookOpen className="h-4 w-4" />
                  เปิดอ่านพร้อมตัฟซีร อัล-มุคตะศ็อร →
                </button>
              </div>
            </div>
          ) : activeItem ? (
            <article className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-5">
              {/* Mobile back + Prev/Next */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] lg:hidden"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  กลับรายการ
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {activeItem.kind === 'article' ? (
                    <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                      {categoryTitleMap.get(activeItem.article.categoryId) ?? 'บทความ'}
                    </span>
                  ) : (
                    <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                      ซูเราะฮ์ {activeItem.entry.surah} • อายะฮ์ที่{' '}
                      {activeItem.entry.ayahLabel}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activeItemIndex <= 0}
                    onClick={() => handleStepItem(-1)}
                    aria-label="รายการก่อนหน้า"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:opacity-35"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-1 text-xs tabular-nums text-[var(--text-muted)]">
                    {activeItemIndex >= 0 ? activeItemIndex + 1 : 1}/{navItems.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeItemIndex < 0 || activeItemIndex >= navItems.length - 1}
                    onClick={() => handleStepItem(1)}
                    aria-label="รายการถัดไป"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Title + Metadata */}
              {activeItem.kind === 'article' ? (
                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-bold leading-snug text-[var(--text-primary)]">
                    {activeItem.article.titleTh}
                  </h3>
                  {activeItem.article.subtitleTh && (
                    <p className="font-thai m-0 text-sm text-[var(--text-secondary)]">
                      {activeItem.article.subtitleTh}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    {activeItem.article.relatedSurah && (
                      <button
                        type="button"
                        onClick={() => jumpToReader(activeItem.article.relatedSurah!, 1)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)] hover:opacity-90"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        เปิดอ่านซูเราะฮ์ที่ {activeItem.article.relatedSurah} →
                      </button>
                    )}
                    <a
                      href={activeItem.article.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <ExternalLink className="h-3 w-3" />
                      บทความต้นฉบับ
                    </a>
                    <button
                      type="button"
                      onClick={openEditorForActiveItem}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                    >
                      <PenLine className="h-3 w-3" />
                      <span>แก้ไข / แทรกอายะฮ์-รูป</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-bold leading-snug text-[var(--text-primary)]">
                    {surahMetaMap.get(activeItem.entry.surah)?.nameTh ??
                      `ซูเราะฮ์ที่ ${activeItem.entry.surah}`}{' '}
                    — อายะฮ์ที่ {activeItem.entry.ayahLabel}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        jumpToReader(
                          activeItem.entry.surah,
                          activeItem.entry.fromAyah
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)] hover:opacity-90"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      เปิดในหน้าอัลกุรอาน ({activeItem.entry.surah}:
                      {activeItem.entry.fromAyah}) →
                    </button>
                    <a
                      href={activeItem.entry.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <ExternalLink className="h-3 w-3" />
                      บทความต้นฉบับ
                    </a>
                    <button
                      type="button"
                      onClick={openEditorForActiveItem}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                    >
                      <PenLine className="h-3 w-3" />
                      <span>แก้ไข / แทรกอายะฮ์-รูป</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Original Source & Revision Attribution Banner */}
              {activeOverride && !isEditing && (
                <div className="rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/35 px-3.5 py-2.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[var(--gold-soft)] px-2 py-0.5 font-bold text-[var(--text-primary)]">
                        {activeOverride.isLocal ? 'แก้ไข/เพิ่มเติม (ในเครื่อง)' : 'แก้ไข/เพิ่มเติมแล้ว'}
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        แหล่งที่มาต้นฉบับ: {activeOverride.sourceName || dataset.sourceName}
                      </span>
                      {(activeOverride.sourceUrl ||
                        (activeItem.kind === 'article'
                          ? activeItem.article.sourceUrl
                          : activeItem.entry.sourceUrl)) && (
                        <a
                          href={
                            activeOverride.sourceUrl ||
                            (activeItem.kind === 'article'
                              ? activeItem.article.sourceUrl
                              : activeItem.entry.sourceUrl)
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>เปิดต้นฉบับ</span>
                        </a>
                      )}
                    </div>

                    <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setShowOriginalVersion(false)}
                        className={`rounded-md px-2 py-0.5 transition-colors ${
                          !showOriginalVersion
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        ฉบับที่ปรับปรุง
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowOriginalVersion(true)}
                        className={`rounded-md px-2 py-0.5 transition-colors ${
                          showOriginalVersion
                            ? 'bg-[var(--gold)] text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        ดูต้นฉบับเดิม
                      </button>
                    </div>
                  </div>
                  {activeOverride.editedNote && (
                    <div className="text-[var(--text-secondary)]">
                      หมายเหตุการแก้ไข: {activeOverride.editedNote}
                    </div>
                  )}
                </div>
              )}

              {/* Inline Non-Destructive Editor OR Rendered Content */}
              {isEditing ? (
                <div className="space-y-3 border-t border-[var(--border-color)] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--text-primary)]">
                      แก้ไขคำผิด / แทรกรูปภาพ / แทรกอายะฮ์และฮะดีษ
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditPreviewOpen((v) => !v)}
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 text-xs font-semibold ${
                          editPreviewOpen
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{editPreviewOpen ? 'ซ่อนตัวอย่าง' : 'ดูตัวอย่าง'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveOverride}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>บันทึกการแก้ไข (ในเครื่อง)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportOverridesJson}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-xs font-bold text-[var(--accent-text)] hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Export JSON</span>
                      </button>
                      {localOverrides[activeItemKey] && (
                        <button
                          type="button"
                          onClick={handleRestoreOriginal}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-color)] px-2.5 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>คืนค่าต้นฉบับเดิม</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>ปิดตัวแก้ไข</span>
                      </button>
                    </div>
                  </div>

                  {editFeedback && (
                    <div className="flex items-center gap-1.5 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/70 px-3 py-2 text-xs font-semibold text-[var(--accent-text)]">
                      <Check className="h-4 w-4 shrink-0" />
                      <span>{editFeedback}</span>
                    </div>
                  )}

                  {exportTipOpen && (
                    <div className="flex items-start justify-between gap-2 rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/45 p-3 text-xs text-[var(--text-primary)]">
                      <div>
                        <div className="font-bold">บันทึกไฟล์แก้ไขถาวร:</div>
                        <div className="text-[var(--text-secondary)]">
                          นำไฟล์ <code>ibn-kathir-overrides.json</code> ไปวางทับที่{' '}
                          <code>public/data/tafsir/ibn-kathir-overrides.json</code> แล้ว push ขึ้น GitHub
                        </div>
                      </div>
                      <button type="button" onClick={() => setExportTipOpen(false)} aria-label="ปิดคำแนะนำ">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {/* Source attribution inputs */}
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/75 p-3 space-y-2">
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      บ่งชี้แหล่งที่มาต้นฉบับ &amp; หมายเหตุการแก้ไข
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editSourceName}
                        onChange={(e) => setEditSourceName(e.target.value)}
                        placeholder="ชื่อแหล่งที่มาต้นฉบับ..."
                        className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <input
                        type="url"
                        value={editSourceUrl}
                        onChange={(e) => setEditSourceUrl(e.target.value)}
                        placeholder="ลิงก์ต้นฉบับ (https://...)"
                        className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="หมายเหตุการแก้ไข (เช่น แก้คำสะกด, แทรกอายะฮ์และรูปภาพประกอบ)..."
                      className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  {/* Toolbar */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() => {
                        syncEditSelectionFromTextarea();
                        setEditRefModalOpen(true);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>แทรกอายะฮ์ / ฮะดีษ</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() => {
                        syncEditSelectionFromTextarea();
                        setEditImagePanelOpen((v) => !v);
                      }}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        editImagePanelOpen
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>แทรกรูปภาพ</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() => setEditFindReplaceOpen((v) => !v)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        editFindReplaceOpen
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Replace className="h-3.5 w-3.5" />
                      <span>ค้นหาและแทนที่</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() => setEditSymbolsPanelOpen((v) => !v)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        editSymbolsPanelOpen
                          ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
                      <span>อักขระพิเศษ ﷺ</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() =>
                        applyEditTransform((c, s, e) =>
                          applyBlockWrapFormat(c, s, e, '[[ar]]', '[[/ar]]')
                        )
                      }
                      className="min-h-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                    >
                      [[ar]] อาหรับ
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() =>
                        applyEditTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '## '))
                      }
                      className="min-h-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                    >
                      H2
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() =>
                        applyEditTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '### '))
                      }
                      className="min-h-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                    >
                      H3
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() =>
                        applyEditTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '- '))
                      }
                      className="min-h-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                    >
                      • รายการ
                    </button>
                    <button
                      type="button"
                      onMouseDown={preventEditToolbarBlur}
                      onClick={() =>
                        applyEditTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '> '))
                      }
                      className="min-h-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                    >
                      &gt; อ้างอิง
                    </button>
                    <div
                      className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5"
                      role="group"
                      aria-label="จัดตำแหน่งข้อความ"
                    >
                      <button
                        type="button"
                        onMouseDown={preventEditToolbarBlur}
                        onClick={() =>
                          applyEditTransform((c, s, e) =>
                            applyBlockWrapFormat(c, s, e, '[[align:left]]', '[[/align]]')
                          )
                        }
                        title="จัดชิดซ้าย"
                        aria-label="จัดชิดซ้าย"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <AlignLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={preventEditToolbarBlur}
                        onClick={() =>
                          applyEditTransform((c, s, e) =>
                            applyBlockWrapFormat(c, s, e, '[[align:center]]', '[[/align]]')
                          )
                        }
                        title="จัดกึ่งกลาง"
                        aria-label="จัดกึ่งกลาง"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <AlignCenter className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={preventEditToolbarBlur}
                        onClick={() =>
                          applyEditTransform((c, s, e) =>
                            applyBlockWrapFormat(c, s, e, '[[align:right]]', '[[/align]]')
                          )
                        }
                        title="จัดชิดขวา"
                        aria-label="จัดชิดขวา"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <AlignRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {editImagePanelOpen && (
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={inlineImgSrc}
                          onChange={(e) => setInlineImgSrc(e.target.value)}
                          placeholder="ใส่ URL / Path รูปภาพ หรือกดเลือกไฟล์..."
                          className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => inlineImgFileRef.current?.click()}
                          className="min-h-[36px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          เลือกไฟล์รูป
                        </button>
                        <input
                          ref={inlineImgFileRef}
                          type="file"
                          accept="image/*"
                          onChange={handleInlineImageUpload}
                          className="hidden"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={inlineImgCaption}
                          onChange={(e) => setInlineImgCaption(e.target.value)}
                          placeholder="คำอธิบายใต้ภาพ (ไม่บังคับ)..."
                          className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleInsertImageBlock}
                          className="min-h-[36px] rounded-lg bg-[var(--accent)] px-3 text-xs font-bold text-white"
                        >
                          แทรกในเนื้อหา
                        </button>
                      </div>
                    </div>
                  )}

                  {editFindReplaceOpen && (
                    <FindReplaceBar
                      text={editContent}
                      onChangeText={setEditContent}
                      onClose={() => setEditFindReplaceOpen(false)}
                      onReplaced={(summary) => {
                        setEditFeedback(summary);
                        window.setTimeout(() => setEditFeedback(null), 3500);
                      }}
                    />
                  )}

                  {editSymbolsPanelOpen && (
                    <SpecialSymbolsBar
                      onInsert={(snippet) => insertAtEditCursor(snippet)}
                      onClose={() => setEditSymbolsPanelOpen(false)}
                    />
                  )}

                  <textarea
                    ref={editTextareaRef}
                    value={editContent}
                    onChange={(e) => {
                      editLastSelectionRef.current = {
                        start: e.target.selectionStart ?? 0,
                        end: e.target.selectionEnd ?? 0,
                        scrollTop: e.target.scrollTop,
                      };
                      setEditContent(e.target.value);
                    }}
                    onSelect={syncEditSelectionFromTextarea}
                    onKeyUp={syncEditSelectionFromTextarea}
                    onMouseUp={syncEditSelectionFromTextarea}
                    onClick={syncEditSelectionFromTextarea}
                    onBlur={syncEditSelectionFromTextarea}
                    onScroll={syncEditSelectionFromTextarea}
                    rows={14}
                    className="font-thai min-h-[320px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />

                  {editPreviewOpen && (
                    <div className="rounded-2xl border border-[var(--accent)]/35 bg-[var(--bg-elevated)] p-4 space-y-3">
                      <div className="text-xs font-bold text-[var(--accent-text)]">
                        ตัวอย่างหลังการแก้ไข (Live Preview)
                      </div>
                      <ArticleContentRenderer
                        content={editContent}
                        thaiFontSize={settings.thaiFontSize}
                        arabicFontSize={settings.arabicFontSize}
                        interactive={false}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="border-t border-[var(--border-color)] pt-4">
                  {activeOverride && !showOriginalVersion ? (
                    <ArticleContentRenderer
                      content={activeOverride.content}
                      thaiFontSize={settings.thaiFontSize}
                      arabicFontSize={settings.arabicFontSize}
                      interactive
                    />
                  ) : (
                    <TafsirBlocksView
                      blocks={
                        activeItem.kind === 'article'
                          ? activeItem.article.blocks
                          : activeItem.entry.blocks
                      }
                      thaiFontSize={settings.thaiFontSize}
                      arabicFontSize={settings.arabicFontSize}
                    />
                  )}
                </div>
              )}

              {/* Bottom Prev / Next */}
              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-4 text-xs sm:text-sm">
                <button
                  type="button"
                  disabled={activeItemIndex <= 0}
                  onClick={() => handleStepItem(-1)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                  ก่อนหน้า
                </button>
                <button
                  type="button"
                  disabled={activeItemIndex < 0 || activeItemIndex >= navItems.length - 1}
                  onClick={() => handleStepItem(1)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-35"
                >
                  ถัดไป
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </article>
          ) : null}
        </section>
      </div>

      <InsertReferenceModal
        open={editRefModalOpen}
        onClose={() => setEditRefModalOpen(false)}
        onInsert={(code) => insertAtEditCursor(code)}
      />
    </div>
  );
}
