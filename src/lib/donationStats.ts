import type { DonationEntry, SavingsGoal } from '../types/models.ts';
import { getLocalDateKey } from './storage.ts';

export const DEFAULT_SAVINGS_GOALS: SavingsGoal[] = [
  {
    id: 'goal-qurban',
    name: 'การทำกุรบาน (Qurban)',
    description: 'สะสม 6,000 บาท/ปี — หยุดสะสมอัตโนมัติเมื่อครบเป้า',
    targetAmount: 6000,
    isAnnual: true,
    stopWhenReached: true,
    isPreset: true,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'goal-hajj',
    name: 'ทำฮัจญ์ (2 คน)',
    description: 'ตั้งเป้าเบื้องต้น 300,000 บาท/คน × 2 คน',
    targetAmount: 600000,
    perPerson: 300000,
    peopleCount: 2,
    isAnnual: false,
    stopWhenReached: false,
    milestone: {
      label: 'อุมเราะห์ (2 คน)',
      amount: 150000,
      perPerson: 75000,
      peopleCount: 2,
    },
    isPreset: true,
    createdAt: 2,
    updatedAt: 2,
  },
  {
    id: 'goal-sadaqah',
    name: 'ซอดาเกาะฮ์ญาริยะฮ์ / กองทุนการกุศล',
    description: 'สะสมเพื่อบำรุงมัสยิด ทุนการศึกษา หรือสาธารณกุศล',
    targetAmount: 12000,
    isAnnual: false,
    stopWhenReached: false,
    isPreset: true,
    createdAt: 3,
    updatedAt: 3,
  },
];

export interface GoalMilestoneStatus {
  label: string;
  amount: number;
  perPerson?: number;
  peopleCount?: number;
  percent: number;
  markerPercent: number;
  remaining: number;
  canDoMilestone: boolean;
  peopleReady: number;
}

export interface GoalProgressSummary {
  goal: SavingsGoal;
  referenceYear: number;
  savedAmount: number;
  allTimeSavedAmount: number;
  totalDeposited: number;
  totalWithdrawn: number;
  remaining: number;
  percent: number;
  isReached: boolean;
  isStopped: boolean;
  maxAdditionalAllowed: number | null;
  milestoneStatus: GoalMilestoneStatus | null;
}

export interface DonationMonthlyPoint {
  monthKey: string;
  label: string;
  mosqueTotal: number;
  otherTotal: number;
  goalSavedTotal: number;
  total: number;
}

export interface DonationSummaryStats {
  mosqueDirectTotal: number;
  mosqueFoodTotal: number;
  mosqueTotal: number;
  mosqueCount: number;
  otherOneTimeTotal: number;
  otherMonthlyTotal: number;
  otherTotal: number;
  otherCount: number;
  totalDirectDonations: number;
  thisMonthDonations: number;
  thisYearDonations: number;
  goalProgressList: GoalProgressSummary[];
  totalGoalsSavedBalance: number;
  thisMonthGoalSaved: number;
  thisYearGoalSaved: number;
  grandTotalCombined: number;
  monthlySeries: DonationMonthlyPoint[];
}

