import React, { useEffect, useMemo, useState } from 'react';
import { getMushafQcfPages } from '../../lib/dataLoader';
import { cleanPlainArabicForSelect, toArabicIndicDigits } from '../../lib/islamicSymbols';
import { ensureQcfPageFont, getQcfFontFamily, isQcfPageFontLoaded } from '../../lib/qcfFontLoader';
import {
  type QcfGlyphWord,
  buildQcfAyahIndex,
  resolveQuranRefQcfItems,
} from '../../lib/qcfUtils';
import type { AyahData } from '../../types/models';

let qcfIndexCache: Map<string, QcfGlyphWord[]> | null = null;
let qcfIndexPromise: Promise<Map<string, QcfGlyphWord[]>> | null = null;

function loadSharedQcfAyahIndex(): Promise<Map<string, QcfGlyphWord[]>> {
  if (qcfIndexCache) return Promise.resolve(qcfIndexCache);
  if (qcfIndexPromise) return qcfIndexPromise;

  qcfIndexPromise = getMushafQcfPages()
    .then((pages) => {
      const idx = buildQcfAyahIndex(pages);
      qcfIndexCache = idx;
      return idx;
    })
    .finally(() => {
      qcfIndexPromise = null;
    });

  return qcfIndexPromise;
}

interface QuranQcfTextProps {
  surah: number;
  ayahs: AyahData[];
  startWord?: number;
  endWord?: number;
  fontSize?: number;
  className?: string;
}

export function QuranQcfText({
  surah,
  ayahs,
  startWord,
  endWord,
  fontSize,
  className,
}: QuranQcfTextProps) {
  const [ayahIndex, setAyahIndex] = useState<Map<string, QcfGlyphWord[]> | null>(
    () => qcfIndexCache
  );
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    if (ayahIndex) return;
    let active = true;
    loadSharedQcfAyahIndex()
      .then((idx) => {
        if (!active) return;
        setAyahIndex(idx);
      })
      .catch(() => {
        // Keep fallback text if QCF index fails to load
      });
    return () => {
      active = false;
    };
  }, [ayahIndex]);

  const resolved = useMemo(() => {
    if (!ayahIndex) return null;
    return resolveQuranRefQcfItems(surah, ayahs, ayahIndex, startWord, endWord);
  }, [ayahIndex, surah, ayahs, startWord, endWord]);

  const neededPagesKey = resolved ? resolved.neededPages.join(',') : '';

  useEffect(() => {
    if (!resolved || resolved.neededPages.length === 0) return;
    const unloaded = resolved.neededPages.filter((p) => !isQcfPageFontLoaded(p));
    if (unloaded.length === 0) return;

    let active = true;
    Promise.all(unloaded.map((p) => ensureQcfPageFont(p).catch(() => '')))
      .then(() => {
        if (active) setFontTick((n) => n + 1);
      });
    return () => {
      active = false;
    };
  }, [resolved, neededPagesKey]);

  const allQcfReady =
    fontTick >= 0 &&
    Boolean(resolved && resolved.items.length > 0) &&
    resolved!.items.every(
      (it) => it.words.length > 0 && it.words.every((w) => isQcfPageFontLoaded(w.page))
    );

  const containerClass =
    className ?? 'text-right leading-[2.2] text-[var(--text-primary)] select-text';
  const containerStyle = fontSize ? { fontSize: `${fontSize}px` } : undefined;

  if (allQcfReady && resolved) {
    return (
      <div dir="rtl" className={containerClass} style={containerStyle}>
        {resolved.items.map((item, itemIdx) => (
          <React.Fragment key={item.ayahNumber}>
            {itemIdx > 0 ? ' ' : ''}
            {item.showLeadingEllipsis && (
              <span className="font-arabic text-[var(--text-muted)]">... </span>
            )}
            {item.words.map((w, wIdx) => (
              <React.Fragment key={`${item.ayahNumber}-${wIdx}`}>
                {wIdx > 0 ? ' ' : ''}
                <span
                  className={w.isEnd ? 'text-[var(--ayah-marker)]' : undefined}
                  style={{
                    fontFamily: `"${getQcfFontFamily(w.page)}", "UthmanicHafs", serif`,
                  }}
                >
                  {w.code}
                </span>
              </React.Fragment>
            ))}
            {item.showTrailingEllipsis && (
              <span className="font-arabic text-[var(--text-muted)]"> ...</span>
            )}
          </React.Fragment>
        ))}
      </div>
    );
  }

  // Transient clean fallback while QCF index or page .woff2 font is loading
  const isPartialFallback =
    ayahs.length === 1 && startWord !== undefined && endWord !== undefined;

  if (isPartialFallback) {
    const ayah = ayahs[0];
    const allWords =
      ayah.words && ayah.words.length > 0
        ? ayah.words
        : ayah.arabic.trim().split(/\s+/).filter(Boolean);
    const sW = Math.max(0, Math.min(allWords.length, startWord!));
    const eW = Math.max(sW, Math.min(allWords.length, endWord!));
    const slicedText = cleanPlainArabicForSelect(allWords.slice(sW, eW).join(' '));
    return (
      <div
        dir="rtl"
        className={`font-arabic ${containerClass}`}
        style={containerStyle}
      >
        {sW > 0 ? '... ' : ''}
        {slicedText}
        {eW < allWords.length ? ' ...' : ''}
        {eW >= allWords.length && (
          <>
            {' '}
            <span className="islamic-inline-ar mx-0.5 text-[var(--gold)]">
              {'\uFD3F'}
              {toArabicIndicDigits(ayah.number)}
              {'\uFD3E'}
            </span>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className={`font-arabic ${containerClass}`}
      style={containerStyle}
    >
      {ayahs.map((ayah, aIdx) => (
        <React.Fragment key={ayah.number}>
          {aIdx > 0 ? ' ' : ''}
          {cleanPlainArabicForSelect(ayah.arabic)}{' '}
          <span className="islamic-inline-ar mx-0.5 text-[var(--gold)]">
            {'\uFD3F'}
            {toArabicIndicDigits(ayah.number)}
            {'\uFD3E'}
          </span>
        </React.Fragment>
      ))}
    </div>
  );
}
