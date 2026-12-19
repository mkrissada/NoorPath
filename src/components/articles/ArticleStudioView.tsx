import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  FolderOpen,
  History,
  ImagePlus,
  Info,
  Layers,
  PenLine,
  Plus,
  Replace,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  applyBlockWrapFormat,
  applyLinePrefixFormat,
  insertSnippetAtSelection,
  type EditorSelectionResult,
} from '../../lib/articleEditorFormat';
import {
  DRAFT_ARTICLES_STORAGE_KEY,
  buildArticlesExportPayload,
  countArticleSubArticles,
  createNewDraftArticle,
  deleteDraftArticle,
  mergePublishedAndDraftArticles,
  parseImportedArticlesJson,
  upsertDraftArticle,
  type MergedArticleItem,
} from '../../lib/articles';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import type {
  ArticleCategoryGroup,
  ArticleSection,
  CustomArticle,
} from '../../types/models';
import { ArticleContentRenderer } from './ArticleContentRenderer';
import { FindReplaceBar } from './FindReplaceBar';
import { InsertReferenceModal } from './InsertReferenceModal';
import { SpecialSymbolsBar } from './SpecialSymbolsBar';

interface ArticleStudioViewProps {
  publishedArticles: CustomArticle[];
  drafts: CustomArticle[];
  initialEditArticle?: CustomArticle | null;
  initialGroupId?: string;
  initialSectionId?: string;
  onDraftsChange: (nextDrafts: CustomArticle[]) => void;
  onBack: () => void;
}

const CATEGORY_PRESETS = [
  'ทั่วไป',
  'ตัฟซีร',
  'วิชาฮะดีษ',
  'อะกีดะฮ์',
  'ฟิกฮ์',
  'ซีเราะฮ์',
  'มารยาทอิสลาม',
];

