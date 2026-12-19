import { AlertTriangle, BookOpen, ScrollText } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  type ArticleBlock,
  type TextAlign,
  extractQuranSurahsFromBlocks,
  hasHadithRefs,
  parseArticleContent,
} from '../../lib/articleShortcodes';
import { getHadeethEncFull, getNawawi40, getSurah } from '../../lib/dataLoader';
import { cleanQuranArabicMarks, hasQuranDabtMarks, tokenizeInlineIslamicText } from '../../lib/islamicSymbols';
import type { HadithItem, SurahPayload } from '../../types/models';
import { QuranQcfText } from './QuranQcfText';

interface ArticleContentRendererProps {
  content: string;
  thaiFontSize: number;
  arabicFontSize: number;
  interactive?: boolean;
  compact?: boolean;
}

function renderTokenizedSegment(segment: string, keyPrefix: string): React.ReactNode {
  const tokens = tokenizeInlineIslamicText(segment);
  if (tokens.length === 0) return segment;
  if (tokens.length === 1 && tokens[0].kind === 'text') return tokens[0].text;
  return tokens.map((tok, i) => {
    if (tok.kind === 'symbol') {
      return (
        <span key={`${keyPrefix}-s-${i}`} dir="rtl" className="islamic-symbol">
          {tok.text}
        </span>
      );
    }
    if (tok.kind === 'arabic-inline') {
      const isMushaf = hasQuranDabtMarks(tok.text);
      return (
        <bdi
          key={`${keyPrefix}-a-${i}`}
          dir="rtl"
          className={isMushaf ? 'mushaf-inline-ar' : 'islamic-inline-ar'}
        >
          {cleanQuranArabicMarks(tok.text)}
        </bdi>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${i}`}>{tok.text}</React.Fragment>;
  });
}

const RICH_INLINE_RE =
  /(`[^`\n]+`|\*\*(?:[^*\n]|`[^`\n]+`)+\*\*|\*(?:[^*\n]|\*\*[^*\n]+\*\*|`[^`\n]+`)+\*)/g;

function renderRichInlineRecursive(text: string, keyPrefix: string): React.ReactNode {
  const parts = text.split(RICH_INLINE_RE);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <span
          key={key}
          className="inline rounded-md border border-[var(--border-color)]/80 bg-[var(--bg-subtle)]/70 px-1.5 py-0.5 text-[0.95em]"
        >
          {renderTokenizedSegment(part.slice(1, -1), `c-${key}`)}
        </span>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-bold text-[var(--text-primary)]">
          {renderRichInlineRecursive(part.slice(2, -2), `b-${key}`)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic">
          {renderRichInlineRecursive(part.slice(1, -1), `i-${key}`)}
        </em>
      );
    }
    return (
      <React.Fragment key={key}>
        {renderTokenizedSegment(part, `p-${key}`)}
      </React.Fragment>
    );
  });
}

export function renderRichInlineText(text: string): React.ReactNode {
  return renderRichInlineRecursive(text, 'r');
}

export function ArticleContentRenderer({
  content,
  thaiFontSize,
  arabicFontSize,
  interactive = true,
  compact = false,
}: ArticleContentRendererProps) {
  const { surahsIndex, jumpToReader, jumpToHadith } = useApp();

  const blocks = useMemo(() => parseArticleContent(content), [content]);
  const referencedSurahs = useMemo(() => extractQuranSurahsFromBlocks(blocks), [blocks]);
  const hadithNeed = useMemo(() => hasHadithRefs(blocks), [blocks]);

  const [surahMap, setSurahMap] = useState<Map<number, SurahPayload>>(() => new Map());
  const [loadingSurahs, setLoadingSurahs] = useState<Set<number>>(() => new Set());

  const [nawawiItems, setNawawiItems] = useState<HadithItem[] | null>(null);
  const [hadeethEncItems, setHadeethEncItems] = useState<HadithItem[] | null>(null);
  const [loadingNawawi, setLoadingNawawi] = useState(false);
  const [loadingHadeethEnc, setLoadingHadeethEnc] = useState(false);

  const surahMetaMap = useMemo(() => {
    const map = new Map<number, (typeof surahsIndex)[number]>();
    for (const s of surahsIndex) map.set(s.number, s);
    return map;
  }, [surahsIndex]);

  useEffect(() => {
    const missing = referencedSurahs.filter((s) => !surahMap.has(s));
    if (missing.length === 0) return;

    let active = true;
    setLoadingSurahs((prev) => {
      const next = new Set(prev);
      for (const s of missing) next.add(s);
      return next;
    });

    Promise.all(
      missing.map(async (s) => {
        try {
          const payload = await getSurah(s);
          return { s, payload };
        } catch {
          return null;
        }
      })
    ).then((results) => {
      if (!active) return;
      setSurahMap((prev) => {
        const next = new Map(prev);
        for (const r of results) {
          if (r) next.set(r.s, r.payload);
        }
        return next;
      });
      setLoadingSurahs((prev) => {
        const next = new Set(prev);
        for (const s of missing) next.delete(s);
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [referencedSurahs, surahMap]);

  useEffect(() => {
    if (!hadithNeed.nawawi40 || nawawiItems !== null) return;
    let active = true;
    setLoadingNawawi(true);
    getNawawi40()
      .then((items) => {
        if (!active) return;
        setNawawiItems(items);
        setLoadingNawawi(false);
      })
      .catch(() => {
        if (!active) return;
        setNawawiItems([]);
        setLoadingNawawi(false);
      });
    return () => {
      active = false;
    };
  }, [hadithNeed.nawawi40, nawawiItems]);

  useEffect(() => {
    if (!hadithNeed.hadeethenc || hadeethEncItems !== null) return;
    let active = true;
    setLoadingHadeethEnc(true);
    getHadeethEncFull()
      .then((items) => {
        if (!active) return;
        setHadeethEncItems(items);
        setLoadingHadeethEnc(false);
      })
      .catch(() => {
        if (!active) return;
        setHadeethEncItems([]);
        setLoadingHadeethEnc(false);
      });
    return () => {
      active = false;
    };
  }, [hadithNeed.hadeethenc, hadeethEncItems]);

  const nawawiMap = useMemo(() => {
    const map = new Map<string, HadithItem>();
    for (const item of nawawiItems ?? []) {
      map.set(item.id, item);
      map.set(String(item.number), item);
    }
    return map;
  }, [nawawiItems]);

  const hadeethEncMap = useMemo(() => {
    const map = new Map<string, HadithItem>();
    for (const item of hadeethEncItems ?? []) {
      map.set(item.id, item);
      map.set(String(item.number), item);
    }
    return map;
  }, [hadeethEncItems]);

  const effectiveThaiSize = compact ? Math.max(13, thaiFontSize - 2) : Math.max(15, thaiFontSize);
  const effectiveArabicSize = compact
    ? Math.max(18, Math.min(32, arabicFontSize - 4))
    : Math.max(22, Math.min(40, arabicFontSize));

  if (blocks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-6 text-center text-xs sm:text-sm text-[var(--text-muted)]">
        ยังไม่มีเนื้อหาบทความ — พิมพ์เนื้อหาหรือกดปุ่ม “แทรกอายะฮ์ / ฮะดีษ” เพื่อเริ่มต้น
      </div>
    );
  }

  const renderBlocks = (
    blockList: ArticleBlock[],
    keyPrefix: string,
    parentAlign?: TextAlign
  ): React.ReactNode =>
    blockList.map((block, idx) => {
      const key = `${keyPrefix}-${idx}`;

      if (block.type === 'aligned') {
        const alignClass =
          block.align === 'center'
            ? 'text-center'
            : block.align === 'right'
              ? 'text-right'
              : 'text-left';
        return (
          <div key={key} className={`space-y-4 ${alignClass}`}>
            {renderBlocks(block.blocks, key, block.align)}
          </div>
        );
      }

      if (block.type === 'heading') {
        if (block.level === 2) {
          return (
            <h3
              key={key}
              className="font-thai m-0 pt-2 text-lg sm:text-xl font-bold leading-snug text-[var(--accent-text)]"
            >
              {renderRichInlineText(block.text)}
            </h3>
          );
        }
        return (
          <h4
            key={key}
            className="font-thai m-0 pt-1 font-bold leading-snug text-[var(--text-primary)]"
            style={{ fontSize: `${effectiveThaiSize + 2}px` }}
          >
            {renderRichInlineText(block.text)}
          </h4>
        );
      }

      if (block.type === 'arabic') {
        const useMushaf = Boolean(block.mushaf || hasQuranDabtMarks(block.text));
        return (
          <div
            key={key}
            dir="rtl"
            className={`${useMushaf ? 'mushaf-arabic-block' : 'tafsir-arabic'} rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/85 px-4 py-3.5 whitespace-pre-line`}
            style={{ fontSize: `${Math.max(20, effectiveArabicSize - 2)}px` }}
          >
            {cleanQuranArabicMarks(block.text)}
          </div>
        );
      }

      if (block.type === 'divider') {
        return (
          <hr
            key={key}
            className="my-2 border-0 border-t border-[var(--border-color)]"
          />
        );
      }

      if (block.type === 'table') {
        const getAlignClass = (align: 'left' | 'center' | 'right') =>
          align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
        return (
          <div
            key={key}
            className="overflow-x-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)] shadow-xs"
          >
            <table
              className="font-thai w-full min-w-[520px] border-collapse"
              style={{ fontSize: `${Math.max(13, effectiveThaiSize - 1)}px` }}
            >
              <thead>
                <tr className="border-b border-[var(--border-color)] bg-[var(--bg-subtle)]/75">
                  {block.headers.map((header, cIdx) => (
                    <th
                      key={`${key}-h-${cIdx}`}
                      className={`px-3.5 py-2.5 font-bold leading-snug text-[var(--text-primary)] align-top ${getAlignClass(block.alignments[cIdx] ?? 'left')}`}
                    >
                      {renderRichInlineText(header)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr
                    key={`${key}-r-${rIdx}`}
                    className={`border-b border-[var(--border-color)]/60 last:border-b-0 ${
                      rIdx % 2 === 1 ? 'bg-[var(--bg-surface)]/55' : ''
                    }`}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={`${key}-c-${rIdx}-${cIdx}`}
                        className={`px-3.5 py-2.5 leading-relaxed text-[var(--text-primary)] align-top ${getAlignClass(block.alignments[cIdx] ?? 'left')}`}
                      >
                        {renderRichInlineText(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      if (block.type === 'ordered-list-item') {
        const flexAlign =
          parentAlign === 'center'
            ? 'justify-center'
            : parentAlign === 'right'
              ? 'justify-end'
              : '';
        return (
          <div
            key={key}
            className={`font-thai flex items-start gap-2.5 pl-2 leading-relaxed text-[var(--text-primary)] ${flexAlign}`}
            style={{ fontSize: `${effectiveThaiSize}px` }}
          >
            <span className="mt-0.5 shrink-0 font-bold tabular-nums text-[var(--accent-text)]">
              {block.order}.
            </span>
            <span className="whitespace-pre-line">{renderRichInlineText(block.text)}</span>
          </div>
        );
      }

      if (block.type === 'list-item') {
        const flexAlign =
          parentAlign === 'center'
            ? 'justify-center'
            : parentAlign === 'right'
              ? 'justify-end'
              : '';
        return (
          <div
            key={key}
            className={`font-thai flex items-start gap-2.5 ${block.indent ? 'pl-7' : 'pl-2'} leading-relaxed text-[var(--text-primary)] ${flexAlign}`}
            style={{ fontSize: `${effectiveThaiSize}px` }}
          >
            <span className="mt-0.5 shrink-0 font-bold text-[var(--accent)]">•</span>
            <span className="whitespace-pre-line">{renderRichInlineText(block.text)}</span>
          </div>
        );
      }

      if (block.type === 'quote') {
        return (
          <blockquote
            key={key}
            className="font-thai m-0 rounded-r-xl border-l-4 border-[var(--gold)] bg-[var(--gold-soft)]/35 px-4 py-2.5 leading-relaxed text-[var(--text-primary)] whitespace-pre-line"
            style={{ fontSize: `${effectiveThaiSize}px` }}
          >
            {renderRichInlineText(block.text)}
          </blockquote>
        );
      }

      if (block.type === 'image') {
        return (
          <figure
            key={key}
            className="m-0 overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2 sm:p-3 text-center"
          >
            <img
              src={block.src}
              alt={block.alt ?? 'ภาพประกอบบทความ'}
              className="mx-auto max-h-[480px] w-auto max-w-full rounded-xl object-contain"
              loading="lazy"
            />
            {block.alt && (
              <figcaption className="font-thai mt-2 text-xs text-[var(--text-muted)]">
                {block.alt}
              </figcaption>
            )}
          </figure>
        );
      }

      if (block.type === 'quran-ref') {
        const payload = surahMap.get(block.surah);
        const meta = surahMetaMap.get(block.surah) ?? payload?.metadata;
        const isLoading = loadingSurahs.has(block.surah) && !payload;
        const refLabel =
          block.fromAyah === block.toAyah
            ? `${block.surah}:${block.fromAyah}`
            : `${block.surah}:${block.fromAyah}–${block.toAyah}`;

        if (isLoading) {
          return (
            <div
              key={key}
              className="rounded-2xl border border-[var(--gold)]/40 bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-muted)]"
            >
              กำลังโหลดอายะฮ์อัลกุรอาน ({refLabel})...
            </div>
          );
        }

        const ayahs =
          payload?.ayahs.filter(
            (a) => a.number >= block.fromAyah && a.number <= block.toAyah
          ) ?? [];
        const expectedCount = block.toAyah - block.fromAyah + 1;
        const hasMissing =
          !payload || ayahs.length === 0 || ayahs.length < expectedCount;

        if (ayahs.length === 0) {
          return (
            <div
              key={key}
              className="flex items-start gap-2.5 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 text-xs sm:text-sm text-[var(--text-primary)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <div className="font-bold">
                  ไม่พบอายะฮ์ที่ {block.fromAyah}
                  {block.toAyah > block.fromAyah ? `–${block.toAyah}` : ''} ในซูเราะฮ์ที่{' '}
                  {block.surah}
                  {meta ? ` (${meta.nameTh})` : ''}
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                  แท็กอ้างอิง: <code>{block.raw}</code>
                  {meta ? ` — ซูเราะฮ์นี้มีทั้งหมด ${meta.ayahCount} อายะฮ์` : ''}
                </div>
              </div>
            </div>
          );
        }

        const hasArabicSlice =
          block.startWord !== undefined &&
          block.endWord !== undefined &&
          ayahs.length === 1;
        const isPartialDisplay = hasArabicSlice || Boolean(block.customThai);
        const displayRefLabel = isPartialDisplay ? `${refLabel} • บางส่วน` : refLabel;

        return (
          <div
            key={key}
            className={`rounded-2xl border border-[var(--gold)]/45 bg-[var(--bg-elevated)] text-left shadow-xs ${
              compact ? 'p-3 space-y-2' : 'p-4 sm:p-5 space-y-3'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--gold)]" />
                  ซูเราะฮ์{meta?.nameTh ?? `ที่ ${block.surah}`} ({displayRefLabel})
                </span>
                {meta?.nameAr && (
                  <span className="font-arabic text-base text-[var(--text-secondary)]">
                    {meta.nameAr}
                  </span>
                )}
              </div>

              {interactive && (
                <button
                  type="button"
                  onClick={() => jumpToReader(block.surah, block.fromAyah)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
                >
                  เปิดในอัลกุรอาน →
                </button>
              )}
            </div>

            {hasMissing && (
              <div className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  ช่วง {refLabel} เกินจำนวนอายะฮ์ทั้งหมดของซูเราะฮ์ ({meta?.ayahCount ?? '?'} อายะฮ์)
                </span>
              </div>
            )}

            <div className="space-y-3">
              <QuranQcfText
                surah={block.surah}
                ayahs={ayahs}
                startWord={hasArabicSlice ? block.startWord : undefined}
                endWord={hasArabicSlice ? block.endWord : undefined}
                fontSize={effectiveArabicSize}
              />

              <p
                className="font-thai m-0 border-t border-[var(--border-color)]/70 pt-3 leading-relaxed text-[var(--text-secondary)]"
                style={{ fontSize: `${effectiveThaiSize}px` }}
              >
                {block.customThai ? (
                  <>
                    <span className="mr-1 font-bold tabular-nums text-[var(--accent-text)]">
                      ({ayahs[0].number})
                    </span>
                    {block.customThai}
                  </>
                ) : (
                  ayahs.map((ayah, aIdx) => (
                    <React.Fragment key={ayah.number}>
                      {aIdx > 0 ? ' ' : ''}
                      <span className="mr-1 font-bold tabular-nums text-[var(--accent-text)]">
                        ({ayah.number})
                      </span>
                      {ayah.translations.th_kfgqpc || ayah.translations.th_rowwad}
                    </React.Fragment>
                  ))
                )}
              </p>

              <div className="font-thai text-right text-xs font-semibold text-[var(--text-muted)]">
                {meta?.nameTh ?? `ซูเราะฮ์ที่ ${block.surah}`} ({displayRefLabel})
              </div>
            </div>
          </div>
        );
      }

      if (block.type === 'hadith-ref') {
        const isLoading =
          block.collection === 'nawawi40' ? loadingNawawi && !nawawiItems : loadingHadeethEnc && !hadeethEncItems;
        const item =
          block.collection === 'nawawi40'
            ? nawawiMap.get(block.id)
            : hadeethEncMap.get(block.id);

        if (isLoading) {
          return (
            <div
              key={key}
              className="rounded-2xl border border-[var(--accent)]/35 bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-muted)]"
            >
              กำลังโหลดข้อมูลฮะดีษ ({block.raw})...
            </div>
          );
        }

        if (!item) {
          return (
            <div
              key={key}
              className="flex items-start gap-2.5 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 text-xs sm:text-sm text-[var(--text-primary)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <div className="font-bold">ไม่พบข้อมูลฮะดีษที่อ้างอิง</div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                  แท็กอ้างอิง: <code>{block.raw}</code>
                </div>
              </div>
            </div>
          );
        }

        const colLabel =
          item.collection === 'nawawi40'
            ? `อัล-อัรบะอูน อัน-นะวะวีย์ • ข้อที่ ${item.number}`
            : `สารานุกรมฮะดีษ • #${item.id}`;

        return (
          <div
            key={key}
            className={`rounded-2xl border border-[var(--accent)]/35 bg-[var(--bg-elevated)] text-left shadow-xs ${
              compact ? 'p-3 space-y-2' : 'p-4 sm:p-5 space-y-3'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                  <ScrollText className="h-3.5 w-3.5" />
                  {colLabel}
                </span>
                {item.gradeTh && (
                  <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                    {item.gradeTh}
                  </span>
                )}
              </div>

              {interactive && (
                <button
                  type="button"
                  onClick={() => jumpToHadith(item.collection, item.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
                >
                  เปิดในหมวดฮะดีษ →
                </button>
              )}
            </div>

            {item.titleTh && (
              <div className="font-thai text-sm sm:text-base font-bold text-[var(--text-primary)]">
                {item.titleTh}
              </div>
            )}

            {item.arabic && (
              <div
                dir="rtl"
                className="font-hadith rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/80 px-4 py-3 text-right text-[var(--text-primary)]"
                style={{ fontSize: `${Math.max(20, effectiveArabicSize - 2)}px` }}
              >
                {item.arabic}
              </div>
            )}

            {item.thaiText && (
              <p
                className="font-thai m-0 leading-relaxed whitespace-pre-line text-[var(--text-secondary)]"
                style={{ fontSize: `${effectiveThaiSize}px` }}
              >
                {item.thaiText}
              </p>
            )}

            {item.takhrijTh && (
              <div className="font-thai text-xs text-[var(--text-muted)]">
                อ้างอิง: {item.takhrijTh}
              </div>
            )}
          </div>
        );
      }

      return (
        <p
          key={key}
          className="font-thai m-0 leading-relaxed whitespace-pre-line text-[var(--text-primary)]"
          style={{ fontSize: `${effectiveThaiSize}px` }}
        >
          {renderRichInlineText(block.text)}
        </p>
      );
    });

  return <div className={compact ? 'space-y-2' : 'space-y-4'}>{renderBlocks(blocks, 'b')}</div>;
}
