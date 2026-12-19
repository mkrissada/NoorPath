import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { generateRamadanIcs } from '../src/lib/ramadanIcs.ts';
import {
  RAMADAN_1448_TOTAL_PAGES,
  applyAutoReadAyahsToRamadan,
  applyMushafPageToRamadan,
  applyRamadanPageDelta,
  buildRamadanSchedule,
  computeRamadanMetrics,
  createDefaultRamadanKhatmState,
  detectMushafSyncIntent,
  diffDateKeys,
  exportRamadanStateJson,
  findCompletedMushafPagesFromAyahKeys,
  getEffectiveRamadanDateKey,
  getScheduleDayStatus,
  importRamadanStateJson,
  isSessionCompleted,
  parseLocalDateKey,
  toggleRamadanSession,
} from '../src/lib/ramadanKhatm.ts';
import { normalizeRamadanSimulatedDay } from '../src/lib/storage.ts';
import type { JuzInfo, MushafPageInfo } from '../src/types/models.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadRealJuzIndex(): JuzInfo[] {
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'juz-index.json'), 'utf8');
  return JSON.parse(raw) as JuzInfo[];
}

function loadRealMushafPages(): MushafPageInfo[] {
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'mushaf-pages.json'), 'utf8');
  return JSON.parse(raw) as MushafPageInfo[];
}

test('buildRamadanSchedule aligns real weekends and Makha Bucha for both offsetDays=0 and offsetDays=1', () => {
  const juzIndex = loadRealJuzIndex();

  const s0 = buildRamadanSchedule({ offsetDays: 0, juzIndex });
  assert.equal(s0.length, 29);
  assert.equal(s0[0].dateStr, '2027-02-08');
  assert.equal(s0[28].dateStr, '2027-03-08');
  assert.equal(s0.reduce((sum, r) => sum + r.target, 0), RAMADAN_1448_TOTAL_PAGES);
  assert.equal(s0.filter((r) => r.type === 'workday').length, 20);
  assert.equal(s0.filter((r) => r.type !== 'workday').length, 9);
  assert.equal(s0[0].target, 11);
  assert.equal(s0[0].end, 11);
  assert.equal(s0[1].target, 10);
  assert.equal(s0[1].end, 21);
  assert.equal(s0[26].target, 44);
  assert.equal(s0[27].target, 44);
  assert.equal(s0[14].dateStr, '2027-02-22');
  assert.equal(s0[14].type, 'special_holiday');
  assert.equal(s0[14].holidayLabel, 'ชดเชยมาฆบูชา');
  assert.deepEqual(s0[12].longWeekend, { index: 1, total: 3 });
  assert.deepEqual(s0[13].longWeekend, { index: 2, total: 3 });
  assert.deepEqual(s0[14].longWeekend, { index: 3, total: 3 });

  // Offset +1 (start Tue 9 Feb): real Sat/Sun and Mon 22 Feb must stay holidays!
  const s1 = buildRamadanSchedule({ offsetDays: 1, juzIndex });
  assert.equal(s1.length, 29);
  assert.equal(s1[0].dateStr, '2027-02-09');
  assert.equal(s1[28].dateStr, '2027-03-09');
  assert.equal(s1.reduce((sum, r) => sum + r.target, 0), RAMADAN_1448_TOTAL_PAGES);
  assert.equal(s1.filter((r) => r.type === 'workday').length, 20);
  assert.equal(s1.filter((r) => r.type !== 'workday').length, 9);
  assert.equal(s1[0].target, 11);
  assert.equal(s1[1].end, 21);

  // Day 5 (Sat 13 Feb) is holiday, Day 7 (Mon 15 Feb) is workday
  assert.equal(s1[4].dateStr, '2027-02-13');
  assert.equal(s1[4].type, 'holiday');
  assert.equal(s1[6].dateStr, '2027-02-15');
  assert.equal(s1[6].type, 'workday');

  // Mon 22 Feb Makha Bucha falls on Day 14 when offsetDays=1, Tue 23 Feb (Day 15) is workday
  assert.equal(s1[13].dateStr, '2027-02-22');
  assert.equal(s1[13].type, 'special_holiday');
  assert.equal(s1[13].holidayLabel, 'ชดเชยมาฆบูชา');
  assert.equal(s1[14].dateStr, '2027-02-23');
  assert.equal(s1[14].type, 'workday');
  assert.deepEqual(s1[11].longWeekend, { index: 1, total: 3 });
  assert.deepEqual(s1[12].longWeekend, { index: 2, total: 3 });
  assert.deepEqual(s1[13].longWeekend, { index: 3, total: 3 });
});

