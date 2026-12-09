import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  PenLine,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hasArabicChars, matchesArabicQuery } from '../../lib/arabicSearch';
import type { MergedArticleItem } from '../../lib/articles';
import { matchesThaiQuery } from '../../lib/hadithSearchSuggest';
import { ArticleContentRenderer } from './ArticleContentRenderer';

interface MultiSectionArticleReaderProps {
  article: MergedArticleItem;
  thaiFontSize: number;
  arabicFontSize: number;
  onBack: () => void;
  onEditInStudio: () => void;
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
  const sections = article.sections ?? [];
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    sections[0]?.id ?? ''
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const readingPaneRef = useRef<HTMLDivElement | null>(null);
  const isDraft = article.source === 'draft' || article.source === 'edited-draft';
  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const filteredSections = useMemo(() => {
    if (!isSearching) return sections;
    return sections.filter((sec) => {
      const hay = `${sec.title}\n${sec.subtitle ?? ''}\n${sec.content}`;
      return matchesSectionQuery(hay, trimmedQuery);
    });
  }, [sections, isSearching, trimmedQuery]);

  useEffect(() => {
    if (filteredSections.length === 0) return;
    if (!filteredSections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(filteredSections[0].id);
    }
  }, [filteredSections, selectedSectionId]);

  const activeIndex = useMemo(
    () => filteredSections.findIndex((s) => s.id === selectedSectionId),
    [filteredSections, selectedSectionId]
  );

  const activeSection =
    activeIndex >= 0 ? filteredSections[activeIndex] : filteredSections[0] ?? null;
  const resolvedIndex = activeIndex >= 0 ? activeIndex : 0;

  const prevSection = resolvedIndex > 0 ? filteredSections[resolvedIndex - 1] : null;
  const nextSection =
    resolvedIndex < filteredSections.length - 1
      ? filteredSections[resolvedIndex + 1]
      : null;

  const scrollReadingPane = () => {
    window.setTimeout(() => {
      readingPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const handleSelectSection = (id: string) => {
    setSelectedSectionId(id);
    setMobileDetailOpen(true);
    scrollReadingPane();
  };

  const handleStep = (delta: number) => {
    if (filteredSections.length === 0) return;
    const nextIdx = Math.max(
      0,
      Math.min(filteredSections.length - 1, resolvedIndex + delta)
    );
    setSelectedSectionId(filteredSections[nextIdx].id);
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
          onClick={onEditInStudio}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] shadow-xs hover:border-[var(--accent)]"
        >
          <PenLine className="h-3.5 w-3.5" />
          <span>แก้ไขใน Studio</span>
        </button>
      </div>

      {/* Hero Header Card */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
        {article.coverImage && (
          <img
            src={article.coverImage}
            alt={article.title}
            className="max-h-72 w-full rounded-2xl border border-[var(--border-color)] object-cover"
          />
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {article.category && (
              <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-bold text-[var(--accent-text)]">
                {article.category}
              </span>
            )}
            <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 font-bold text-[var(--text-primary)] tabular-nums">
              {sections.length} บทความย่อย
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
            placeholder="ค้นหาในบทความย่อย (ไทย/อาหรับ)..."
            aria-label="ค้นหาในบทความย่อย"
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
      </section>

      {/* Search result count banner */}
      {isSearching && (
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs sm:text-sm text-[var(--text-secondary)]">
          <span>
            ผลการค้นหา “<strong className="text-[var(--text-primary)]">{trimmedQuery}</strong>” — พบ{' '}
            <strong className="text-[var(--accent-text)]">{filteredSections.length}</strong> บทความย่อย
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
          {filteredSections.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
              ไม่พบบทความย่อยที่ตรงกับคำค้นหา
            </div>
          ) : (
            filteredSections.map((sec) => {
              const originalIdx = sections.findIndex((s) => s.id === sec.id);
              const isSelected = activeSection?.id === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => handleSelectSection(sec.id)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/65 shadow-sm'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 text-[var(--accent-text)]">
                      <FileText className="h-3 w-3" />
                      บทความย่อยที่ {originalIdx + 1}/{sections.length}
                    </span>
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

                  <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                    บทความย่อย {resolvedIndex + 1}/{filteredSections.length}
                  </span>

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
                      {resolvedIndex + 1}/{filteredSections.length}
                    </span>
                    <button
                      type="button"
                      disabled={resolvedIndex >= filteredSections.length - 1}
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
                </div>

                <ArticleContentRenderer
                  content={activeSection.content}
                  thaiFontSize={thaiFontSize}
                  arabicFontSize={arabicFontSize}
                  interactive
                />
              </article>

              {/* Bottom Prev / Next Sub-article Navigation */}
              {(prevSection || nextSection) && (
                <nav
                  aria-label="นำทางระหว่างบทความย่อย"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {prevSection ? (
                    <button
                      type="button"
                      onClick={() => handleSelectSection(prevSection.id)}
                      className="group flex flex-col items-start gap-1 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-left shadow-xs transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] group-hover:text-[var(--accent-text)]">
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>ตอนก่อนหน้า</span>
                      </span>
                      <span className="font-thai text-sm font-bold leading-snug text-[var(--text-primary)] line-clamp-2">
                        {prevSection.title}
                      </span>
                    </button>
                  ) : (
                    <div className="hidden sm:block" />
                  )}

                  {nextSection && (
                    <button
                      type="button"
                      onClick={() => handleSelectSection(nextSection.id)}
                      className="group flex flex-col items-end gap-1 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-right shadow-xs transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
                        <span>ตอนถัดไป</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                      <span className="font-thai text-sm font-bold leading-snug text-[var(--text-primary)] line-clamp-2">
                        {nextSection.title}
                      </span>
                    </button>
                  )}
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
