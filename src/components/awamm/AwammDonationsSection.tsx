import {
  Calendar,
  CheckCircle2,
  Coins,
  HandHeart,
  Landmark,
  Pencil,
  PiggyBank,
  Plane,
  Plus,
  Repeat,
  ShieldCheck,
  Target,
  Trash2,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  computeDonationSummary,
  formatBaht,
} from '../../lib/donationStats';
import { getLocalDateKey } from '../../lib/storage';
import type {
  DonationEntry,
  DonationFrequency,
  DonationType,
  SavingsGoal,
} from '../../types/models';
import { StackedRatioBar } from '../dashboard/DashboardCharts';

const QUICK_AMOUNTS = [100, 200, 500, 1000];
const QUICK_GOAL_AMOUNTS = [500, 1000, 2000, 5000];

type HistoryFilter =
  | 'all'
  | 'mosque_charity'
  | 'other_one_time'
  | 'other_monthly'
  | 'goals';

function formatThaiDate(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('th-TH', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function AwammDonationsSection() {
  const {
    donationEntries,
    savingsGoals,
    saveDonationEntry,
    removeDonationEntry,
    saveSavingsGoal,
    removeSavingsGoal,
  } = useApp();

  const summary = useMemo(
    () => computeDonationSummary(donationEntries, savingsGoals),
    [donationEntries, savingsGoals]
  );

  // Quick donation form state
  const [donationFormOpen, setDonationFormOpen] = useState(false);
  const [editingDonationId, setEditingDonationId] = useState<string | null>(null);
  const [formKind, setFormKind] = useState<'mosque_charity' | 'other_donation'>('mosque_charity');
  const [date, setDate] = useState(() => getLocalDateKey());
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');

  // Mosque dual-mode state
  const [useDirect, setUseDirect] = useState(true);
  const [directInput, setDirectInput] = useState('200');
  const [useFood, setUseFood] = useState(false);
  const [foodInput, setFoodInput] = useState('150');

  // Other donation state
  const [frequency, setFrequency] = useState<DonationFrequency>('one_time');
  const [otherAmountInput, setOtherAmountInput] = useState('500');

  // Goal deposit / withdraw state
  const [activeGoalDepositId, setActiveGoalDepositId] = useState<string | null>(null);
  const [goalActionMode, setGoalActionMode] = useState<'goal_saving' | 'goal_withdraw'>('goal_saving');
  const [goalAmountInput, setGoalAmountInput] = useState('1000');
  const [goalDate, setGoalDate] = useState(() => getLocalDateKey());
  const [goalNote, setGoalNote] = useState('');

  // Goal add / edit modal state
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalNameInput, setGoalNameInput] = useState('');
  const [goalDescInput, setGoalDescInput] = useState('');
  const [goalTargetInput, setGoalTargetInput] = useState('10000');
  const [goalIsAnnual, setGoalIsAnnual] = useState(false);
  const [goalStopWhenReached, setGoalStopWhenReached] = useState(false);
  const [goalMilestoneLabel, setGoalMilestoneLabel] = useState('');
  const [goalMilestoneAmount, setGoalMilestoneAmount] = useState('');

  // Feedback banner & filters
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmWithdrawGoalId, setConfirmWithdrawGoalId] = useState<string | null>(null);

  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of donationEntries) {
      if (e.date && e.date.length >= 7) set.add(e.date.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [donationEntries]);

  const filteredEntries = useMemo(() => {
    return donationEntries.filter((e) => {
      if (filterMonth !== 'all' && !e.date.startsWith(filterMonth)) return false;
      if (historyFilter === 'mosque_charity') return e.type === 'mosque_charity';
      if (historyFilter === 'other_one_time') {
        return e.type === 'other_donation' && e.frequency !== 'monthly';
      }
      if (historyFilter === 'other_monthly') {
        return e.type === 'other_donation' && e.frequency === 'monthly';
      }
      if (historyFilter === 'goals') {
        return e.type === 'goal_saving' || e.type === 'goal_withdraw';
      }
      return true;
    });
  }, [donationEntries, filterMonth, historyFilter]);

  const maxMonthlyCombined = useMemo(
    () => Math.max(1, ...summary.monthlySeries.map((m) => m.total)),
    [summary.monthlySeries]
  );

  const combinedMosqueTotal = useMemo(() => {
    const d = useDirect ? Math.max(0, Number(directInput) || 0) : 0;
    const f = useFood ? Math.max(0, Number(foodInput) || 0) : 0;
    return Math.round(d + f);
  }, [useDirect, directInput, useFood, foodInput]);

  const openNewDonationForm = (kind: 'mosque_charity' | 'other_donation') => {
    setEditingDonationId(null);
    setFormKind(kind);
    setDate(getLocalDateKey());
    setTitle('');
    setNote('');
    setUseDirect(true);
    setDirectInput('200');
    setUseFood(false);
    setFoodInput('150');
    setFrequency('one_time');
    setOtherAmountInput('500');
    setFeedback(null);
    setDonationFormOpen(true);
  };

  const openEditDonationForm = (entry: DonationEntry) => {
    if (entry.type === 'goal_saving' || entry.type === 'goal_withdraw') {
      if (entry.goalId) {
        setActiveGoalDepositId(entry.goalId);
        setGoalActionMode(entry.type);
        setGoalAmountInput(String(entry.amount));
        setGoalDate(entry.date);
        setGoalNote(entry.note ?? '');
      }
      return;
    }

    setEditingDonationId(entry.id);
    setFormKind(entry.type === 'mosque_charity' ? 'mosque_charity' : 'other_donation');
    setDate(entry.date);
    setTitle(entry.title);
    setNote(entry.note ?? '');

    if (entry.type === 'mosque_charity') {
      const hasDirect = (entry.directAmount ?? 0) > 0;
      const hasFood = (entry.foodAmount ?? 0) > 0;
      setUseDirect(hasDirect || !hasFood);
      setDirectInput(String(entry.directAmount ?? (hasFood ? 0 : entry.amount)));
      setUseFood(hasFood);
      setFoodInput(String(entry.foodAmount ?? 0));
    } else {
      setFrequency(entry.frequency ?? 'one_time');
      setOtherAmountInput(String(entry.amount));
    }
    setFeedback(null);
    setDonationFormOpen(true);
  };

  const handleDonationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (formKind === 'mosque_charity') {
      const d = useDirect ? Math.max(0, Math.round(Number(directInput) || 0)) : 0;
      const f = useFood ? Math.max(0, Math.round(Number(foodInput) || 0)) : 0;
      const res = saveDonationEntry({
        id: editingDonationId ?? undefined,
        date,
        type: 'mosque_charity',
        title: title.trim() || 'ร่วมงานมัสยิด / งานการกุศล',
        directAmount: d > 0 ? d : undefined,
        foodAmount: f > 0 ? f : undefined,
        amount: d + f,
        note: note.trim() || undefined,
      });
      if (!res.ok) {
        setFeedback({ ok: false, msg: res.error ?? 'บันทึกไม่สำเร็จ' });
        return;
      }
      setFeedback({ ok: true, msg: `บันทึกงานมัสยิด/การกุศล ${formatBaht(d + f)} แล้ว` });
      setDonationFormOpen(false);
      setEditingDonationId(null);
      return;
    }

    const amt = Math.max(0, Math.round(Number(otherAmountInput) || 0));
    const res = saveDonationEntry({
      id: editingDonationId ?? undefined,
      date,
      type: 'other_donation',
      title: title.trim() || (frequency === 'monthly' ? 'บริจาครายเดือน' : 'บริจาคทั่วไป'),
      amount: amt,
      frequency,
      note: note.trim() || undefined,
    });
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error ?? 'บันทึกไม่สำเร็จ' });
      return;
    }
    setFeedback({ ok: true, msg: `บันทึกการบริจาค ${formatBaht(amt)} แล้ว` });
    setDonationFormOpen(false);
    setEditingDonationId(null);
  };

  const handleGoalTransaction = (
    goal: SavingsGoal,
    mode: DonationType,
    amountOverride?: number
  ) => {
    const amt = amountOverride ?? Math.max(0, Math.round(Number(goalAmountInput) || 0));
    const res = saveDonationEntry({
      date: goalDate || getLocalDateKey(),
      type: mode,
      goalId: goal.id,
      title:
        mode === 'goal_withdraw'
          ? `เบิกใช้: ${goal.name}`
          : `สะสม: ${goal.name}`,
      amount: amt,
      note: goalNote.trim() || undefined,
    });

    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error ?? 'ไม่สามารถบันทึกได้' });
      return;
    }

    if (res.capped && res.entry) {
      setFeedback({
        ok: true,
        msg: `ปรับยอดเป็น ${formatBaht(res.entry.amount)} เพื่อให้พอดีเป้า (ครบแล้วหยุดสะสมเพิ่มอัตโนมัติ)`,
      });
    } else if (res.entry) {
      setFeedback({
        ok: true,
        msg:
          mode === 'goal_withdraw'
            ? `บันทึกการเบิกใช้จาก ${goal.name} จำนวน ${formatBaht(res.entry.amount)} แล้ว`
            : `สะสมเข้า ${goal.name} เพิ่ม ${formatBaht(res.entry.amount)} แล้ว`,
      });
    }

    setActiveGoalDepositId(null);
    setGoalNote('');
    setConfirmWithdrawGoalId(null);
  };

  const openNewGoalForm = () => {
    setEditingGoalId(null);
    setGoalNameInput('');
    setGoalDescInput('');
    setGoalTargetInput('10000');
    setGoalIsAnnual(false);
    setGoalStopWhenReached(false);
    setGoalMilestoneLabel('');
    setGoalMilestoneAmount('');
    setGoalFormOpen(true);
  };

  const openEditGoalForm = (goal: SavingsGoal) => {
    setEditingGoalId(goal.id);
    setGoalNameInput(goal.name);
    setGoalDescInput(goal.description ?? '');
    setGoalTargetInput(String(goal.targetAmount));
    setGoalIsAnnual(Boolean(goal.isAnnual));
    setGoalStopWhenReached(Boolean(goal.stopWhenReached));
    setGoalMilestoneLabel(goal.milestone?.label ?? '');
    setGoalMilestoneAmount(goal.milestone?.amount ? String(goal.milestone.amount) : '');
    setGoalFormOpen(true);
  };

  const handleGoalFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmt = Math.max(100, Math.round(Number(goalTargetInput) || 0));
    const msAmt = Math.round(Number(goalMilestoneAmount) || 0);
    const existing = editingGoalId
      ? savingsGoals.find((g) => g.id === editingGoalId)
      : undefined;

    saveSavingsGoal({
      id: editingGoalId ?? undefined,
      name: goalNameInput.trim() || 'เป้าหมายสะสมใหม่',
      description: goalDescInput.trim() || undefined,
      targetAmount: targetAmt,
      isAnnual: goalIsAnnual,
      stopWhenReached: goalStopWhenReached,
      isPreset: existing?.isPreset,
      perPerson: existing?.perPerson,
      peopleCount: existing?.peopleCount,
      milestone:
        goalMilestoneLabel.trim() && msAmt > 0
          ? {
              label: goalMilestoneLabel.trim(),
              amount: msAmt,
              perPerson: existing?.milestone?.perPerson,
              peopleCount: existing?.milestone?.peopleCount,
            }
          : existing?.milestone,
    });
    setGoalFormOpen(false);
    setEditingGoalId(null);
    setFeedback({ ok: true, msg: 'บันทึกเป้าหมายการสะสมเรียบร้อยแล้ว' });
  };

  const goalNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of summary.goalProgressList) {
      m.set(g.goal.id, g.goal.name);
    }
    return m;
  }, [summary.goalProgressList]);

  return (
    <div className="space-y-5 pb-6">
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium ${
            feedback.ok
              ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'border-[var(--danger)]/50 bg-[var(--danger-soft)] text-[var(--danger)]'
          }`}
        >
          <span>{feedback.msg}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="shrink-0 opacity-75 hover:opacity-100"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1. Summary KPIs + Visual Charts */}
      <section className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>ยอดบริจาครวม</span>
              <HandHeart className="h-4 w-4 text-[var(--accent)]" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {formatBaht(summary.totalDirectDonations)}
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
              เดือนนี้ {formatBaht(summary.thisMonthDonations)} • ปีนี้{' '}
              {formatBaht(summary.thisYearDonations)}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>งานมัสยิด / การกุศล</span>
              <Landmark className="h-4 w-4 text-[var(--gold)]" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {formatBaht(summary.mosqueTotal)}
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
              บริจาคตรง {formatBaht(summary.mosqueDirectTotal)} • ซื้ออาหาร{' '}
              {formatBaht(summary.mosqueFoodTotal)}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>บริจาครายการอื่น</span>
              <Repeat className="h-4 w-4 text-sky-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {formatBaht(summary.otherTotal)}
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
              ครั้งเดียว {formatBaht(summary.otherOneTimeTotal)} • รายเดือน{' '}
              {formatBaht(summary.otherMonthlyTotal)}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>เงินสะสมตามเป้าหมาย</span>
              <PiggyBank className="h-4 w-4 text-[var(--accent)]" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--accent-text)]">
              {formatBaht(summary.totalGoalsSavedBalance)}
            </div>
            <div className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
              รวมบริจาค+สะสม {formatBaht(summary.grandTotalCombined)}
            </div>
          </div>
        </div>

        {/* Visual Breakdown Row */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Coins className="h-4 w-4 text-[var(--gold)]" />
                สัดส่วนยอดบริจาคและเงินสะสม (บาท)
              </h3>
              <span className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
                {formatBaht(summary.grandTotalCombined)}
              </span>
            </div>
            <StackedRatioBar
              emptyLabel="ยังไม่มีข้อมูลการบริจาคหรือเงินสะสม"
              segments={[
                {
                  label: 'บริจาคตรงมัสยิด',
                  value: summary.mosqueDirectTotal,
                  color: 'var(--accent)',
                },
                {
                  label: 'ซื้ออาหารงานมัสยิด',
                  value: summary.mosqueFoodTotal,
                  color: 'var(--gold)',
                },
                {
                  label: 'ครั้งเดียว',
                  value: summary.otherOneTimeTotal,
                  color: '#0ea5e9',
                },
                {
                  label: 'รายเดือน',
                  value: summary.otherMonthlyTotal,
                  color: '#6366f1',
                },
                {
                  label: 'สะสมเป้าหมาย',
                  value: summary.totalGoalsSavedBalance,
                  color: '#10b981',
                },
              ]}
            />
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Wallet className="h-4 w-4 text-[var(--accent)]" />
                ยอดบริจาคและสะสม 6 เดือนล่าสุด
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">บาท / เดือน</span>
            </div>

            <div className="grid grid-cols-6 items-end gap-2 rounded-xl bg-[var(--bg-subtle)]/50 px-3 pt-4 pb-2 h-28">
              {summary.monthlySeries.map((pt) => {
                const pct =
                  pt.total > 0
                    ? Math.max(14, Math.round((pt.total / maxMonthlyCombined) * 100))
                    : 5;
                return (
                  <div
                    key={pt.monthKey}
                    className="flex h-full flex-col items-center justify-end gap-1"
                    title={`${pt.label}: รวม ${formatBaht(pt.total)} (มัสยิด ${formatBaht(pt.mosqueTotal)} • อื่นๆ ${formatBaht(pt.otherTotal)} • สะสมเป้า ${formatBaht(pt.goalSavedTotal)})`}
                  >
                    <span className="text-[9px] font-bold tabular-nums text-[var(--text-secondary)] leading-none">
                      {pt.total > 0
                        ? pt.total >= 1000
                          ? `${(pt.total / 1000).toFixed(1)}k`
                          : pt.total
                        : ''}
                    </span>
                    <div
                      className="w-full max-w-[32px] rounded-t-md transition-all"
                      style={{
                        height: `${pct}%`,
                        backgroundColor:
                          pt.total > 0 ? 'var(--accent)' : 'var(--border-color)',
                        opacity: pt.total > 0 ? 1 : 0.6,
                      }}
                    />
                    <span className="text-[10px] tabular-nums text-[var(--text-muted)] leading-none">
                      {pt.label.split(' ')[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Quick Donation Action Bar + Form */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              บันทึกการบริจาค
            </h3>
            <div className="text-xs text-[var(--text-muted)]">
              งานมัสยิด/การกุศล (บริจาคตรง + ซื้ออาหารร่วมกันได้) หรือบริจาครายการอื่น (ครั้งเดียว/รายเดือน)
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openNewDonationForm('mosque_charity')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              <Landmark className="h-3.5 w-3.5" />
              + งานมัสยิด / ซื้ออาหาร
            </button>
            <button
              type="button"
              onClick={() => openNewDonationForm('other_donation')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <Repeat className="h-3.5 w-3.5 text-[var(--accent)]" />
              + บริจาครายการอื่น
            </button>
          </div>
        </div>

        {donationFormOpen && (
          <form
            onSubmit={handleDonationSubmit}
            className="rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-elevated)] p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setFormKind('mosque_charity')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                    formKind === 'mosque_charity'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  งานมัสยิด / การกุศล
                </button>
                <button
                  type="button"
                  onClick={() => setFormKind('other_donation')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                    formKind === 'other_donation'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  บริจาครายการอื่น
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDonationFormOpen(false)}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                ปิด
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  {formKind === 'mosque_charity'
                    ? 'ชื่องาน / มัสยิด / เจ้าภาพ'
                    : 'ผู้รับบริจาค / โครงการ'}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    formKind === 'mosque_charity'
                      ? 'เช่น งานประจำปีมัสยิด / น้ำชาการกุศล...'
                      : 'เช่น ช่วยเด็กกำพร้า / ทุนการศึกษา / มูลนิธิ...'
                  }
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  วันที่บริจาค
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {formKind === 'mosque_charity' ? (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  {/* Direct Donation Toggle & Amount */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                      useDirect
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)] opacity-75'
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={useDirect}
                        onChange={(e) => setUseDirect(e.target.checked)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <HandHeart className="h-4 w-4 text-[var(--accent)]" />
                      <span>โหมด 1: บริจาคโดยตรง (บาท)</span>
                    </label>
                    {useDirect && (
                      <>
                        <input
                          type="number"
                          min={0}
                          value={directInput}
                          onChange={(e) => setDirectInput(e.target.value)}
                          placeholder="ยอดบริจาคโดยตรง"
                          className="min-h-[38px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-1">
                          {QUICK_AMOUNTS.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setDirectInput(String(amt))}
                              className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-color)] hover:border-[var(--accent)]"
                            >
                              {amt.toLocaleString()}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Food Purchase Toggle & Amount */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                      useFood
                        ? 'border-[var(--gold)] bg-[var(--gold-soft)]/45'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)] opacity-75'
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={useFood}
                        onChange={(e) => setUseFood(e.target.checked)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <Utensils className="h-4 w-4 text-[var(--gold)]" />
                      <span>โหมด 2: ซื้ออาหารสนับสนุนงาน (บาท)</span>
                    </label>
                    {useFood && (
                      <>
                        <input
                          type="number"
                          min={0}
                          value={foodInput}
                          onChange={(e) => setFoodInput(e.target.value)}
                          placeholder="ยอดซื้ออาหาร"
                          className="min-h-[38px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-1">
                          {[100, 200, 300, 500].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setFoodInput(String(amt))}
                              className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-color)] hover:border-[var(--gold)]"
                            >
                              {amt.toLocaleString()}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[var(--bg-subtle)]/70 px-3.5 py-2 text-xs">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    ยอดรวมรายการนี้
                  </span>
                  <strong className="text-sm tabular-nums text-[var(--accent-text)]">
                    {formatBaht(combinedMosqueTotal)}
                  </strong>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                    รูปแบบการบริจาค
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFrequency('one_time')}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors ${
                        frequency === 'one_time'
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      บริจาคครั้งเดียว
                    </button>
                    <button
                      type="button"
                      onClick={() => setFrequency('monthly')}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors ${
                        frequency === 'monthly'
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      บริจาครายเดือน
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                    จำนวนเงิน (บาท)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={otherAmountInput}
                    onChange={(e) => setOtherAmountInput(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {QUICK_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setOtherAmountInput(String(amt))}
                        className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-color)] hover:border-[var(--accent)]"
                      >
                        {amt.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-12 items-end">
              <div className="sm:col-span-8">
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  หมายเหตุ / เจตนา (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น ซื้ออาหาร 2 ชุด + หยอดตู้สมทบสร้างมัสยิด"
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDonationFormOpen(false)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-secondary)]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  {editingDonationId ? 'อัปเดต' : 'บันทึกรายการ'}
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* 3. Savings Goals Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              เงินสะสมตามเป้าหมาย ({summary.goalProgressList.length} รายการ)
            </h3>
          </div>
          <button
            type="button"
            onClick={openNewGoalForm}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
            เพิ่มเป้าหมาย
          </button>
        </div>

        {/* Add / Edit Goal Form */}
        {goalFormOpen && (
          <form
            onSubmit={handleGoalFormSubmit}
            className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[var(--text-primary)]">
                {editingGoalId ? 'แก้ไขเป้าหมายสะสม' : 'เพิ่มเป้าหมายการสะสมใหม่'}
              </h4>
              <button
                type="button"
                onClick={() => setGoalFormOpen(false)}
                className="text-xs text-[var(--text-muted)]"
              >
                ปิด
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  ชื่อเป้าหมาย *
                </label>
                <input
                  type="text"
                  required
                  value={goalNameInput}
                  onChange={(e) => setGoalNameInput(e.target.value)}
                  placeholder="เช่น กองทุนวากัฟที่ดิน / กุรบาน"
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  ยอดเป้าหมาย (บาท) *
                </label>
                <input
                  type="number"
                  required
                  min={100}
                  value={goalTargetInput}
                  onChange={(e) => setGoalTargetInput(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  คำอธิบาย
                </label>
                <input
                  type="text"
                  value={goalDescInput}
                  onChange={(e) => setGoalDescInput(e.target.value)}
                  placeholder="รายละเอียดเป้าหมาย (ไม่บังคับ)"
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                    เป้าหมายย่อย (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={goalMilestoneLabel}
                    onChange={(e) => setGoalMilestoneLabel(e.target.value)}
                    placeholder="เช่น อุมเราะห์"
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                    ยอดเป้าหมายย่อย (บาท)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={goalMilestoneAmount}
                    onChange={(e) => setGoalMilestoneAmount(e.target.value)}
                    placeholder="150000"
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs tabular-nums text-[var(--text-primary)]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={goalIsAnnual}
                  onChange={(e) => setGoalIsAnnual(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>นับเป้าหมายแบบรายปี</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={goalStopWhenReached}
                  onChange={(e) => setGoalStopWhenReached(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>หยุดสะสมเพิ่มอัตโนมัติเมื่อครบเป้า</span>
              </label>
              <button
                type="submit"
                className="ml-auto rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-white"
              >
                บันทึกเป้าหมาย
              </button>
            </div>
          </form>
        )}

        {/* Goals Cards */}
        <div className="grid gap-4 lg:grid-cols-3">
          {summary.goalProgressList.map((gp) => {
            const { goal, milestoneStatus } = gp;
            const isDepositing = activeGoalDepositId === goal.id;

            return (
              <div
                key={goal.id}
                className={`rounded-2xl border p-4 sm:p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3 ${
                  gp.isStopped
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/25'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)]'
                }`}
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-sm font-bold text-[var(--text-primary)]">
                          {goal.name}
                        </h4>
                        {goal.isAnnual && (
                          <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-primary)] tabular-nums">
                            ปี {gp.referenceYear + 543}
                          </span>
                        )}
                      </div>
                      {goal.description && (
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {goal.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditGoalForm(goal)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)]"
                        title="แก้ไขเป้าหมาย"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {!goal.isPreset && (
                        <button
                          type="button"
                          onClick={() => removeSavingsGoal(goal.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          title="ลบเป้าหมาย"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Amount & Main Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                        {formatBaht(gp.savedAmount)}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-[var(--text-muted)]">
                        / {formatBaht(goal.targetAmount)} ({gp.percent}%)
                      </span>
                    </div>

                    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${gp.percent}%`,
                          backgroundColor: gp.isReached ? '#10b981' : 'var(--accent)',
                        }}
                      />
                      {milestoneStatus && milestoneStatus.markerPercent > 0 && milestoneStatus.markerPercent < 100 && (
                        <div
                          title={`${milestoneStatus.label}: ${formatBaht(milestoneStatus.amount)}`}
                          className="absolute top-0 bottom-0 w-0.5 bg-[var(--gold)]"
                          style={{ left: `${milestoneStatus.markerPercent}%` }}
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>
                        {gp.isStopped
                          ? 'ครบเป้าหมายแล้ว'
                          : `ขาดอีก ${formatBaht(gp.remaining)}`}
                      </span>
                      {goal.isAnnual && gp.allTimeSavedAmount > gp.savedAmount && (
                        <span>สะสมรวมทุกปี {formatBaht(gp.allTimeSavedAmount)}</span>
                      )}
                    </div>
                  </div>

                  {/* Stopped Badge for Qurban */}
                  {gp.isStopped && (
                    <div className="flex items-center gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent-text)]">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>สะสมครบ {formatBaht(goal.targetAmount)} แล้ว — ไม่สะสมเพิ่มในปีนี้</span>
                    </div>
                  )}

                  {/* Umrah Milestone Sub-panel (for Hajj goal) */}
                  {milestoneStatus && (
                    <div
                      className={`rounded-xl border p-3 space-y-2 ${
                        milestoneStatus.canDoMilestone
                          ? 'border-[var(--gold)] bg-[var(--gold-soft)]/55'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                          <Plane className="h-3.5 w-3.5 text-[var(--gold)]" />
                          {milestoneStatus.label}
                        </span>
                        <span className="font-bold tabular-nums text-[var(--text-primary)]">
                          {milestoneStatus.percent}%
                        </span>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--gold)] transition-all"
                          style={{ width: `${milestoneStatus.percent}%` }}
                        />
                      </div>

                      <div className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                        {milestoneStatus.canDoMilestone ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1 font-bold text-[var(--accent-text)]">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              สามารถทำอุมเราะห์ได้แล้ว ({milestoneStatus.peopleCount ?? 2} คน ={' '}
                              {formatBaht(milestoneStatus.amount)})
                            </div>
                            {confirmWithdrawGoalId === goal.id ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>หักยอด {formatBaht(milestoneStatus.amount)} เพื่อทำอุมเราะห์?</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleGoalTransaction(
                                      goal,
                                      'goal_withdraw',
                                      milestoneStatus.amount
                                    )
                                  }
                                  className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  ยืนยัน
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmWithdrawGoalId(null)}
                                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmWithdrawGoalId(goal.id)}
                                className="rounded-lg bg-[var(--bg-surface)] border border-[var(--gold)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--gold-soft)]"
                              >
                                บันทึกใช้ทำอุมเราะห์ (-{formatBaht(milestoneStatus.amount)})
                              </button>
                            )}
                          </div>
                        ) : milestoneStatus.peopleReady >= 1 && milestoneStatus.perPerson ? (
                          <span>
                            ทำอุมเราะห์ได้แล้ว <strong>{milestoneStatus.peopleReady} คน</strong> (
                            {formatBaht(milestoneStatus.perPerson)}/คน) • อีก{' '}
                            <strong>{formatBaht(milestoneStatus.remaining)}</strong> ครบ 2 คน
                          </span>
                        ) : (
                          <span>
                            เกณฑ์ {milestoneStatus.perPerson ? `${formatBaht(milestoneStatus.perPerson)}/คน • ` : ''}
                            2 คน = {formatBaht(milestoneStatus.amount)} (ขาดอีก{' '}
                            {formatBaht(milestoneStatus.remaining)})
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Inline Deposit / Withdraw Action */}
                <div className="border-t border-[var(--border-color)] pt-3 space-y-2.5">
                  {!isDepositing ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={gp.isStopped}
                        onClick={() => {
                          setActiveGoalDepositId(goal.id);
                          setGoalActionMode('goal_saving');
                          setGoalAmountInput(
                            gp.maxAdditionalAllowed !== null
                              ? String(Math.min(1000, gp.maxAdditionalAllowed))
                              : '1000'
                          );
                          setGoalDate(getLocalDateKey());
                          setGoalNote('');
                        }}
                        className="flex-1 min-h-[36px] rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {gp.isStopped ? 'ครบเป้าแล้ว' : '+ สะสมเพิ่ม'}
                      </button>
                      {gp.savedAmount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveGoalDepositId(goal.id);
                            setGoalActionMode('goal_withdraw');
                            setGoalAmountInput(String(Math.min(gp.savedAmount, 5000)));
                            setGoalDate(getLocalDateKey());
                            setGoalNote('');
                          }}
                          className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                        >
                          เบิกใช้
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2.5">
                      <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                        <span>
                          {goalActionMode === 'goal_withdraw' ? 'เบิกใช้จากเป้าหมาย' : 'สะสมเงินเข้าเป้าหมาย'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveGoalDepositId(null)}
                          className="text-[var(--text-muted)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="number"
                          min={1}
                          value={goalAmountInput}
                          onChange={(e) => setGoalAmountInput(e.target.value)}
                          placeholder="จำนวนบาท"
                          className="min-h-[34px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold tabular-nums text-[var(--text-primary)]"
                        />
                        <input
                          type="date"
                          value={goalDate}
                          onChange={(e) => setGoalDate(e.target.value)}
                          className="min-h-[34px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)]"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {QUICK_GOAL_AMOUNTS.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setGoalAmountInput(String(amt))}
                            className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]"
                          >
                            +{amt.toLocaleString()}
                          </button>
                        ))}
                        {goalActionMode === 'goal_saving' &&
                          gp.maxAdditionalAllowed !== null &&
                          gp.maxAdditionalAllowed > 0 && (
                            <button
                              type="button"
                              onClick={() => setGoalAmountInput(String(gp.maxAdditionalAllowed))}
                              className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]"
                            >
                              ครบเป้า (+{gp.maxAdditionalAllowed.toLocaleString()})
                            </button>
                          )}
                      </div>

                      <input
                        type="text"
                        value={goalNote}
                        onChange={(e) => setGoalNote(e.target.value)}
                        placeholder="หมายเหตุ (ไม่บังคับ)"
                        className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                      />

                      <button
                        type="button"
                        onClick={() => handleGoalTransaction(goal, goalActionMode)}
                        className="w-full min-h-[34px] rounded-lg bg-[var(--accent)] text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                      >
                        ยืนยันบันทึก
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. History List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
            ประวัติการบริจาคและเงินสะสม ({filteredEntries.length})
          </h3>
          <select
            aria-label="กรองตามเดือน"
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="all">ทุกเดือน</option>
            {monthOptions.map((mk) => (
              <option key={mk} value={mk}>
                เดือน {mk}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              { id: 'all', label: `ทั้งหมด (${donationEntries.length})` },
              { id: 'mosque_charity', label: 'งานมัสยิด/การกุศล' },
              { id: 'other_one_time', label: 'บริจาคครั้งเดียว' },
              { id: 'other_monthly', label: 'บริจาครายเดือน' },
              { id: 'goals', label: 'สะสมตามเป้าหมาย' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setHistoryFilter(f.id)}
              className={`min-h-[32px] rounded-xl border px-3 font-semibold ${
                historyFilter === f.id
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]">
            ยังไม่มีรายการบริจาคหรือเงินสะสมในตัวกรองนี้
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredEntries.map((entry) => {
              const goalName = entry.goalId ? goalNameMap.get(entry.goalId) : undefined;
              return (
                <article
                  key={entry.id}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                        <Calendar className="h-3 w-3" />
                        {formatThaiDate(entry.date)}
                      </span>

                      {entry.type === 'mosque_charity' && (
                        <>
                          {entry.linkedAwammId && (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/30 bg-[var(--bg-elevated)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                              <Landmark className="h-3 w-3" />
                              เชื่อมกับบันทึกงานมัสยิด
                            </span>
                          )}
                          {(entry.directAmount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)] tabular-nums">
                              <HandHeart className="h-3 w-3" />
                              บริจาคตรง {formatBaht(entry.directAmount!)}
                            </span>
                          )}
                          {(entry.foodAmount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                              <Utensils className="h-3 w-3 text-[var(--gold)]" />
                              ซื้ออาหาร {formatBaht(entry.foodAmount!)}
                            </span>
                          )}
                        </>
                      )}

                      {entry.type === 'other_donation' && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-600 dark:text-sky-300">
                          <Repeat className="h-3 w-3" />
                          {entry.frequency === 'monthly' ? 'รายเดือน' : 'ครั้งเดียว'}
                        </span>
                      )}

                      {entry.type === 'goal_saving' && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                          <PiggyBank className="h-3 w-3" />
                          สะสม: {goalName ?? 'เป้าหมาย'}
                        </span>
                      )}

                      {entry.type === 'goal_withdraw' && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                          เบิกใช้: {goalName ?? 'เป้าหมาย'}
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      {entry.title}
                    </div>
                    {entry.note && (
                      <div className="text-xs text-[var(--text-secondary)]">{entry.note}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className={`text-base font-bold tabular-nums ${
                        entry.type === 'goal_withdraw'
                          ? 'text-[var(--gold)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {entry.type === 'goal_withdraw' ? '-' : ''}
                      {formatBaht(entry.amount)}
                    </div>

                    {entry.type === 'other_donation' && entry.frequency === 'monthly' && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = saveDonationEntry({
                            date: getLocalDateKey(),
                            type: 'other_donation',
                            title: entry.title,
                            amount: entry.amount,
                            frequency: 'monthly',
                            note: entry.note,
                          });
                          if (res.ok) {
                            setFeedback({
                              ok: true,
                              msg: `บันทึกซ้ำ "${entry.title}" ${formatBaht(entry.amount)} สำหรับวันนี้แล้ว`,
                            });
                          }
                        }}
                        className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                        title="บันทึกรายการรายเดือนนี้อีกครั้งสำหรับวันนี้"
                      >
                        บันทึกซ้ำ
                      </button>
                    )}

                    {entry.type !== 'goal_saving' && entry.type !== 'goal_withdraw' && (
                      <button
                        type="button"
                        onClick={() => openEditDonationForm(entry)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)]"
                        aria-label="แก้ไขรายการ"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {confirmDeleteId === entry.id ? (
                      <div className="flex items-center gap-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            removeDonationEntry(entry.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-[var(--danger)] px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          ลบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(entry.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        aria-label="ลบรายการ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