function createUniqueId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${Date.now()}-${rand}`;
}

function normalizeArticleForStudio(article: CustomArticle): CustomArticle {
  if (article.groups && article.groups.length > 0) {
    return {
      ...article,
      groups: article.groups.map((g) => ({
        ...g,
        sections: g.sections.map((s) => ({ ...s })),
      })),
    };
  }
  if (article.sections && article.sections.length > 0) {
    return {
      ...article,
      sections: undefined,
      groups: [
        {
          id: 'group-1',
          title: 'เนื้อหาหลัก',
          sections: article.sections.map((s) => ({ ...s })),
        },
      ],
    };
  }
  return { ...article };
}

function hasArticleBodyContent(article: CustomArticle): boolean {
  if (article.title.trim() || article.content.trim()) return true;
  if (article.groups && article.groups.length > 0) {
    return article.groups.some((g) =>
      g.sections.some((s) => s.title.trim().length > 0 || s.content.trim().length > 0)
    );
  }
  if (article.sections && article.sections.length > 0) {
    return article.sections.some(
      (s) => s.title.trim().length > 0 || s.content.trim().length > 0
    );
  }
  return false;
}

function resolveInitialSelection(
  article: CustomArticle,
  preferredGroupId?: string,
  preferredSectionId?: string
): { isSeries: boolean; groupId: string; sectionId: string } {
  const groups = article.groups ?? [];
  if (groups.length === 0) {
    return { isSeries: false, groupId: '', sectionId: '' };
  }
  let targetGroup = groups.find((g) => g.id === preferredGroupId);
  if (!targetGroup && preferredSectionId) {
    targetGroup = groups.find((g) => g.sections.some((s) => s.id === preferredSectionId));
  }
  if (!targetGroup) targetGroup = groups[0];
  const targetSection =
    targetGroup.sections.find((s) => s.id === preferredSectionId) ?? targetGroup.sections[0];
  return {
    isSeries: true,
    groupId: targetGroup.id,
    sectionId: targetSection?.id ?? '',
  };
}

export function ArticleStudioView({
  publishedArticles,
  drafts,
  initialEditArticle,
  initialGroupId,
  initialSectionId,
  onDraftsChange,
  onBack,
}: ArticleStudioViewProps) {
  const { settings } = useApp();

  const initialPrepared = useMemo(() => {
    const base = initialEditArticle
      ? (() => {
          const isPublished = publishedArticles.some((p) => p.id === initialEditArticle.id);
          return {
            ...initialEditArticle,
            originalContent:
              initialEditArticle.originalContent ??
              (isPublished && initialEditArticle.content ? initialEditArticle.content : undefined),
          };
        })()
      : drafts[0]
        ? { ...drafts[0] }
        : createNewDraftArticle();
    const normalized = normalizeArticleForStudio(base);
    const sel = resolveInitialSelection(normalized, initialGroupId, initialSectionId);
    return { normalized, sel };
  }, []);

  const [formArticle, setFormArticle] = useState<CustomArticle>(initialPrepared.normalized);
  const [isSeriesMode, setIsSeriesMode] = useState<boolean>(initialPrepared.sel.isSeries);
  const [activeGroupId, setActiveGroupId] = useState<string>(initialPrepared.sel.groupId);
  const [activeSectionId, setActiveSectionId] = useState<string>(
    initialPrepared.sel.sectionId
  );

  const [mobilePane, setMobilePane] = useState<'editor' | 'preview'>('editor');
  const [refModalOpen, setRefModalOpen] = useState(false);
  const [imagePanelOpen, setImagePanelOpen] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [symbolsPanelOpen, setSymbolsPanelOpen] = useState(false);
  const [inlineImgSrc, setInlineImgSrc] = useState('');
  const [inlineImgCaption, setInlineImgCaption] = useState('');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [exportTipOpen, setExportTipOpen] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [restoreNonce, setRestoreNonce] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const inlineImgFileRef = useRef<HTMLInputElement | null>(null);

  const lastSelectionRef = useRef<{
    start: number;
    end: number;
    scrollTop: number;
  } | null>(null);
  const pendingRestoreRef = useRef<{
    start: number;
    end: number;
    scrollTop: number;
    windowX: number;
    windowY: number;
  } | null>(null);

  const mergedArticles = useMemo(
    () => mergePublishedAndDraftArticles(publishedArticles, drafts),
    [publishedArticles, drafts]
  );

  const groups = formArticle.groups ?? [];
  const activeGroup: ArticleCategoryGroup | null = useMemo(() => {
    if (!isSeriesMode || groups.length === 0) return null;
    return groups.find((g) => g.id === activeGroupId) ?? groups[0];
  }, [isSeriesMode, groups, activeGroupId]);

  const activeSection: ArticleSection | null = useMemo(() => {
    if (!activeGroup) return null;
    return (
      activeGroup.sections.find((s) => s.id === activeSectionId) ??
      activeGroup.sections[0] ??
      null
    );
  }, [activeGroup, activeSectionId]);

  const activeContent = isSeriesMode
    ? activeSection?.content ?? ''
    : formArticle.content;

  const updateActiveContent = (nextText: string) => {
    if (!isSeriesMode || !activeGroup || !activeSection) {
      setFormArticle((prev) => ({ ...prev, content: nextText }));
      return;
    }
    const targetGroupId = activeGroup.id;
    const targetSectionId = activeSection.id;
    setFormArticle((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((g) =>
        g.id !== targetGroupId
          ? g
          : {
              ...g,
              sections: g.sections.map((s) =>
                s.id !== targetSectionId ? s : { ...s, content: nextText }
              ),
            }
      ),
    }));
  };

  const syncSelectionFromTextarea = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    lastSelectionRef.current = {
      start: ta.selectionStart ?? 0,
      end: ta.selectionEnd ?? 0,
      scrollTop: ta.scrollTop,
    };
  };

  useLayoutEffect(() => {
    const pending = pendingRestoreRef.current;
    const ta = textareaRef.current;
    if (!pending || !ta) return;
    pendingRestoreRef.current = null;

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
        if (textareaRef.current === ta) {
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
  }, [activeContent, restoreNonce]);

  const applyEditorTransform = (
    transform: (content: string, start: number, end: number) => EditorSelectionResult
  ) => {
    const ta = textareaRef.current;
    const isFocused = typeof document !== 'undefined' && document.activeElement === ta;
    const cached = lastSelectionRef.current;

    const rawStart =
      ta && isFocused
        ? ta.selectionStart ?? activeContent.length
        : cached?.start ?? ta?.selectionStart ?? activeContent.length;
    const rawEnd =
      ta && isFocused
        ? ta.selectionEnd ?? rawStart
        : cached?.end ?? ta?.selectionEnd ?? rawStart;

    const start = Math.max(0, Math.min(rawStart, activeContent.length));
    const end = Math.max(start, Math.min(rawEnd, activeContent.length));
    const scrollTop = ta ? ta.scrollTop : cached?.scrollTop ?? 0;

    const result = transform(activeContent, start, end);

    pendingRestoreRef.current = {
      start: result.selectionStart,
      end: result.selectionEnd,
      scrollTop,
      windowX: typeof window !== 'undefined' ? window.scrollX : 0,
      windowY: typeof window !== 'undefined' ? window.scrollY : 0,
    };
    lastSelectionRef.current = {
      start: result.selectionStart,
      end: result.selectionEnd,
      scrollTop,
    };

    updateActiveContent(result.content);
    setRestoreNonce((n) => n + 1);
  };

  const insertAtCursor = (snippet: string) => {
    applyEditorTransform((content, start, end) =>
      insertSnippetAtSelection(content, start, end, snippet)
    );
  };

  const loadArticleIntoStudio = (rawArticle: CustomArticle) => {
    const normalized = normalizeArticleForStudio(rawArticle);
    const sel = resolveInitialSelection(normalized);
    lastSelectionRef.current = null;
    pendingRestoreRef.current = null;
    setFormArticle(normalized);
    setIsSeriesMode(sel.isSeries);
    setActiveGroupId(sel.groupId);
    setActiveSectionId(sel.sectionId);
  };

  const handleSwitchFormatMode = (targetSeries: boolean) => {
    if (targetSeries === isSeriesMode) return;
    if (targetSeries) {
      const existingGroups = formArticle.groups ?? [];
      if (existingGroups.length > 0) {
        const sel = resolveInitialSelection(formArticle);
        setIsSeriesMode(true);
        setActiveGroupId(sel.groupId);
        setActiveSectionId(sel.sectionId);
        return;
      }
      const starterSection: ArticleSection = {
        id: createUniqueId('sec'),
        title: formArticle.title.trim() || 'ตอนที่ 1',
        content: formArticle.content,
      };
      const starterGroup: ArticleCategoryGroup = {
        id: createUniqueId('group'),
        title: 'บทนำ',
        sections: [starterSection],
      };
      lastSelectionRef.current = null;
      setFormArticle((prev) => ({
        ...prev,
        sections: undefined,
        groups: [starterGroup],
      }));
      setIsSeriesMode(true);
      setActiveGroupId(starterGroup.id);
      setActiveSectionId(starterSection.id);
      return;
    }

    const totalSections = countArticleSubArticles(formArticle);
    if (
      totalSections > 1 &&
      typeof window !== 'undefined' &&
      !window.confirm(
        `ต้องการรวมบทความย่อยทั้ง ${totalSections} ตอนกลับเป็นบทความเดี่ยวใช่หรือไม่?`
      )
    ) {
      return;
    }

    const allSections = (formArticle.groups ?? []).flatMap((g) => g.sections);
    const combinedContent =
      allSections.length <= 1
        ? allSections[0]?.content ?? formArticle.content
        : allSections
            .map((s) => `## ${s.title}\n\n${s.content.trim()}`)
            .filter(Boolean)
            .join('\n\n');

    lastSelectionRef.current = null;
    setFormArticle((prev) => ({
      ...prev,
      content: combinedContent,
      groups: undefined,
      sections: undefined,
    }));
    setIsSeriesMode(false);
    setActiveGroupId('');
    setActiveSectionId('');
  };

  const handleAddGroup = () => {
    const newSec: ArticleSection = {
      id: createUniqueId('sec'),
      title: 'ตอนที่ 1',
      content: '',
    };
    const newGroup: ArticleCategoryGroup = {
      id: createUniqueId('group'),
      title: `หมวดย่อยที่ ${groups.length + 1}`,
      sections: [newSec],
    };
    lastSelectionRef.current = null;
    setFormArticle((prev) => ({
      ...prev,
      groups: [...(prev.groups ?? []), newGroup],
    }));
    setActiveGroupId(newGroup.id);
    setActiveSectionId(newSec.id);
  };

  const handleMoveGroup = (groupId: string, delta: -1 | 1) => {
    const list = [...groups];
    const idx = list.findIndex((g) => g.id === groupId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
    [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
    setFormArticle((prev) => ({ ...prev, groups: list }));
  };

  const handleDeleteGroup = (groupId: string) => {
    if (groups.length <= 1) return;
    const target = groups.find((g) => g.id === groupId);
    const hasText = target?.sections.some((s) => s.content.trim().length > 0);
    if (
      hasText &&
      typeof window !== 'undefined' &&
      !window.confirm(`ต้องการลบหมวดย่อย “${target?.title}” ใช่หรือไม่?`)
    ) {
      return;
    }
    const nextGroups = groups.filter((g) => g.id !== groupId);
    lastSelectionRef.current = null;
    setFormArticle((prev) => ({ ...prev, groups: nextGroups }));
    if (activeGroup?.id === groupId) {
      const fallback = nextGroups[0];
      setActiveGroupId(fallback?.id ?? '');
      setActiveSectionId(fallback?.sections[0]?.id ?? '');
    }
  };

  const updateActiveGroupField = (
    patch: Partial<Pick<ArticleCategoryGroup, 'title' | 'description' | 'sourceName' | 'sourceUrl'>>
  ) => {
    if (!activeGroup) return;
    const targetId = activeGroup.id;
    setFormArticle((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((g) => (g.id !== targetId ? g : { ...g, ...patch })),
    }));
  };

  const handleAddSection = () => {
    if (!activeGroup) return;
    const newSec: ArticleSection = {
      id: createUniqueId('sec'),
      title: `ตอนที่ ${activeGroup.sections.length + 1}`,
      content: '',
    };
    const targetGroupId = activeGroup.id;
    lastSelectionRef.current = null;
    setFormArticle((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((g) =>
        g.id !== targetGroupId ? g : { ...g, sections: [...g.sections, newSec] }
      ),
    }));
    setActiveSectionId(newSec.id);
  };

  const handleMoveSection = (sectionId: string, delta: -1 | 1) => {
    if (!activeGroup) return;
    const list = [...activeGroup.sections];
    const idx = list.findIndex((s) => s.id === sectionId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
    [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
    const targetGroupId = activeGroup.id;
    setFormArticle((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((g) =>
        g.id !== targetGroupId ? g : { ...g, sections: list }
      ),
    }));
  };

  const handleDeleteSection = (sectionId: string) => {
    if (!activeGroup || activeGroup.sections.length <= 1) return;
    const target = activeGroup.sections.find((s) => s.id === sectionId);
    if (
      target?.content.trim() &&
      typeof window !== 'undefined' &&
      !window.confirm(`ต้องการลบบทความย่อย “${target.title}” ใช่หรือไม่?`)
    ) {
      return;
    }
    const nextSections = activeGroup.sections.filter((s) => s.id !== sectionId);
    const targetGroupId = activeGroup.id;
    lastSelectionRef.current = null;
    setFormArticle((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((g) =>
        g.id !== targetGroupId ? g : { ...g, sections: nextSections }
      ),
    }));
    if (activeSection?.id === sectionId) {
      setActiveSectionId(nextSections[0]?.id ?? '');
    }
  };

  const updateActiveSectionField = (
    patch: Partial<Pick<ArticleSection, 'title' | 'subtitle'>>
  ) => {
    if (!activeGroup || !activeSection) return;
    const targetGroupId = activeGroup.id;
    const targetSectionId = activeSection.id;
    setFormArticle((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((g) =>
        g.id !== targetGroupId
          ? g
          : {
              ...g,
              sections: g.sections.map((s) =>
                s.id !== targetSectionId ? s : { ...s, ...patch }
              ),
            }
      ),
    }));
  };

  const handleSaveDraft = () => {
    setStatusError(null);
    if (!hasArticleBodyContent(formArticle)) {
      setStatusError('กรุณาใส่ชื่อบทความหรือเนื้อหาก่อนบันทึก');
      return;
    }
    const nextDrafts = upsertDraftArticle(formArticle);
    const saved = nextDrafts.find((d) => d.id === formArticle.id);
    if (saved) {
      const normalized = normalizeArticleForStudio(saved);
      setFormArticle(normalized);
    }
    onDraftsChange(nextDrafts);
    setSaveFeedback(`บันทึกในเครื่องแล้ว (${DRAFT_ARTICLES_STORAGE_KEY})`);
    window.setTimeout(() => setSaveFeedback(null), 3500);
  };

  const handleNewDraft = () => {
    setStatusError(null);
    setSaveFeedback(null);
    loadArticleIntoStudio(createNewDraftArticle());
  };

  const handleSelectArticle = (item: MergedArticleItem) => {
    setStatusError(null);
    setSaveFeedback(null);
    const { source, ...rest } = item;
    loadArticleIntoStudio({
      ...rest,
      originalContent:
        rest.originalContent ?? (source === 'published' && rest.content ? rest.content : undefined),
    });
  };

  const handleDeleteDraft = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && !window.confirm('ต้องการลบฉบับร่างนี้ใช่หรือไม่?')) {
      return;
    }
    const nextDrafts = deleteDraftArticle(id);
    onDraftsChange(nextDrafts);
    if (formArticle.id === id) {
      loadArticleIntoStudio(nextDrafts[0] ? { ...nextDrafts[0] } : createNewDraftArticle());
    }
  };

  const handleExportJson = () => {
    setStatusError(null);
    let workingDrafts = drafts;
    if (hasArticleBodyContent(formArticle)) {
      workingDrafts = upsertDraftArticle(formArticle);
      onDraftsChange(workingDrafts);
    }

    const payload = buildArticlesExportPayload(publishedArticles, workingDrafts);
    const jsonStr = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'articles.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setExportTipOpen(true);
    setSaveFeedback('ส่งออก articles.json เรียบร้อยแล้ว');
    window.setTimeout(() => setSaveFeedback(null), 4000);
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusError(null);
    try {
      const raw = await file.text();
      const imported = parseImportedArticlesJson(raw);
      if (imported.length === 0) {
        setStatusError('ไม่พบรายการบทความที่ถูกต้องในไฟล์ JSON');
        return;
      }
      let nextDrafts = drafts;
      for (const art of imported) {
        nextDrafts = upsertDraftArticle(art);
      }
      onDraftsChange(nextDrafts);
      loadArticleIntoStudio({ ...imported[0] });
      setSaveFeedback(`นำเข้า ${imported.length} บทความลงฉบับร่างเรียบร้อย`);
      window.setTimeout(() => setSaveFeedback(null), 4000);
    } catch {
      setStatusError('ไฟล์ JSON ไม่ถูกต้อง ไม่สามารถนำเข้าได้');
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setFormArticle((prev) => ({ ...prev, coverImage: dataUrl }));
    } catch {
      setStatusError('อัปโหลดรูปภาพปกไม่สำเร็จ');
    }
  };

  const handleInlineImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setInlineImgSrc(dataUrl);
    } catch {
      setStatusError('อัปโหลดรูปภาพประกอบไม่สำเร็จ');
    }
  };

  const handleInsertImageBlock = () => {
    const src = inlineImgSrc.trim();
    if (!src) {
      setStatusError('กรุณาเลือกรูปภาพหรือใส่ลิงก์รูปภาพก่อนแทรก');
      return;
    }
    const caption = inlineImgCaption.trim();
    const md = `\n![${caption}](${src})\n`;
    insertAtCursor(md);
    setInlineImgSrc('');
    setInlineImgCaption('');
    setImagePanelOpen(false);
  };

  const preventToolbarBlur = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const activeGroupIdx = activeGroup
    ? groups.findIndex((g) => g.id === activeGroup.id)
    : -1;
  const activeSectionIdx =
    activeGroup && activeSection
      ? activeGroup.sections.findIndex((s) => s.id === activeSection.id)
      : -1;

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 sm:px-6 py-4 sm:py-6">
      {/* Top Action Bar */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>กลับหน้ารวมบทความ</span>
            </button>
            <h2 className="m-0 text-base sm:text-lg font-bold text-[var(--text-primary)]">
              Studio จัดการบทความ (Editor &amp; Live Preview)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNewDraft}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>+ บทความใหม่</span>
            </button>

            <button
              type="button"
              onClick={handleSaveDraft}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 text-xs font-bold text-[var(--accent-text)] hover:opacity-90"
            >
              <Save className="h-4 w-4" />
              <span>บันทึกฉบับร่าง</span>
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
            >
              <Upload className="h-4 w-4" />
              <span>Import JSON</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-4 w-4" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>

        {/* Feedback / Error / Export Deployment Guide */}
        {saveFeedback && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/70 px-3 py-2 text-xs font-semibold text-[var(--accent-text)]">
            <Check className="h-4 w-4 shrink-0" />
            <span>{saveFeedback}</span>
          </div>
        )}

        {statusError && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
            <span>{statusError}</span>
            <button type="button" onClick={() => setStatusError(null)} aria-label="ปิดแจ้งเตือน">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {exportTipOpen && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/45 p-3 text-xs leading-relaxed text-[var(--text-primary)]">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gold)]" />
              <div>
                <div className="font-bold">ขั้นตอนการบันทึกถาวรขึ้นระบบ (GitHub Pages):</div>
                <ol className="my-1 list-decimal pl-4 space-y-0.5 text-[var(--text-secondary)]">
                  <li>
                    นำไฟล์ <code>articles.json</code> ที่ดาวน์โหลดไปวางทับใน{' '}
                    <code>public/data/articles.json</code> ของโปรเจกต์ใน VS Code
                  </li>
                  <li>
                    อัปเดตค่า <code>SW_CACHE_VERSION</code> ใน <code>vite.config.ts</code> (สำหรับ Service Worker)
                  </li>
                  <li>
                    รัน <code>git add .</code>, <code>git commit</code> และ <code>git push</code> ขึ้น GitHub
                  </li>
                </ol>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExportTipOpen(false)}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              aria-label="ปิดคำแนะนำ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Existing Articles / Drafts Switcher */}
        {mergedArticles.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-color)] pt-2.5">
            <span className="mr-1 text-[11px] font-semibold text-[var(--text-muted)]">
              บทความทั้งหมด ({mergedArticles.length}):
            </span>
            {mergedArticles.map((art) => {
              const active = art.id === formArticle.id;
              const isDraft = art.source === 'draft' || art.source === 'edited-draft';
              return (
                <div
                  key={art.id}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectArticle(art)}
                    className="flex items-center gap-1.5 text-left"
                  >
                    <span className="max-w-[180px] truncate">{art.title || 'ไม่มีชื่อ'}</span>
                    <span
                      className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                        isDraft
                          ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      {art.source === 'draft'
                        ? 'ฉบับร่าง'
                        : art.source === 'edited-draft'
                          ? 'แก้ไขร่าง'
                          : 'เผยแพร่'}
                    </span>
                  </button>
                  {isDraft && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteDraft(art.id, e)}
                      title="ลบฉบับร่าง"
                      aria-label={`ลบฉบับร่าง ${art.title}`}
                      className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Mobile/Tablet View Mode Switch */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('editor')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold ${
            mobilePane === 'editor'
              ? 'bg-[var(--accent)] text-white'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <PenLine className="h-4 w-4" />
          <span>แก้ไข (Editor)</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold ${
            mobilePane === 'preview'
              ? 'bg-[var(--accent)] text-white'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <Eye className="h-4 w-4" />
          <span>ตัวอย่างจริง (Live Preview)</span>
        </button>
      </div>

      {/* Split-Screen Editor + Live Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        {/* Left: Editor */}
        <section
          className={`rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-4 ${
            mobilePane === 'preview' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2.5">
            <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <PenLine className="h-4 w-4 text-[var(--accent)]" />
              เขียนและจัดวางบทความ
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">ID: {formArticle.id}</span>
          </div>

          {/* Metadata Fields */}
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                ชื่อบทความ
              </label>
              <input
                type="text"
                value={formArticle.title}
                onChange={(e) =>
                  setFormArticle((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="เช่น ความสำคัญของการตั้งเจตนาและบทเรียนจากซูเราะฮ์ยูซุฟ"
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                คำอธิบายย่อ (Subtitle)
              </label>
              <input
                type="text"
                value={formArticle.subtitle ?? ''}
                onChange={(e) =>
                  setFormArticle((prev) => ({ ...prev, subtitle: e.target.value }))
                }
                placeholder="สรุปสั้นๆ สำหรับแสดงในการ์ดหน้ารวมบทความ..."
                className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  หมวดหมู่
                </label>
                <input
                  type="text"
                  list="article-category-presets"
                  value={formArticle.category ?? ''}
                  onChange={(e) =>
                    setFormArticle((prev) => ({ ...prev, category: e.target.value }))
                  }
                  placeholder="ทั่วไป"
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <datalist id="article-category-presets">
                  {CATEGORY_PRESETS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  ผู้เขียน / แหล่งอ้างอิง
                </label>
                <input
                  type="text"
                  value={formArticle.author ?? ''}
                  onChange={(e) =>
                    setFormArticle((prev) => ({ ...prev, author: e.target.value }))
                  }
                  placeholder="ชื่อผู้เรียบเรียงหรือที่มา..."
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {/* Cover Image */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                รูปภาพปกบทความ (URL, Path หรืออัปโหลดไฟล์)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={formArticle.coverImage ?? ''}
                  onChange={(e) =>
                    setFormArticle((prev) => ({ ...prev, coverImage: e.target.value }))
                  }
                  placeholder="./images/cover.jpg หรือ https://..."
                  className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => coverFileRef.current?.click()}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>เลือกรูปปก</span>
                </button>
                {formArticle.coverImage && (
                  <button
                    type="button"
                    onClick={() => setFormArticle((prev) => ({ ...prev, coverImage: '' }))}
                    className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--border-color)] px-2.5 text-xs text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    ลบรูปปก
                  </button>
                )}
                <input
                  ref={coverFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverUpload}
                  className="hidden"
                />
              </div>
              {formArticle.coverImage && (
                <img
                  src={formArticle.coverImage}
                  alt="ตัวอย่างรูปปก"
                  className="mt-1.5 max-h-32 rounded-xl border border-[var(--border-color)] object-cover"
                />
              )}
            </div>

            {/* Original Source Attribution & Revision Note */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/75 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  แหล่งที่มาต้นฉบับ &amp; หมายเหตุการแก้ไข (ถ้ามีหลายแหล่ง)
                </span>
                {!isSeriesMode && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!formArticle.content.trim()) return;
                      setFormArticle((prev) => ({
                        ...prev,
                        originalContent: prev.content,
                      }));
                      setSaveFeedback('บันทึกเนื้อหาปัจจุบันเป็นต้นฉบับอ้างอิงแล้ว');
                      window.setTimeout(() => setSaveFeedback(null), 2500);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                  >
                    <History className="h-3 w-3" />
                    <span>เก็บเนื้อหาปัจจุบันเป็นต้นฉบับอ้างอิง</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={formArticle.sourceName ?? ''}
                  onChange={(e) =>
                    setFormArticle((prev) => ({ ...prev, sourceName: e.target.value }))
                  }
                  placeholder="ชื่อแหล่งที่มาต้นฉบับ (เช่น เว็บไซต์/หนังสือ)..."
                  className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="url"
                  value={formArticle.sourceUrl ?? ''}
                  onChange={(e) =>
                    setFormArticle((prev) => ({ ...prev, sourceUrl: e.target.value }))
                  }
                  placeholder="ลิงก์ต้นฉบับ (https://...)"
                  className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <input
                type="text"
                value={formArticle.editedNote ?? ''}
                onChange={(e) =>
                  setFormArticle((prev) => ({ ...prev, editedNote: e.target.value }))
                }
                placeholder="หมายเหตุการแก้ไขคำผิด / ปรับคำสะกด / แทรกอายะฮ์เพิ่มเติม..."
                className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />

              {formArticle.originalContent && (
                <div className="flex items-center justify-between text-[11px] text-[var(--accent-text)]">
                  <span>✓ เก็บต้นฉบับเดิมไว้เปรียบเทียบในหน้าอ่านแล้ว</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormArticle((prev) => ({ ...prev, originalContent: undefined }))
                    }
                    className="text-[var(--text-muted)] hover:text-[var(--danger)] hover:underline"
                  >
                    ล้างต้นฉบับอ้างอิง
                  </button>
                </div>
              )}
            </div>

            {/* Article Format Selector (Single vs Series) */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/75 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>รูปแบบบทความ</span>
                </span>
                <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSwitchFormatMode(false)}
                    className={`rounded-lg px-3 py-1 transition-colors ${
                      !isSeriesMode
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    บทความเดี่ยว
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchFormatMode(true)}
                    className={`rounded-lg px-3 py-1 transition-colors ${
                      isSeriesMode
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    บทความซีรีย์ (หมวดย่อย + บทความย่อย)
                  </button>
                </div>
              </div>
              <p className="font-thai m-0 text-[11px] leading-relaxed text-[var(--text-muted)]">
                แบ่งเป็นหมวดย่อย เช่น บทนำ, ซูเราะฮ์... และแต่ละหมวดมีบทความย่อยได้หลายตอน เหมือนตัฟซีรอิบนุกะษีร
              </p>
            </div>

            {/* Series Structure Panel (Groups & Sub-articles) */}
            {isSeriesMode && activeGroup && (
              <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/25 p-3 space-y-3">
                {/* Groups Header & Tabs */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                      <FolderOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>หมวดย่อย ({groups.length})</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleAddGroup}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>เพิ่มหมวดย่อย</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {groups.map((grp) => {
                      const active = grp.id === activeGroup.id;
                      return (
                        <button
                          key={grp.id}
                          type="button"
                          onClick={() => {
                            lastSelectionRef.current = null;
                            setActiveGroupId(grp.id);
                            setActiveSectionId(grp.sections[0]?.id ?? '');
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                          }`}
                        >
                          <span className="max-w-[180px] truncate">{grp.title}</span>
                          <span
                            className={`rounded px-1 text-[10px] tabular-nums ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                            }`}
                          >
                            {grp.sections.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Group Details */}
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={activeGroup.title}
                        onChange={(e) => updateActiveGroupField({ title: e.target.value })}
                        placeholder="ชื่อหมวดย่อย (เช่น บทนำ, ซูเราะฮ์...)"
                        aria-label="ชื่อหมวดย่อย"
                        className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={activeGroupIdx <= 0}
                        onClick={() => handleMoveGroup(activeGroup.id, -1)}
                        title="ย้ายหมวดไปทางซ้าย"
                        aria-label="ย้ายหมวดไปทางซ้าย"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={activeGroupIdx < 0 || activeGroupIdx >= groups.length - 1}
                        onClick={() => handleMoveGroup(activeGroup.id, 1)}
                        title="ย้ายหมวดไปทางขวา"
                        aria-label="ย้ายหมวดไปทางขวา"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:opacity-35"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={groups.length <= 1}
                        onClick={() => handleDeleteGroup(activeGroup.id)}
                        title="ลบหมวดย่อย"
                        aria-label="ลบหมวดย่อย"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-35"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <input
                      type="text"
                      value={activeGroup.description ?? ''}
                      onChange={(e) =>
                        updateActiveGroupField({ description: e.target.value })
                      }
                      placeholder="คำอธิบายหมวดย่อย (ไม่บังคับ)..."
                      aria-label="คำอธิบายหมวดย่อย"
                      className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={activeGroup.sourceName ?? ''}
                        onChange={(e) =>
                          updateActiveGroupField({ sourceName: e.target.value })
                        }
                        placeholder="แหล่งที่มาของหมวดนี้ (ไม่บังคับ)..."
                        className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <input
                        type="url"
                        value={activeGroup.sourceUrl ?? ''}
                        onChange={(e) =>
                          updateActiveGroupField({ sourceUrl: e.target.value })
                        }
                        placeholder="ลิงก์ต้นฉบับของหมวดนี้ (https://...)"
                        className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Sub-articles inside Active Group */}
                <div className="space-y-2 border-t border-[var(--border-color)] pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      บทความย่อยใน “{activeGroup.title}” ({activeGroup.sections.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddSection}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>เพิ่มบทความย่อย</span>
                    </button>
                  </div>

                  <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                    {activeGroup.sections.map((sec, sIdx) => {
                      const isSel = sec.id === activeSection?.id;
                      return (
                        <div
                          key={sec.id}
                          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                            isSel
                              ? 'border-[var(--accent)] bg-[var(--bg-surface)] font-bold text-[var(--accent-text)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)]/75 text-[var(--text-secondary)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              lastSelectionRef.current = null;
                              setActiveSectionId(sec.id);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <span className="shrink-0 tabular-nums text-[11px] opacity-75">
                              {sIdx + 1}.
                            </span>
                            <span className="truncate">{sec.title || 'ตอนย่อย'}</span>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              disabled={sIdx <= 0}
                              onClick={() => handleMoveSection(sec.id, -1)}
                              aria-label="เลื่อนขึ้น"
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={sIdx >= activeGroup.sections.length - 1}
                              onClick={() => handleMoveSection(sec.id, 1)}
                              aria-label="เลื่อนลง"
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={activeGroup.sections.length <= 1}
                              onClick={() => handleDeleteSection(sec.id)}
                              aria-label="ลบบทความย่อย"
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {activeSection && (
                    <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5 space-y-1.5">
                      <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                        กำลังแก้ไขตอนที่ {activeSectionIdx + 1}/{activeGroup.sections.length}
                      </div>
                      <input
                        type="text"
                        value={activeSection.title}
                        onChange={(e) =>
                          updateActiveSectionField({ title: e.target.value })
                        }
                        placeholder="ชื่อบทความย่อย..."
                        aria-label="ชื่อบทความย่อย"
                        className="min-h-[34px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={activeSection.subtitle ?? ''}
                        onChange={(e) =>
                          updateActiveSectionField({ subtitle: e.target.value })
                        }
                        placeholder="คำอธิบายย่อของบทความย่อย (ไม่บังคับ)..."
                        aria-label="คำอธิบายย่อของบทความย่อย"
                        className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Editor Toolbar */}
          <div className="space-y-2 border-t border-[var(--border-color)] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() => {
                  syncSelectionFromTextarea();
                  setRefModalOpen(true);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-bold text-white shadow-xs hover:bg-[var(--accent-hover)]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>แทรกอายะฮ์ / ฮะดีษ</span>
              </button>

              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() => {
                  syncSelectionFromTextarea();
                  setImagePanelOpen((v) => !v);
                }}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  imagePanelOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                }`}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>แทรกรูปภาพ</span>
              </button>

              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() => setFindReplaceOpen((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  findReplaceOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                }`}
              >
                <Replace className="h-3.5 w-3.5" />
                <span>ค้นหาและแทนที่</span>
              </button>

              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() => setSymbolsPanelOpen((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  symbolsPanelOpen
                    ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--gold)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
                <span>อักขระพิเศษ ﷺ</span>
              </button>

              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() =>
                  applyEditorTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '## '))
                }
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                H2
              </button>
              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() =>
                  applyEditorTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '### '))
                }
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                H3
              </button>
              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() =>
                  applyEditorTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '- '))
                }
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                • รายการ
              </button>
              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() =>
                  applyEditorTransform((c, s, e) => applyLinePrefixFormat(c, s, e, '> '))
                }
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                &gt; อ้างอิง
              </button>
              <button
                type="button"
                onMouseDown={preventToolbarBlur}
                onClick={() =>
                  applyEditorTransform((c, s, e) =>
                    applyBlockWrapFormat(c, s, e, '[[ar]]', '[[/ar]]')
                  )
                }
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                [[ar]] อาหรับ
              </button>

              <div
                className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5"
                role="group"
                aria-label="จัดตำแหน่งข้อความ"
              >
                <button
                  type="button"
                  onMouseDown={preventToolbarBlur}
                  onClick={() =>
                    applyEditorTransform((c, s, e) =>
                      applyBlockWrapFormat(c, s, e, '[[align:left]]', '[[/align]]')
                    )
                  }
                  title="จัดชิดซ้าย"
                  aria-label="จัดชิดซ้าย"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={preventToolbarBlur}
                  onClick={() =>
                    applyEditorTransform((c, s, e) =>
                      applyBlockWrapFormat(c, s, e, '[[align:center]]', '[[/align]]')
                    )
                  }
                  title="จัดกึ่งกลาง"
                  aria-label="จัดกึ่งกลาง"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={preventToolbarBlur}
                  onClick={() =>
                    applyEditorTransform((c, s, e) =>
                      applyBlockWrapFormat(c, s, e, '[[align:right]]', '[[/align]]')
                    )
                  }
                  title="จัดชิดขวา"
                  aria-label="จัดชิดขวา"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <AlignRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Inline Image Insert Panel */}
            {imagePanelOpen && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    แทรกรูปภาพในเนื้อหา
                  </span>
                  <button
                    type="button"
                    onClick={() => setImagePanelOpen(false)}
                    className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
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
                    className="min-h-[36px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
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
                    className="min-h-[36px] rounded-lg bg-[var(--accent)] px-3 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
                  >
                    แทรกในบทความ
                  </button>
                </div>
              </div>
            )}

            {findReplaceOpen && (
              <FindReplaceBar
                text={activeContent}
                onChangeText={(next) => updateActiveContent(next)}
                onClose={() => setFindReplaceOpen(false)}
                onReplaced={(summary) => {
                  setSaveFeedback(summary);
                  window.setTimeout(() => setSaveFeedback(null), 3500);
                }}
              />
            )}

            {symbolsPanelOpen && (
              <SpecialSymbolsBar
                onInsert={(snippet) => insertAtCursor(snippet)}
                onClose={() => setSymbolsPanelOpen(false)}
              />
            )}

            <textarea
              ref={textareaRef}
              value={activeContent}
              onChange={(e) => {
                lastSelectionRef.current = {
                  start: e.target.selectionStart ?? 0,
                  end: e.target.selectionEnd ?? 0,
                  scrollTop: e.target.scrollTop,
                };
                updateActiveContent(e.target.value);
              }}
              onSelect={syncSelectionFromTextarea}
              onKeyUp={syncSelectionFromTextarea}
              onMouseUp={syncSelectionFromTextarea}
              onClick={syncSelectionFromTextarea}
              onBlur={syncSelectionFromTextarea}
              onScroll={syncSelectionFromTextarea}
              rows={15}
              placeholder="วางหรือพิมพ์เนื้อหาบทความที่นี่... ใช้ปุ่ม “แทรกอายะฮ์ / ฮะดีษ” ด้านบน หรือพิมพ์แท็ก เช่น [[q:12:1]], [[q:12:1-5]], [[h:nawawi40:1]], [[h:hadeethenc:66304]]"
              className="font-thai min-h-[360px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />

            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-2.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
              <strong className="text-[var(--text-secondary)]">รูปแบบแท็กที่รองรับ:</strong>{' '}
              <code>[[q:12:1]]</code> (อายะฮ์เดียว), <code>[[q:12:1-5]]</code> (ช่วงอายะฮ์),{' '}
              <code>[[h:nawawi40:1]]</code> (นะวะวีย์), <code>[[h:hadeethenc:66304]]</code> (HadeethEnc),{' '}
              <code>[[ar]]...[[/ar]]</code> (ข้อความอาหรับ),{' '}
              <code>[[mushaf]]...[[/mushaf]]</code> (อุษมานี/มุศฮัฟ),{' '}
              <code>| หัวตาราง | ข้อมูล |</code> (ตาราง),{' '}
              <code>`สัญลักษณ์`</code>,{' '}
              <code>![คำอธิบาย](ลิงก์รูป)</code>, <code>## หัวข้อ</code>, <code>**ตัวหนา**</code>, <code>*ตัวเอียง*</code>, <code>---</code>
            </div>
          </div>
        </section>

        {/* Right: Live Preview */}
        <section
          className={`rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-5 ${
            mobilePane === 'editor' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2.5">
            <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--accent-text)]">
              <Eye className="h-4 w-4" />
              Live Preview (แสดงผลเหมือนหน้าอ่านจริง)
            </span>
            <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
              อาหรับ {settings.arabicFontSize}px • ไทย {settings.thaiFontSize}px
            </span>
          </div>

          <article className="space-y-4">
            {formArticle.coverImage && (
              <img
                src={formArticle.coverImage}
                alt={formArticle.title || 'ภาพปกบทความ'}
                className="max-h-72 w-full rounded-2xl border border-[var(--border-color)] object-cover"
              />
            )}

            <div className="space-y-2 border-b border-[var(--border-color)] pb-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {formArticle.category && (
                  <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-bold text-[var(--accent-text)]">
                    {formArticle.category}
                  </span>
                )}
                {isSeriesMode && (
                  <>
                    <span className="rounded-lg bg-[var(--accent-soft)]/70 px-2.5 py-0.5 font-bold text-[var(--accent-text)] tabular-nums">
                      {groups.length} หมวดย่อย
                    </span>
                    <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 font-bold text-[var(--text-primary)] tabular-nums">
                      {countArticleSubArticles(formArticle)} บทความย่อย
                    </span>
                  </>
                )}
                {formArticle.author && (
                  <span className="text-[var(--text-muted)]">โดย {formArticle.author}</span>
                )}
              </div>

              <h3 className="m-0 text-xl sm:text-2xl font-bold leading-snug text-[var(--text-primary)]">
                {formArticle.title.trim() || 'ชื่อบทความ (ตัวอย่าง)'}
              </h3>

              {formArticle.subtitle?.trim() && (
                <p className="font-thai m-0 text-sm text-[var(--text-secondary)]">
                  {formArticle.subtitle}
                </p>
              )}

              {(formArticle.sourceName?.trim() ||
                formArticle.sourceUrl?.trim() ||
                formArticle.editedNote?.trim()) && (
                <div className="mt-2 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)]/35 px-3 py-2 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      แหล่งที่มาต้นฉบับ: {formArticle.sourceName?.trim() || 'ระบุไว้ในลิงก์'}
                    </span>
                    {formArticle.sourceUrl?.trim() && (
                      <a
                        href={formArticle.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>เปิดต้นฉบับ</span>
                      </a>
                    )}
                  </div>
                  {formArticle.editedNote?.trim() && (
                    <div className="text-[var(--text-secondary)]">
                      หมายเหตุการแก้ไข: {formArticle.editedNote}
                    </div>
                  )}
                </div>
              )}

              {isSeriesMode && groups.length > 0 && (
                <div className="pt-2 flex flex-wrap gap-1.5">
                  {groups.map((grp) => {
                    const active = grp.id === activeGroup?.id;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => {
                          lastSelectionRef.current = null;
                          setActiveGroupId(grp.id);
                          setActiveSectionId(grp.sections[0]?.id ?? '');
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                            : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                        }`}
                      >
                        <span>{grp.title}</span>
                        <span className="text-[10px] opacity-80 tabular-nums">
                          ({grp.sections.length})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {isSeriesMode && activeGroup && (
              <div className="space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--accent-text)]">
                    {activeGroup.title}
                  </span>
                  {activeSection && (
                    <span className="rounded bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
                      ตอนที่ {activeSectionIdx + 1}/{activeGroup.sections.length}
                    </span>
                  )}
                </div>
                {activeGroup.description && (
                  <p className="font-thai m-0 text-xs text-[var(--text-secondary)]">
                    {activeGroup.description}
                  </p>
                )}
                {(activeGroup.sourceName || activeGroup.sourceUrl) && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    {activeGroup.sourceName && <span>แหล่งที่มา: {activeGroup.sourceName}</span>}
                    {activeGroup.sourceUrl && (
                      <a
                        href={activeGroup.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>เปิดต้นฉบับ</span>
                      </a>
                    )}
                  </div>
                )}
                {activeSection && (
                  <div className="border-t border-[var(--border-color)] pt-2.5 space-y-1">
                    <h4 className="m-0 text-base sm:text-lg font-bold text-[var(--text-primary)]">
                      {activeSection.title || 'ชื่อบทความย่อย'}
                    </h4>
                    {activeSection.subtitle && (
                      <p className="font-thai m-0 text-xs text-[var(--text-secondary)]">
                        {activeSection.subtitle}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <ArticleContentRenderer
              content={activeContent}
              thaiFontSize={settings.thaiFontSize}
              arabicFontSize={settings.arabicFontSize}
              interactive={false}
            />
          </article>
        </section>
      </div>

      <InsertReferenceModal
        open={refModalOpen}
        onClose={() => setRefModalOpen(false)}
        onInsert={(code) => insertAtCursor(code)}
      />
    </div>
  );
}
