import { ArrowRight, BookText, ChevronDown, ChevronUp, Moon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  RAMADAN_1448_TOTAL_PAGES,
  buildRamadanSchedule,
  computeRamadanMetrics,
  formatThaiDateShort,
} from '../../lib/ramadanKhatm';
import { getLocalDateKey } from '../../lib/storage';

export function RamadanKhatmMiniCard() {
  const { ramadanKhatm, ramadanSimulatedDay, juzIndex, jumpToMushaf, jumpToRamadanKhatm } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const todayDateKey = getLocalDateKey();

  const schedule = useMemo(
    () =>
      buildRamadanSchedule({
        offsetDays: ramadanKhatm.offsetDays,
        ramadanDays: ramadanKhatm.ramadanDays,
        customHolidays: ramadanKhatm.customHolidays,
        juzIndex,
      }),
    [ramadanKhatm.offsetDays, ramadanKhatm.ramadanDays, ramadanKhatm.customHolidays, juzIndex]
  );

  const effectiveOverrideDay =
    ramadanSimulatedDay !== null
      ? Math.max(1, Math.min(schedule.length, ramadanSimulatedDay))
      : undefined;

  const metrics = useMemo(
    () => computeRamadanMetrics(ramadanKhatm, schedule, todayDateKey, effectiveOverrideDay),
    [ramadanKhatm, schedule, todayDateKey, effectiveOverrideDay]
  );

  return (
    <section className="rounded-2xl border border-[var(--gold)]/45 bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--gold-soft)] text-[var(--gold)]">
            <Moon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                แผนคอตัมรอมฎอน 1448
              </h3>
              {ramadanSimulatedDay !== null ? (
                <span className="rounded-full border border-[var(--gold)]/45 bg-[var(--gold-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
                  จำลอง วันที่ {metrics.currentRamadanDay}/{schedule.length}
                </span>
              ) : metrics.phase === 'countdown' ? (
                <span className="rounded-full bg-[var(--gold-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
                  อีก {metrics.daysUntilStart} วัน ({formatThaiDateShort(schedule[0].dateStr)})
                </span>
              ) : (
                <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                  วันที่ {metrics.currentRamadanDay}/{schedule.length}
                </span>
              )}
            </div>
            {collapsed && (
              <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {metrics.primaryBarPages}/{RAMADAN_1448_TOTAL_PAGES} หน้า ({metrics.primaryBarPercent}%)
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={jumpToRamadanKhatm}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
          >
            <span>เปิดแผน</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'ขยายการ์ดแผนรอมฎอน' : 'ย่อการ์ดแผนรอมฎอน'}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold tabular-nums text-[var(--text-secondary)]">
              ความคืบหน้า:{' '}
              <strong className="text-[var(--text-primary)]">
                {metrics.primaryBarPages} / {RAMADAN_1448_TOTAL_PAGES} หน้า ({metrics.primaryBarPercent}%)
              </strong>
              {metrics.completedRounds >= 1 && (
                <span className="ml-1.5 text-[var(--gold)] font-bold">
                  • จบแล้ว {metrics.completedRounds} รอบ
                </span>
              )}
            </span>

            {metrics.paceStatus === 'ahead' && (
              <span className="font-bold text-emerald-600 dark:text-emerald-300">
                นำหน้า +{metrics.aheadOfToday} หน้า
              </span>
            )}
            {metrics.paceStatus === 'on_track_done' && (
              <span className="font-bold text-[var(--accent-text)]">ครบเป้าวันนี้แล้ว</span>
            )}
            {metrics.paceStatus === 'in_progress' && (
              <span className="font-semibold text-[var(--text-muted)]">
                เหลือวันนี้ {metrics.remainingToday} หน้า
              </span>
            )}
            {metrics.paceStatus === 'behind' && (
              <span className="font-bold text-amber-600 dark:text-amber-300">
                ตามหลัง {metrics.behindFromYesterday} หน้า
              </span>
            )}
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${metrics.primaryBarPercent}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[var(--text-muted)]">
              เป้าหมายวันนี้: หน้า {metrics.todayRow.start}–{metrics.todayRow.end} ({metrics.todayRow.target} หน้า)
            </span>
            <button
              type="button"
              onClick={() => jumpToMushaf({ page: metrics.nextPageToRead })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
            >
              <BookText className="h-3.5 w-3.5" />
              <span>อ่านต่อหน้า {metrics.nextPageToRead}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
