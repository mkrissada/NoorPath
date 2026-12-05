import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SAVINGS_GOALS,
  computeDonationSummary,
  computeGoalProgress,
  ensureDefaultSavingsGoals,
  formatBaht,
  validateGoalContribution,
} from '../src/lib/donationStats.ts';
import {
  createEmptyReadingLog,
  exportUserData,
  importUserData,
  normalizeAwammEntries,
  normalizeDonationEntries,
  normalizeSavingsGoals,
} from '../src/lib/storage.ts';
import {
  buildInitialOutboxFromLocalState,
  makeAwammRecord,
  makeDonationRecord,
  makeSavingsGoalRecord,
  mergeRemoteRecords,
  type LocalSyncState,
} from '../src/lib/sync.ts';
import type { DonationEntry } from '../src/types/models.ts';

test('mosque_charity dual mode and other_donation frequencies compute accurate summary', () => {
  const entries = normalizeDonationEntries([
    {
      id: 'd-both',
      date: '2026-12-01',
      type: 'mosque_charity',
      title: 'งานประจำปีมัสยิด',
      directAmount: 500,
      foodAmount: 300,
      amount: 0, // normalized to direct + food = 800
      createdAt: 100,
      updatedAt: 100,
    },
    {
      id: 'd-direct',
      date: '2026-12-01',
      type: 'mosque_charity',
      title: 'ตู้บริจาคมัสยิด',
      directAmount: 200,
      amount: 200,
      createdAt: 110,
      updatedAt: 110,
    },
    {
      id: 'd-food',
      date: '2026-11-28',
      type: 'mosque_charity',
      title: 'ซื้ออาหารงานมัสยิด',
      foodAmount: 150,
      amount: 150,
      createdAt: 90,
      updatedAt: 90,
    },
    {
      id: 'o-one',
      date: '2026-12-01',
      type: 'other_donation',
      title: 'ช่วยผู้ประสบภัย',
      amount: 1000,
      frequency: 'one_time',
      createdAt: 120,
      updatedAt: 120,
    },
    {
      id: 'o-mon',
      date: '2026-12-01',
      type: 'other_donation',
      title: 'อุปการะเด็กกำพร้า',
      amount: 400,
      frequency: 'monthly',
      createdAt: 130,
      updatedAt: 130,
    },
  ]);

  const summary = computeDonationSummary(entries, DEFAULT_SAVINGS_GOALS, '2026-12-01');
  assert.equal(summary.mosqueDirectTotal, 700);
  assert.equal(summary.mosqueFoodTotal, 450);
  assert.equal(summary.mosqueTotal, 1150);
  assert.equal(summary.mosqueCount, 3);

  assert.equal(summary.otherOneTimeTotal, 1000);
  assert.equal(summary.otherMonthlyTotal, 400);
  assert.equal(summary.otherTotal, 1400);
  assert.equal(summary.otherCount, 2);

  assert.equal(summary.totalDirectDonations, 2550);
  assert.equal(summary.thisMonthDonations, 2400); // excludes 150 from Nov
  assert.equal(summary.thisYearDonations, 2550);
  assert.equal(formatBaht(summary.totalDirectDonations), '2,550 บาท');
  assert.equal(summary.goalProgressList.length, 3);
});

test('Qurban 6,000/yr goal enforces stopWhenReached cap and resets cleanly on new year', () => {
  const goals = ensureDefaultSavingsGoals([]);
  const qurban = goals.find((g) => g.id === 'goal-qurban')!;
  assert.ok(qurban);
  assert.equal(qurban.targetAmount, 6000);
  assert.equal(qurban.isAnnual, true);
  assert.equal(qurban.stopWhenReached, true);

  const entries: DonationEntry[] = [
    {
      id: 'q1',
      date: '2026-06-01',
      type: 'goal_saving',
      goalId: 'goal-qurban',
      title: 'สะสมกุรบาน',
      amount: 4000,
      createdAt: 100,
      updatedAt: 100,
    },
  ];

  const gp1 = computeGoalProgress(qurban, entries, 2026);
  assert.equal(gp1.savedAmount, 4000);
  assert.equal(gp1.remaining, 2000);
  assert.equal(gp1.isStopped, false);

  // Attempting to add 3,000 when 2,000 remains -> capped at 2,000
  const capCheck = validateGoalContribution(qurban, entries, 3000, '2026-06-15');
  assert.equal(capCheck.allowed, true);
  assert.equal(capCheck.acceptedAmount, 2000);
  assert.equal(capCheck.wasCapped, true);

  entries.push({
    id: 'q2',
    date: '2026-06-15',
    type: 'goal_saving',
    goalId: 'goal-qurban',
    title: 'สะสมกุรบาน',
    amount: capCheck.acceptedAmount,
    createdAt: 200,
    updatedAt: 200,
  });

  const gp2 = computeGoalProgress(qurban, entries, 2026);
  assert.equal(gp2.savedAmount, 6000);
  assert.equal(gp2.remaining, 0);
  assert.equal(gp2.isReached, true);
  assert.equal(gp2.isStopped, true);

  // Blocked once reached in 2026
  const blockedCheck = validateGoalContribution(qurban, entries, 500, '2026-07-01');
  assert.equal(blockedCheck.allowed, false);
  assert.equal(blockedCheck.acceptedAmount, 0);

  // Next year (2027) allows accumulating up to 6,000 again while keeping allTimeSavedAmount
  const gp2027 = computeGoalProgress(qurban, entries, 2027);
  assert.equal(gp2027.savedAmount, 0);
  assert.equal(gp2027.allTimeSavedAmount, 6000);
  assert.equal(gp2027.isStopped, false);

  const check2027 = validateGoalContribution(qurban, entries, 2500, '2027-01-05');
  assert.equal(check2027.allowed, true);
  assert.equal(check2027.acceptedAmount, 2500);
  assert.equal(check2027.wasCapped, false);
});

