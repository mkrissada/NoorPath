import {
  BookOpen,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Flame,
  NotebookPen,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AwammDashboardStats } from '../../lib/awammStats';
import { formatDurationTh } from '../../lib/awammStats';
import {
  buildDayActivityDetail,
  buildMonthlyActivityCalendar,
  formatThaiDateFull,
  parseYearMonth,
  shiftYearMonth,
  type CalendarDayCell,
  type UnifiedDailyPoint,
} from '../../lib/dashboardCalendar';
import type { JuzStatRow } from '../../lib/stats';
import { getLocalDateKey } from '../../lib/storage';
import type {
  AppTab,
  AthkarDataset,
  AthkarStatsState,
  AwammEntry,
  HadithItem,
  ReadingLog,
  SurahMeta,
} from '../../types/models';
import { DayActivityDetailModal } from './DayActivityDetailModal';

export function ProgressRing({
  percent,
  colorVar,
  label,
  sublabel,
  size = 'md',
}: {
  percent: number;
  colorVar: string;
  label: string;
  sublabel: string;
  size?: 'sm' | 'md';
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  const boxCls = size === 'sm' ? 'h-16 w-16' : 'h-24 w-24';

  return (
    <div className={`relative flex ${boxCls} shrink-0 items-center justify-center`}>
      <svg className={`${boxCls} -rotate-90`} viewBox="0 0 80 80">
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke="var(--bg-subtle)"
          strokeWidth={size === 'sm' ? '8' : '7'}
        />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke={colorVar}
          strokeWidth={size === 'sm' ? '8' : '7'}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        <span
          className={`font-bold tabular-nums text-[var(--text-primary)] ${
            size === 'sm' ? 'text-xs' : 'text-sm'
          }`}
        >
          {label}
        </span>
        <span
          className={`text-[var(--text-muted)] ${
            size === 'sm' ? 'text-[9px]' : 'text-[10px]'
          }`}
        >
          {sublabel}
        </span>
      </div>
    </div>
  );
}

export interface StackedSegment {
  label: string;
  value: number;
  color: string;
}

export function StackedRatioBar({
  segments,
  emptyLabel = 'ยังไม่มีข้อมูล',
}: {
  segments: StackedSegment[];
  emptyLabel?: string;
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  return (
    <div className="space-y-2">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        {total === 0 ? (
          <div className="h-full w-full bg-[var(--bg-subtle)]" />
        ) : (
          segments.map((seg) => {
            if (seg.value <= 0) return null;
            const pct = (seg.value / total) * 100;
            return (
              <div
                key={seg.label}
                style={{ width: `${pct}%`, backgroundColor: seg.color }}
                className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
                title={`${seg.label}: ${seg.value}`}
              />
            );
          })
        )}
      </div>

      {total === 0 ? (
        <div className="text-[11px] text-[var(--text-muted)]">{emptyLabel}</div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
          {segments.map((seg) => (
            <span key={seg.label} className="inline-flex items-center gap-1.5 tabular-nums">
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: seg.color }}
              />
              <span>{seg.label}</span>
              <strong className="text-[var(--text-primary)]">{seg.value}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const WEEKDAYS_TH = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

const INTENSITY_OPACITY: Record<0 | 1 | 2 | 3 | 4, number> = {
  0: 0,
  1: 0.12,
  2: 0.24,
  3: 0.38,
  4: 0.56,
};

export function ActivityCalendarCard({
  readingLog,
  athkarStats,
  awammEntries,
  surahsIndex = [],
  athkarDataset = null,
  nawawiItems = [],
  onJumpTab,
  onJumpToReader,
  onJumpToMushaf,
  onJumpToAthkar,
  onJumpToHadith,
}: {
  readingLog: ReadingLog;
  athkarStats: AthkarStatsState;
  awammEntries: AwammEntry[];
  surahsIndex?: SurahMeta[];
  athkarDataset?: AthkarDataset | null;
  nawawiItems?: HadithItem[];
  onJumpTab: (tab: AppTab) => void;
  onJumpToReader?: (surah: number, ayah?: number) => void;
  onJumpToMushaf?: (target: { surah?: number; ayah?: number; page?: number }) => void;
  onJumpToAthkar?: (categoryId: string) => void;
  onJumpToHadith?: (collection: 'nawawi40' | 'hadeethenc', id: string) => void;
}) {
  const todayKey = getLocalDateKey();
  const currentYM = useMemo(() => parseYearMonth(todayKey), [todayKey]);
  const [viewYM, setViewYM] = useState(currentYM);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [detailModalDateKey, setDetailModalDateKey] = useState<string | null>(null);

  const calendar = useMemo(
    () =>
      buildMonthlyActivityCalendar({
        year: viewYM.year,
        month: viewYM.month,
        readingLog,
        athkarStats,
        awammEntries,
        todayKey,
      }),
    [viewYM.year, viewYM.month, readingLog, athkarStats, awammEntries, todayKey]
  );

  const selectedCell: CalendarDayCell | undefined = useMemo(() => {
    const found = calendar.cells.find((c) => c.dateKey === selectedDateKey);
    if (found) return found;
    return (
      calendar.cells.find((c) => c.isToday) ??
      calendar.cells.find((c) => c.inMonth && c.pillarsCount > 0) ??
      calendar.cells.find((c) => c.inMonth)
    );
  }, [calendar.cells, selectedDateKey]);

  const isViewingCurrentMonth =
    viewYM.year === currentYM.year && viewYM.month === currentYM.month;

  const modalDayDetail = useMemo(() => {
    if (!detailModalDateKey) return null;
    return buildDayActivityDetail({
      dateKey: detailModalDateKey,
      readingLog,
      athkarStats,
      awammEntries,
      surahsIndex,
      athkarDataset,
      nawawiItems,
      todayKey,
    });
  }, [
    detailModalDateKey,
    readingLog,
    athkarStats,
    awammEntries,
    surahsIndex,
    athkarDataset,
    nawawiItems,
    todayKey,
  ]);

  const handleSelectDetailDateKey = (nextDateKey: string) => {
    const ym = parseYearMonth(nextDateKey);
    if (ym.year !== viewYM.year || ym.month !== viewYM.month) {
      setViewYM(ym);
    }
    setSelectedDateKey(nextDateKey);
    setDetailModalDateKey(nextDateKey);
  };

  const handleShiftMonth = (delta: number) => {
    const next = shiftYearMonth(viewYM.year, viewYM.month, delta);
    setViewYM(next);
    if (next.year === currentYM.year && next.month === currentYM.month) {
      setSelectedDateKey(todayKey);
    } else {
      setSelectedDateKey(
        `${next.year}-${String(next.month).padStart(2, '0')}-01`
      );
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-4">
      {/* Header & Month Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <CalendarIcon className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-tight">
              ปฏิทินกิจกรรมประจำเดือน
            </h2>
            <div className="text-[11px] text-[var(--text-muted)]">
              แตะวันที่เพื่อดูรายละเอียด
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!isViewingCurrentMonth && (
            <button
              type="button"
              onClick={() => {
                setViewYM(currentYM);
                setSelectedDateKey(todayKey);
              }}
              className="rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
            >
              วันนี้
            </button>
          )}
          <div className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
            <button
              type="button"
              aria-label="เดือนก่อนหน้า"
              onClick={() => handleShiftMonth(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[120px] px-2 text-center text-xs sm:text-sm font-bold text-[var(--text-primary)]">
              {calendar.monthLabelTh}
            </span>
            <button
              type="button"
              aria-label="เดือนถัดไป"
              onClick={() => handleShiftMonth(1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Monthly Visual Summary Chips */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
          <Flame className="h-4 w-4 shrink-0 text-[var(--gold)]" />
          <div className="min-w-0">
            <div className="text-[10px] text-[var(--text-muted)]">วันแอคทีฟ</div>
            <div className="text-xs sm:text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {calendar.activeDays} วัน
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
          <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          <div className="min-w-0">
            <div className="text-[10px] text-[var(--text-muted)]">อัลกุรอาน</div>
            <div className="text-xs sm:text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {calendar.totalQuranAyahs.toLocaleString()} อายะฮ์
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
          <Sparkles className="h-4 w-4 shrink-0 text-[var(--gold)]" />
          <div className="min-w-0">
            <div className="text-[10px] text-[var(--text-muted)]">อัซการ</div>
            <div className="text-xs sm:text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {calendar.totalAthkarTaps.toLocaleString()} รอบ
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
          <NotebookPen className="h-4 w-4 shrink-0 text-sky-500" />
          <div className="min-w-0">
            <div className="text-[10px] text-[var(--text-muted)]">Awamm+</div>
            <div className="text-xs sm:text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {calendar.totalAwammCount} ครั้ง
            </div>
          </div>
        </div>
      </div>

      {/* Calendar Grid */}
      <div>
        <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center">
          {WEEKDAYS_TH.map((wd) => (
            <div
              key={wd}
              className="py-1 text-[11px] font-bold text-[var(--text-muted)]"
            >
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {calendar.cells.map((cell) => {
            const isSelected = selectedCell?.dateKey === cell.dateKey;
            const alpha = INTENSITY_OPACITY[cell.intensity];

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => {
                  if (!cell.inMonth) {
                    const ym = parseYearMonth(cell.dateKey);
                    setViewYM(ym);
                  }
                  setSelectedDateKey(cell.dateKey);
                  setDetailModalDateKey(cell.dateKey);
                }}
                className={`relative flex min-h-[46px] sm:min-h-[54px] flex-col items-center justify-between overflow-hidden rounded-xl border p-1.5 transition-all ${
                  !cell.inMonth ? 'opacity-35' : ''
                } ${
                  isSelected
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/35'
                    : cell.isToday
                      ? 'border-[var(--gold)]'
                      : 'border-[var(--border-color)]/80 hover:border-[var(--accent)]/60'
                } bg-[var(--bg-elevated)]`}
                title={`${formatThaiDateFull(cell.dateKey)}: อัลกุรอาน ${cell.quranAyahs} • อัซการ ${cell.athkarTaps} • Awamm+ ${cell.awammCount}`}
              >
                {alpha > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: 'var(--accent)',
                      opacity: alpha,
                    }}
                  />
                )}

                <span
                  className={`relative z-10 text-xs tabular-nums leading-none ${
                    cell.isToday
                      ? 'font-extrabold text-[var(--accent-text)]'
                      : cell.intensity >= 3
                        ? 'font-bold text-[var(--text-primary)]'
                        : 'font-semibold text-[var(--text-secondary)]'
                  }`}
                >
                  {cell.dayOfMonth}
                </span>

                {/* 3-pillar indicator dots */}
                <div className="relative z-10 flex h-2 items-center gap-1">
                  {cell.quranAyahs > 0 && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                      title="อัลกุรอาน"
                    />
                  )}
                  {cell.athkarTaps > 0 && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[var(--gold)]"
                      title="อัซการ"
                    />
                  )}
                  {cell.awammCount > 0 && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-sky-500"
                      title="Awamm+"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
            อัลกุรอาน
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--gold)]" />
            อัซการ
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-500" />
            Awamm+
          </span>
        </div>

        <div className="inline-flex items-center gap-1">
          <span>น้อย</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="relative inline-block h-3 w-3 overflow-hidden rounded border border-[var(--border-color)] bg-[var(--bg-elevated)]"
            >
              {INTENSITY_OPACITY[lvl] > 0 && (
                <span
                  className="absolute inset-0"
                  style={{
                    backgroundColor: 'var(--accent)',
                    opacity: INTENSITY_OPACITY[lvl],
                  }}
                />
              )}
            </span>
          ))}
          <span>มาก</span>
        </div>
      </div>

      {/* Selected Day Visual Breakdown */}
      {selectedCell && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => setDetailModalDateKey(selectedCell.dateKey)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setDetailModalDateKey(selectedCell.dateKey);
            }
          }}
          className="cursor-pointer rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 flex flex-wrap items-center justify-between gap-2.5 transition-colors hover:border-[var(--accent)]"
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {formatThaiDateFull(selectedCell.dateKey)}
              </span>
              {selectedCell.isToday && (
                <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                  วันนี้
                </span>
              )}
            </div>

            {selectedCell.pillarsCount === 0 ? (
              <div className="text-xs text-[var(--text-muted)]">
                ยังไม่มีบันทึกกิจกรรมในวันนี้
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {selectedCell.quranAyahs > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-1 font-semibold text-[var(--accent-text)] tabular-nums">
                    <BookOpen className="h-3 w-3" />
                    {selectedCell.quranAyahs} อายะฮ์
                  </span>
                )}
                {selectedCell.athkarTaps > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-1 font-semibold text-[var(--text-primary)] tabular-nums">
                    <Sparkles className="h-3 w-3 text-[var(--gold)]" />
                    {selectedCell.athkarTaps} รอบ
                    {selectedCell.sabahCompleted ? ' ☀️' : ''}
                    {selectedCell.masaaCompleted ? ' 🌙' : ''}
                  </span>
                )}
                {selectedCell.awammCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2 py-1 font-semibold text-sky-600 dark:text-sky-300 tabular-nums">
                    <NotebookPen className="h-3 w-3" />
                    {selectedCell.awammCount} รายการ
                    {selectedCell.awammMinutes > 0
                      ? ` (${formatDurationTh(selectedCell.awammMinutes)})`
                      : ''}
                  </span>
                )}
                {selectedCell.awammTitles.length > 0 && (
                  <span className="truncate max-w-[260px] text-[var(--text-secondary)]">
                    • {selectedCell.awammTitles.join(', ')}
                  </span>
                )}
              </div>
            )}
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDetailModalDateKey(selectedCell.dateKey)}
              className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--accent-text)] hover:opacity-90"
            >
              ดูรายละเอียด
            </button>
            <button
              type="button"
              onClick={() => onJumpTab('reader')}
              className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              อัลกุรอาน
            </button>
            <button
              type="button"
              onClick={() => onJumpTab('athkar')}
              className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--gold-soft)]"
            >
              อัซการ
            </button>
            <button
              type="button"
              onClick={() => onJumpTab('awamm')}
              className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-sky-500/15"
            >
              Awamm+
            </button>
          </div>
        </div>
      )}

      <DayActivityDetailModal
        open={detailModalDateKey !== null}
        detail={modalDayDetail}
        onClose={() => setDetailModalDateKey(null)}
        onSelectDateKey={handleSelectDetailDateKey}
        onJumpTab={onJumpTab}
        onJumpToReader={onJumpToReader}
        onJumpToMushaf={onJumpToMushaf}
        onJumpToAthkar={onJumpToAthkar}
        onJumpToHadith={onJumpToHadith}
      />
    </section>
  );
}

