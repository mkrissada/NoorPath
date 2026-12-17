import type { RamadanScheduleDay } from '../types/models.ts';
import { addDaysToDateKey, parseDateKeyParts } from './ramadanKhatm.ts';

export interface RamadanIcsOptions {
  includeEveningCheckin?: boolean;
  yearHijri?: number;
  dtstamp?: Date;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatUtcTimestamp(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${day}T${hh}${mm}${ss}Z`;
}

function formatLocalDateTime(dateStr: string, timeStr: string, addMinutes = 0): string {
  const { y, m, d } = parseDateKeyParts(dateStr);
  const [hhStr, mmStr] = timeStr.split(':');
  const totalMins = Number(hhStr) * 60 + Number(mmStr) + addMinutes;
  const dayOffset = Math.floor(totalMins / 1440);
  const minsInDay = ((totalMins % 1440) + 1440) % 1440;
  const effectiveDateStr = dayOffset === 0 ? dateStr : addDaysToDateKey(dateStr, dayOffset);
  const eff = dayOffset === 0 ? { y, m, d } : parseDateKeyParts(effectiveDateStr);
  const hh = String(Math.floor(minsInDay / 60)).padStart(2, '0');
  const mm = String(minsInDay % 60).padStart(2, '0');
  return `${eff.y}${String(eff.m).padStart(2, '0')}${String(eff.d).padStart(2, '0')}T${hh}${mm}00`;
}

function buildVEvent(params: {
  uid: string;
  dtstamp: string;
  dtstart: string;
  dtend: string;
  summary: string;
  description: string;
  alarmTrigger: string;
}): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${params.uid}`,
    `DTSTAMP:${params.dtstamp}`,
    `DTSTART;TZID=Asia/Bangkok:${params.dtstart}`,
    `DTEND;TZID=Asia/Bangkok:${params.dtend}`,
    `SUMMARY:${escapeIcsText(params.summary)}`,
    `DESCRIPTION:${escapeIcsText(params.description)}`,
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(params.summary)}`,
    `TRIGGER:${params.alarmTrigger}`,
    'END:VALARM',
    'END:VEVENT',
  ];
}

/**
 * Generates an RFC 5545 compliant .ics calendar with Asia/Bangkok VTIMEZONE,
 * deterministic UIDs (safe for re-importing after offset changes), and CRLF endings.
 */
export function generateRamadanIcs(
  schedule: RamadanScheduleDay[],
  options: RamadanIcsOptions = {}
): string {
  const includeEveningCheckin = options.includeEveningCheckin !== false;
  const yearHijri = options.yearHijri ?? 1448;
  const dtstamp = formatUtcTimestamp(options.dtstamp ?? new Date());
  const lastDayNumber = schedule.length;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NoorPath//Ramadan Khatm 1448//TH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:NoorPath รอมฎอน ${yearHijri}`,
    'X-WR-TIMEZONE:Asia/Bangkok',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Bangkok',
    'X-LIC-LOCATION:Asia/Bangkok',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0700',
    'TZOFFSETTO:+0700',
    'TZNAME:ICT',
    'DTSTART:19700101T000000',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  for (const row of schedule) {
    const dayTag = `day${String(row.day).padStart(2, '0')}`;
    const milestoneNote = row.milestone ? ` (${row.milestone})` : '';

    if (row.type === 'workday') {
      const morning = row.sessions[0];
      const startTime = morning?.time ?? '05:15';
      const duration = morning?.durationMinutes ?? 45;
      lines.push(
        ...buildVEvent({
          uid: `noorpath-ramadan-${yearHijri}-${dayTag}-subh@noorpath.app`,
          dtstamp,
          dtstart: formatLocalDateTime(row.dateStr, startTime, 0),
          dtend: formatLocalDateTime(row.dateStr, startTime, duration),
          summary: `📖 อ่านกุรอานรอบเช้า (${row.target} หน้า)`,
          description: `รอมฎอนวันที่ ${row.day} • เป้าหมายวันนี้: หน้า ${row.start}-${row.end}${milestoneNote} จบก่อนออกเดินทาง`,
          alarmTrigger: '-PT5M',
        })
      );

      // Night of Eid (final Ramadan night) has no Taraweeh
      if (includeEveningCheckin && row.day < lastDayNumber) {
        lines.push(
          ...buildVEvent({
            uid: `noorpath-ramadan-${yearHijri}-${dayTag}-taraweeh@noorpath.app`,
            dtstamp,
            dtstart: formatLocalDateTime(row.dateStr, '21:15', 0),
            dtend: formatLocalDateTime(row.dateStr, '21:15', 15),
            summary: '🌙 เช็กสถานะรอมฎอน / โบนัสหลังตะรอวีห์',
            description: `รอมฎอนวันที่ ${row.day} • บันทึกความคืบหน้าใน NoorPath หรืออ่านโบนัสหักลบวันหยุด`,
            alarmTrigger: 'PT0M',
          })
        );
      }
    } else {
      for (const session of row.sessions) {
        const holidaySuffix = row.holidayLabel ? ` • ${row.holidayLabel}` : '';
        lines.push(
          ...buildVEvent({
            uid: `noorpath-ramadan-${yearHijri}-${dayTag}-${session.id}@noorpath.app`,
            dtstamp,
            dtstart: formatLocalDateTime(row.dateStr, session.time, 0),
            dtend: formatLocalDateTime(row.dateStr, session.time, session.durationMinutes),
            summary: `📖 รอบ${session.shortLabel} (${session.pages} หน้า)${holidaySuffix}`,
            description: `รอมฎอนวันที่ ${row.day} • เป้าหมายรอบนี้: หน้า ${session.startPage}-${session.targetEndPage} (เป้าทั้งวัน ${row.target} หน้า${milestoneNote})`,
            alarmTrigger: 'PT0M',
          })
        );
      }
    }
  }

  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

export function downloadRamadanIcs(
  schedule: RamadanScheduleDay[],
  options: RamadanIcsOptions = {}
): void {
  const content = generateRamadanIcs(schedule, options);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `noorpath_ramadan_${options.yearHijri ?? 1448}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
