import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  History,
  ImagePlus,
  Info,
  PenLine,
  Replace,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  DRAFT_ARTICLES_STORAGE_KEY,
  buildArticlesExportPayload,
  createNewDraftArticle,
  deleteDraftArticle,
  mergePublishedAndDraftArticles,
  parseImportedArticlesJson,
  upsertDraftArticle,
  type MergedArticleItem,
} from '../../lib/articles';
import { compressImageFileToDataUrl } from '../../lib/imageUtils';
import type { CustomArticle } from '../../types/models';
import { ArticleContentRenderer } from './ArticleContentRenderer';
import { FindReplaceBar } from './FindReplaceBar';
import { InsertReferenceModal } from './InsertReferenceModal';
import { SpecialSymbolsBar } from './SpecialSymbolsBar';

interface ArticleStudioViewProps {
  publishedArticles: CustomArticle[];
  drafts: CustomArticle[];
  initialEditArticle?: CustomArticle | null;
  onDraftsChange: (nextDrafts: CustomArticle[]) => void;
  onBack: () => void;
}

const CATEGORY_PRESETS = [
  'ทั่วไป',
  'ตัฟซีร',
  'อะกีดะฮ์',
  'ฟิกฮ์',
  'ซีเราะฮ์',
  'มารยาทอิสลาม',
];

