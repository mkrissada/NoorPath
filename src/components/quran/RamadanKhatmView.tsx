import {
  Award,
  BookOpen,
  BookText,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  Flame,
  LayoutDashboard,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { useHeaderSlot } from '../../context/HeaderSlotContext';
import { downloadRamadanIcs } from '../../lib/ramadanIcs';
import {
  RAMADAN_1448_TOTAL_PAGES,
  applyRamadanPageDelta,
  applyRamadanTotalPages,
  buildRamadanSchedule,
  computeRamadanMetrics,
  createDefaultRamadanKhatmState,
  exportRamadanStateJson,
  formatThaiDateFull,
  formatThaiDateShort,
  getEffectiveRamadanDateKey,
  getScheduleDayStatus,
  importRamadanStateJson,
  isSessionCompleted,
  toggleRamadanSession,
} from '../../lib/ramadanKhatm';
import { getLocalDateKey } from '../../lib/storage';
import type { RamadanScheduleDay, RamadanStretchGoal } from '../../types/models';
import { ModalDialog } from '../shared/ModalDialog';

function DayTypeBadge({ row }: { row: RamadanScheduleDay }) {
  if (row.type === 'special_holiday') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--gold)]/50 bg-[var(--gold-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-primary)]">
        <Sparkles className="h-3 w-3 text-[var(--gold)]" />
        <span>วันหยุดพิเศษ{row.holidayLabel ? ` • ${row.holidayLabel}` : ''}</span>
      </span>
    );
  }
  if (row.type === 'holiday') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
        {row.holidayLabel ? `วันหยุด (${row.holidayLabel})` : 'วันหยุด'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
      วันทำงาน
    </span>
  );
}

