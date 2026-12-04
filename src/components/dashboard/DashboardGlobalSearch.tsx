import {
  ArrowUpRight,
  BookOpen,
  Loader2,
  NotebookPen,
  ScrollText,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getHadeethEncDataset, getSurah, getTafsirIbnKathirTh } from '../../lib/dataLoader';
import {
  GLOBAL_SEARCH_SECTIONS,
  runGlobalAppSearch,
  type GlobalSearchHit,
  type GlobalSearchSection,
} from '../../lib/globalSearch';
import { loadHadithNotes } from '../../lib/hadithNotes';
import type {
  AthkarDataset,
  AwammEntry,
  BookmarkItem,
  HadeethEncDataset,
  HadithItem,
  HadithNote,
  QuranNote,
  SurahMeta,
  SurahPayload,
  TafsirIbnKathirDataset,
} from '../../types/models';

interface DashboardGlobalSearchProps {
  surahsIndex: SurahMeta[];
  nawawiItems: HadithItem[];
  athkarDataset: AthkarDataset | null;
  quranNotes: QuranNote[];
  bookmarks: BookmarkItem[];
  awammEntries: AwammEntry[];
  onJumpToQuran: (surah: number, ayah?: number) => void;
  onJumpToTafsir?: (target?: { articleId?: string; surah?: number; ayah?: number }) => void;
  onJumpToHadith: (collection: 'nawawi40' | 'hadeethenc', id: string) => void;
  onJumpToAthkar: (categoryId: string) => void;
  onJumpToAwamm: () => void;
}

const SECTION_BADGE_STYLES: Record<GlobalSearchSection, string> = {
  quran:
    'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]',
  hadith:
    'border-[var(--gold)]/45 bg-[var(--gold-soft)] text-[var(--text-primary)]',
  athkar:
    'border-[var(--accent)]/30 bg-[var(--bg-elevated)] text-[var(--accent-text)]',
  notes:
    'border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
};

function SectionIcon({ section }: { section: GlobalSearchSection }) {
  if (section === 'quran') return <BookOpen className="h-3.5 w-3.5" />;
  if (section === 'hadith') return <ScrollText className="h-3.5 w-3.5" />;
  if (section === 'athkar') return <Sparkles className="h-3.5 w-3.5" />;
  return <NotebookPen className="h-3.5 w-3.5" />;
}