export function ArticleStudioView({
  publishedArticles,
  drafts,
  initialEditArticle,
  onDraftsChange,
  onBack,
}: ArticleStudioViewProps) {
  const { settings } = useApp();

  const [formArticle, setFormArticle] = useState<CustomArticle>(() => {
    if (initialEditArticle) {
      const isPublished = publishedArticles.some((p) => p.id === initialEditArticle.id);
      return {
        ...initialEditArticle,
        originalContent:
          initialEditArticle.originalContent ??
          (isPublished ? initialEditArticle.content : undefined),
      };
    }
    return drafts[0] ? { ...drafts[0] } : createNewDraftArticle();
  });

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

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const inlineImgFileRef = useRef<HTMLInputElement | null>(null);

  const mergedArticles = useMemo(
    () => mergePublishedAndDraftArticles(publishedArticles, drafts),
    [publishedArticles, drafts]
  );

  const insertAtCursor = (snippet: string) => {
    const ta = textareaRef.current;
    if (!ta) {
      setFormArticle((prev) => ({
        ...prev,
        content: prev.content ? `${prev.content}\n${snippet}` : snippet,
      }));
      return;
    }

    const start = ta.selectionStart ?? formArticle.content.length;
    const end = ta.selectionEnd ?? formArticle.content.length;
    const before = formArticle.content.slice(0, start);
    const after = formArticle.content.slice(end);
    const nextContent = `${before}${snippet}${after}`;
    const nextCursor = start + snippet.length;

    setFormArticle((prev) => ({ ...prev, content: nextContent }));
    window.requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const wrapSelectionWithAlign = (align: 'left' | 'center' | 'right') => {
    const ta = textareaRef.current;
    const openTag = `\n[[align:${align}]]\n`;
    const closeTag = `\n[[/align]]\n`;
    if (!ta) {
      insertAtCursor(`${openTag}ข้อความ${closeTag}`);
      return;
    }
    const start = ta.selectionStart ?? formArticle.content.length;
    const end = ta.selectionEnd ?? formArticle.content.length;
    const selected = formArticle.content.slice(start, end);
    const body = selected || 'ข้อความ';
    const snippet = `${openTag}${body}${closeTag}`;
    const nextContent =
      formArticle.content.slice(0, start) + snippet + formArticle.content.slice(end);
    setFormArticle((prev) => ({ ...prev, content: nextContent }));
    const cursorStart = start + openTag.length;
    const cursorEnd = cursorStart + body.length;
    window.requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const handleSaveDraft = () => {
    setStatusError(null);
    if (!formArticle.title.trim() && !formArticle.content.trim()) {
      setStatusError('กรุณาใส่ชื่อบทความหรือเนื้อหาก่อนบันทึก');
      return;
    }
    const nextDrafts = upsertDraftArticle(formArticle);
    const saved = nextDrafts.find((d) => d.id === formArticle.id);
    if (saved) setFormArticle(saved);
    onDraftsChange(nextDrafts);
    setSaveFeedback(`บันทึกในเครื่องแล้ว (${DRAFT_ARTICLES_STORAGE_KEY})`);
    window.setTimeout(() => setSaveFeedback(null), 3500);
  };

  const handleNewDraft = () => {
    setStatusError(null);
    setSaveFeedback(null);
    setFormArticle(createNewDraftArticle());
  };

  const handleSelectArticle = (item: MergedArticleItem) => {
    setStatusError(null);
    setSaveFeedback(null);
    const { source, ...rest } = item;
    setFormArticle({
      ...rest,
      originalContent:
        rest.originalContent ?? (source === 'published' ? rest.content : undefined),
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
      setFormArticle(nextDrafts[0] ? { ...nextDrafts[0] } : createNewDraftArticle());
    }
  };

  const handleExportJson = () => {
    setStatusError(null);
    // Include current unsaved editor state in export if it has content/title
    let workingDrafts = drafts;
    if (formArticle.title.trim() || formArticle.content.trim()) {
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
      setFormArticle({ ...imported[0] });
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
              Studio จัดการบทความ (Editor & Live Preview)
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
          </div>

          {/* Editor Toolbar */}
          <div className="space-y-2 border-t border-[var(--border-color)] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRefModalOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-bold text-white shadow-xs hover:bg-[var(--accent-hover)]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>แทรกอายะฮ์ / ฮะดีษ</span>
              </button>

              <button
                type="button"
                onClick={() => setImagePanelOpen((v) => !v)}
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
                onClick={() => insertAtCursor('\n## หัวข้อใหญ่\n')}
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                H2
              </button>
              <button
                type="button"
                onClick={() => insertAtCursor('\n### หัวข้อย่อย\n')}
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                H3
              </button>
              <button
                type="button"
                onClick={() => insertAtCursor('\n- รายการ')}
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                • รายการ
              </button>
              <button
                type="button"
                onClick={() => insertAtCursor('\n> ข้อความอ้างอิง\n')}
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                &gt; อ้างอิง
              </button>
              <button
                type="button"
                onClick={() => insertAtCursor('\n[[ar]]\nالنص العربي\n[[/ar]]\n')}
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
                  onClick={() => wrapSelectionWithAlign('left')}
                  title="จัดชิดซ้าย"
                  aria-label="จัดชิดซ้าย"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelectionWithAlign('center')}
                  title="จัดกึ่งกลาง"
                  aria-label="จัดกึ่งกลาง"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelectionWithAlign('right')}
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
                text={formArticle.content}
                onChangeText={(next) =>
                  setFormArticle((prev) => ({ ...prev, content: next }))
                }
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
              value={formArticle.content}
              onChange={(e) =>
                setFormArticle((prev) => ({ ...prev, content: e.target.value }))
              }
              rows={15}
              placeholder="วางหรือพิมพ์เนื้อหาบทความที่นี่... ใช้ปุ่ม “แทรกอายะฮ์ / ฮะดีษ” ด้านบน หรือพิมพ์แท็ก เช่น [[q:12:1]], [[q:12:1-5]], [[h:nawawi40:1]], [[h:hadeethenc:66304]]"
              className="font-thai min-h-[360px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />

            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-2.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
              <strong className="text-[var(--text-secondary)]">รูปแบบแท็กที่รองรับ:</strong>{' '}
              <code>[[q:12:1]]</code> (อายะฮ์เดียว), <code>[[q:12:1-5]]</code> (ช่วงอายะฮ์),{' '}
              <code>[[h:nawawi40:1]]</code> (นะวะวีย์), <code>[[h:hadeethenc:66304]]</code> (HadeethEnc),{' '}
              <code>[[ar]]...[[/ar]]</code> (ข้อความอาหรับ),{' '}
              <code>![คำอธิบาย](ลิงก์รูป)</code>, <code>## หัวข้อ</code>, <code>**ตัวหนา**</code>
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
            </div>

            <ArticleContentRenderer
              content={formArticle.content}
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
