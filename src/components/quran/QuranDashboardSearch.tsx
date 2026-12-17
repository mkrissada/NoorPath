import { BookOpen, BookText, Loader2, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSurah, getTafsirIbnKathirTh } from '../../lib/dataLoader';
import { runGlobalAppSearch, type GlobalSearchHit } from '../../lib/globalSearch';
import { parseSurahAyahQuery } from '../../lib/surahSearch';
import { filterSurahsByQuery } from '../../lib/ytRecitations';
import type {
  SurahMeta,
  SurahPayload,
  TafsirIbnKathirDataset,
} from '../../types/models';
import { SurahAyahJumpCard } from '../shared/SurahAyahJumpCard';

interface QuranDashboardSearchProps {
  surahsIndex: SurahMeta[];
  onJumpToReader: (surah: number, ayah?: number) => void;
  onJumpToMushaf: (target: { surah?: number; ayah?: number; page?: number }) => void;
  onJumpToTafsir?: (target?: { articleId?: string; surah?: number; ayah?: number }) => void;
}

export function QuranDashboardSearch({
  surahsIndex,
  onJumpToReader,
  onJumpToMushaf,
  onJumpToTafsir,
}: QuranDashboardSearchProps) {
  const [query, setQuery] = useState('');
  const [loadedSurahs, setLoadedSurahs] = useState<SurahPayload[]>([]);
  const [ibnKathirDataset, setIbnKathirDataset] =
    useState<TafsirIbnKathirDataset | null>(null);
  const [quranLoadingCount, setQuranLoadingCount] = useState(0);

  const quranLoadStartedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const trimmedQuery = query.trim();
  const hasQuery = trimmedQuery.length > 0;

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

  const surahAyahLookup = useMemo(
    () => parseSurahAyahQuery(query, surahsIndex),
    [query, surahsIndex]
  );

  const quickSurahMatches = useMemo(() => {
    if (!hasQuery || surahAyahLookup.kind === 'valid') return [];
    return filterSurahsByQuery(surahsIndex, trimmedQuery).slice(0, 6);
  }, [hasQuery, surahAyahLookup.kind, surahsIndex, trimmedQuery]);

  const quranTextHits = useMemo(() => {
    if (!hasQuery) return [];
    const res = runGlobalAppSearch(
      query,
      {
        surahsIndex,
        loadedSurahs,
        ibnKathirDataset,
        nawawiItems: [],
        hadeethEncItems: [],
        hadeethCategories: [],
        athkarDataset: null,
        quranNotes: [],
        hadithNotes: [],
        bookmarks: [],
        awammEntries: [],
      },
      { maxPerSection: 20 }
    );
    return res.sections.quran.filter((hit) => hit.subLabel !== 'ซูเราะฮ์');
  }, [hasQuery, query, surahsIndex, loadedSurahs, ibnKathirDataset]);

  const isIndexingQuran =
    hasQuery && quranLoadingCount > 0 && quranLoadingCount < 114;

  const handleOpenHit = (hit: GlobalSearchHit) => {
    const target = hit.target;
    if (target.kind === 'quran') {
      onJumpToReader(target.surah, target.ayah);
    } else if (target.kind === 'tafsir') {
      onJumpToTafsir?.({
        articleId: target.articleId,
        surah: target.surah,
        ayah: target.ayah,
      });
    }
  };

  return (
    <section
      aria-label="ค้นหาในอัลกุรอาน"
      className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 shadow-[var(--shadow-card)] space-y-3"
    >
      <div className="relative flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] focus-within:border-[var(--accent)]">
        <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-muted)]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && surahAyahLookup.kind === 'valid') {
              e.preventDefault();
              onJumpToReader(surahAyahLookup.surah.number, surahAyahLookup.ayah);
            }
          }}
          placeholder="ค้นหาอัลกุรอาน: ซูเราะฮ์:อายะฮ์ (เช่น 2:255), ชื่อซูเราะฮ์ (ไทย/EN/อาหรับ) หรือคำในคำแปล/ตัฟซีร..."
          className="w-full bg-transparent py-2.5 pl-10 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="ล้างคำค้นหาอัลกุรอาน"
            title="ล้างคำค้นหา"
            className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {hasQuery && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">
              ผลการค้นหาอัลกุรอาน ({quickSurahMatches.length + quranTextHits.length})
            </span>
            {isIndexingQuran && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                กำลังค้นหาในอัลกุรอาน ({quranLoadingCount}/114 ซูเราะฮ์)...
              </span>
            )}
          </div>

          <SurahAyahJumpCard
            lookup={surahAyahLookup}
            onJumpToQuran={(surah, ayah) => onJumpToReader(surah, ayah)}
            onJumpToMushaf={(surah, ayah) => onJumpToMushaf({ surah, ayah })}
          />

          {quickSurahMatches.length > 0 && (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {quickSurahMatches.map((s) => (
                <div
                  key={`surah-${s.number}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/80 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                      {s.number}. {s.nameTh}{' '}
                      <span className="font-normal text-[var(--text-muted)]">
                        ({s.nameEn})
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-muted)]">
                      {s.meaningTh} • {s.ayahCount} อายะฮ์
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onJumpToReader(s.number, 1)}
                      className="rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                    >
                      คำแปล
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToMushaf({ surah: s.number, ayah: 1 })}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      มุศฮัฟ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {quranTextHits.length > 0 ? (
            <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
              {quranTextHits.map((hit) => {
                const qTarget = hit.target.kind === 'quran' ? hit.target : null;
                return (
                  <div
                    key={hit.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/80 p-3 space-y-1.5 transition-colors hover:border-[var(--accent)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                          <BookOpen className="h-3 w-3" />
                          {hit.subLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpenHit(hit)}
                          className="truncate text-left text-xs sm:text-sm font-bold text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                        >
                          {hit.title}
                        </button>
                      </div>

                      {qTarget ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onJumpToReader(qTarget.surah, qTarget.ayah)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                          >
                            <BookOpen className="h-3 w-3" />
                            <span>คำแปล</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToMushaf({ surah: qTarget.surah, ayah: qTarget.ayah })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                          >
                            <BookText className="h-3 w-3 text-[var(--accent)]" />
                            <span>มุศฮัฟ</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenHit(hit)}
                          className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)]"
                        >
                          เปิดอ่าน
                        </button>
                      )}
                    </div>

                    {hit.arabicSnippet && (
                      <div
                        dir="rtl"
                        className="font-arabic line-clamp-1 text-base text-[var(--text-secondary)]"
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
                );
              })}
            </div>
          ) : (
            quickSurahMatches.length === 0 &&
            surahAyahLookup.kind === 'none' && (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] px-4 py-5 text-center text-xs text-[var(--text-muted)]">
                {isIndexingQuran
                  ? 'กำลังค้นหาในตัวบทและคำแปลอัลกุรอานทั้งหมด...'
                  : `ไม่พบ "${trimmedQuery}" ในอัลกุรอาน`}
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}