export function RamadanKhatmView() {
  const {
    setQuranViewMode,
    juzIndex,
    ramadanKhatm,
    ramadanSimulatedDay,
    setRamadanSimulatedDay,
    updateRamadanKhatm,
    jumpToMushaf,
    syncRamadanRoundToGlobalKhatm,
    syncConfig,
  } = useApp();
  const { headerSlotEl } = useHeaderSlot();

  const todayDateKey = getLocalDateKey();
  const [scheduleExpanded, setScheduleExpanded] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [includeEveningIcs, setIncludeEveningIcs] = useState(true);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [roundInput, setRoundInput] = useState<number>(1);
  const [pageInRoundInput, setPageInRoundInput] = useState<string>('1');
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setFeedbackToast(msg);
    window.setTimeout(() => {
      setFeedbackToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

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
  const effectiveDateKey = getEffectiveRamadanDateKey(schedule, todayDateKey, effectiveOverrideDay);

  const metrics = useMemo(
    () => computeRamadanMetrics(ramadanKhatm, schedule, todayDateKey, effectiveOverrideDay),
    [ramadanKhatm, schedule, todayDateKey, effectiveOverrideDay]
  );

  const { todayRow } = metrics;

  const workdayCount = useMemo(
    () => schedule.filter((r) => r.type === 'workday').length,
    [schedule]
  );
  const holidayCount = schedule.length - workdayCount;

  const handleOpenUpdateModal = () => {
    const currentRound =
      ramadanKhatm.totalPagesRead > 0 && ramadanKhatm.totalPagesRead % RAMADAN_1448_TOTAL_PAGES === 0
        ? metrics.completedRounds
        : metrics.completedRounds + 1;
    const pageVal =
      ramadanKhatm.totalPagesRead === 0
        ? 0
        : ramadanKhatm.totalPagesRead % RAMADAN_1448_TOTAL_PAGES === 0
          ? RAMADAN_1448_TOTAL_PAGES
          : metrics.pagesInCurrentRound;
    setRoundInput(Math.max(1, currentRound));
    setPageInRoundInput(String(pageVal));
    setUpdateModalOpen(true);
  };

  const handleCommitManualPage = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPage = Number(pageInRoundInput);
    if (!Number.isFinite(parsedPage) || parsedPage < 0) return;
    const clampedRound = Math.max(1, Math.floor(roundInput));
    const clampedPage = Math.min(RAMADAN_1448_TOTAL_PAGES, Math.floor(parsedPage));
    const targetTotal = (clampedRound - 1) * RAMADAN_1448_TOTAL_PAGES + clampedPage;
    updateRamadanKhatm((prev) =>
      applyRamadanTotalPages(prev, targetTotal, effectiveDateKey, schedule, Date.now(), effectiveOverrideDay)
    );
    setUpdateModalOpen(false);
    showToast(`อัปเดตความคืบหน้าเป็น ${targetTotal.toLocaleString()} หน้าแล้ว`);
  };

  const handleDeltaPages = (delta: number) => {
    updateRamadanKhatm((prev) =>
      applyRamadanPageDelta(prev, delta, effectiveDateKey, schedule, Date.now(), effectiveOverrideDay)
    );
  };

  const handleToggleSession = (sessionId: string) => {
    updateRamadanKhatm((prev) =>
      toggleRamadanSession(
        prev,
        todayRow,
        sessionId,
        effectiveDateKey,
        schedule,
        Date.now(),
        effectiveOverrideDay
      )
    );
  };

  const handleToggleStretchGoal = (goal: RamadanStretchGoal) => {
    updateRamadanKhatm((prev) => ({
      ...prev,
      stretchGoalRounds: prev.stretchGoalRounds === goal ? null : goal,
      updatedAt: Date.now(),
    }));
  };

  const handleToggleCustomHoliday = (dateStr: string) => {
    updateRamadanKhatm((prev) => {
      const exists = prev.customHolidays.includes(dateStr);
      const nextHolidays = exists
        ? prev.customHolidays.filter((d) => d !== dateStr)
        : [...prev.customHolidays, dateStr].sort();
      return {
        ...prev,
        customHolidays: nextHolidays,
        updatedAt: Date.now(),
      };
    });
  };

  const handleExportRamadanJson = () => {
    const json = exportRamadanStateJson(ramadanKhatm);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `noorpath_ramadan_1448_${todayDateKey}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('ส่งออกข้อมูลแผนรอมฎอน (.json) แล้ว');
  };

  const handleImportRamadanJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const imported = importRamadanStateJson(text);
        updateRamadanKhatm(() => imported);
        showToast(`นำเข้าข้อมูลสำเร็จ (${imported.totalPagesRead} หน้า)`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'นำเข้าไฟล์ไม่สำเร็จ');
      }
    };
    reader.readAsText(file, 'utf8');
  };

  const unsyncedCompletedRounds = Math.max(
    0,
    metrics.completedRounds - ramadanKhatm.khatmSyncedRounds
  );

  const pendingStretchTargetPages =
    ramadanKhatm.stretchGoalRounds === 1.5
      ? 906
      : ramadanKhatm.stretchGoalRounds === 2.0
        ? 1208
        : null;

  return (
    <div className="mx-auto max-w-4xl px-3 sm:px-5 py-4 sm:py-6 space-y-5">
      {/* Shared Top Header Slot */}
      {headerSlotEl &&
        createPortal(
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--gold-soft)] text-[var(--gold)]">
                <Moon className="h-4 w-4" />
              </div>
              <span className="truncate text-sm sm:text-base font-bold text-[var(--text-primary)]">
                Ramadan 1448
              </span>
            </div>

            <div
              className="inline-flex shrink-0 items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5"
              role="group"
              aria-label="สลับโหมดอัลกุรอาน"
            >
              <button
                type="button"
                onClick={() => setQuranViewMode('dashboard')}
                aria-pressed={false}
                title="Quran"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">แดชบอร์ด</span>
              </button>
              <button
                type="button"
                onClick={() => setQuranViewMode('ramadan')}
                aria-pressed={true}
                title="แผนคอตัมรอมฎอน 1448"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-semibold text-white shadow-xs"
              >
                <Moon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">รอมฎอน</span>
              </button>
              <button
                type="button"
                onClick={() => setQuranViewMode('reader')}
                aria-pressed={false}
                title="อัลกุรอานพร้อมคำแปล"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">คำแปล</span>
              </button>
              <button
                type="button"
                onClick={() => setQuranViewMode('mushaf')}
                aria-pressed={false}
                title="มุศฮัฟ (หน้าเล่มจริง)"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <BookText className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">มุศฮัฟ</span>
              </button>
            </div>
          </div>,
          headerSlotEl
        )}

      {feedbackToast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[var(--accent-text)]"
        >
          {feedbackToast}
        </div>
      )}

      {/* Pre-Ramadan Countdown / Simulator Banner */}
      {(metrics.phase === 'countdown' || ramadanSimulatedDay !== null) && (
        <section className="rounded-2xl border border-[var(--gold)]/40 bg-[var(--gold-soft)]/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <Moon className="h-4 w-4 shrink-0 text-[var(--gold)]" />
            {ramadanSimulatedDay !== null ? (
              <span className="font-semibold text-[var(--text-primary)]">
                โหมดจำลองวัน (ล็อกไว้): <strong>รอมฎอนวันที่ {effectiveOverrideDay}</strong> ({formatThaiDateShort(todayRow.dateStr, true)}) — อ่านในมุศฮัฟ/คำแปลจะบันทึกหน้าอัตโนมัติ
              </span>
            ) : (
              <span className="font-semibold text-[var(--text-primary)]">
                อีก <strong>{metrics.daysUntilStart} วัน</strong> จะเข้าสู่รอมฎอน 1448 ฮ.ศ. ({formatThaiDateFull(schedule[0].dateStr)})
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <span>ทดลองดูวันที่:</span>
              <select
                aria-label="จำลองวันที่รอมฎอน"
                value={ramadanSimulatedDay ?? ''}
                onChange={(e) =>
                  setRamadanSimulatedDay(e.target.value ? Number(e.target.value) : null)
                }
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value="">วันจริง (Countdown)</option>
                {schedule.map((r) => (
                  <option key={r.day} value={r.day}>
                    วันที่ {r.day} ({formatThaiDateShort(r.dateStr)})
                  </option>
                ))}
              </select>
            </label>
            {ramadanSimulatedDay !== null && (
              <button
                type="button"
                onClick={() => setRamadanSimulatedDay(null)}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
              >
                กลับวันจริง
              </button>
            )}
          </div>
        </section>
      )}

      {/* 1. Dashboard Hero Card */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                รอมฎอนวันที่ {metrics.currentRamadanDay} / {schedule.length}
              </h1>
              <DayTypeBadge row={todayRow} />
              {todayRow.longWeekend && (
                <span className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-text)]">
                  หยุดยาว {todayRow.longWeekend.index}/{todayRow.longWeekend.total}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-muted)]">
              {formatThaiDateFull(todayRow.dateStr)} • เป้าหมายวันนี้: หน้า {todayRow.start}–{todayRow.end} ({todayRow.target} หน้า)
              {todayRow.milestone ? ` • ${todayRow.milestone}` : ''}
            </p>
          </div>

          {/* Pace Badge */}
          <div className="shrink-0">
            {metrics.paceStatus === 'ahead' && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <TrendingUp className="h-3.5 w-3.5" />
                นำหน้าแผน +{metrics.aheadOfToday} หน้า
              </span>
            )}
            {metrics.paceStatus === 'on_track_done' && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                ครบเป้าหมายวันนี้แล้ว
              </span>
            )}
            {metrics.paceStatus === 'in_progress' && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/12 px-3 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                <BookOpen className="h-3.5 w-3.5" />
                เหลือวันนี้ {metrics.remainingToday} หน้า
              </span>
            )}
            {metrics.paceStatus === 'behind' && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                <Flame className="h-3.5 w-3.5" />
                ตามหลัง {metrics.behindFromYesterday} หน้า (เหลือวันนี้ {metrics.remainingToday} หน้า)
              </span>
            )}
          </div>
        </div>

        {/* Primary Progress Bar (Zero-Pressure locked at 604) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
            <span className="font-semibold text-[var(--text-secondary)]">
              เป้าหมายหลัก: 1 รอบ (30 ญุซอ์)
            </span>
            <span className="font-bold tabular-nums text-[var(--text-primary)]">
              {metrics.primaryBarPages.toLocaleString()} / {RAMADAN_1448_TOTAL_PAGES} หน้า ({metrics.primaryBarPercent}%)
            </span>
          </div>

          <div className="relative h-4 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)]/70">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${metrics.primaryBarPercent}%` }}
            />
          </div>

          {/* Round 2+ Trophy & Bonus Bar */}
          {metrics.completedRounds >= 1 && (
            <div className="rounded-xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/60 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-[var(--gold)]" />
                  {metrics.pagesInCurrentRound === 0
                    ? `🏆 จบแล้ว ${metrics.completedRounds} รอบสมบูรณ์! (อ่านรวม ${ramadanKhatm.totalPagesRead.toLocaleString()} หน้า)`
                    : `🏆 จบแล้ว ${metrics.completedRounds} รอบ • รอบที่ ${metrics.completedRounds + 1}: หน้า ${metrics.pagesInCurrentRound}/604 (${metrics.bonusBarPercent}%)`}
                </span>
                {unsyncedCompletedRounds > 0 && (
                  <button
                    type="button"
                    onClick={syncRamadanRoundToGlobalKhatm}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold)] px-2.5 py-1 text-[11px] font-bold text-white shadow-xs hover:opacity-90"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    บันทึกเข้าสถิติคอตัมรวม (+{unsyncedCompletedRounds} รอบ)
                  </button>
                )}
              </div>
              {metrics.pagesInCurrentRound > 0 && (
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                  <div
                    className="h-full rounded-full bg-[var(--gold)] transition-all duration-300"
                    style={{ width: `${metrics.bonusBarPercent}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Opt-in Stretch Goal Badge */}
          {pendingStretchTargetPages && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">
                เป้าเสริมที่เลือกไว้: <strong className="text-[var(--text-primary)]">{ramadanKhatm.stretchGoalRounds} รอบ</strong> ({pendingStretchTargetPages.toLocaleString()} หน้า)
              </span>
              <span className="font-bold tabular-nums text-[var(--accent-text)]">
                {ramadanKhatm.totalPagesRead.toLocaleString()} / {pendingStretchTargetPages.toLocaleString()} หน้า (
                {Math.min(100, Math.round((ramadanKhatm.totalPagesRead / pendingStretchTargetPages) * 1000) / 10)}%)
              </span>
            </div>
          )}
        </div>

        {/* Quick Action CTAs */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => jumpToMushaf({ page: metrics.nextPageToRead })}
            className="inline-flex min-h-[42px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
          >
            <BookText className="h-4 w-4" />
            <span>เปิดอ่านต่อ (หน้า {metrics.nextPageToRead})</span>
          </button>

          <button
            type="button"
            onClick={handleOpenUpdateModal}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
          >
            <Plus className="h-4 w-4 text-[var(--accent)]" />
            <span>อัปเดตหน้าล่าสุด</span>
          </button>

          <div className="flex items-center gap-1.5 ml-auto">
            {[1, 5, 10].map((inc) => (
              <button
                key={inc}
                type="button"
                onClick={() => handleDeltaPages(inc)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold tabular-nums text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
              >
                +{inc}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Today's Session Checklist */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              เช็กลิสต์รอบอ่านวันนี้ (วันที่ {todayRow.day})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {todayRow.type === 'workday'
                ? `จังหวะวันทำงาน: จบ ${todayRow.target} หน้าตั้งแต่เช้า หลังตะรอวีห์พักผ่อนหรืออ่านโบนัส`
                : `จังหวะวันหยุด: ซอย ${todayRow.sessions.length} รอบกันล้า (รวม ${todayRow.target} หน้า)`}
            </p>
          </div>
          <span className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
            อ่านแล้ววันนี้ ~{(ramadanKhatm.dailyLogs[effectiveDateKey] ?? 0).toLocaleString()} หน้า
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {todayRow.sessions.map((session) => {
            const done = isSessionCompleted(ramadanKhatm, todayRow, session);
            return (
              <button
                key={session.id}
                type="button"
                onClick={() => handleToggleSession(session.id)}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  done
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/80 text-[var(--text-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)]/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      done
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold truncate">{session.label}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      เวลา {session.time} น. • หน้า {session.startPage}–{session.targetEndPage}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--accent-text)] border border-[var(--border-color)]/60">
                  {session.pages} หน้า
                </span>
              </button>
            );
          })}
        </div>

        {todayRow.type === 'workday' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)]/70 bg-[var(--bg-elevated)]/60 px-3.5 py-2.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              🌙 อ่านโบนัสหลังตะรอวีห์ (ช่วยหักลบวันหยุดล่วงหน้า):
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDeltaPages(5)}
                className="rounded-lg border border-[var(--gold)]/45 bg-[var(--gold-soft)] px-3 py-1 text-xs font-bold text-[var(--text-primary)] hover:opacity-90"
              >
                +5 หน้า
              </button>
              <button
                type="button"
                onClick={() => handleDeltaPages(10)}
                className="rounded-lg border border-[var(--gold)]/45 bg-[var(--gold-soft)] px-3 py-1 text-xs font-bold text-[var(--text-primary)] hover:opacity-90"
              >
                +10 หน้า
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Conditional Momentum Forecast Card */}
      {metrics.forecastVisible && (
        <section className="rounded-2xl border border-emerald-500/35 bg-emerald-500/8 p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3.5">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                การคาดการณ์จังหวะการอ่าน (Weighted Pace Forecast)
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                จังหวะการอ่านยอดเยี่ยม! (สปีด <strong>{Math.round(metrics.paceRatio * 100)}%</strong> ของแผน
                {metrics.projectedNextKhatmDay !== null && (
                  <>
                    {' '}• คาดว่าจะจบรอบที่ {metrics.nextRoundNumber} ใน{' '}
                    <strong>รอมฎอนวันที่ {metrics.projectedNextKhatmDay}</strong>
                  </>
                )}
                ) และมีโอกาสจบเดือนที่ <strong>{metrics.projectedRounds} รอบ</strong>
              </p>
            </div>
          </div>

          {metrics.nextMilestone !== null && (
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              💡 อยากแตะ <strong>{metrics.nextMilestone} รอบ</strong> ({Math.ceil(metrics.nextMilestone * 604).toLocaleString()} หน้า)?{' '}
              ต้องอ่านเฉลี่ยวันละ <strong>{metrics.avgPagesPerDayForNextMilestone} หน้า</strong>{' '}
              (จากเดิมเฉลี่ย {metrics.currentAvgPagesPerDay} หน้า/วัน
              {metrics.extraPagesPerDayFromPace > 0 &&
                ` หรือเพิ่มจากจังหวะเดิมอีก ${metrics.extraPagesPerDayFromPace} หน้า/วัน`}
              {' '}ใน {metrics.remainingDaysForTarget} วันที่เหลือ)
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">ตั้งเป้าเสริม (ไม่บังคับ):</span>
            {([1.5, 2.0] as const).map((goal) => {
              const active = ramadanKhatm.stretchGoalRounds === goal;
              return (
                <button
                  key={goal}
                  type="button"
                  onClick={() => handleToggleStretchGoal(goal)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                  }`}
                >
                  {active ? `✓ เป้าเสริม ${goal} รอบ` : `ตั้งเป้าเสริม ${goal} รอบ`}
                </button>
              );
            })}
            {ramadanKhatm.stretchGoalRounds !== null && (
              <button
                type="button"
                onClick={() => handleToggleStretchGoal(ramadanKhatm.stretchGoalRounds)}
                className="rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                กลับเป็น 1 รอบ
              </button>
            )}
          </div>
        </section>
      )}

      {/* 4. Full 29/30-Day Schedule (Collapsible) */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] overflow-hidden">
        <button
          type="button"
          onClick={() => setScheduleExpanded((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-4 sm:px-5 py-4 text-left hover:bg-[var(--bg-elevated)]/60 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Calendar className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                ตาราง {schedule.length} วัน (30 ญุซอ์ / 604 หน้า)
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                วันทำงาน {workdayCount} วัน • วันหยุด {holidayCount} วัน • {formatThaiDateShort(schedule[0].dateStr)} – {formatThaiDateShort(schedule[schedule.length - 1].dateStr, true)}
              </p>
            </div>
          </div>
          {scheduleExpanded ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          )}
        </button>

        {scheduleExpanded && (
          <div className="border-t border-[var(--border-color)] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-elevated)] text-[11px] font-bold text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap">รอมฎอน</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">วันที่ (2570)</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">ประเภท</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">เป้า</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">ช่วงหน้า &amp; Milestone</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-center">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]/60">
                {schedule.map((row) => {
                  const status = getScheduleDayStatus(
                    row,
                    ramadanKhatm.totalPagesRead,
                    metrics.currentRamadanDay,
                    metrics.phase
                  );
                  const isToday = row.day === metrics.currentRamadanDay;
                  const canToggleCustomHoliday =
                    row.dayOfWeek !== 0 &&
                    row.dayOfWeek !== 6 &&
                    row.type !== 'special_holiday';
                  const isCustomHoliday = ramadanKhatm.customHolidays.includes(row.dateStr);

                  return (
                    <tr
                      key={row.day}
                      className={`${
                        isToday
                          ? 'bg-[var(--accent-soft)]/55'
                          : row.longWeekend
                            ? 'bg-[var(--gold-soft)]/30'
                            : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 font-bold tabular-nums text-[var(--text-primary)] whitespace-nowrap">
                        วันที่ {row.day}
                        {isToday && (
                          <span className="ml-1.5 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] text-white">
                            วันนี้
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-[var(--text-secondary)]">
                        {formatThaiDateShort(row.dateStr)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <DayTypeBadge row={row} />
                          {canToggleCustomHoliday && (
                            <button
                              type="button"
                              onClick={() => handleToggleCustomHoliday(row.dateStr)}
                              title={
                                isCustomHoliday
                                  ? 'ยกเลิกวันหยุดเพิ่ม (กลับเป็นวันทำงาน)'
                                  : 'ตั้งเป็นวันลา/หยุดเพิ่ม (ปรับตารางอัตโนมัติ)'
                              }
                              className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                            >
                              {isCustomHoliday ? 'คืนวันทำงาน' : '+วันลา'}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums whitespace-nowrap text-[var(--text-primary)]">
                        {row.target} หน้า
                      </td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                        <span className="font-medium tabular-nums">
                          หน้า {row.start}–{row.end}
                        </span>
                        {row.milestone && (
                          <span className="ml-1.5 font-semibold text-[var(--accent-text)]">
                            ({row.milestone})
                          </span>
                        )}
                        {row.longWeekend && (
                          <span className="ml-1.5 text-[11px] text-[var(--gold)] font-semibold">
                            • หยุดยาว {row.longWeekend.index}/{row.longWeekend.total}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        {status === 'done' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            <Check className="h-3 w-3" /> เสร็จแล้ว
                          </span>
                        )}
                        {status === 'in_progress' && (
                          <span className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                            กำลังทำ
                          </span>
                        )}
                        {status === 'pending' && (
                          <span className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                            รอดำเนินการ
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. Settings, Calendar Export (.ics) & Backup */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] overflow-hidden">
        <button
          type="button"
          onClick={() => setSettingsExpanded((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-4 sm:px-5 py-4 text-left hover:bg-[var(--bg-elevated)]/60 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Settings className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                ตั้งค่าวันเริ่มรอมฎอน • แจ้งเตือนปฏิทิน (.ics) • สำรองข้อมูล
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                วันเริ่มปัจจุบัน: {formatThaiDateFull(schedule[0].dateStr)} ({schedule.length} วัน)
              </p>
            </div>
          </div>
          {settingsExpanded ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          )}
        </button>

        {settingsExpanded && (
          <div className="border-t border-[var(--border-color)] p-4 sm:p-5 space-y-5 text-xs sm:text-sm">
            {/* Moon Sighting Offset */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[var(--text-primary)]">
                  เลื่อนวันเริ่มรอมฎอน +1 วัน (กรณีดูดวงจันทร์เริ่ม 9 ก.พ. 70)
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  จัดวันทำงาน/วันหยุดและชดเชยมาฆบูชา (22 ก.พ.) ตามปฏิทินจริงให้อัตโนมัติโดยไม่รีเซ็ตหน้าที่อ่านแล้ว
                </div>
              </div>
              <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
                <button
                  type="button"
                  onClick={() =>
                    updateRamadanKhatm((prev) => ({
                      ...prev,
                      offsetDays: 0,
                      updatedAt: Date.now(),
                    }))
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    ramadanKhatm.offsetDays === 0
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  8 ก.พ. (ปกติ)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateRamadanKhatm((prev) => ({
                      ...prev,
                      offsetDays: 1,
                      updatedAt: Date.now(),
                    }))
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    ramadanKhatm.offsetDays === 1
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  9 ก.พ. (+1 วัน)
                </button>
              </div>
            </div>

            {/* 29 vs 30 days */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)]/60 pt-4">
              <div>
                <div className="font-bold text-[var(--text-primary)]">จำนวนวันในเดือนรอมฎอน</div>
                <div className="text-xs text-[var(--text-muted)]">
                  ค่าเริ่มต้น 29 วันเพื่อจบ 604 หน้าอย่างปลอดภัย (ปรับเป็น 30 วันได้หากประกาศครบ 30 วัน)
                </div>
              </div>
              <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
                {([29, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() =>
                      updateRamadanKhatm((prev) => ({
                        ...prev,
                        ramadanDays: days,
                        updatedAt: Date.now(),
                      }))
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                      ramadanKhatm.ramadanDays === days
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {days} วัน
                  </button>
                ))}
              </div>
            </div>

            {/* .ics Calendar Reminders */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-[var(--text-primary)]">
                    แจ้งเตือนผ่านปฏิทินของเครื่อง (.ics)
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    รองรับ Apple Calendar (iPad/iPhone) และ Google Calendar พร้อม Timezone Asia/Bangkok
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    downloadRamadanIcs(schedule, { includeEveningCheckin: includeEveningIcs });
                    showToast('ดาวน์โหลดไฟล์แจ้งเตือน .ics แล้ว');
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[var(--accent-hover)]"
                >
                  <CalendarPlus className="h-4 w-4" />
                  <span>ดาวน์โหลด .ics</span>
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeEveningIcs}
                  onChange={(e) => setIncludeEveningIcs(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>รวมแจ้งเตือนเช็กสถานะ 21:15 น. หลังตะรอวีห์ในวันทำงาน (ไม่รวมคืนสุดท้ายก่อนอีด)</span>
              </label>
            </div>

            {/* Sync + Export / Import + Reset */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)]/60 pt-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Cloud className="h-4 w-4 text-[var(--accent)]" />
                <span>
                  {syncConfig.enabled
                    ? 'Cloud Sync เปิดอยู่ — ข้อมูลแผนรอมฎอนจะซิงก์กับ Google Sheets อัตโนมัติ'
                    : 'Cloud Sync ปิดอยู่ — ข้อมูลเก็บในเครื่อง (สามารถ Export/Import JSON ได้)'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportRamadanJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import JSON</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportRamadanJson(f);
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--danger)] hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>รีเซ็ตแผน</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Update Latest Page Modal */}
      <ModalDialog
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        title="อัปเดตหน้าที่อ่านล่าสุด"
        subtitle="บันทึกตรงจากมุศฮัฟ 604 หน้า (รองรับการอ่านมากกว่า 1 รอบ)"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCommitManualPage} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-semibold text-[var(--text-secondary)]">
              <span>รอบที่</span>
              <input
                type="number"
                min={1}
                max={20}
                value={roundInput}
                onChange={(e) => setRoundInput(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-sm font-bold tabular-nums text-[var(--text-primary)]"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold text-[var(--text-secondary)]">
              <span>หน้าที่ (0–604)</span>
              <input
                type="number"
                min={0}
                max={604}
                value={pageInRoundInput}
                onChange={(e) => setPageInRoundInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-sm font-bold tabular-nums text-[var(--text-primary)]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[var(--text-muted)]">ปรับด่วนจากยอดเดิม:</span>
            {[-1, 1, 5, 10, 15].map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() => {
                  handleDeltaPages(delta);
                  setUpdateModalOpen(false);
                }}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-bold tabular-nums text-[var(--text-primary)] hover:border-[var(--accent)]"
              >
                {delta > 0 ? `+${delta}` : delta} หน้า
              </button>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUpdateModalOpen(false)}
              className="rounded-xl border border-[var(--border-color)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
            >
              บันทึก
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Reset Confirmation Modal */}
      <ModalDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="ยืนยันการรีเซ็ตแผนรอมฎอน?"
        subtitle="การดำเนินการนี้จะล้างจำนวนหน้าที่อ่านสะสมในแผนรอมฎอนกลับเป็น 0"
        maxWidthClass="max-w-sm"
      >
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setResetConfirmOpen(false)}
            className="rounded-xl border border-[var(--border-color)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => {
              updateRamadanKhatm(() => ({
                ...createDefaultRamadanKhatmState(),
                updatedAt: Date.now(),
              }));
              setResetConfirmOpen(false);
              showToast('รีเซ็ตแผนรอมฎอนเป็น 0 หน้าแล้ว');
            }}
            className="rounded-xl bg-[var(--danger)] px-4 py-2 text-xs font-bold text-white"
          >
            รีเซ็ตเป็น 0
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