export function DashboardGlobalSearch({
  surahsIndex,
  nawawiItems,
  athkarDataset,
  quranNotes,
  bookmarks,
  awammEntries,
  onJumpToQuran,
  onJumpToTafsir,
  onJumpToHadith,
  onJumpToAthkar,
  onJumpToAwamm,
}: DashboardGlobalSearchProps) {
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'all' | GlobalSearchSection>('all');
  const [encDataset, setEncDataset] = useState<HadeethEncDataset | null>(null);
  const [encLoading, setEncLoading] = useState(false);
  const [loadedSurahs, setLoadedSurahs] = useState<SurahPayload[]>([]);
  const [ibnKathirDataset, setIbnKathirDataset] = useState<TafsirIbnKathirDataset | null>(null);
  const [quranLoadingCount, setQuranLoadingCount] = useState(0);
  const [hadithNotes, setHadithNotes] = useState<HadithNote[]>(() =>
    loadHadithNotes()
  );

  const quranLoadStartedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const hasQuery = query.trim().length > 0;

  // Refresh personal hadith notes when user starts searching
  useEffect(() => {
    if (hasQuery) {
      setHadithNotes(loadHadithNotes());
    }
  }, [hasQuery]);

  // Lazy-load full HadeethEnc dataset once user searches
  useEffect(() => {
    if (!hasQuery || encDataset !== null) return;
    let active = true;
    setEncLoading(true);
    getHadeethEncDataset()
      .then((ds) => {
        if (!active) return;
        setEncDataset(ds);
        setEncLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setEncLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasQuery, encDataset]);

  // Lazy-load Thai Tafsir Ibn Kathir once user searches
  useEffect(() => {
    if (!hasQuery || ibnKathirDataset !== null) return;
    let active = true;
    getTafsirIbnKathirTh()
      .then((ds) => {
        if (active) setIbnKathirDataset(ds);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [hasQuery, ibnKathirDataset]);

  // Progressively load all 114 surahs in batches (cached in dataLoader) once user searches
  useEffect(() => {
    if (!hasQuery || quranLoadStartedRef.current) return;
    quranLoadStartedRef.current = true;
    let active = true;

    const loadAllSurahs = async () => {
      const total = 114;
      const batchSize = 12;
      const collected: SurahPayload[] = [];

      for (let start = 1; start <= total; start += batchSize) {
        if (!active) return;
        const batchNums: number[] = [];
        for (let n = start; n < start + batchSize && n <= total; n += 1) {
          batchNums.push(n);
        }
        const results = await Promise.all(
          batchNums.map((n) => getSurah(n).catch(() => null))
        );
        if (!active) return;
        for (const payload of results) {
          if (payload) collected.push(payload);
        }
        setLoadedSurahs([...collected]);
        setQuranLoadingCount(Math.min(total, start + batchSize - 1));
      }
    };

    void loadAllSurahs();

    return () => {
      active = false;
    };
  }, [hasQuery]);

  const searchResult = useMemo(() => {
    if (!hasQuery) return null;
    return runGlobalAppSearch(
      query,
      {
        surahsIndex,
        loadedSurahs,
        ibnKathirDataset,
        nawawiItems,
        hadeethEncItems: encDataset?.items ?? [],
        hadeethCategories: encDataset?.categories ?? [],
        athkarDataset,
        quranNotes,
        hadithNotes,
        bookmarks,
        awammEntries,
      },
      { maxPerSection: 20 }
    );
  }, [
    hasQuery,
    query,
    surahsIndex,
    loadedSurahs,
    ibnKathirDataset,
    nawawiItems,
    encDataset,
    athkarDataset,
    quranNotes,
    hadithNotes,
    bookmarks,
    awammEntries,
  ]);

  const visibleHits = useMemo(() => {
    if (!searchResult) return [];
    if (sectionFilter === 'all') return searchResult.allHits;
    return searchResult.sections[sectionFilter];
  }, [searchResult, sectionFilter]);

  const matchedSectionNames = useMemo(() => {
    if (!searchResult) return [];
    return GLOBAL_SEARCH_SECTIONS.filter(
      (sec) => searchResult.counts[sec.id] > 0
    );
  }, [searchResult]);

  const isIndexingQuran = hasQuery && quranLoadingCount > 0 && quranLoadingCount < 114;

  const handleOpenHit = (hit: GlobalSearchHit) => {
    const target = hit.target;
    if (target.kind === 'quran') {
      onJumpToQuran(target.surah, target.ayah);
    } else if (target.kind === 'tafsir') {
      onJumpToTafsir?.({
        articleId: target.articleId,
        surah: target.surah,
        ayah: target.ayah,
      });
    } else if (target.kind === 'hadith') {
      onJumpToHadith(target.collection, target.hadithId);
    } else if (target.kind === 'athkar') {
      onJumpToAthkar(target.categoryId);
    } else {
      onJumpToAwamm();
    }
  };

  return (
    <section
      aria-label="ค้นหาทุกส่วนในแอป"
      className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 shadow-[var(--shadow-card)] space-y-3"
    >
      <div className="relative flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] focus-within:border-[var(--accent)]">
        <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-muted)]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value.trim()) {
              setSectionFilter('all');
            }
          }}
          placeholder="ค้นหาทั้งแอป: อัลกุรอาน (เช่น 2:255), ฮะดีษ (ไทย/อาหรับ/บุคอรีย์), อัซการ, บันทึก..."
          className="w-full bg-transparent py-2.5 pl-10 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSectionFilter('all');
              inputRef.current?.focus();
            }}
            aria-label="ล้างคำค้นหา"
            title="ล้างคำค้นหา"
            className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {hasQuery && searchResult && (
        <div className="space-y-3">
          {/* Summary line: shows explicitly which sections contain matches */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="font-bold text-[var(--text-primary)]">
                พบทั้งหมด {searchResult.totalCount.toLocaleString('th-TH')} รายการ
              </span>
              {matchedSectionNames.length > 0 && (
                <span>
                  ในส่วน:{' '}
                  <strong className="text-[var(--accent-text)]">
                    {matchedSectionNames
                      .map((s) => `${s.label} (${searchResult.counts[s.id]})`)
                      .join(' • ')}
                  </strong>
                </span>
              )}
            </div>

            {(isIndexingQuran || encLoading) && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                {isIndexingQuran
                  ? `กำลังค้นหาในอัลกุรอาน (${quranLoadingCount}/114 ซูเราะฮ์)...`
                  : 'กำลังโหลดคลังฮะดีษ...'}
              </span>
            )}
          </div>

          {/* Clickable Section Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSectionFilter('all')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                sectionFilter === 'all'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
              }`}
            >
              <span>ทั้งหมด</span>
              <span className="rounded-md bg-black/10 px-1.5 py-0.5 text-[10px] tabular-nums">
                {searchResult.totalCount}
              </span>
            </button>

            {GLOBAL_SEARCH_SECTIONS.map((sec) => {
              const count = searchResult.counts[sec.id];
              const active = sectionFilter === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSectionFilter(sec.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : count > 0
                        ? 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                        : 'border-[var(--border-color)]/60 bg-[var(--bg-subtle)]/50 text-[var(--text-muted)]'
                  }`}
                >
                  <SectionIcon section={sec.id} />
                  <span>{sec.label}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : count > 0
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Results List */}
          {visibleHits.length > 0 ? (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {visibleHits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => handleOpenHit(hit)}
                  className="group flex w-full items-start justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/80 p-3 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]/70"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${SECTION_BADGE_STYLES[hit.section]}`}
                      >
                        <SectionIcon section={hit.section} />
                        {hit.sectionLabel}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        {hit.subLabel}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">
                      {hit.title}
                    </div>
                    {hit.arabicSnippet && (
                      <div
                        dir="rtl"
                        className="font-arabic-hadith line-clamp-1 text-base text-[var(--text-secondary)]"
                      >
                        {hit.arabicSnippet}
                      </div>
                    )}
                    {hit.snippet && (
                      <p className="font-thai m-0 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {hit.snippet}
                      </p>
                    )}
                  </div>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent)]" />
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] px-4 py-6 text-center text-xs text-[var(--text-muted)]">
              {isIndexingQuran || encLoading
                ? 'กำลังค้นหาในข้อมูลทั้งหมด...'
                : `ไม่พบคำว่า "${query.trim()}" ใน${
                    sectionFilter === 'all'
                      ? 'ส่วนใดของแอป'
                      : GLOBAL_SEARCH_SECTIONS.find((s) => s.id === sectionFilter)
                          ?.label ?? 'ส่วนนี้'
                  }`}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
