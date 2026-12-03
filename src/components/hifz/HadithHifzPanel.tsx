import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { matchesArabicQuery } from '../../lib/arabicSearch';
import { getHadeethEncFull, getNawawi40 } from '../../lib/dataLoader';
import {
  getHadithPartStatuses,
  hadithPartHifzKey,
  splitHadithArabic,
  type HadithPartKind,
} from '../../lib/hadithParts';
import type { HadithItem, HifzStatus, MaskMode } from '../../types/models';
import { WordMasker } from '../shared/WordMasker';

const MASK_MODES: Array<{ id: MaskMode; label: string }> = [
  { id: 'full', label: 'แสดงเต็ม' },
  { id: 'first-words', label: '3 คำแรก' },
  { id: 'first-letter', label: 'ตัวอักษรแรก' },
  { id: 'cloze-50', label: 'ซ่อน 50%' },
  { id: 'hidden', label: 'ซ่อนทั้งหมด' },
];

type HadithHifzFilter =
  | 'all'
  | 'matn_missing'
  | 'needs_sanad_or_details'
  | 'all_memorized';

function getQuranWordIndices(words: string[]): Set<number> {
  const indices = new Set<number>();
  let inQuran = false;
  words.forEach((w, idx) => {
    const opens = w.includes('{') || w.includes('﴿');
    const closes = w.includes('}') || w.includes('﴾');
    if (opens) inQuran = true;
    if (inQuran) indices.add(idx);
    if (closes) inQuran = false;
  });
  return indices;
}