test('Hajj 600,000 goal tracks Umrah 150,000 (75,000 x 2) readiness and withdrawal', () => {
  const hajj = DEFAULT_SAVINGS_GOALS.find((g) => g.id === 'goal-hajj')!;
  assert.ok(hajj);
  assert.equal(hajj.targetAmount, 600000);
  assert.equal(hajj.milestone?.amount, 150000);

  const makeSaving = (id: string, amount: number): DonationEntry => ({
    id,
    date: '2026-12-01',
    type: 'goal_saving',
    goalId: 'goal-hajj',
    title: 'สะสมฮัจญ์',
    amount,
    createdAt: 100,
    updatedAt: 100,
  });

  const at50k = computeGoalProgress(hajj, [makeSaving('h1', 50000)], 2026);
  assert.equal(at50k.milestoneStatus?.peopleReady, 0);
  assert.equal(at50k.milestoneStatus?.canDoMilestone, false);
  assert.equal(at50k.milestoneStatus?.remaining, 100000);
  assert.equal(at50k.milestoneStatus?.markerPercent, 25);

  const at80k = computeGoalProgress(hajj, [makeSaving('h1', 80000)], 2026);
  assert.equal(at80k.milestoneStatus?.peopleReady, 1);
  assert.equal(at80k.milestoneStatus?.canDoMilestone, false);
  assert.equal(at80k.milestoneStatus?.remaining, 70000);

  const at160k = computeGoalProgress(hajj, [makeSaving('h1', 160000)], 2026);
  assert.equal(at160k.milestoneStatus?.peopleReady, 2);
  assert.equal(at160k.milestoneStatus?.canDoMilestone, true);
  assert.equal(at160k.milestoneStatus?.remaining, 0);

  const afterUmrah = computeGoalProgress(
    hajj,
    [
      makeSaving('h1', 160000),
      {
        id: 'h2',
        date: '2026-12-05',
        type: 'goal_withdraw',
        goalId: 'goal-hajj',
        title: 'เบิกใช้ทำอุมเราะห์',
        amount: 150000,
        createdAt: 200,
        updatedAt: 200,
      },
    ],
    2026
  );
  assert.equal(afterUmrah.savedAmount, 10000);
  assert.equal(afterUmrah.milestoneStatus?.canDoMilestone, false);
});