const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatBaht(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('th-TH')} บาท`;
}

export function ensureDefaultSavingsGoals(goals: SavingsGoal[]): SavingsGoal[] {
  const map = new Map<string, SavingsGoal>();
  for (const g of goals) {
    if (g && typeof g.id === 'string' && g.id.trim()) {
      map.set(g.id.trim(), g);
    }
  }
  const ordered: SavingsGoal[] = [];
  for (const def of DEFAULT_SAVINGS_GOALS) {
    const existing = map.get(def.id);
    if (existing) {
      ordered.push({
        ...def,
        ...existing,
        milestone: existing.milestone ?? def.milestone,
        isPreset: true,
      });
      map.delete(def.id);
    } else {
      ordered.push({ ...def });
    }
  }
  const custom = Array.from(map.values()).sort(
    (a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)
  );
  return [...ordered, ...custom];
}

function parseEntryYear(dateKey: string): number {
  const y = Number(dateKey.slice(0, 4));
  return Number.isFinite(y) && y > 1900 ? y : new Date().getFullYear();
}

export function computeGoalProgress(
  goal: SavingsGoal,
  entries: DonationEntry[],
  referenceYear = parseEntryYear(getLocalDateKey())
): GoalProgressSummary {
  let allTimeDeposited = 0;
  let allTimeWithdrawn = 0;
  let yearDeposited = 0;
  let yearWithdrawn = 0;

  for (const e of entries) {
    if (e.goalId !== goal.id) continue;
    const amt = typeof e.amount === 'number' && e.amount > 0 ? e.amount : 0;
    if (amt <= 0) continue;
    const yr = parseEntryYear(e.date);

    if (e.type === 'goal_saving') {
      allTimeDeposited += amt;
      if (yr === referenceYear) yearDeposited += amt;
    } else if (e.type === 'goal_withdraw') {
      allTimeWithdrawn += amt;
      if (yr === referenceYear) yearWithdrawn += amt;
    }
  }

  const allTimeSavedAmount = Math.max(0, allTimeDeposited - allTimeWithdrawn);
  const totalDeposited = goal.isAnnual ? yearDeposited : allTimeDeposited;
  const totalWithdrawn = goal.isAnnual ? yearWithdrawn : allTimeWithdrawn;
  const savedAmount = Math.max(0, totalDeposited - totalWithdrawn);
  const target = Math.max(1, goal.targetAmount || 1);
  const remaining = Math.max(0, target - savedAmount);
  const percent = Math.min(100, Math.round((savedAmount / target) * 100));
  const isReached = savedAmount >= target;
  const isStopped = Boolean(goal.stopWhenReached && isReached);
  const maxAdditionalAllowed = goal.stopWhenReached ? remaining : null;

  let milestoneStatus: GoalMilestoneStatus | null = null;
  if (goal.milestone && goal.milestone.amount > 0) {
    const ms = goal.milestone;
    const msTarget = ms.amount;
    const msRemaining = Math.max(0, msTarget - savedAmount);
    const msPercent = Math.min(100, Math.round((savedAmount / msTarget) * 100));
    const markerPercent = Math.min(100, Math.max(0, Math.round((msTarget / target) * 100)));
    const canDoMilestone = savedAmount >= msTarget;
    let peopleReady = 0;
    if (ms.perPerson && ms.perPerson > 0) {
      const cap = ms.peopleCount && ms.peopleCount > 0 ? ms.peopleCount : Number.POSITIVE_INFINITY;
      peopleReady = Math.min(cap, Math.floor(savedAmount / ms.perPerson));
    } else if (canDoMilestone) {
      peopleReady = ms.peopleCount ?? 1;
    }

    milestoneStatus = {
      label: ms.label,
      amount: msTarget,
      perPerson: ms.perPerson,
      peopleCount: ms.peopleCount,
      percent: msPercent,
      markerPercent,
      remaining: msRemaining,
      canDoMilestone,
      peopleReady,
    };
  }

  return {
    goal,
    referenceYear,
    savedAmount,
    allTimeSavedAmount,
    totalDeposited,
    totalWithdrawn,
    remaining,
    percent,
    isReached,
    isStopped,
    maxAdditionalAllowed,
    milestoneStatus,
  };
}

export function validateGoalContribution(
  goal: SavingsGoal,
  entries: DonationEntry[],
  requestedAmount: number,
  dateKey: string,
  excludeEntryId?: string
): {
  allowed: boolean;
  acceptedAmount: number;
  wasCapped: boolean;
  remainingBefore: number | null;
  reason?: string;
} {
  const cleanAmount = Number.isFinite(requestedAmount) ? Math.round(requestedAmount) : 0;
  if (cleanAmount <= 0) {
    return {
      allowed: false,
      acceptedAmount: 0,
      wasCapped: false,
      remainingBefore: null,
      reason: 'กรุณาระบุจำนวนเงินมากกว่า 0 บาท',
    };
  }

  const filtered = excludeEntryId ? entries.filter((e) => e.id !== excludeEntryId) : entries;
  const refYear = parseEntryYear(dateKey);
  const progress = computeGoalProgress(goal, filtered, refYear);

  if (goal.stopWhenReached) {
    if (progress.remaining <= 0) {
      return {
        allowed: false,
        acceptedAmount: 0,
        wasCapped: false,
        remainingBefore: 0,
        reason: 'สะสมครบเป้าหมายแล้ว (ไม่สะสมเพิ่ม)',
      };
    }
    if (cleanAmount > progress.remaining) {
      return {
        allowed: true,
        acceptedAmount: progress.remaining,
        wasCapped: true,
        remainingBefore: progress.remaining,
        reason: 'ปรับยอดให้พอดีกับเป้าหมายที่เหลืออยู่',
      };
    }
    return {
      allowed: true,
      acceptedAmount: cleanAmount,
      wasCapped: false,
      remainingBefore: progress.remaining,
    };
  }

  return {
    allowed: true,
    acceptedAmount: cleanAmount,
    wasCapped: false,
    remainingBefore: null,
  };
}

function shiftMonthKey(
  year: number,
  month1To12: number,
  deltaMonths: number
): { year: number; month: number; monthKey: string } {
  const totalMonths = year * 12 + (month1To12 - 1) + deltaMonths;
  const ny = Math.floor(totalMonths / 12);
  const nm = (((totalMonths % 12) + 12) % 12) + 1;
  return {
    year: ny,
    month: nm,
    monthKey: `${ny}-${String(nm).padStart(2, '0')}`,
  };
}

export function computeDonationSummary(
  entries: DonationEntry[],
  goals: SavingsGoal[],
  todayDateKey = getLocalDateKey()
): DonationSummaryStats {
  const normalizedGoals = ensureDefaultSavingsGoals(goals);
  const refYear = parseEntryYear(todayDateKey);
  const todayMonthKey = todayDateKey.slice(0, 7);
  const todayYearStr = String(refYear);

  let mosqueDirectTotal = 0;
  let mosqueFoodTotal = 0;
  let mosqueTotal = 0;
  let mosqueCount = 0;

  let otherOneTimeTotal = 0;
  let otherMonthlyTotal = 0;
  let otherTotal = 0;
  let otherCount = 0;

  let thisMonthDonations = 0;
  let thisYearDonations = 0;
  let thisMonthGoalSaved = 0;
  let thisYearGoalSaved = 0;

  const monthBuckets: Record<
    string,
    { mosqueTotal: number; otherTotal: number; goalSavedTotal: number }
  > = {};

  for (const e of entries) {
    const amt = typeof e.amount === 'number' && e.amount > 0 ? e.amount : 0;
    if (amt <= 0) continue;
    const mk = typeof e.date === 'string' && e.date.length >= 7 ? e.date.slice(0, 7) : '';
    const yrStr = mk.slice(0, 4);
    const bucket = mk
      ? (monthBuckets[mk] ??= { mosqueTotal: 0, otherTotal: 0, goalSavedTotal: 0 })
      : null;

    if (e.type === 'mosque_charity') {
      const direct = typeof e.directAmount === 'number' && e.directAmount > 0 ? e.directAmount : 0;
      const food = typeof e.foodAmount === 'number' && e.foodAmount > 0 ? e.foodAmount : 0;
      const entryTotal = direct + food > 0 ? direct + food : amt;
      mosqueDirectTotal += direct;
      mosqueFoodTotal += food;
      mosqueTotal += entryTotal;
      mosqueCount += 1;
      if (mk === todayMonthKey) thisMonthDonations += entryTotal;
      if (yrStr === todayYearStr) thisYearDonations += entryTotal;
      if (bucket) bucket.mosqueTotal += entryTotal;
    } else if (e.type === 'other_donation') {
      if (e.frequency === 'monthly') {
        otherMonthlyTotal += amt;
      } else {
        otherOneTimeTotal += amt;
      }
      otherTotal += amt;
      otherCount += 1;
      if (mk === todayMonthKey) thisMonthDonations += amt;
      if (yrStr === todayYearStr) thisYearDonations += amt;
      if (bucket) bucket.otherTotal += amt;
    } else if (e.type === 'goal_saving') {
      if (mk === todayMonthKey) thisMonthGoalSaved += amt;
      if (yrStr === todayYearStr) thisYearGoalSaved += amt;
      if (bucket) bucket.goalSavedTotal += amt;
    }
  }

  const goalProgressList = normalizedGoals.map((g) =>
    computeGoalProgress(g, entries, refYear)
  );
  const totalGoalsSavedBalance = goalProgressList.reduce(
    (sum, gp) => sum + gp.allTimeSavedAmount,
    0
  );
  const totalDirectDonations = mosqueTotal + otherTotal;
  const grandTotalCombined = totalDirectDonations + totalGoalsSavedBalance;

  const [yStr, mStr] = todayDateKey.split('-');
  const todayYear = Number(yStr) || refYear;
  const todayMonth = Number(mStr) || 1;
  const monthlySeries: DonationMonthlyPoint[] = [];
  for (let delta = -5; delta <= 0; delta++) {
    const { year, month, monthKey } = shiftMonthKey(todayYear, todayMonth, delta);
    const beShort = String((year + 543) % 100).padStart(2, '0');
    const b = monthBuckets[monthKey] ?? {
      mosqueTotal: 0,
      otherTotal: 0,
      goalSavedTotal: 0,
    };
    monthlySeries.push({
      monthKey,
      label: `${THAI_MONTH_SHORT[month - 1]} ${beShort}`,
      mosqueTotal: b.mosqueTotal,
      otherTotal: b.otherTotal,
      goalSavedTotal: b.goalSavedTotal,
      total: b.mosqueTotal + b.otherTotal + b.goalSavedTotal,
    });
  }

  return {
    mosqueDirectTotal,
    mosqueFoodTotal,
    mosqueTotal,
    mosqueCount,
    otherOneTimeTotal,
    otherMonthlyTotal,
    otherTotal,
    otherCount,
    totalDirectDonations,
    thisMonthDonations,
    thisYearDonations,
    goalProgressList,
    totalGoalsSavedBalance,
    thisMonthGoalSaved,
    thisYearGoalSaved,
    grandTotalCombined,
    monthlySeries,
  };
}