export function HadithHifzPanel() {
  const { settings, getHifzStatus, setHifzStatus, jumpToHadith } = useApp();

  const [collection, setCollection] = useState<'nawawi40' | 'hadeethenc'>('nawawi40');
  const [nawawiItems, setNawawiItems] = useState<HadithItem[]>([]);
  const [encItems, setEncItems] = useState<HadithItem[] | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<string>('nawawi-1');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<HadithHifzFilter>('all');
  const [memorizeScope, setMemorizeScope] = useState<'matn' | 'sanad' | 'all'>('matn');
  const [maskMode, setMaskMode] = useState<MaskMode>('cloze-50');
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getNawawi40()
      .then((list) => {
        if (!active) return;
        setNawawiItems(list);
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
    if (collection !== 'hadeethenc' || encItems !== null) return;
    let active = true;
    setLoading(true);
    getHadeethEncFull()
      .then((list) => {
        if (!active) return;
        setEncItems(list);
        setLoading(false);
        if (list[0]) setSelectedId(list[0].id);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [collection, encItems]);

  const activeList = useMemo(
    () => (collection === 'nawawi40' ? nawawiItems : encItems ?? []),
    [collection, nawawiItems, encItems]
  );

  const summary = useMemo(() => {
    let matnDone = 0;
    let sanadDone = 0;
    let detailsDone = 0;
    for (const item of activeList) {
      const st = getHadithPartStatuses(item.collection, item.id, getHifzStatus);
      if (st.matn === 'memorized') matnDone++;
      if (st.sanad === 'memorized') sanadDone++;
      if (st.details === 'memorized') detailsDone++;
    }
    return { matnDone, sanadDone, detailsDone, total: activeList.length };
  }, [activeList, getHifzStatus]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeList.filter((item) => {
      const st = getHadithPartStatuses(item.collection, item.id, getHifzStatus);
      if (statusFilter === 'matn_missing' && st.matn === 'memorized') return false;
      if (
        statusFilter === 'needs_sanad_or_details' &&
        !(
          st.matn === 'memorized' &&
          (st.sanad !== 'memorized' || st.details !== 'memorized')
        )
      ) {
        return false;
      }
      if (
        statusFilter === 'all_memorized' &&
        !(
          st.matn === 'memorized' &&
          st.sanad === 'memorized' &&
          st.details === 'memorized'
        )
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(item.number) === q ||
        item.titleTh.toLowerCase().includes(q) ||
        item.thaiText.toLowerCase().includes(q) ||
        matchesArabicQuery(item.arabic, searchQuery)
      );
    });
  }, [activeList, searchQuery, statusFilter, getHifzStatus]);

  const currentItem =
    filteredList.find((h) => h.id === selectedId) ?? filteredList[0] ?? null;

  const parts = useMemo(
    () => (currentItem ? splitHadithArabic(currentItem.arabic) : null),
    [currentItem]
  );

  const currentStatuses = useMemo(
    () =>
      currentItem
        ? getHadithPartStatuses(currentItem.collection, currentItem.id, getHifzStatus)
        : {
            matn: 'none' as HifzStatus,
            sanad: 'none' as HifzStatus,
            details: 'none' as HifzStatus,
            overall: 'none' as HifzStatus,
          },
    [currentItem, getHifzStatus]
  );

  const updatePartStatus = (part: HadithPartKind, next: HifzStatus) => {
    if (!currentItem) return;
    const target = currentStatuses[part] === next ? 'none' : next;
    setHifzStatus(
      hadithPartHifzKey(currentItem.collection, currentItem.id, part),
      target
    );

    const nextMatn = part === 'matn' ? target : currentStatuses.matn;
    const nextSanad = part === 'sanad' ? target : currentStatuses.sanad;
    const hasSanad = Boolean(parts?.sanad);
    const overallKey = `hadith:${currentItem.collection}:${currentItem.id}`;

    if (nextMatn === 'memorized' && (!hasSanad || nextSanad === 'memorized')) {
      setHifzStatus(overallKey, 'memorized');
    } else if (nextMatn !== 'none' || nextSanad !== 'none') {
      setHifzStatus(overallKey, 'learning');
    } else {
      setHifzStatus(overallKey, 'none');
    }
  };

  const { maskerWords, mutedIndices, quranWordIndices } = useMemo(() => {
    if (!currentItem || !parts) {
      return {
        maskerWords: [] as string[],
        mutedIndices: undefined as Set<number> | undefined,
        quranWordIndices: new Set<number>(),
      };
    }
    if (memorizeScope === 'matn' && parts.matnWords.length > 0) {
      return {
        maskerWords: parts.matnWords,
        mutedIndices: undefined,
        quranWordIndices: getQuranWordIndices(parts.matnWords),
      };
    }
    if (memorizeScope === 'sanad' && parts.sanadWords.length > 0) {
      return {
        maskerWords: parts.sanadWords,
        mutedIndices: undefined,
        quranWordIndices: getQuranWordIndices(parts.sanadWords),
      };
    }
    const combined = [
      ...parts.sanadWords,
      ...parts.matnWords,
      ...parts.takhrijWords,
    ];
    const muted = new Set<number>();
    for (let i = 0; i < parts.sanadWords.length; i++) muted.add(i);
    const tailOffset = parts.sanadWords.length + parts.matnWords.length;
    for (let i = 0; i < parts.takhrijWords.length; i++) muted.add(tailOffset + i);

    const wordsToUse = combined.length > 0 ? combined : currentItem.words;
    return {
      maskerWords: wordsToUse,
      mutedIndices: muted.size > 0 ? muted : undefined,
      quranWordIndices: getQuranWordIndices(wordsToUse),
    };
  }, [currentItem, parts, memorizeScope]);

  return (
    <div className="space-y-4">
      {/* Collection Switch + Quick Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setCollection('nawawi40');
              if (nawawiItems[0]) setSelectedId(nawawiItems[0].id);
            }}
            className={`min-h-[36px] rounded-lg px-3.5 font-semibold ${
              collection === 'nawawi40'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            40 ฮะดีษ นะวาวีย์ (42)
          </button>
          <button
            type="button"
            onClick={() => {
              setCollection('hadeethenc');
              if (encItems?.[0]) setSelectedId(encItems[0].id);
            }}
            className={`min-h-[36px] rounded-lg px-3.5 font-semibold ${
              collection === 'hadeethenc'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            คลังแปลไทย ({encItems?.length ?? 862})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)]">
            จำตัวบท: {summary.matnDone}/{summary.total}
          </span>
          <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-1 font-semibold text-[var(--text-primary)]">
            จำสายรายงาน: {summary.sanadDone}
          </span>
          <span className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold text-[var(--text-secondary)]">
            ครบรายละเอียด: {summary.detailsDone}
          </span>
        </div>
      </div>

      {/* Filter + Hadith Selector */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาฮะดีษหรือเลขบท..."
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] py-2 pl-9 pr-10 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                title="ล้างคำค้นหา"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-red-500 text-white shadow-sm transition-transform hover:scale-105 hover:bg-red-600"
              >
                <X className="h-3.5 w-3.5 stroke-[2.75]" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1 text-xs">
            {(
              [
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'matn_missing', label: 'ยังไม่จำตัวบท' },
                { id: 'needs_sanad_or_details', label: 'จำตัวบทแล้ว (เติมสายรายงาน/รายละเอียด)' },
                { id: 'all_memorized', label: 'จำครบแล้ว' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`min-h-[34px] rounded-xl border px-2.5 font-semibold ${
                  statusFilter === f.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Select Hadith Dropdown + Quick Chips */}
        <select
          aria-label="เลือกบทฮะดีษที่ต้องการท่องจำ"
          value={currentItem?.id ?? ''}
          onChange={(e) => setSelectedId(e.target.value)}
          className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        >
          {filteredList.slice(0, 250).map((item) => {
            const st = getHadithPartStatuses(item.collection, item.id, getHifzStatus);
            const badges = [
              st.matn === 'memorized' ? '✓ตัวบท' : '',
              st.sanad === 'memorized' ? '✓สายฯ' : '',
              st.details === 'memorized' ? '✓รายละเอียด' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <option key={item.id} value={item.id}>
                {item.collection === 'nawawi40' ? `บทที่ ${item.number}` : `#${item.number}`}.{' '}
                {item.titleTh.slice(0, 80)} {badges ? `[${badges}]` : ''}
              </option>
            );
          })}
        </select>
      </div>

      {/* Selected Hadith Practice Area */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-[var(--text-muted)]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          กำลังโหลดฮะดีษสำหรับฝึกท่องจำ...
        </div>
      ) : !currentItem || !parts ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
          ไม่พบฮะดีษตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <div className="space-y-4">
          {/* Control Panel: Part Status + Scope + Mask */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="text-xs font-bold text-[var(--accent-text)]">
                  {currentItem.collection === 'nawawi40'
                    ? `40 ฮะดีษ นะวาวีย์ • บทที่ ${currentItem.number}`
                    : currentItem.isCustom && currentItem.sourceName
                      ? `${currentItem.sourceName} • ${currentItem.number}`
                      : `คลังแปลไทย #${currentItem.number}`}
                </div>
                <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                  {currentItem.titleTh}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => jumpToHadith(currentItem.collection, currentItem.id)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
              >
                เปิดในหน้าฮะดีษ
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 3 Independent Part Status Trackers */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  {
                    part: 'matn' as const,
                    title: '1. ตัวบท (มัตน์)',
                    subtitle: 'เนื้อหาหลักของฮะดีษ',
                    disabled: false,
                  },
                  {
                    part: 'sanad' as const,
                    title: '2. สายรายงาน (สะนัด)',
                    subtitle: parts.sanad ? 'ผู้รายงานและสายเชื่อม' : 'ไม่มีสายรายงานแยก',
                    disabled: !parts.sanad,
                  },
                  {
                    part: 'details' as const,
                    title: '3. รายละเอียดและความเข้าใจ',
                    subtitle: 'คำอธิบาย บทเรียน และตัครีจญ์',
                    disabled: false,
                  },
                ] as const
              ).map(({ part, title, subtitle, disabled }) => {
                const st = currentStatuses[part];
                return (
                  <div
                    key={part}
                    className={`rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-2.5 space-y-2 ${
                      disabled ? 'opacity-50' : ''
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">{title}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{subtitle}</div>
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-[11px]">
                      {(
                        [
                          { id: 'learning', label: 'กำลังฝึก', icon: Clock },
                          { id: 'memorized', label: 'จำแล้ว', icon: CheckCircle2 },
                          { id: 'review', label: 'ทบทวน', icon: RefreshCw },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = st === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => updatePartStatus(part, opt.id)}
                            className={`inline-flex min-h-[30px] items-center justify-center gap-1 rounded-lg border px-1.5 font-semibold transition-colors ${
                              active
                                ? opt.id === 'memorized'
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                  : opt.id === 'learning'
                                    ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                    : 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                            }`}
                          >
                            <Icon className="h-3 w-3 shrink-0" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Scope + Mask controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-[var(--text-muted)]">ส่วนที่ทดสอบ:</span>
                {(
                  [
                    { id: 'matn', label: 'ตัวบท (มัตน์)', disabled: !parts.matnWords.length },
                    { id: 'sanad', label: 'สายรายงาน (สะนัด)', disabled: !parts.sanadWords.length },
                    { id: 'all', label: 'ทั้งบท (แยกสี)', disabled: false },
                  ] as const
                ).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={sc.disabled}
                    onClick={() => setMemorizeScope(sc.id)}
                    className={`min-h-[34px] rounded-xl border px-3 font-semibold disabled:opacity-40 ${
                      memorizeScope === sc.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {MASK_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMaskMode(m.id)}
                    className={`min-h-[34px] rounded-xl border px-2.5 font-semibold ${
                      maskMode === m.id
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Color-Separated Preview & Masking Box */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)]/70 pb-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ayah-marker)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--ayah-marker)]" />
                  ตัวบท (มัตน์) สีเข้ม
                </span>
                {parts.sanad && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-muted)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--text-muted)]" />
                    สายรายงาน (สะนัด) สีอ่อนกว่า
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline"
              >
                {showDetails ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showDetails ? 'ซ่อนคำแปลและคำอธิบาย' : 'ดูคำแปลและรายละเอียดที่ขาด'}
              </button>
            </div>

            {maskMode === 'full' && memorizeScope === 'all' ? (
              <div
                dir="rtl"
                className="font-hadith whitespace-pre-line text-right leading-[2.15]"
                style={{ fontSize: `${settings.arabicFontSize}px` }}
              >
                {parts.sanad && (
                  <span className="text-[var(--text-muted)]">{parts.sanad} </span>
                )}
                <span className="font-medium text-[var(--ayah-marker)]">{parts.matn}</span>
                {parts.takhrij && (
                  <div className="mt-2 text-[0.78em] text-[var(--text-muted)]">
                    {parts.takhrij}
                  </div>
                )}
              </div>
            ) : (
              <div
                className={
                  memorizeScope === 'sanad'
                    ? 'text-[var(--text-muted)]'
                    : 'text-[var(--ayah-marker)]'
                }
              >
                <WordMasker
                  words={maskerWords}
                  mode={maskMode}
                  resetKey={`${currentItem.id}-${memorizeScope}`}
                  arabicFontSize={settings.arabicFontSize}
                  fontClassName="font-hadith"
                  quranWordIndices={quranWordIndices}
                  mutedWordIndices={mutedIndices}
                />
              </div>
            )}

            {showDetails && (
              <div className="space-y-3 border-t border-[var(--border-color)] pt-3">
                <p
                  className="font-thai m-0 rounded-xl bg-[var(--bg-subtle)]/55 p-3 text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre-line"
                  style={{ fontSize: `${settings.thaiFontSize}px` }}
                >
                  {currentItem.thaiText}
                </p>
                {currentItem.explanationTh && (
                  <div className="rounded-xl border border-[var(--gold)]/30 bg-[var(--gold-soft)]/40 p-3 space-y-1">
                    <div className="flex items-center gap-1 text-xs font-bold text-[var(--gold)]">
                      <Sparkles className="h-3.5 w-3.5" />
                      คำอธิบายเพิ่มเติม
                    </div>
                    <p className="font-thai m-0 whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]">
                      {currentItem.explanationTh}
                    </p>
                  </div>
                )}
                {currentItem.benefitsTh && (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                    <div className="mb-1 font-bold text-[var(--accent-text)]">
                      ประโยชน์และบทเรียนที่ได้รับ
                    </div>
                    {currentItem.benefitsTh}
                  </div>
                )}
                {currentItem.takhrijTh && (
                  <div className="text-xs text-[var(--text-muted)]">
                    <strong>ที่มา (ตัครีจญ์):</strong> {currentItem.takhrijTh}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