test('buildRamadanSchedule computes exact Madinah Juz milestones matching juz-index.json', () => {
  const juzIndex = loadRealJuzIndex();
  const s0 = buildRamadanSchedule({ offsetDays: 0, juzIndex });

  assert.equal(s0[0].milestone, ''); // Day 1 (1-11)
  assert.equal(s0[1].milestone, 'จบญุซอ์ 1'); // Day 2 (12-21)
  assert.equal(s0[2].milestone, ''); // Day 3 (22-31)
  assert.equal(s0[3].milestone, 'จบญุซอ์ 2'); // Day 4 (32-41)
  assert.equal(s0[4].milestone, ''); // Day 5 (42-51)
  assert.equal(s0[6].milestone, 'จบญุซอ์ 7'); // Day 7 (97-141)
  assert.equal(s0[7].milestone, ''); // Day 8 (142-151)
  assert.equal(s0[8].milestone, 'จบญุซอ์ 8'); // Day 9 (152-161)
  assert.equal(s0[9].milestone, ''); // Day 10 (162-171)
  assert.equal(s0[10].milestone, 'จบญุซอ์ 9'); // Day 11 (172-181)
  assert.equal(s0[13].milestone, 'จบญุซอ์ 14'); // Day 14 (237-281)
  assert.equal(s0[14].milestone, 'จบญุซอ์ 16'); // Day 15 (282-326)
  assert.equal(s0[28].end, 604);
  assert.equal(s0[28].milestone, 'จบเล่ม (604 หน้า)');
});

test('buildRamadanSchedule supports 30-day Ramadan and custom holidays while summing to 604 pages', () => {
  const juzIndex = loadRealJuzIndex();
  const s30 = buildRamadanSchedule({
    offsetDays: 0,
    ramadanDays: 30,
    customHolidays: ['2027-02-19'],
    juzIndex,
  });

  assert.equal(s30.length, 30);
  assert.equal(s30.reduce((sum, r) => sum + r.target, 0), 604);
  assert.equal(s30[11].dateStr, '2027-02-19');
  assert.equal(s30[11].type, 'holiday');
  assert.equal(s30[11].holidayLabel, 'วันลา/หยุดเพิ่ม');
  assert.deepEqual(s30[11].longWeekend, { index: 1, total: 4 });
  assert.deepEqual(s30[14].longWeekend, { index: 4, total: 4 });
  assert.equal(s30[29].end, 604);
});