test('Donations and SavingsGoals round-trip through backup and LWW + tombstone sync', () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    const customGoals = normalizeSavingsGoals([
      {
        id: 'goal-waqf',
        name: 'วากัฟที่ดิน',
        targetAmount: 25000,
        isAnnual: false,
        stopWhenReached: false,
        createdAt: 500,
        updatedAt: 500,
      },
    ]);
    assert.equal(customGoals.length, 4); // 3 presets + 1 custom

    const sampleDonations = normalizeDonationEntries([
      {
        id: 'don-sync-1',
        date: '2026-12-01',
        type: 'mosque_charity',
        title: 'มัสยิดกลาง',
        directAmount: 300,
        foodAmount: 200,
        amount: 500,
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);

    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: [],
      donationEntries: sampleDonations,
      savingsGoals: customGoals,
      lastRead: { surah: 1, ayah: 1, timestamp: 1 },
      mushafPage: { page: 1, updatedAt: 1 },
      tombstones: {},
    };

    const outbox = buildInitialOutboxFromLocalState(local, 'dev-a');
    assert.ok(outbox.some((r) => r.key === 'donation:don-sync-1' && r.type === 'donation'));
    assert.ok(outbox.some((r) => r.key === 'savingsGoal:goal-waqf' && r.type === 'savingsGoal'));

    const remoteDonation = makeDonationRecord(
      'don-remote',
      {
        id: 'don-remote',
        date: '2026-12-01',
        type: 'other_donation',
        title: 'บริจาครายเดือนจาก iPad',
        amount: 700,
        frequency: 'monthly',
        createdAt: 2000,
        updatedAt: 2000,
      },
      'dev-b',
      2000
    );
    const deleteLocal = makeDonationRecord('don-sync-1', null, 'dev-b', 3000);
    const deleteGoal = makeSavingsGoalRecord('goal-waqf', null, 'dev-b', 3000);

    const merged = mergeRemoteRecords(local, [remoteDonation, deleteLocal, deleteGoal]);
    assert.equal(merged.changed, true);
    assert.equal(merged.next.donationEntries?.length, 1);
    assert.equal(merged.next.donationEntries?.[0].id, 'don-remote');
    assert.equal(merged.next.tombstones['donation:don-sync-1'], 3000);
    assert.ok(!merged.next.savingsGoals?.some((g) => g.id === 'goal-waqf'));
    assert.equal(merged.next.savingsGoals?.length, 3); // 3 presets preserved

    // Backup round-trip
    const rawBackup = JSON.stringify({
      version: 2,
      exportedAt: Date.now(),
      settings: JSON.parse(exportUserData()).settings,
      lastRead: local.lastRead,
      bookmarks: [],
      hifzProgress: {},
      donationLogs: sampleDonations,
      savingsGoals: customGoals,
    });
    const imported = importUserData(rawBackup);
    assert.equal(imported.donationLogs?.length, 1);
    assert.equal(imported.donationLogs?.[0].amount, 500);
    assert.equal(imported.savingsGoals?.length, 4);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: prevStorage,
        configurable: true,
        writable: true,
      });
    }
  }
});

test('mosque_event AwammEntry and mosque_charity DonationEntry preserve 1-to-1 link without double counting', () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    const awammList = normalizeAwammEntries([
      {
        id: 'awamm-mosque-1',
        date: '2026-12-01',
        category: 'mosque_event',
        title: 'งานประจำปีมัสยิดกลาง',
        source: 'มัสยิดกลาง',
        durationMinutes: 90,
        keyTakeaways: 'บรรยายเรื่องศีลธรรม',
        linkedDonationId: 'don-mosque-1',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    assert.equal(awammList[0]?.linkedDonationId, 'don-mosque-1');

    const donationList = normalizeDonationEntries([
      {
        id: 'don-mosque-1',
        date: '2026-12-01',
        type: 'mosque_charity',
        title: 'งานประจำปีมัสยิดกลาง',
        directAmount: 500,
        foodAmount: 250,
        amount: 750,
        linkedAwammId: 'awamm-mosque-1',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    assert.equal(donationList[0]?.linkedAwammId, 'awamm-mosque-1');

    const summary = computeDonationSummary(donationList, DEFAULT_SAVINGS_GOALS, '2026-12-01');
    assert.equal(summary.mosqueDirectTotal, 500);
    assert.equal(summary.mosqueFoodTotal, 250);
    assert.equal(summary.mosqueTotal, 750);
    assert.equal(summary.mosqueCount, 1);

    const local: LocalSyncState = {
      hifzProgress: {},
      bookmarks: [],
      readingLog: createEmptyReadingLog(),
      awammEntries: awammList,
      donationEntries: donationList,
      savingsGoals: DEFAULT_SAVINGS_GOALS,
      lastRead: { surah: 1, ayah: 1, timestamp: 1 },
      mushafPage: { page: 1, updatedAt: 1 },
      tombstones: {},
    };

    const merged = mergeRemoteRecords(
      {
        ...local,
        awammEntries: [],
        donationEntries: [],
      },
      [
        makeAwammRecord('awamm-mosque-1', awammList[0], 'dev-b', 2000),
        makeDonationRecord('don-mosque-1', donationList[0], 'dev-b', 2000),
      ]
    );
    assert.equal(merged.next.awammEntries?.[0]?.linkedDonationId, 'don-mosque-1');
    assert.equal(merged.next.donationEntries?.[0]?.linkedAwammId, 'awamm-mosque-1');

    const rawBackup = JSON.stringify({
      version: 2,
      exportedAt: Date.now(),
      settings: JSON.parse(exportUserData()).settings,
      lastRead: local.lastRead,
      bookmarks: [],
      hifzProgress: {},
      awammLogs: awammList,
      donationLogs: donationList,
      savingsGoals: DEFAULT_SAVINGS_GOALS,
    });
    const imported = importUserData(rawBackup);
    assert.equal(imported.awammLogs?.[0]?.linkedDonationId, 'don-mosque-1');
    assert.equal(imported.donationLogs?.[0]?.linkedAwammId, 'awamm-mosque-1');
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: prevStorage,
        configurable: true,
        writable: true,
      });
    }
  }
});