type TrendMode = 'combined' | 'quran' | 'athkar' | 'awamm';

export function MultiPillarTrendChart({
  series,
  quranStreak,
  athkarStreak,
  activeDays,
}: {
  series: UnifiedDailyPoint[];
  quranStreak: number;
  athkarStreak: number;
  activeDays: number;
}) {
  const [mode, setMode] = useState<TrendMode>('combined');

  const getValue = (pt: UnifiedDailyPoint): number => {
    if (mode === 'quran') return pt.quranAyahs;
    if (mode === 'athkar') return pt.athkarTaps;
    if (mode === 'awamm') return pt.awammCount;
    return pt.score;
  };

  const maxVal = Math.max(1, ...series.map(getValue));

  const barColor =
    mode === 'athkar'
      ? 'var(--gold)'
      : mode === 'awamm'
        ? '#0ea5e9'
        : 'var(--accent)';

  const unitLabel =
    mode === 'quran'
      ? 'อายะฮ์'
      : mode === 'athkar'
        ? 'รอบ'
        : mode === 'awamm'
          ? 'รายการ'
          : 'คะแนนรวม';

  const latest = series[series.length - 1];
  const latestVal = latest ? getValue(latest) : 0;

  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            กราฟความสม่ำเสมอ 14 วัน
          </h3>
          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
            วันนี้: <strong className="text-[var(--text-primary)]">{latestVal}</strong>{' '}
            {unitLabel}
          </div>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-0.5 text-[11px]">
          {(
            [
              { id: 'combined', label: 'รวม' },
              { id: 'quran', label: 'กุรอาน' },
              { id: 'athkar', label: 'อัซการ' },
              { id: 'awamm', label: 'Awamm+' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`rounded-lg px-2 py-1 font-semibold transition-colors ${
                mode === opt.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 14-day Bar Chart */}
      <div>
        <div className="flex h-28 items-end gap-1 rounded-xl bg-[var(--bg-subtle)]/50 px-2.5 pt-4 pb-1.5">
          {series.map((pt) => {
            const val = getValue(pt);
            const pct = val > 0 ? Math.max(12, Math.round((val / maxVal) * 100)) : 5;
            return (
              <div
                key={pt.dateKey}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                title={`${pt.label}: ${val} ${unitLabel} (กุรอาน ${pt.quranAyahs}, อัซการ ${pt.athkarTaps}, Awamm+ ${pt.awammCount})`}
              >
                {val > 0 && (
                  <span className="text-[9px] font-bold tabular-nums text-[var(--text-muted)] leading-none hidden sm:inline">
                    {val}
                  </span>
                )}
                <div
                  className="w-full rounded-t transition-all duration-300"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: val > 0 ? barColor : 'var(--border-color)',
                    opacity: val > 0 ? 1 : 0.6,
                  }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
          <span>{series[0]?.label}</span>
          <span>{series[6]?.label}</span>
          <span>วันนี้</span>
        </div>
      </div>

      {/* Compact Streak Badges */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)] tabular-nums">
          <Flame className="h-3.5 w-3.5" />
          กุรอาน {quranStreak} วันติด
        </span>
        <span className="inline-flex items-center gap-1 rounded-xl bg-[var(--gold-soft)] px-2.5 py-1 font-semibold text-[var(--text-primary)] tabular-nums">
          <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
          อัซการ {athkarStreak} วันติด
        </span>
        <span className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 py-1 font-semibold text-[var(--text-secondary)] tabular-nums">
          สะสม {activeDays} วัน
        </span>
      </div>
    </div>
  );
}

const AWAMM_CAT_COLORS: Record<string, string> = {
  live_lecture: '#0f6b53',
  mosque_event: '#b48428',
  book_reading: '#0ea5e9',
  online_study: '#6366f1',
  other: '#64748b',
};

export function AwammVisualCard({
  awammStats,
  onOpenAwamm,
}: {
  awammStats: AwammDashboardStats;
  onOpenAwamm: () => void;
}) {
  const maxMonthCount = Math.max(
    1,
    ...awammStats.monthlySeries.map((m) => m.count)
  );

  const categorySegments: StackedSegment[] = awammStats.byCategory.map((cat) => ({
    label: cat.shortLabel,
    value: cat.count,
    color: AWAMM_CAT_COLORS[cat.id] ?? '#64748b',
  }));

  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <NotebookPen className="h-4 w-4 text-sky-500" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Awamm+ ราย 6 เดือน
          </h3>
          {awammStats.monthDelta !== 0 && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                awammStats.monthDelta > 0
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {awammStats.monthDelta > 0
                ? `+${awammStats.monthDelta}`
                : awammStats.monthDelta}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenAwamm}
          className="text-xs font-semibold text-[var(--accent)] hover:underline"
        >
          เปิดบันทึก →
        </button>
      </div>

      {/* 6-Month Bar Chart */}
      <div className="grid grid-cols-6 gap-2 rounded-xl bg-[var(--bg-subtle)]/50 px-3 pt-4 pb-2 h-28 items-end">
        {awammStats.monthlySeries.map((pt) => {
          const pct =
            pt.count > 0 ? Math.max(16, Math.round((pt.count / maxMonthCount) * 100)) : 6;
          return (
            <div
              key={pt.monthKey}
              className="flex h-full flex-col items-center justify-end gap-1"
              title={`${pt.label}: ${pt.count} ครั้ง (${formatDurationTh(pt.minutes)})`}
            >
              <span className="text-[10px] font-bold tabular-nums text-[var(--text-secondary)] leading-none">
                {pt.count > 0 ? pt.count : ''}
              </span>
              <div
                className="w-full max-w-[30px] rounded-t-md transition-all duration-300"
                style={{
                  height: `${pct}%`,
                  backgroundColor: pt.count > 0 ? '#0ea5e9' : 'var(--border-color)',
                  opacity: pt.count > 0 ? 1 : 0.6,
                }}
              />
              <span className="text-[10px] tabular-nums text-[var(--text-muted)] leading-none">
                {pt.label.split(' ')[0]}
              </span>
            </div>
          );
        })}
      </div>

      {/* Category Distribution Bar & Totals */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>สัดส่วนกิจกรรม ({awammStats.totalEntries} ครั้ง)</span>
          <span className="font-semibold text-[var(--text-primary)] tabular-nums">
            {formatDurationTh(awammStats.totalMinutes)}
          </span>
        </div>
        <StackedRatioBar
          segments={categorySegments}
          emptyLabel="ยังไม่มีบันทึก Awamm+"
        />
      </div>
    </div>
  );
}

export function JuzVisualChart({
  perJuz,
  onOpenJuz,
}: {
  perJuz: JuzStatRow[];
  onOpenJuz: (startPage: number) => void;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">
          ความก้าวหน้ารายญุซอ์ (30 ญุซอ์)
        </h3>
        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--accent)]" />
            อ่านแล้ว
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--gold)]" />
            จำได้แล้ว
          </span>
        </div>
      </div>

      {/* Visual 30-Juz Bar Chart Overview */}
      <div>
        <div className="flex h-24 items-end gap-1 rounded-xl bg-[var(--bg-subtle)]/50 px-2 pt-3 pb-1.5">
          {perJuz.map((j) => {
            const readH = j.readPercent > 0 ? Math.max(8, j.readPercent) : 4;
            const memH = j.memorizedPercent > 0 ? Math.max(8, j.memorizedPercent) : 4;
            return (
              <button
                key={j.juz}
                type="button"
                onClick={() => onOpenJuz(j.startPage)}
                title={`ญุซอ์ ${j.juz} (หน้า ${j.startPage}): อ่าน ${j.readPercent}% • จำ ${j.memorizedPercent}%`}
                className="group flex h-full flex-1 items-end justify-center gap-[1px] rounded-t hover:bg-[var(--bg-surface)]/70"
              >
                <span
                  className="w-1/2 rounded-t-sm transition-all"
                  style={{
                    height: `${readH}%`,
                    backgroundColor:
                      j.readPercent > 0 ? 'var(--accent)' : 'var(--border-color)',
                    opacity: j.readPercent > 0 ? 1 : 0.45,
                  }}
                />
                <span
                  className="w-1/2 rounded-t-sm transition-all"
                  style={{
                    height: `${memH}%`,
                    backgroundColor:
                      j.memorizedPercent > 0 ? 'var(--gold)' : 'var(--border-color)',
                    opacity: j.memorizedPercent > 0 ? 1 : 0.35,
                  }}
                />
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
          <span>ญุซอ์ 1</span>
          <span>ญุซอ์ 15</span>
          <span>ญุซอ์ 30</span>
        </div>
      </div>

      {/* Compact 30-Juz Interactive Tiles */}
      <div className="grid gap-2 grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-10">
        {perJuz.map((j) => (
          <button
            key={j.juz}
            type="button"
            onClick={() => onOpenJuz(j.startPage)}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2 text-left transition-colors hover:border-[var(--accent)]"
            title={`เปิดญุซอ์ ${j.juz} (หน้า ${j.startPage})`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
              <span>J{j.juz}</span>
              <span className="text-[9px] font-normal text-[var(--text-muted)]">
                น.{j.startPage}
              </span>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${j.readPercent}%` }}
                />
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--gold)]"
                  style={{ width: `${j.memorizedPercent}%` }}
                />
              </div>
            </div>
            <div className="mt-1 flex justify-between text-[9px] tabular-nums text-[var(--text-muted)]">
              <span>{j.readPercent}%</span>
              <span>{j.memorizedPercent}%</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
