import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  FolderOpen,
  PenLine,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hasArabicChars, matchesArabicQuery } from '../../lib/arabicSearch';
import {
  countArticleSubArticles,
  getArticleGroups,
  type MergedArticleItem,
} from '../../lib/articles';
import { matchesThaiQuery } from '../../lib/hadithSearchSuggest';
import type { ArticleCategoryGroup, ArticleSection } from '../../types/models';
import { ArticleContentRenderer } from './ArticleContentRenderer';

interface MultiSectionArticleReaderProps {
  article: MergedArticleItem;
  thaiFontSize: number;
  arabicFontSize: number;
  onBack: () => void;
  onEditInStudio: (initialGroupId?: string, initialSectionId?: string) => void;
}

interface VisibleSectionEntry {
  group: ArticleCategoryGroup;
  section: ArticleSection;
  indexInGroup: number;
}

function matchesSectionQuery(text: string, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  if (hasArabicChars(q)) {
    return matchesArabicQuery(text, q);
  }
  return matchesThaiQuery(text, q);
}

export function MultiSectionArticleReader({
  article,
  thaiFontSize,
  arabicFontSize,
  onBack,
  onEditInStudio,
}: MultiSectionArticleReaderProps) {
  const hasGroups = Boolean(article.groups && article.groups.length > 0);
  const groups = useMemo(() => getArticleGroups(article), [article]);
  const totalSubArticles = useMemo(() => countArticleSubArticles(article), [article]);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroupId, setActiveGroupId] = useState<string>(groups[0]?.id ?? '');
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    groups[0]?.sections[0]?.id ?? ''
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const readingPaneRef = useRef<HTMLDivElement | null>(null);
  const isDraft = article.source === 'draft' || article.source === 'edited-draft';
  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  useEffect(() => {
    setSearchQuery('');
    const firstGroup = groups[0];
    setActiveGroupId(firstGroup?.id ?? '');
    setSelectedSectionId(firstGroup?.sections[0]?.id ?? '');
    setMobileDetailOpen(false);
  }, [article.id, groups]);

  const activeGroupIndex = useMemo(() => {
    const idx = groups.findIndex((g) => g.id === activeGroupId);
    return idx >= 0 ? idx : 0;
  }, [groups, activeGroupId]);

  const activeGroup: ArticleCategoryGroup | null = groups[activeGroupIndex] ?? null;
  const prevGroup = activeGroupIndex > 0 ? groups[activeGroupIndex - 1] : null;
  const nextGroup =
    activeGroupIndex < groups.length - 1 ? groups[activeGroupIndex + 1] : null;

  const visibleItems = useMemo<VisibleSectionEntry[]>(() => {
    if (isSearching) {
      const hits: VisibleSectionEntry[] = [];
      for (const grp of groups) {
        grp.sections.forEach((sec, idx) => {
          const hay = `${grp.title}\n${sec.title}\n${sec.subtitle ?? ''}\n${sec.content}`;
          if (matchesSectionQuery(hay, trimmedQuery)) {
            hits.push({ group: grp, section: sec, indexInGroup: idx });
          }
        });
      }
      return hits;
    }
    if (!activeGroup) return [];
    return activeGroup.sections.map((sec, idx) => ({
      group: activeGroup,
      section: sec,
      indexInGroup: idx,
    }));
  }, [isSearching, groups, trimmedQuery, activeGroup]);

  useEffect(() => {
    if (visibleItems.length === 0) return;
    if (!visibleItems.some((item) => item.section.id === selectedSectionId)) {
      setSelectedSectionId(visibleItems[0].section.id);
    }
  }, [visibleItems, selectedSectionId]);

  const activeIndex = useMemo(
    () => visibleItems.findIndex((item) => item.section.id === selectedSectionId),
    [visibleItems, selectedSectionId]
  );

  const activeEntry =
    activeIndex >= 0 ? visibleItems[activeIndex] : visibleItems[0] ?? null;
  const activeSection = activeEntry?.section ?? null;
  const activeEntryGroup = activeEntry?.group ?? activeGroup;
  const resolvedIndex = activeIndex >= 0 ? activeIndex : 0;

  const prevItem = resolvedIndex > 0 ? visibleItems[resolvedIndex - 1] : null;
  const nextItem =
    resolvedIndex < visibleItems.length - 1 ? visibleItems[resolvedIndex + 1] : null;

  const scrollReadingPane = () => {
    window.setTimeout(() => {
      readingPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const handleSelectGroup = (group: ArticleCategoryGroup) => {
    setActiveGroupId(group.id);
    setSelectedSectionId(group.sections[0]?.id ?? '');
    setMobileDetailOpen(false);
  };

  const handleSelectEntry = (entry: VisibleSectionEntry) => {
    if (hasGroups) {
      setActiveGroupId(entry.group.id);
    }
    setSelectedSectionId(entry.section.id);
    setMobileDetailOpen(true);
    scrollReadingPane();
  };

  const handleStep = (delta: number) => {
    if (visibleItems.length === 0) return;
    const nextIdx = Math.max(
      0,
      Math.min(visibleItems.length - 1, resolvedIndex + delta)
    );
    const target = visibleItems[nextIdx];
    if (hasGroups) {
      setActiveGroupId(target.group.id);
    }
    setSelectedSectionId(target.section.id);
    setMobileDetailOpen(true);
    scrollReadingPane();
  };

  const handleJumpGroupSection = (group: ArticleCategoryGroup, sectionIndex: number) => {
    const targetSec = group.sections[sectionIndex];
    if (!targetSec) return;
    setActiveGroupId(group.id);
    setSelectedSectionId(targetSec.id);
    setMobileDetailOpen(true);
    scrollReadingPane();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 sm:px-6 py-4 sm:py-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs sm:text-sm font-semibold text-[var(--text-secondary)] shadow-xs transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>กลับไปหน้ารวมบทความ</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onEditInStudio(
              hasGroups ? activeEntryGroup?.id : undefined,
              activeSection?.id
            )
          }
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] shadow-xs hover:border-[var(--accent)]"
        >
          <PenLine className="h-3.5 w-3.5" />
          <span>แก้ไขใน Studio</span>
        </button>
      </div>

      {/* Hero Header Card */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
        {article.coverImage && (
          <div className="overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)] text-center">
            <img
              src={article.coverImage}
              alt={article.title}
              className="mx-auto max-h-[380px] w-auto max-w-full object-contain"
            />
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {article.category && (
              <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-bold text-[var(--accent-text)]">
                {article.category}
              </span>
            )}
            {hasGroups && (
              <span className="rounded-lg bg-[var(--accent-soft)]/70 px-2.5 py-0.5 font-bold text-[var(--accent-text)] tabular-nums">
                {groups.length} หมวดย่อย
              </span>
            )}
            <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 font-bold text-[var(--text-primary)] tabular-nums">
              {totalSubArticles} บทความย่อย
            </span>
            {isDraft && (
              <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 font-bold text-[var(--text-primary)]">
                ฉบับร่าง (บันทึกในเครื่อง)
              </span>
            )}
            {article.author && (
              <span className="text-[var(--text-muted)]">โดย {article.author}</span>
            )}
          </div>

          <h2 className="m-0 text-xl sm:text-2xl font-bold leading-snug text-[var(--text-primary)]">
            {article.title}
          </h2>

          {article.subtitle && (
            <p className="font-thai m-0 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
              {article.subtitle}
            </p>
          )}

          {(article.sourceName || article.sourceUrl || article.editedNote) && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/35 px-3.5 py-2 text-xs">
              <span className="font-bold text-[var(--text-primary)]">
                แหล่งที่มา: {article.sourceName || 'ต้นฉบับอ้างอิง'}
              </span>
              {article.sourceUrl && (
                <a
                  href={article.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>เปิดต้นฉบับ</span>
                </a>
              )}
              {article.editedNote && (
                <span className="text-[var(--text-secondary)]">
                  — {article.editedNote}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              hasGroups
                ? 'ค้นหาในทุกหมวดและบทความย่อย (ไทย/อาหรับ)...'
                : 'ค้นหาในบทความย่อย (ไทย/อาหรับ)...'
            }
            aria-label={
              hasGroups ? 'ค้นหาในทุกหมวดและบทความย่อย' : 'ค้นหาในบทความย่อย'
            }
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

        {/* Sub-category Tabs (Tafsir Ibn Kathir style) */}
        {hasGroups && !isSearching && (
          <div
            className="flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="หมวดย่อยของบทความ"
          >
            {groups.map((grp) => {
              const active = grp.id === activeGroup?.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectGroup(grp)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{grp.title}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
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
        )}
      </section>

      {/* Active Group Info Banner */}
      {hasGroups &&
        !isSearching &&
        activeGroup &&
        (activeGroup.description || activeGroup.sourceName || activeGroup.sourceUrl) && (
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-[var(--shadow-card)] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                <FolderOpen className="h-4 w-4 text-[var(--accent)]" />
                <span>{activeGroup.title}</span>
              </div>
              {(activeGroup.sourceName || activeGroup.sourceUrl) && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {activeGroup.sourceName && (
                    <span className="text-[var(--text-muted)]">
                      แหล่งที่มา: {activeGroup.sourceName}
                    </span>
                  )}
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
            </div>
            {activeGroup.description && (
              <p className="font-thai m-0 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                {activeGroup.description}
              </p>
            )}
          </section>
        )}

      {/* Search result count banner */}
      {isSearching && (
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs sm:text-sm text-[var(--text-secondary)]">
          <span>
            ผลการค้นหา “<strong className="text-[var(--text-primary)]">{trimmedQuery}</strong>” — พบ{' '}
            <strong className="text-[var(--accent-text)]">{visibleItems.length}</strong> บทความย่อย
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

      {/* Main Split Content (Master-Detail like Tafsir Ibn Kathir) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left Sidebar: Sub-article list */}
        <aside
          className={`space-y-2.5 lg:col-span-4 ${
            mobileDetailOpen ? 'hidden lg:block' : 'block'
          }`}
        >
          {visibleItems.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
              {isSearching
                ? 'ไม่พบบทความย่อยที่ตรงกับคำค้นหา'
                : 'ยังไม่มีบทความย่อยในหมวดนี้'}
            </div>
          ) : (
            visibleItems.map((entry) => {
              const sec = entry.section;
              const isSelected = activeSection?.id === sec.id;
              return (
                <button
                  key={`${entry.group.id}:${sec.id}`}
                  type="button"
                  onClick={() => handleSelectEntry(entry)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/65 shadow-sm'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 text-[var(--accent-text)]">
                      <FileText className="h-3 w-3 shrink-0" />
                      {isSearching && hasGroups ? (
                        <span className="line-clamp-1">{entry.group.title}</span>
                      ) : (
                        <span>
                          บทความย่อยที่ {entry.indexInGroup + 1}/{entry.group.sections.length}
                        </span>
                      )}
                    </span>
                    {isSearching && hasGroups && (
                      <span className="tabular-nums">
                        ตอนที่ {entry.indexInGroup + 1}/{entry.group.sections.length}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-bold leading-snug text-[var(--text-primary)]">
                    {sec.title}
                  </div>
                  {sec.subtitle && (
                    <div className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {sec.subtitle}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </aside>

        {/* Right Reading Pane */}
        <section
          ref={readingPaneRef}
          className={`lg:col-span-8 space-y-4 ${
            !mobileDetailOpen ? 'hidden lg:block' : 'block'
          }`}
        >
          {activeSection ? (
            <>
              <article className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-5">
                {/* Mobile back + Prev/Next */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                  <button
                    type="button"
                    onClick={() => setMobileDetailOpen(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] lg:hidden"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    สารบัญบทความย่อย
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {hasGroups && activeEntryGroup && (
                      <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                        {activeEntryGroup.title}
                      </span>
                    )}
                    <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                      บทความย่อย {resolvedIndex + 1}/{visibleItems.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={resolvedIndex <= 0}
                      onClick={() => handleStep(-1)}
                      aria-label="ตอนก่อนหน้า"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:opacity-35"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="px-1 text-xs tabular-nums text-[var(--text-muted)]">
                      {resolvedIndex + 1}/{visibleItems.length}
                    </span>
                    <button
                      type="button"
                      disabled={resolvedIndex >= visibleItems.length - 1}
                      onClick={() => handleStep(1)}
                      aria-label="ตอนถัดไป"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:opacity-35"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Section Header */}
                <div className="space-y-1.5">
                  <h3 className="m-0 text-xl sm:text-2xl font-bold leading-snug text-[var(--text-primary)]">
                    {activeSection.title}
                  </h3>
                  {activeSection.subtitle && (
                    <p className="font-thai m-0 text-sm text-[var(--text-secondary)]">
                      {activeSection.subtitle}
                    </p>
                  )}
                  {(activeSection.sourceName ||
                    activeSection.sourceUrl ||
                    activeSection.editedNote) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/35 px-3 py-1.5 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">
                        แหล่งที่มา: {activeSection.sourceName || 'ต้นฉบับอ้างอิง'}
                      </span>
                      {activeSection.sourceUrl && (
                        <a
                          href={activeSection.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>เปิดต้นฉบับ</span>
                        </a>
                      )}
                      {activeSection.editedNote && (
                        <span className="text-[var(--text-secondary)]">
                          — {activeSection.editedNote}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <ArticleContentRenderer
                  content={activeSection.content}
                  thaiFontSize={thaiFontSize}
                  arabicFontSize={arabicFontSize}
                  interactive
                />
              </article>

              {/* Bottom Prev / Next Sub-article or Group Navigation */}
              {(prevItem ||
                nextItem ||
                (hasGroups && !isSearching && (prevGroup?.sections.length || nextGroup?.sections.length))) && (
                <nav
                  aria-label="นำทางระหว่างบทความย่อย"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {prevItem ? (
                    <button
                      type="button"
                      onClick={() => handleSelectEntry(prevItem)}
                      className="group flex flex-col items-start gap-1 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-left shadow-xs transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] group-hover:text-[var(--accent-text)]">
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>ตอนก่อนหน้า</span>
                      </span>
                      <span className="font-thai text-sm font-bold leading-snug text-[var(--text-primary)] line-clamp-2">
                        {prevItem.section.title}
                      </span>
                    </button>
                  ) : hasGroups && !isSearching && prevGroup && prevGroup.sections.length > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleJumpGroupSection(prevGroup, prevGroup.sections.length - 1)
                      }
                      className="group flex flex-col items-start gap-1 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-left shadow-xs transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] group-hover:text-[var(--accent-text)]">
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>หมวดก่อนหน้า: {prevGroup.title}</span>
                      </span>
                      <span className="font-thai text-sm font-bold leading-snug text-[var(--text-primary)] line-clamp-2">
                        {prevGroup.sections[prevGroup.sections.length - 1].title}
                      </span>
                    </button>
                  ) : (
                    <div className="hidden sm:block" />
                  )}

                  {nextItem ? (
                    <button
                      type="button"
                      onClick={() => handleSelectEntry(nextItem)}
                      className="group flex flex-col items-end gap-1 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-right shadow-xs transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
                        <span>ตอนถัดไป</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                      <span className="font-thai text-sm font-bold leading-snug text-[var(--text-primary)] line-clamp-2">
                        {nextItem.section.title}
                      </span>
                    </button>
                  ) : hasGroups && !isSearching && nextGroup && nextGroup.sections.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleJumpGroupSection(nextGroup, 0)}
                      className="group flex flex-col items-end gap-1 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-right shadow-xs transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
                        <span>หมวดถัดไป: {nextGroup.title}</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                      <span className="font-thai text-sm font-bold leading-snug text-[var(--text-primary)] line-clamp-2">
                        {nextGroup.sections[0].title}
                      </span>
                    </button>
                  ) : null}
                </nav>
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
              ไม่พบบทความย่อยที่เลือก
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