test('computeRamadanMetrics handles Morning Paradox, Forecast hysteresis, and exact-604/1208 rounds', () => {
  const juzIndex = loadRealJuzIndex();
  const schedule = buildRamadanSchedule({ offsetDays: 0, juzIndex });

  // Local date parsing does not shift day due to UTC
  const localFeb8 = parseLocalDateKey('2027-02-08');
  assert.equal(localFeb8.getFullYear(), 2027);
  assert.equal(localFeb8.getMonth(), 1);
  assert.equal(localFeb8.getDate(), 8);
  assert.equal(diffDateKeys('2027-02-08', '2027-02-14'), 6);

  // Morning Paradox: Day 6 (Sat 13 Feb) with 51 pages (completed Days 1-5) is NOT behind
  const day6MorningState = {
    ...createDefaultRamadanKhatmState(),
    totalPagesRead: 51,
  };
  const m6 = computeRamadanMetrics(day6MorningState, schedule, '2027-02-13');
  assert.equal(m6.currentRamadanDay, 6);
  assert.equal(m6.paceStatus, 'in_progress');
  assert.equal(m6.remainingToday, 45);
  assert.equal(m6.behindFromYesterday, 0);

  // Day 7 (14 Feb, cumulative 141) with 183 pages -> 1.3x pace forecast
  const day7AheadState = {
    ...createDefaultRamadanKhatmState(),
    totalPagesRead: 183,
  };
  const m7 = computeRamadanMetrics(day7AheadState, schedule, '2027-02-14');
  assert.equal(m7.currentRamadanDay, 7);
  assert.equal(Number(m7.paceRatio.toFixed(2)), 1.3);
  assert.equal(m7.projectedRounds, 1.3);
  assert.equal(m7.forecastVisible, true);

  // Hysteresis: ~1.07 stays visible if forecastActive was true, hides below 1.05
  const mHysteresisKeep = computeRamadanMetrics(
    { ...createDefaultRamadanKhatmState(), totalPagesRead: 151, forecastActive: true },
    schedule,
    '2027-02-14'
  );
  assert.equal(mHysteresisKeep.forecastVisible, true);

  const mHysteresisDrop = computeRamadanMetrics(
    { ...createDefaultRamadanKhatmState(), totalPagesRead: 147, forecastActive: true },
    schedule,
    '2027-02-14'
  );
  assert.equal(mHysteresisDrop.forecastVisible, false);

  // Exact 604 and 1208 pages edge cases
  const m604 = computeRamadanMetrics(
    { ...createDefaultRamadanKhatmState(), totalPagesRead: 604 },
    schedule,
    '2027-03-08'
  );
  assert.equal(m604.completedRounds, 1);
  assert.equal(m604.pagesInCurrentRound, 0);
  assert.equal(m604.primaryBarPages, 604);
  assert.equal(m604.bonusBarPages, 0);
  assert.equal(m604.nextPageToRead, 1);

  const m1208 = computeRamadanMetrics(
    { ...createDefaultRamadanKhatmState(), totalPagesRead: 1208 },
    schedule,
    '2027-03-08'
  );
  assert.equal(m1208.completedRounds, 2);
  assert.equal(m1208.pagesInCurrentRound, 0);
  assert.equal(m1208.nextPageToRead, 1);
  assert.equal(m1208.nextMilestone, 2.5);

  const mHighPace = computeRamadanMetrics(
    { ...createDefaultRamadanKhatmState(), totalPagesRead: 1812 },
    schedule,
    '2027-03-08'
  );
  assert.equal(mHighPace.projectedRounds, 3);
  assert.equal(mHighPace.nextMilestone, null);

  // Row status check
  assert.equal(getScheduleDayStatus(schedule[0], 51, 6, 'active'), 'done');
  assert.equal(getScheduleDayStatus(schedule[5], 51, 6, 'active'), 'in_progress');
  assert.equal(getScheduleDayStatus(schedule[6], 51, 6, 'active'), 'pending');
});

test('Session checklist threshold avoids double-counting and Mushaf Round 2+ sync preserves completed rounds', () => {
  const juzIndex = loadRealJuzIndex();
  const schedule = buildRamadanSchedule({ offsetDays: 0, juzIndex });
  const day6 = schedule[5]; // pages 52-96, subh ends at 66, morning ends at 76

  // User synced Mushaf up to page 66 -> Subh session is already marked done!
  let state = { ...createDefaultRamadanKhatmState(), totalPagesRead: 66 };
  assert.equal(isSessionCompleted(state, day6, day6.sessions[0]), true);
  assert.equal(isSessionCompleted(state, day6, day6.sessions[1]), false);

  // Clicking morning session sets total to 76 (not 66 + 10 double if already 71)
  state = applyRamadanPageDelta(state, 5, '2027-02-13', schedule, 1000); // now 71
  state = toggleRamadanSession(state, day6, 'morning', '2027-02-13', schedule, 2000);
  assert.equal(state.totalPagesRead, 76);

  // Unchecking morning session rolls back cleanly to 66
  state = toggleRamadanSession(state, day6, 'morning', '2027-02-13', schedule, 3000);
  assert.equal(state.totalPagesRead, 66);

  // Round 2 Mushaf sync safety: at 620 pages (Round 2, page 16), saving page 25 advances to 629 (not 25!)
  const round2State = { ...createDefaultRamadanKhatmState(), totalPagesRead: 620 };
  const intentAdvance = detectMushafSyncIntent(round2State, 25);
  assert.equal(intentAdvance.kind, 'advance_current_round');
  assert.equal(intentAdvance.currentRoundTotal, 629);

  // At 620 pages, saving page 10 triggers disambiguation between current round (614) and next round (1218)
  const intentBehind = detectMushafSyncIntent(round2State, 10);
  assert.equal(intentBehind.kind, 'behind_or_next_round');
  assert.equal(intentBehind.currentRoundTotal, 614);
  assert.equal(intentBehind.nextRoundTotal, 1218);

  const appliedNext = applyMushafPageToRamadan(
    round2State,
    10,
    'next_round',
    '2027-03-01',
    schedule,
    4000
  );
  assert.equal(appliedNext.totalPagesRead, 1218);

  // Export & Import JSON round-trip
  const exported = exportRamadanStateJson(appliedNext);
  const reimported = importRamadanStateJson(exported);
  assert.equal(reimported.totalPagesRead, 1218);
});

