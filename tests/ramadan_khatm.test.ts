import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { generateRamadanIcs } from '../src/lib/ramadanIcs.ts';
import {
  RAMADAN_1448_TOTAL_PAGES,
  applyMushafPageToRamadan,
  applyRamadanPageDelta,
  buildRamadanSchedule,
  computeRamadanMetrics,
  createDefaultRamadanKhatmState,
  detectMushafSyncIntent,
  diffDateKeys,
  exportRamadanStateJson,
  getScheduleDayStatus,
  importRamadanStateJson,
  isSessionCompleted,
  parseLocalDateKey,
  toggleRamadanSession,
} from '../src/lib/ramadanKhatm.ts';
import type { JuzInfo } from '../src/types/models.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadRealJuzIndex(): JuzInfo[] {
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'juz-index.json'), 'utf8');
  return JSON.parse(raw) as JuzInfo[];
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

  assert.equal(s0[1].milestone, ''); // Day 2 ends page 20; Juz 1 ends page 21
  assert.equal(s0[2].milestone, 'จบญุซอ์ 1'); // Day 3 (21-30)
  assert.equal(s0[3].milestone, ''); // Day 4 ends page 40; Juz 2 ends page 41
  assert.equal(s0[4].milestone, 'จบญุซอ์ 2'); // Day 5 (41-50)
  assert.equal(s0[6].milestone, 'จบญุซอ์ 6'); // Day 7 (96-140)
  assert.equal(s0[7].milestone, 'จบญุซอ์ 7'); // Day 8 (141-150)
  assert.equal(s0[8].milestone, ''); // Day 9 (151-160)
  assert.equal(s0[9].milestone, 'จบญุซอ์ 8'); // Day 10 (161-170)
  assert.equal(s0[10].milestone, ''); // Day 11 (171-180)
  assert.equal(s0[11].milestone, 'จบญุซอ์ 9'); // Day 12 (181-190)
  assert.equal(s0[13].milestone, 'จบญุซอ์ 13'); // Day 14 (236-280)
  assert.equal(s0[14].milestone, 'จบญุซอ์ 16'); // Day 15 (281-325)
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

  // Morning Paradox: Day 6 (Sat 13 Feb) with 50 pages (completed Days 1-5) is NOT behind
  const day6MorningState = {
    ...createDefaultRamadanKhatmState(),
    totalPagesRead: 50,
  };
  const m6 = computeRamadanMetrics(day6MorningState, schedule, '2027-02-13');
  assert.equal(m6.currentRamadanDay, 6);
  assert.equal(m6.paceStatus, 'in_progress');
  assert.equal(m6.remainingToday, 45);
  assert.equal(m6.behindFromYesterday, 0);

  // Day 7 (14 Feb, cumulative 140) with 182 pages -> 1.3x pace forecast
  const day7AheadState = {
    ...createDefaultRamadanKhatmState(),
    totalPagesRead: 182,
  };
  const m7 = computeRamadanMetrics(day7AheadState, schedule, '2027-02-14');
  assert.equal(m7.currentRamadanDay, 7);
  assert.equal(m7.paceRatio, 1.3);
  assert.equal(m7.projectedRounds, 1.3);
  assert.equal(m7.forecastVisible, true);

  // Hysteresis: 1.07 stays visible if forecastActive was true, hides below 1.05
  const mHysteresisKeep = computeRamadanMetrics(
    { ...createDefaultRamadanKhatmState(), totalPagesRead: 150, forecastActive: true },
    schedule,
    '2027-02-14'
  );
  assert.equal(mHysteresisKeep.forecastVisible, true);

  const mHysteresisDrop = computeRamadanMetrics(
    { ...createDefaultRamadanKhatmState(), totalPagesRead: 145, forecastActive: true },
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
  assert.equal(getScheduleDayStatus(schedule[0], 50, 6, 'active'), 'done');
  assert.equal(getScheduleDayStatus(schedule[5], 50, 6, 'active'), 'in_progress');
  assert.equal(getScheduleDayStatus(schedule[6], 50, 6, 'active'), 'pending');
});

test('Session checklist threshold avoids double-counting and Mushaf Round 2+ sync preserves completed rounds', () => {
  const juzIndex = loadRealJuzIndex();
  const schedule = buildRamadanSchedule({ offsetDays: 0, juzIndex });
  const day6 = schedule[5]; // pages 51-95, subh ends at 65, morning ends at 75

  // User synced Mushaf up to page 65 -> Subh session is already marked done!
  let state = { ...createDefaultRamadanKhatmState(), totalPagesRead: 65 };
  assert.equal(isSessionCompleted(state, day6, day6.sessions[0]), true);
  assert.equal(isSessionCompleted(state, day6, day6.sessions[1]), false);

  // Clicking morning session sets total to 75 (not 65 + 10 double if already 70)
  state = applyRamadanPageDelta(state, 5, '2027-02-13', schedule, 1000); // now 70
  state = toggleRamadanSession(state, day6, 'morning', '2027-02-13', schedule, 2000);
  assert.equal(state.totalPagesRead, 75);

  // Unchecking morning session rolls back cleanly to 65
  state = toggleRamadanSession(state, day6, 'morning', '2027-02-13', schedule, 3000);
  assert.equal(state.totalPagesRead, 65);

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
