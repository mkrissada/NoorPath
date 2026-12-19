import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  ExternalLink,
  Newspaper,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  countArticleSubArticles,
  isSeriesArticle,
  loadDraftArticles,
  mergePublishedAndDraftArticles,
  type MergedArticleItem,
} from '../../lib/articles';
import { getPublishedArticles, getTafsirIbnKathirTh } from '../../lib/dataLoader';
import type { CustomArticle, TafsirIbnKathirDataset } from '../../types/models';
import { TafsirView } from '../tafsir/TafsirView';
import { ArticleContentRenderer } from './ArticleContentRenderer';
import { ArticleStudioView } from './ArticleStudioView';
import { MultiSectionArticleReader } from './MultiSectionArticleReader';

type ArticlesViewMode =
  | { kind: 'hub' }
  | { kind: 'ibn-kathir' }
  | { kind: 'custom-reader'; articleId: string }
  | {
      kind: 'studio';
      editArticleId?: string;
      initialGroupId?: string;
      initialSectionId?: string;
    };

const TOTAL_QURAN_SURAHS = 114;

export function ArticlesView() {
  const { tafsirTarget, settings } = useApp();

  const [viewMode, setViewMode] = useState<ArticlesViewMode>(() =>
    tafsirTarget && Date.now() - tafsirTarget.nonce < 3000
      ? tafsirTarget.studioArticleId
        ? { kind: 'studio', editArticleId: tafsirTarget.studioArticleId }
        : { kind: 'ibn-kathir' }
      : { kind: 'hub' }
  );
  const [tafsirDataset, setTafsirDataset] = useState<TafsirIbnKathirDataset | null>(null);
  const [publishedArticles, setPublishedArticles] = useState<CustomArticle[]>([]);
  const [drafts, setDrafts] = useState<CustomArticle[]>(() => loadDraftArticles());
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    setShowOriginal(false);
  }, [viewMode]);

  useEffect(() => {
    if (tafsirTarget && Date.now() - tafsirTarget.nonce < 3000) {
      if (tafsirTarget.studioArticleId) {
        setDrafts(loadDraftArticles());
        setViewMode({ kind: 'studio', editArticleId: tafsirTarget.studioArticleId });
      } else {
        setViewMode({ kind: 'ibn-kathir' });
      }
    }
  }, [tafsirTarget]);

  useEffect(() => {
    let active = true;
    getTafsirIbnKathirTh()
      .then((data) => {
        if (active) setTafsirDataset(data);
      })
      .catch(() => {
        // Fallback stats are shown cleanly if dataset fails to preload
      });
    getPublishedArticles()
      .then((list) => {
        if (active) setPublishedArticles(list);
      })
      .catch(() => {
        // Ignore missing or unavailable articles.json
      });
    return () => {
      active = false;
    };
  }, []);

  const mergedArticles = useMemo(
    () => mergePublishedAndDraftArticles(publishedArticles, drafts),
    [publishedArticles, drafts]
  );

  const scrollToTop = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  if (viewMode.kind === 'ibn-kathir') {
    return (
      <TafsirView
        onBack={() => {
          setViewMode({ kind: 'hub' });
          scrollToTop();
        }}
      />
    );
  }

  if (viewMode.kind === 'studio') {
    const editTarget = viewMode.editArticleId
      ? mergedArticles.find((a) => a.id === viewMode.editArticleId) ?? null
      : null;
    return (
      <ArticleStudioView
        key={`${viewMode.editArticleId ?? 'new'}:${viewMode.initialGroupId ?? ''}:${viewMode.initialSectionId ?? ''}`}
        publishedArticles={publishedArticles}
        drafts={drafts}
        initialEditArticle={editTarget}
        initialGroupId={viewMode.initialGroupId}
        initialSectionId={viewMode.initialSectionId}
        onDraftsChange={setDrafts}
        onBack={() => {
          setViewMode({ kind: 'hub' });
          scrollToTop();
        }}
      />
    );
  }

  if (viewMode.kind === 'custom-reader') {
    const activeArticle: MergedArticleItem | undefined = mergedArticles.find(
      (a) => a.id === viewMode.articleId
    );

    if (!activeArticle) {
      return (
        <div className="mx-auto max-w-4xl space-y-4 px-3 sm:px-6 py-6">
          <button
            type="button"
            onClick={() => setViewMode({ kind: 'hub' })}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs sm:text-sm font-semibold text-[var(--text-secondary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>กลับไปหน้ารวมบทความ</span>
          </button>
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
            ไม่พบบทความที่เลือก
          </div>
        </div>
      );
    }

    if (isSeriesArticle(activeArticle)) {
      return (
        <MultiSectionArticleReader
          article={activeArticle}
          thaiFontSize={settings.thaiFontSize}
          arabicFontSize={settings.arabicFontSize}
          onBack={() => {
            setViewMode({ kind: 'hub' });
            scrollToTop();
          }}
          onEditInStudio={(initialGroupId, initialSectionId) => {
            setViewMode({
              kind: 'studio',
              editArticleId: activeArticle.id,
              initialGroupId,
              initialSectionId,
            });
            scrollToTop();
          }}
        />
      );
    }

    const isDraft = activeArticle.source === 'draft' || activeArticle.source === 'edited-draft';

    return (
      <div className="mx-auto max-w-4xl space-y-5 px-3 sm:px-6 py-4 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setViewMode({ kind: 'hub' });
              scrollToTop();
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs sm:text-sm font-semibold text-[var(--text-secondary)] shadow-xs transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>กลับไปหน้ารวมบทความ</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode({ kind: 'studio', editArticleId: activeArticle.id });
              scrollToTop();
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] shadow-xs hover:border-[var(--accent)]"
          >
            <PenLine className="h-3.5 w-3.5" />
            <span>แก้ไขใน Studio</span>
          </button>
        </div>

        <article className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-7 shadow-[var(--shadow-card)] space-y-5">
          {activeArticle.coverImage && (
            <div className="overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)] text-center">
              <img
                src={activeArticle.coverImage}
                alt={activeArticle.title}
                className="mx-auto max-h-[380px] w-auto max-w-full object-contain"
              />
            </div>
          )}

          <div className="space-y-2 border-b border-[var(--border-color)] pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {activeArticle.category && (
                <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-bold text-[var(--accent-text)]">
                  {activeArticle.category}
                </span>
              )}
              {isDraft && (
                <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 font-bold text-[var(--text-primary)]">
                  ฉบับร่าง (บันทึกในเครื่อง)
                </span>
              )}
              {activeArticle.author && (
                <span className="text-[var(--text-muted)]">โดย {activeArticle.author}</span>
              )}
            </div>

            <h2 className="m-0 text-xl sm:text-2xl font-bold leading-snug text-[var(--text-primary)]">
              {activeArticle.title}
            </h2>

            {activeArticle.subtitle && (
              <p className="font-thai m-0 text-sm text-[var(--text-secondary)]">
                {activeArticle.subtitle}
              </p>
            )}

            {(activeArticle.sourceName ||
              activeArticle.sourceUrl ||
              activeArticle.editedNote ||
              activeArticle.originalContent) && (
              <div className="mt-2 rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/35 px-3.5 py-2.5 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--text-primary)]">
                      แหล่งที่มาต้นฉบับ: {activeArticle.sourceName || 'ต้นฉบับอ้างอิง'}
                    </span>
                    {activeArticle.sourceUrl && (
                      <a
                        href={activeArticle.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>เปิดต้นฉบับ</span>
                      </a>
                    )}
                  </div>

                  {activeArticle.originalContent &&
                    activeArticle.originalContent !== activeArticle.content && (
                      <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setShowOriginal(false)}
                          className={`rounded-md px-2 py-0.5 transition-colors ${
                            !showOriginal
                              ? 'bg-[var(--accent)] text-white'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          ฉบับที่ปรับปรุง
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowOriginal(true)}
                          className={`rounded-md px-2 py-0.5 transition-colors ${
                            showOriginal
                              ? 'bg-[var(--gold)] text-white'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          ดูต้นฉบับเดิม
                        </button>
                      </div>
                    )}
                </div>

                {activeArticle.editedNote && (
                  <div className="text-[var(--text-secondary)]">
                    หมายเหตุการแก้ไข: {activeArticle.editedNote}
                  </div>
                )}
              </div>
            )}
          </div>

          <ArticleContentRenderer
            content={
              showOriginal && activeArticle.originalContent
                ? activeArticle.originalContent
                : activeArticle.content
            }
            thaiFontSize={settings.thaiFontSize}
            arabicFontSize={settings.arabicFontSize}
            interactive
          />
        </article>
      </div>
    );
  }

  const coveredSurahsCount = tafsirDataset?.coverage.coveredSurahs.length ?? 2;
  const totalCoveredAyahs = tafsirDataset?.coverage.totalCoveredAyahs ?? 130;
  const totalArticles = tafsirDataset?.coverage.totalArticles ?? 9;
  const progressPct = Math.min(
    100,
    Math.max(0, (coveredSurahsCount / TOTAL_QURAN_SURAHS) * 100)
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 sm:px-6 py-4 sm:py-6">
      {/* Hero Header */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
              <Newspaper className="h-3.5 w-3.5" />
              คลังบทความ
            </span>
          </div>
          <h2 className="m-0 text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            บทความ
          </h2>
          <p className="font-thai m-0 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
            รวบรวมบทความวิชาการ ตัฟซีรอัลกุรอาน และความรู้ศาสนาภาษาไทยเพื่อการอ่านและศึกษาอย่างเป็นระบบ
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setViewMode({ kind: 'studio' });
            scrollToTop();
          }}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
        >
          <PenLine className="h-4 w-4" />
          <span>จัดการบทความ (Editor & Preview)</span>
          {drafts.length > 0 && (
            <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[11px] tabular-nums">
              {drafts.length} ร่าง
            </span>
          )}
        </button>
      </section>

      {/* Articles Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Article #1: Tafsir Ibn Kathir */}
        <button
          type="button"
          onClick={() => {
            setViewMode({ kind: 'ibn-kathir' });
            scrollToTop();
          }}
          className="group flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-card)] transition-all hover:border-[var(--accent)] hover:shadow-md"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
                บทความที่ 1
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
                <BookOpenText className="h-3.5 w-3.5" />
                ตัฟซีรอัลกุรอาน
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                ตัฟซีร อิบนุกะษีร (تفسير القرآن العظيم)
              </h3>
              <p className="font-thai m-0 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                อรรถาธิบายอัลกุรอานฉบับภาษาไทยโดยอิมามอิบนุกะษีร รวมบทนำ วิธีอรรถาธิบาย
                ความประเสริฐซูเราะฮ์อัล-ฟาติฮะฮ์ และตัฟซีรรายซูเราะฮ์
              </p>
            </div>

            {/* 114-Surah Progress Bar & Stats */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-secondary)]">
                  ความคืบหน้ารายซูเราะฮ์
                </span>
                <span className="font-bold tabular-nums text-[var(--accent-text)]">
                  {coveredSurahsCount}/{TOTAL_QURAN_SURAHS} ซูเราะฮ์
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 tabular-nums">
                  {totalCoveredAyahs.toLocaleString()} อายะฮ์
                </span>
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 tabular-nums">
                  {totalArticles} บทนำ/บทความย่อย
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end gap-1.5 border-t border-[var(--border-color)] pt-3 text-xs sm:text-sm font-semibold text-[var(--accent-text)]">
            <span>เปิดอ่านบทความ</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>

        {/* Custom / Published & Draft Articles (#2+) */}
        {mergedArticles.map((art, idx) => {
          const isDraft = art.source === 'draft' || art.source === 'edited-draft';
          const groupCount = art.groups?.length ?? 0;
          const subCount = countArticleSubArticles(art);
          const rawSnippet =
            art.subtitle ||
            art.groups?.[0]?.description ||
            art.content ||
            art.groups?.[0]?.sections?.[0]?.content ||
            art.sections?.[0]?.content ||
            '';
          const previewSnippet = rawSnippet.replace(/[#>*`[\]!()]/g, '').trim();
          return (
            <button
              key={art.id}
              type="button"
              onClick={() => {
                setViewMode({ kind: 'custom-reader', articleId: art.id });
                scrollToTop();
              }}
              className="group flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-card)] transition-all hover:border-[var(--accent)] hover:shadow-md"
            >
              <div className="space-y-3">
                {art.coverImage && (
                  <img
                    src={art.coverImage}
                    alt={art.title}
                    className="h-40 w-full rounded-xl border border-[var(--border-color)] object-cover"
                    loading="lazy"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                      บทความที่ {idx + 2}
                    </span>
                    {isDraft && (
                      <span className="rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                        ฉบับร่าง (ในเครื่อง)
                      </span>
                    )}
                  </div>
                  {art.category && (
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      {art.category}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                    {art.title}
                  </h3>
                  {previewSnippet && (
                    <p className="font-thai m-0 line-clamp-3 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                      {previewSnippet}
                    </p>
                  )}

                  {groupCount > 0 ? (
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[var(--accent-text)] tabular-nums">
                          {groupCount} หมวดย่อย
                        </span>
                        <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[var(--text-primary)] tabular-nums">
                          {subCount} บทความย่อย
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {art.groups!.slice(0, 4).map((grp) => (
                          <span
                            key={grp.id}
                            className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] line-clamp-1 max-w-[220px]"
                          >
                            {grp.title} ({grp.sections.length})
                          </span>
                        ))}
                        {groupCount > 4 && (
                          <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                            +{groupCount - 4}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    subCount > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                        <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 tabular-nums">
                          {subCount} บทความย่อย
                        </span>
                      </div>
                    )
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3 text-xs sm:text-sm">
                <span className="text-xs text-[var(--text-muted)] truncate">
                  {art.author ? `โดย ${art.author}` : ''}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[var(--accent-text)]">
                  <span>เปิดอ่านบทความ</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          );
        })}
      </section>

      <p className="font-thai text-center text-xs text-[var(--text-muted)]">
        สามารถทยอยเพิ่มข้อมูลตัฟซีร อิบนุกะษีร จนครบ 114 ซูเราะฮ์ และสร้างบทความใหม่ๆ ผ่าน Studio ได้ทันที
      </p>
    </div>
  );
}
