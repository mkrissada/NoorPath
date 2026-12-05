import {
  ArrowUpRight,
  BookOpen,
  BookText,
  Brain,
  ChevronDown,
  ChevronUp,
  GitCompareArrows,
  Layers,
  Loader2,
  SunMoon,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { analyzeAthkarGroups } from '../../lib/athkarGroups';
import {
  athkarItemKey,
  expandQuranRefs,
  getEffectiveAthkarMemoryStatus,
  loadAthkarStats,
  saveAthkarStats,
  syncAthkarMemoryStatusForQuranRefs,
  syncAthkarMemoryStatusForSiblings,
  updateAthkarMemoryStatus,
} from '../../lib/athkarStats';
import { getAthkarDataset, getMushafQcfPages } from '../../lib/dataLoader';
import {
  ensureQcfPageFont,
  getQcfFontFamily,
  isQcfPageFontLoaded,
} from '../../lib/qcfFontLoader';
import { buildQcfAyahIndex, resolveAthkarItemQcf } from '../../lib/qcfUtils';
import type {
  AthkarDataset,
  AthkarItem,
  AthkarMemoryStatus,
  AthkarStatsState,
  MaskMode,
  QcfPageData,
} from '../../types/models';
import { WordMasker } from '../shared/WordMasker';

type AthkarHifzViewMode = 'shared' | 'pairs' | 'all_day' | 'categories';

const MASK_MODES: Array<{ id: MaskMode; label: string }> = [
  { id: 'full', label: 'แสดงเต็ม' },
  { id: 'first-words', label: '3 คำแรก' },
  { id: 'first-letter', label: 'ตัวอักษรแรก' },
  { id: 'cloze-50', label: 'ซ่อน 50%' },
  { id: 'hidden', label: 'ซ่อนทั้งหมด' },
];

const MEMORY_LEVELS: Array<{
  id: AthkarMemoryStatus;
  label: string;
  activeClass: string;
}> = [
  {
    id: 'learning',
    label: 'กำลังฝึก',
    activeClass: 'border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-primary)]',
  },
  {
    id: 'review',
    label: 'ทบทวน',
    activeClass: 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]',
  },
  {
    id: 'memorized',
    label: 'จำขึ้นใจ',
    activeClass: 'border-[var(--accent)] bg-[var(--accent)] text-white',
  },
];

function stripLeadingIstiadhah(arabic: string): { hasIstiadhah: boolean; body: string } {
  const prefix = 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ';
  const trimmed = arabic.trimStart();
  if (trimmed.startsWith(prefix)) {
    return { hasIstiadhah: true, body: trimmed.slice(prefix.length).trim() };
  }
  return { hasIstiadhah: false, body: arabic.trim() };
}