test('generateRamadanIcs produces RFC 5545 output with VTIMEZONE, deterministic UIDs, and omits Eid-eve Taraweeh', () => {
  const juzIndex = loadRealJuzIndex();
  const schedule = buildRamadanSchedule({ offsetDays: 1, juzIndex });
  const ics = generateRamadanIcs(schedule, {
    includeEveningCheckin: true,
    dtstamp: new Date('2027-01-01T00:00:00Z'),
  });

  // CRLF line endings
  assert.ok(ics.includes('\r\n'));
  assert.ok(ics.includes('BEGIN:VTIMEZONE\r\nTZID:Asia/Bangkok'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Bangkok:'));
  assert.ok(ics.includes('DTEND;TZID=Asia/Bangkok:'));

  // 20 workdays: 19 days * 2 events + Day 29 * 1 event = 39; 9 holidays * 4 events = 36 -> 75 total VEVENTs
  const eventCount = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
  assert.equal(eventCount, 75);

  // Day 29 Taraweeh event must not exist
  assert.equal(ics.includes('day29-taraweeh@noorpath.app'), false);

  // Deterministic UID & offsetDays=1 puts Sat 13 Feb (Day 5) as holiday 4 sessions (05:30)
  assert.ok(ics.includes('UID:noorpath-ramadan-1448-day05-subh@noorpath.app'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Bangkok:20270213T053000'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Bangkok:20270222T203000'));
});

test('getEffectiveRamadanDateKey and normalizeRamadanSimulatedDay handle simulation day locking', () => {
  const juzIndex = loadRealJuzIndex();
  const schedule = buildRamadanSchedule({ offsetDays: 0, juzIndex });

  assert.equal(getEffectiveRamadanDateKey(schedule, '2026-12-19'), '2026-12-19');
  assert.equal(getEffectiveRamadanDateKey(schedule, '2026-12-19', 1), '2027-02-08');
  assert.equal(getEffectiveRamadanDateKey(schedule, '2026-12-19', 15), '2027-02-22');
  assert.equal(getEffectiveRamadanDateKey(schedule, '2026-12-19', 0), '2027-02-08');
  assert.equal(getEffectiveRamadanDateKey(schedule, '2026-12-19', 99), '2027-03-08');

  assert.equal(normalizeRamadanSimulatedDay(1), 1);
  assert.equal(normalizeRamadanSimulatedDay(15.9), 15);
  assert.equal(normalizeRamadanSimulatedDay(45), 30);
  assert.equal(normalizeRamadanSimulatedDay(0), null);
  assert.equal(normalizeRamadanSimulatedDay(-3), null);
  assert.equal(normalizeRamadanSimulatedDay(null), null);
  assert.equal(normalizeRamadanSimulatedDay('1'), null);
  assert.equal(normalizeRamadanSimulatedDay(Number.NaN), null);
});

test('applyAutoReadAyahsToRamadan auto-records pages safely across simulation, multi-page, out-of-order, and round 2', () => {
  const juzIndex = loadRealJuzIndex();
  const mushafPages = loadRealMushafPages();
  const schedule = buildRamadanSchedule({ offsetDays: 0, juzIndex });
  const baseState = createDefaultRamadanKhatmState();

  assert.deepEqual(findCompletedMushafPagesFromAyahKeys(['1:7', '2:5', '2:6'], mushafPages), [1, 2]);

  // 1) Ignored during real countdown when overrideRamadanDay is undefined
  const countdownRes = applyAutoReadAyahsToRamadan(
    baseState,
    ['1:1', '1:2', '1:3', '1:4', '1:5', '1:6', '1:7'],
    mushafPages,
    schedule,
    '2026-12-19',
    1000
  );
  assert.equal(countdownRes.changed, false);
  assert.equal(countdownRes.next.totalPagesRead, 0);

  // 2) Advances 0 -> 1 when 1:7 is read under simulated Day 1 and logs to 2027-02-08
  const day1Res = applyAutoReadAyahsToRamadan(
    baseState,
    ['1:7'],
    mushafPages,
    schedule,
    '2026-12-19',
    2000,
    1
  );
  assert.equal(day1Res.changed, true);
  assert.equal(day1Res.advancedToPage, 1);
  assert.equal(day1Res.next.totalPagesRead, 1);
  assert.equal(day1Res.next.dailyLogs['2027-02-08'], 1);

  // 3) Does NOT prematurely advance Page 3 on 2:6; advances 1 -> 2 on 2:5 and 2 -> 3 on 2:16
  const midPage3 = applyAutoReadAyahsToRamadan(
    day1Res.next,
    ['2:6'],
    mushafPages,
    schedule,
    '2026-12-19',
    3000,
    1
  );
  assert.equal(midPage3.changed, false);
  assert.equal(midPage3.next.totalPagesRead, 1);

  const page2Done = applyAutoReadAyahsToRamadan(
    day1Res.next,
    ['2:5'],
    mushafPages,
    schedule,
    '2026-12-19',
    4000,
    1
  );
  assert.equal(page2Done.changed, true);
  assert.equal(page2Done.next.totalPagesRead, 2);

  const page3Done = applyAutoReadAyahsToRamadan(
    page2Done.next,
    ['2:16'],
    mushafPages,
    schedule,
    '2026-12-19',
    5000,
    1
  );
  assert.equal(page3Done.changed, true);
  assert.equal(page3Done.next.totalPagesRead, 3);
  assert.equal(page3Done.next.dailyLogs['2027-02-08'], 3);

  // 4) Multi-page Surah batch (all ayahs of Surah 2 from totalPagesRead = 1) advances 1 -> 49
  const surah2Keys = Array.from({ length: 286 }, (_, i) => `2:${i + 1}`);
  const surah2Res = applyAutoReadAyahsToRamadan(
    day1Res.next,
    surah2Keys,
    mushafPages,
    schedule,
    '2026-12-19',
    6000,
    1
  );
  assert.equal(surah2Res.changed, true);
  assert.equal(surah2Res.advancedToPage, 49);
  assert.equal(surah2Res.next.totalPagesRead, 49);

  // 5) Small catch-up window (maxForwardGap = 2): from 0, finishing Page 2 (2:5) advances 0 -> 2
  const catchupRes = applyAutoReadAyahsToRamadan(
    baseState,
    ['2:5'],
    mushafPages,
    schedule,
    '2026-12-19',
    7000,
    1
  );
  assert.equal(catchupRes.changed, true);
  assert.equal(catchupRes.advancedToPage, 2);
  assert.equal(catchupRes.next.totalPagesRead, 2);

  // 6) Out-of-order safety: from 10, Al-Kahf (18:110) or re-reading Al-Fatihah (1:7) makes no change
  const at10 = { ...baseState, totalPagesRead: 10 };
  const kahfRes = applyAutoReadAyahsToRamadan(
    at10,
    ['18:110'],
    mushafPages,
    schedule,
    '2026-12-19',
    8000,
    1
  );
  assert.equal(kahfRes.changed, false);
  const rereadRes = applyAutoReadAyahsToRamadan(
    at10,
    ['1:7'],
    mushafPages,
    schedule,
    '2026-12-19',
    9000,
    1
  );
  assert.equal(rereadRes.changed, false);

  // 7) Round 2 transition safety: at 603, 1:7 ignored; 114:6 -> 604; then 1:7 -> 605
  const at603 = { ...baseState, totalPagesRead: 603 };
  assert.equal(
    applyAutoReadAyahsToRamadan(at603, ['1:7'], mushafPages, schedule, '2026-12-19', 10000, 1).changed,
    false
  );
  const finishRound1 = applyAutoReadAyahsToRamadan(
    at603,
    ['114:6'],
    mushafPages,
    schedule,
    '2026-12-19',
    11000,
    1
  );
  assert.equal(finishRound1.changed, true);
  assert.equal(finishRound1.next.totalPagesRead, 604);

  const startRound2 = applyAutoReadAyahsToRamadan(
    finishRound1.next,
    ['1:7'],
    mushafPages,
    schedule,
    '2026-12-19',
    12000,
    1
  );
  assert.equal(startRound2.changed, true);
  assert.equal(startRound2.advancedToPage, 1);
  assert.equal(startRound2.next.totalPagesRead, 605);
});