export function AthkarHifzPanel() {
  const { settings, hifzProgress, setHifzStatusBatch, setActiveTab, jumpToMushaf } =
    useApp();

  const [dataset, setDataset] = useState<AthkarDataset | null>(null);
  const [qcfPages, setQcfPages] = useState<QcfPageData[] | null>(null);
  const [qcfFontTick, setQcfFontTick] = useState(0);
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState<AthkarStatsState>(loadAthkarStats);
  const [viewMode, setViewMode] = useState<AthkarHifzViewMode>('shared');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('sabah');
  const [maskMode, setMaskMode] = useState<MaskMode>('cloze-50');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([getAthkarDataset(), getMushafQcfPages().catch(() => null)])
      .then(([data, qcf]) => {
        if (!active) return;
        setDataset(data);
        if (qcf) setQcfPages(qcf);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveAthkarStats(stats);
  }, [stats]);

  const analysis = useMemo(() => analyzeAthkarGroups(dataset), [dataset]);
  const qcfAyahIndex = useMemo(() => buildQcfAyahIndex(qcfPages), [qcfPages]);

  // Preload QCF fonts for all Quranic Athkar items across the dataset
  useEffect(() => {
    if (!dataset || qcfAyahIndex.size === 0) return;
    let active = true;
    const needed = new Set<number>();
    for (const cat of dataset.categories) {
      for (const item of cat.items) {
        const res = resolveAthkarItemQcf(item, qcfAyahIndex);
        for (const p of res.neededPages) needed.add(p);
      }
    }
    const missing = Array.from(needed).filter((p) => !isQcfPageFontLoaded(p));
    if (missing.length === 0) return;

    Promise.all(missing.map((p) => ensureQcfPageFont(p).catch(() => undefined))).then(
      () => {
        if (active) setQcfFontTick((t) => t + 1);
      }
    );
    return () => {
      active = false;
    };
  }, [dataset, qcfAyahIndex]);

  const handleStatusChange = (
    categoryId: string,
    item: AthkarItem,
    status: AthkarMemoryStatus
  ) => {
    const linkedKeys = expandQuranRefs(item.quran_refs);
    setStats((prev) => {
      let next = updateAthkarMemoryStatus(prev, categoryId, item.id, status);
      next = syncAthkarMemoryStatusForSiblings(next, dataset, categoryId, item.id, status);
      return linkedKeys.length > 0
        ? syncAthkarMemoryStatusForQuranRefs(next, dataset, linkedKeys, status)
        : next;
    });
    if (linkedKeys.length > 0) {
      setHifzStatusBatch(linkedKeys, status);
    }
  };

  const renderPracticeItem = (
    categoryId: string,
    item: AthkarItem,
    subtitleBadge?: string,
    autoExpand = false
  ) => {
    const k = athkarItemKey(categoryId, item.id);
    const status = getEffectiveAthkarMemoryStatus(stats, categoryId, item, hifzProgress);
    const isExpanded = expandedKeys[k] ?? autoExpand;
    const similarPair = analysis.pairByKey.get(k);
    const isMorningSide = categoryId === 'sabah';
    const diffIndices = similarPair
      ? isMorningSide
        ? similarPair.morningArabicDiffIndices
        : similarPair.eveningArabicDiffIndices
      : undefined;
    const translitSegs = similarPair
      ? isMorningSide
        ? similarPair.morningTranslitSegments
        : similarPair.eveningTranslitSegments
      : null;
    const thaiSegs = similarPair
      ? isMorningSide
        ? similarPair.morningThaiSegments
        : similarPair.eveningThaiSegments
      : null;
    const diffTextClass = isMorningSide
      ? 'rounded px-0.5 font-bold text-[var(--diff-morning)] bg-[var(--diff-morning-bg)]'
      : 'rounded px-0.5 font-bold text-[var(--diff-evening)] bg-[var(--diff-evening-bg)]';
    const resolvedQcf = resolveAthkarItemQcf(item, qcfAyahIndex);
    const qcfReady =
      qcfFontTick >= 0 &&
      resolvedQcf.segments.length > 0 &&
      resolvedQcf.neededPages.every((p) => isQcfPageFontLoaded(p));

    const { hasIstiadhah, body } = stripLeadingIstiadhah(item.arabic);
    const bodyWords = body.split(/\s+/).filter(Boolean);
    const fullWords = item.arabic.split(/\s+/).filter(Boolean);
    const useStrippedForMask =
      hasIstiadhah && bodyWords.length === resolvedQcf.maskWords.length;
    const maskWords = useStrippedForMask ? bodyWords : fullWords;
    const maskerOffset = fullWords.length - maskWords.length;
    const maskerDiffIndices =
      diffIndices && maskerOffset > 0
        ? new Set(
            Array.from(diffIndices)
              .map((idxDiff) => idxDiff - maskerOffset)
              .filter((idxDiff) => idxDiff >= 0)
          )
        : diffIndices;
    const qcfWords =
      qcfReady && resolvedQcf.maskWords.length === maskWords.length
        ? resolvedQcf.maskWords
        : undefined;

    const mushafTarget =
      item.quran_refs && item.quran_refs[0]
        ? { surah: item.quran_refs[0].surah, ayah: item.quran_refs[0].from }
        : item.qcf_slices && item.qcf_slices[0]
          ? { surah: item.qcf_slices[0].surah, ayah: item.qcf_slices[0].ayah }
          : null;

    return (
      <div
        key={k}
        className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h4 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                {item.title_th || item.arabic.slice(0, 48)}
              </h4>
              {subtitleBadge && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                  {subtitleBadge}
                </span>
              )}
              {item.is_quran && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold-soft)]/70 px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                  <BookOpen className="h-3 w-3 text-[var(--gold)]" />
                  อัลกุรอาน (มุศฮัฟ)
                </span>
              )}
            </div>
            <p className="line-clamp-2 text-xs text-[var(--text-muted)]">
              {thaiSegs
                ? thaiSegs.map((seg, segIdx) =>
                    seg.isDiff ? (
                      <span key={segIdx} className={diffTextClass}>
                        {seg.text}
                      </span>
                    ) : (
                      <Fragment key={segIdx}>{seg.text}</Fragment>
                    )
                  )
                : item.translation_th}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5 text-[11px]">
              {MEMORY_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => handleStatusChange(categoryId, item, lvl.id)}
                  className={`min-h-[30px] rounded-lg border border-transparent px-2 font-semibold transition-colors ${
                    status === lvl.id
                      ? lvl.activeClass
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setExpandedKeys((prev) => ({ ...prev, [k]: !isExpanded }))
              }
              className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
            >
              <Brain className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>{isExpanded ? 'พับ' : 'ซ้อมจำ'}</span>
              {isExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="space-y-3 border-t border-[var(--border-color)] pt-3">
            {hasIstiadhah && (
              <div
                dir="rtl"
                className="font-arabic text-right text-[var(--text-secondary)]"
                style={{ fontSize: `${Math.round(settings.arabicFontSize * 0.78)}px` }}
              >
                أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ
              </div>
            )}

            {maskMode === 'full' && qcfReady && resolvedQcf.segments.length > 0 ? (
              <div
                dir="rtl"
                lang="ar"
                className="space-y-2 rounded-xl bg-[var(--bg-elevated)]/65 p-3.5 text-right leading-[2.2] text-[var(--text-primary)]"
                style={{ fontSize: `${settings.arabicFontSize}px` }}
              >
                {resolvedQcf.segments.map((seg, sIdx) => (
                  <div key={`${seg.surah}-${seg.from}-${sIdx}`}>
                    {seg.ayahs.map((aObj, aIdx) => (
                      <Fragment key={aObj.ayah}>
                        {aIdx > 0 ? ' ' : ''}
                        {aObj.words.map((w, wIdx) => (
                          <Fragment key={wIdx}>
                            {wIdx > 0 ? ' ' : ''}
                            <span
                              className={w.isEnd ? 'text-[var(--ayah-marker)]' : undefined}
                              style={{
                                fontFamily: `"${getQcfFontFamily(w.page)}", "UthmanicHafs", serif`,
                              }}
                            >
                              {w.code}
                            </span>
                          </Fragment>
                        ))}
                      </Fragment>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <WordMasker
                words={maskWords}
                mode={maskMode}
                resetKey={`${k}-${maskMode}`}
                arabicFontSize={settings.arabicFontSize}
                fontClassName={item.is_quran ? 'font-arabic' : 'font-hadith'}
                highlightWordIndices={maskerDiffIndices}
                highlightTone={similarPair ? (isMorningSide ? 'green' : 'red') : undefined}
                qcfWords={qcfWords}
                qcfTrailingGlyph={qcfWords ? resolvedQcf.trailingEndGlyph : null}
              />
            )}

            {item.transliteration && (
              <div className="rounded-xl bg-[var(--bg-subtle)]/45 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <strong className="text-[var(--text-muted)]">คำอ่าน: </strong>
                {translitSegs
                  ? translitSegs.map((seg, segIdx) =>
                      seg.isDiff ? (
                        <span key={segIdx} className={diffTextClass}>
                          {seg.text}
                        </span>
                      ) : (
                        <Fragment key={segIdx}>{seg.text}</Fragment>
                      )
                    )
                  : item.transliteration}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <span>{item.reference}</span>
              {mushafTarget && (
                <button
                  type="button"
                  onClick={() => jumpToMushaf(mushafTarget)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/70 px-2.5 py-1 font-semibold text-[var(--accent-text)]"
                >
                  <BookText className="h-3.5 w-3.5" />
                  เปิดในหน้ามุศฮัฟ
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-[var(--text-muted)]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        กำลังโหลดข้อมูลอัซการ...
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
        ไม่พบข้อมูลอัซการ
      </div>
    );
  }

  const categories = dataset.categories;
  const allDayCategory = categories.find((c) => c.id === 'all_day');
  const activeCategory =
    categories.find((c) => c.id === selectedCategoryId) ?? categories[0];

  return (
    <div className="space-y-4">
      {/* View Switcher & Global Mask Mode */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                {
                  id: 'shared',
                  label: `ใช้ร่วมหลายช่วง (${analysis.sharedGroups.length})`,
                  icon: Layers,
                },
                {
                  id: 'pairs',
                  label: `คู่คล้าย เช้า↔เย็น (${analysis.similarPairs.length})`,
                  icon: GitCompareArrows,
                },
                {
                  id: 'all_day',
                  label: `ตลอดวัน (${allDayCategory?.items.length ?? 0})`,
                  icon: SunMoon,
                },
                {
                  id: 'categories',
                  label: 'ทั้งหมดตามหมวด',
                  icon: BookOpen,
                },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 font-semibold transition-colors ${
                    viewMode === v.id
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('athkar')}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
          >
            เปิดหน้าอัซการเต็ม
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-color)] pt-3 text-xs">
          <span className="mr-1 font-semibold text-[var(--text-muted)]">ระดับการซ่อนคำ:</span>
          {MASK_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMaskMode(m.id)}
              className={`min-h-[34px] rounded-lg border px-2.5 font-semibold ${
                maskMode === m.id
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* View 1: Shared Across Multiple Categories (Highest Leverage First) */}
      {viewMode === 'shared' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/45 px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
            <strong>แนะนำท่องก่อน:</strong> บทอัซการเหล่านี้ใช้ซ้ำในหลายช่วงเวลา ท่องจำบทเดียวสามารถใช้ได้ทั้งเช้า เย็น หลังละหมาด และก่อนนอน และระบบจะซิงก์สถานะจำขึ้นใจให้ทุกหมวดอัตโนมัติ
          </div>
          {analysis.sharedGroups.map((group) => {
            const catLabels = Array.from(
              new Set(group.occurrences.map((o) => o.categoryTitle.replace(/^อัซการ/, '')))
            ).join(' · ');
            return renderPracticeItem(
              group.primary.categoryId,
              group.primary.item,
              `ใช้ใน ${group.categoryCount} ช่วง (${catLabels})`
            );
          })}
        </div>
      )}

      {/* View 2: Morning <-> Evening Similar Pairs */}
      {viewMode === 'pairs' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--gold)]/35 bg-[var(--gold-soft)]/40 px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
            <strong>เทียบคำที่เปลี่ยนระหว่างเช้า ↔ เย็น:</strong> ท่องโครงสร้างหลักครั้งเดียว แล้วสังเกตคำสลับ เช่น{' '}
            <span className="font-bold text-[var(--diff-morning)]">อัศบะฮ์นา (เช้า=เขียว)</span>{' '}
            ↔{' '}
            <span className="font-bold text-[var(--diff-evening)]">อัมซัยนา (เย็น=แดง)</span>{' '}
            เพื่อลดภาระการจำ
          </div>
          {analysis.similarPairs.map((pair) => (
            <div
              key={pair.id}
              className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {pair.title}
                </h4>
                <span className="rounded-full bg-[var(--gold-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                  ต่างกัน {pair.diffPairs.length} จุด
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {pair.diffPairs.map((dp, idx) => (
                  <div
                    key={idx}
                    className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
                  >
                    <span className="font-hadith text-sm font-bold text-[var(--diff-morning)]">
                      {dp.morningAr}
                    </span>
                    <span className="text-[var(--text-muted)]">↔</span>
                    <span className="font-hadith text-sm font-bold text-[var(--diff-evening)]">
                      {dp.eveningAr}
                    </span>
                    {dp.morningTh && dp.eveningTh && (
                      <span className="text-[11px]">
                        (
                        <span className="font-semibold text-[var(--diff-morning)]">
                          {dp.morningTh}
                        </span>{' '}
                        <span className="text-[var(--text-muted)]">↔</span>{' '}
                        <span className="font-semibold text-[var(--diff-evening)]">
                          {dp.eveningTh}
                        </span>
                        )
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {renderPracticeItem(pair.morning.categoryId, pair.morning.item, 'ยามเช้า', true)}
                {renderPracticeItem(pair.evening.categoryId, pair.evening.item, 'ยามเย็น', true)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View 3: All-Day Dhikrs */}
      {viewMode === 'all_day' && (
        <div className="space-y-3">
          {allDayCategory?.items.map((item) =>
            renderPracticeItem(
              allDayCategory.id,
              item,
              `${item.repeat} ครั้ง/วัน`,
              true
            )
          )}
        </div>
      )}

      {/* View 4: All Items by Category */}
      {viewMode === 'categories' && (
        <div className="space-y-3">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  cat.id === activeCategory.id
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {cat.title_th} ({cat.items.length})
              </button>
            ))}
          </div>

          {activeCategory.items.map((item) =>
            renderPracticeItem(activeCategory.id, item, undefined, false)
          )}
        </div>
      )}
    </div>
  );
}
