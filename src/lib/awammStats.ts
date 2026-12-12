import type {
  AwammCategory,
  AwammEntry,
  AwammEpisodeItem,
  AwammEpisodeSession,
  AwammReviewLog,
  CustomArticle,
} from '../types/models.ts';
import { shiftDateKey } from './stats.ts';
import {
  formatMinutesToHms,
  formatSecondsToHms,
  getLocalDateKey,
  normalizeDurationHms,
  parseDurationToMinutes,
  parseDurationToSeconds,
} from './storage.ts';

export {
  formatMinutesToHms,
  formatSecondsToHms,
  normalizeDurationHms,
  parseDurationToMinutes,
  parseDurationToSeconds,
};

export interface AwammCategoryMeta {
  id: AwammCategory;
  label: string;
  shortLabel: string;
  sourcePlaceholder: string;
}

export const AWAMM_CATEGORY_META: AwammCategoryMeta[] = [
  {
    id: 'live_lecture',
    label: 'ฟังบรรยายสด / คุฏบะฮ์',
    shortLabel: 'บรรยายสด',
    sourcePlaceholder: 'ชื่อวิทยากร / สถานที่บรรยาย',
  },
  {
    id: 'mosque_event',
    label: 'ร่วมงานมัสยิด / ฮะละเกาะฮ์',
    shortLabel: 'งานมัสยิด',
    sourcePlaceholder: 'ชื่อมัสยิด / ชื่อวงเรียน',
  },
  {
    id: 'book_reading',
    label: 'อ่านหนังสือ / ตำราเพิ่มเติม',
    shortLabel: 'อ่านหนังสือ',
    sourcePlaceholder: 'ชื่อผู้แต่ง / สำนักพิมพ์',
  },
  {
    id: 'online_study',
    label: 'เรียนออนไลน์ / หลักสูตร / ซีรีส์',
    shortLabel: 'ออนไลน์',
    sourcePlaceholder: 'ชื่อผู้สอน / ช่อง / สถาบัน (เช่น อ.อามีน ลอนา)',
  },
  {
    id: 'other',
    label: 'กิจกรรมพัฒนาตนเองอื่นๆ',
    shortLabel: 'อื่นๆ',
    sourcePlaceholder: 'แหล่งอ้างอิง / สถานที่',
  },
];

export interface AwammCategoryStat {
  id: AwammCategory;
  label: string;
  shortLabel: string;
  count: number;
  minutes: number;
  percent: number;
}

export interface AwammMonthlyPoint {
  monthKey: string; // YYYY-MM
  label: string;
  count: number;
  minutes: number;
}

export interface AwammDashboardStats {
  totalEntries: number;
  totalMinutes: number;
  totalPagesRead: number;
  totalEpisodesStudied: number;
  thisMonthCount: number;
  lastMonthCount: number;
  monthDelta: number;
  thisWeekCount: number;
  activeDaysCount: number;
  currentStreak: number;
  longestStreak: number;
  topCategory: AwammCategory | null;
  byCategory: AwammCategoryStat[];
  monthlySeries: AwammMonthlyPoint[];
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

export function splitMinutesAcrossDates(
  totalMinutes: number,
  dates: string[]
): AwammEpisodeSession[] {
  const cleanDates = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const safeTotal = Math.max(0, Math.round(totalMinutes));
  if (cleanDates.length === 0 || safeTotal <= 0) return [];

  const sorted = [...cleanDates].sort((a, b) => a.localeCompare(b));
  const n = sorted.length;
  const base = Math.floor(safeTotal / n);
  const rem = safeTotal % n;

  return sorted
    .map((date, idx) => ({
      date,
      durationMinutes: base + (idx < rem ? 1 : 0),
    }))
    .filter((s) => s.durationMinutes > 0);
}

export function formatDurationTh(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} นาที`;
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins > 0 ? `${hrs} ชม. ${mins} นาที` : `${hrs} ชม.`;
}

export function getEffectiveEpisodeSeconds(ep: AwammEpisodeItem): number {
  if (ep.sessions && ep.sessions.length > 0) {
    let sessSum = 0;
    for (const s of ep.sessions) {
      const secs =
        parseDurationToSeconds(s.durationHms) ??
        (typeof s.durationMinutes === 'number' && s.durationMinutes > 0
          ? Math.round(s.durationMinutes * 60)
          : 0);
      if (secs > 0) {
        sessSum += secs;
      }
    }
    if (sessSum > 0) return sessSum;
  }
  return typeof ep.durationMinutes === 'number' && ep.durationMinutes > 0
    ? Math.round(ep.durationMinutes * 60)
    : 0;
}

export interface SessionDraftInput {
  date: string;
  minutes: string;
  mode?: 'duration' | 'reached';
}

export interface ResolvedSessionDraft {
  index: number;
  date: string;
  mode: 'duration' | 'reached';
  priorSecs: number;
  targetSecs: number;
  deltaSecs: number;
  deltaMinutes: number;
  deltaHms?: string;
  error?: string;
}

export function resolveSessionDraftDurations(drafts: SessionDraftInput[]): {
  rows: ResolvedSessionDraft[];
  totalSecs: number;
  totalMinutes: number;
} {
  let cumulativeSecs = 0;
  const rows: ResolvedSessionDraft[] = [];

  for (let i = 0; i < drafts.length; i++) {
    const row = drafts[i];
    const mode: 'duration' | 'reached' = row.mode === 'reached' ? 'reached' : 'duration';
    const priorSecs = cumulativeSecs;
    let targetSecs = priorSecs;
    let deltaSecs = 0;
    let error: string | undefined;

    if (mode === 'reached') {
      const trimmed = row.minutes.trim();
      const parsedTarget = parseDurationToSeconds(trimmed) ?? 0;
      if (trimmed && parsedTarget === 0) {
        error = 'รูปแบบเวลาไม่ถูกต้อง (ใช้ hh:mm:ss)';
      } else if (parsedTarget > 0 && parsedTarget <= priorSecs) {
        error = `ต้องมากกว่าเวลาสะสมเดิม (${formatSecondsToHms(priorSecs)})`;
      } else if (parsedTarget > priorSecs) {
        targetSecs = parsedTarget;
        deltaSecs = parsedTarget - priorSecs;
        cumulativeSecs = parsedTarget;
      }
    } else {
      deltaSecs = parseDurationToSeconds(row.minutes) ?? 0;
      targetSecs = priorSecs + deltaSecs;
      cumulativeSecs += deltaSecs;
    }

    const deltaMinutes = deltaSecs > 0 ? Math.max(1, Math.round(deltaSecs / 60)) : 0;
    const deltaHms = deltaSecs > 0 ? formatSecondsToHms(deltaSecs) : undefined;

    rows.push({
      index: i,
      date: row.date,
      mode,
      priorSecs,
      targetSecs,
      deltaSecs,
      deltaMinutes,
      ...(deltaHms ? { deltaHms } : {}),
      ...(error ? { error } : {}),
    });
  }

  return {
    rows,
    totalSecs: cumulativeSecs,
    totalMinutes: rows.reduce((sum, r) => sum + r.deltaMinutes, 0),
  };
}

export function applyCompleteToSessionDrafts(
  drafts: SessionDraftInput[],
  clipSecs: number,
  todayDateKey: string
): SessionDraftInput[] {
  const safeClipSecs = Number.isFinite(clipSecs) ? Math.round(clipSecs) : 0;
  if (safeClipSecs <= 0) return drafts;

  const resolved = resolveSessionDraftDurations(drafts);
  const remSecs = safeClipSecs - resolved.totalSecs;
  if (remSecs <= 0) return drafts;

  if (drafts.length === 0) {
    return [{ date: todayDateKey, minutes: formatSecondsToHms(remSecs), mode: 'duration' }];
  }

  const lastIdx = drafts.length - 1;
  const last = drafts[lastIdx];
  const lastRes = resolved.rows[lastIdx];

  if (!last.minutes.trim()) {
    const nextLast: SessionDraftInput =
      last.mode === 'reached'
        ? { ...last, minutes: formatSecondsToHms(safeClipSecs) }
        : { ...last, mode: 'duration', minutes: formatSecondsToHms(remSecs) };
    return drafts.map((d, i) => (i === lastIdx ? nextLast : d));
  }

  if (last.date === todayDateKey) {
    const nextLast: SessionDraftInput =
      last.mode === 'reached'
        ? { ...last, minutes: formatSecondsToHms(safeClipSecs) }
        : { ...last, mode: 'duration', minutes: formatSecondsToHms(lastRes.deltaSecs + remSecs) };
    return drafts.map((d, i) => (i === lastIdx ? nextLast : d));
  }

  return [
    ...drafts,
    { date: todayDateKey, minutes: formatSecondsToHms(remSecs), mode: 'duration' },
  ];
}

export function completeEpisodeWithRemaining(
  ep: AwammEpisodeItem,
  todayDateKey: string
): AwammEpisodeItem {
  const clipSecs =
    parseDurationToSeconds(ep.clipDurationHms) ??
    (typeof ep.clipDurationMinutes === 'number' && ep.clipDurationMinutes > 0
      ? Math.round(ep.clipDurationMinutes * 60)
      : 0);
  const studiedSecs = getEffectiveEpisodeSeconds(ep);
  const remSecs = clipSecs - studiedSecs;
  if (clipSecs <= 0 || remSecs <= 0) return ep;

  const baseSessions: AwammEpisodeSession[] =
    ep.sessions && ep.sessions.length > 0
      ? ep.sessions.map((s) => ({ ...s }))
      : studiedSecs > 0
        ? [
            {
              date: ep.studiedDate ?? todayDateKey,
              durationMinutes: Math.max(1, Math.round(studiedSecs / 60)),
              durationHms: formatSecondsToHms(studiedSecs),
            },
          ]
        : [];

  const existingIdx = baseSessions.findIndex((s) => s.date === todayDateKey);
  if (existingIdx >= 0) {
    const existing = baseSessions[existingIdx];
    const existingSecs =
      parseDurationToSeconds(existing.durationHms) ??
      (existing.durationMinutes > 0 ? Math.round(existing.durationMinutes * 60) : 0);
    const newSecs = existingSecs + remSecs;
    baseSessions[existingIdx] = {
      date: todayDateKey,
      durationMinutes: Math.max(1, Math.round(newSecs / 60)),
      durationHms: formatSecondsToHms(newSecs),
    };
  } else {
    baseSessions.push({
      date: todayDateKey,
      durationMinutes: Math.max(1, Math.round(remSecs / 60)),
      durationHms: formatSecondsToHms(remSecs),
    });
  }

  const nextSessions = baseSessions.sort((a, b) => a.date.localeCompare(b.date));
  const totalMins = nextSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const latestDate = nextSessions.reduce(
    (max, s) => (s.date > max ? s.date : max),
    ep.studiedDate ?? todayDateKey
  );

  return {
    ...ep,
    sessions: nextSessions,
    durationMinutes: totalMins,
    studiedDate: latestDate,
  };
}

export function getEffectiveEpisodeStudyMinutes(ep: AwammEpisodeItem): number {
  if (ep.sessions && ep.sessions.length > 0) {
    let sessSum = 0;
    for (const s of ep.sessions) {
      if (typeof s.durationMinutes === 'number' && s.durationMinutes > 0) {
        sessSum += s.durationMinutes;
      }
    }
    if (sessSum > 0) return sessSum;
  }
  return typeof ep.durationMinutes === 'number' && ep.durationMinutes > 0
    ? ep.durationMinutes
    : 0;
}

export function getEffectiveEpisodeReviewMinutes(ep: AwammEpisodeItem): number {
  if (!ep.reviews || ep.reviews.length === 0) return 0;
  let sum = 0;
  for (const r of ep.reviews) {
    if (typeof r.durationMinutes === 'number' && r.durationMinutes > 0) {
      sum += r.durationMinutes;
    }
  }
  return sum;
}

export function getEffectiveEpisodeMinutes(ep: AwammEpisodeItem): number {
  return getEffectiveEpisodeStudyMinutes(ep) + getEffectiveEpisodeReviewMinutes(ep);
}

export function getEffectiveEntryReviewMinutes(entry: AwammEntry): number {
  if (!entry.reviews || entry.reviews.length === 0) return 0;
  let sum = 0;
  for (const r of entry.reviews) {
    if (typeof r.durationMinutes === 'number' && r.durationMinutes > 0) {
      sum += r.durationMinutes;
    }
  }
  return sum;
}

export function getEffectiveAwammMinutes(entry: AwammEntry): number {
  const entryReviewMins = getEffectiveEntryReviewMinutes(entry);
  if (entry.studiedEpisodes && entry.studiedEpisodes.length > 0) {
    let epSum = 0;
    for (const ep of entry.studiedEpisodes) {
      epSum += getEffectiveEpisodeMinutes(ep);
    }
    if (epSum + entryReviewMins > 0) return epSum + entryReviewMins;
  }
  const baseMins =
    typeof entry.durationMinutes === 'number' && entry.durationMinutes > 0
      ? entry.durationMinutes
      : 0;
  return baseMins + entryReviewMins;
}

export function isEpisodeEligibleForReview(ep: AwammEpisodeItem): boolean {
  if ((ep.reviews?.length ?? 0) > 0) return true;
  const clipSecs =
    parseDurationToSeconds(ep.clipDurationHms) ??
    (typeof ep.clipDurationMinutes === 'number' && ep.clipDurationMinutes > 0
      ? Math.round(ep.clipDurationMinutes * 60)
      : 0);
  if (clipSecs === 0) return true;
  return getEffectiveEpisodeSeconds(ep) >= clipSecs;
}

export function isStandaloneEntryEligibleForReview(entry: AwammEntry): boolean {
  if (
    entry.category !== 'online_study' ||
    (entry.studiedEpisodes && entry.studiedEpisodes.length > 0)
  ) {
    return false;
  }
  if ((entry.reviews?.length ?? 0) > 0) return true;
  const clipSecs =
    parseDurationToSeconds(entry.clipDurationHms) ??
    (typeof entry.clipDurationMinutes === 'number' && entry.clipDurationMinutes > 0
      ? Math.round(entry.clipDurationMinutes * 60)
      : 0);
  if (clipSecs === 0) return true;
  const studiedSecs =
    parseDurationToSeconds(entry.durationHms) ??
    (typeof entry.durationMinutes === 'number' && entry.durationMinutes > 0
      ? Math.round(entry.durationMinutes * 60)
      : 0);
  return studiedSecs >= clipSecs;
}

const ARTICLE_CATEGORY_MAP = ['ตัฟซีร', 'อะกีดะฮ์', 'ฟิกฮ์', 'ซีเราะฮ์', 'มารยาทอิสลาม'] as const;

function inferArticleCategoryFromTags(tags?: string[]): string {
  if (!tags || tags.length === 0) return 'ทั่วไป';
  for (const tag of tags) {
    const clean = tag.trim();
    const match = ARTICLE_CATEGORY_MAP.find((cat) => clean.includes(cat));
    if (match) return match;
  }
  return 'ทั่วไป';
}

function formatReviewMetaSuffix(r: AwammReviewLog): string {
  const parts: string[] = [r.date];
  if (r.durationHms) {
    parts.push(`${formatDurationTh(r.durationMinutes)} (${r.durationHms})`);
  } else if (r.durationMinutes > 0) {
    parts.push(formatDurationTh(r.durationMinutes));
  }
  return parts.join(' • ');
}

export function hasAwammNotesForArticle(entry: AwammEntry, episode?: AwammEpisodeItem): boolean {
  if (episode) {
    return (
      Boolean(episode.note?.trim()) ||
      (episode.reviews?.some((r) => Boolean(r.note?.trim())) ?? false)
    );
  }
  if (entry.keyTakeaways?.trim()) return true;
  if (entry.reviews?.some((r) => Boolean(r.note?.trim()))) return true;
  if (
    entry.studiedEpisodes?.some(
      (ep) =>
        Boolean(ep.note?.trim()) ||
        (ep.reviews?.some((r) => Boolean(r.note?.trim())) ?? false)
    )
  ) {
    return true;
  }
  return false;
}

export function buildArticleDraftFromAwamm(
  entry: AwammEntry,
  episode?: AwammEpisodeItem
): CustomArticle {
  const now = Date.now();
  const id = `article-awamm-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const sourceSuffix = entry.source?.trim() ? ` • ${entry.source.trim()}` : '';
  const sections: string[] = [];

  let title = entry.title.trim() || 'บทความจากบันทึกการเรียน';
  let subtitle = `สรุปจากการเรียนออนไลน์และบันทึกการทบทวน${sourceSuffix}`;

  if (episode) {
    title = `${title} — ตอนที่ ${episode.episodeNumber}${
      episode.title?.trim() ? `: ${episode.title.trim()}` : ''
    }`;
    subtitle = `สรุปบทเรียนและบันทึกการทบทวน${sourceSuffix}`;

    if (episode.note?.trim()) {
      sections.push(`## สรุปจากการเรียนครั้งแรก\n\n${episode.note.trim()}`);
    }
    const epReviews = episode.reviews ?? [];
    epReviews.forEach((r, idx) => {
      if (!r.note?.trim()) return;
      sections.push(
        `## ความเข้าใจเพิ่มเติม (ทบทวนรอบที่ ${idx + 1} • ${formatReviewMetaSuffix(r)})\n\n${r.note.trim()}`
      );
    });
    if (entry.keyTakeaways?.trim()) {
      sections.push(`## ข้อคิดภาพรวมของหลักสูตร\n\n${entry.keyTakeaways.trim()}`);
    }
  } else {
    if (entry.keyTakeaways?.trim()) {
      sections.push(`## สรุปและข้อคิดจากการเรียน\n\n${entry.keyTakeaways.trim()}`);
    }
    const entryReviews = entry.reviews ?? [];
    entryReviews.forEach((r, idx) => {
      if (!r.note?.trim()) return;
      sections.push(
        `## ความเข้าใจเพิ่มเติม (ทบทวนรอบที่ ${idx + 1} • ${formatReviewMetaSuffix(r)})\n\n${r.note.trim()}`
      );
    });
    for (const ep of entry.studiedEpisodes ?? []) {
      const hasEpNote = Boolean(ep.note?.trim());
      const noteReviews = (ep.reviews ?? []).filter((r) => Boolean(r.note?.trim()));
      if (!hasEpNote && noteReviews.length === 0) continue;

      const epParts: string[] = [
        `## ตอนที่ ${ep.episodeNumber}${ep.title?.trim() ? `: ${ep.title.trim()}` : ''}`,
      ];
      if (ep.note?.trim()) {
        epParts.push(ep.note.trim());
      }
      noteReviews.forEach((r, idx) => {
        if (!r.note?.trim()) return;
        epParts.push(
          `### ทบทวนรอบที่ ${idx + 1} (${formatReviewMetaSuffix(r)})\n\n${r.note.trim()}`
        );
      });
      sections.push(epParts.join('\n\n'));
    }
  }

  return {
    id,
    title,
    subtitle,
    category: inferArticleCategoryFromTags(entry.tags),
    content: sections.join('\n\n'),
    ...(entry.source?.trim() ? { sourceName: entry.source.trim() } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

export function parseEpisodeSelection(input: string, maxEpisode = 2000): number[] {
  const limit = Math.max(1, Math.floor(maxEpisode));
  const normalized = input.replace(/[–—~]/g, '-');
  const tokens = normalized.split(/[,\n;]+/);
  const nums = new Set<number>();

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      const start = Math.max(1, Math.min(a, b));
      const end = Math.min(limit, Math.max(a, b));
      for (let n = start; n <= end; n++) {
        nums.add(n);
      }
      continue;
    }

    for (const part of token.split(/\s+/)) {
      if (!/^\d+$/.test(part)) continue;
      const n = Number(part);
      if (n >= 1 && n <= limit) {
        nums.add(n);
      }
    }
  }

  return Array.from(nums).sort((a, b) => a - b);
}

export function formatEpisodeRanges(episodeNumbers: number[]): string {
  const sorted = Array.from(
    new Set(
      episodeNumbers
        .filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 1)
        .map((n) => Math.floor(n))
    )
  ).sort((a, b) => a - b);

  if (sorted.length === 0) return '';

  const parts: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === end + 1) {
      end = cur;
    } else {
      parts.push(start === end ? `${start}` : `${start}–${end}`);
      start = cur;
      end = cur;
    }
  }
  parts.push(start === end ? `${start}` : `${start}–${end}`);
  return parts.join(', ');
}

export function getNextUnstudiedEpisode(
  studiedEpisodes?: AwammEpisodeItem[],
  totalEpisodes?: number
): number {
  const set = new Set<number>();
  let maxNum = 0;
  for (const ep of studiedEpisodes ?? []) {
    if (typeof ep.episodeNumber === 'number' && ep.episodeNumber >= 1) {
      const n = Math.floor(ep.episodeNumber);
      set.add(n);
      if (n > maxNum) maxNum = n;
    }
  }

  const limit =
    typeof totalEpisodes === 'number' && Number.isFinite(totalEpisodes) && totalEpisodes > 0
      ? Math.floor(totalEpisodes)
      : 0;
  if (limit > 0) {
    for (let n = 1; n <= limit; n++) {
      if (!set.has(n)) return n;
    }
  }
  return maxNum + 1;
}

export function computeBookProgressPercent(
  pagesRead?: number,
  totalPages?: number
): number | null {
  if (
    typeof pagesRead !== 'number' ||
    !Number.isFinite(pagesRead) ||
    pagesRead <= 0 ||
    typeof totalPages !== 'number' ||
    !Number.isFinite(totalPages) ||
    totalPages <= 0
  ) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round((pagesRead / totalPages) * 100)));
}

export function computeCourseProgressPercent(
  studiedCount: number,
  totalEpisodes?: number
): number | null {
  if (
    typeof totalEpisodes !== 'number' ||
    !Number.isFinite(totalEpisodes) ||
    totalEpisodes <= 0
  ) {
    return null;
  }
  const safeCount = Math.max(0, Math.floor(studiedCount));
  return Math.max(0, Math.min(100, Math.round((safeCount / totalEpisodes) * 100)));
}

function shiftMonthKey(year: number, month1To12: number, deltaMonths: number): {
  year: number;
  month: number;
  monthKey: string;
} {
  const totalMonths = year * 12 + (month1To12 - 1) + deltaMonths;
  const ny = Math.floor(totalMonths / 12);
  const nm = ((totalMonths % 12) + 12) % 12 + 1;
  return {
    year: ny,
    month: nm,
    monthKey: `${ny}-${String(nm).padStart(2, '0')}`,
  };
}

export function computeAwammStats(
  entries: AwammEntry[],
  todayDateKey = getLocalDateKey()
): AwammDashboardStats {
  const [yStr, mStr, dStr] = todayDateKey.split('-');
  const todayYear = Number(yStr) || new Date().getFullYear();
  const todayMonth = Number(mStr) || 1;
  const todayUtc = new Date(Date.UTC(todayYear, todayMonth - 1, Number(dStr) || 1));
  const jsDay = todayUtc.getUTCDay(); // 0=Sun, 1=Mon
  const offsetFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const mondayKey = shiftDateKey(todayDateKey, -offsetFromMonday);

  const thisMonthKey = `${todayYear}-${String(todayMonth).padStart(2, '0')}`;
  const lastMonthKey = shiftMonthKey(todayYear, todayMonth, -1).monthKey;

  let totalMinutes = 0;
  let totalPagesRead = 0;
  let totalEpisodesStudied = 0;
  let thisMonthCount = 0;
  let lastMonthCount = 0;
  let thisWeekCount = 0;

  const catCounts: Record<AwammCategory, { count: number; minutes: number }> = {
    live_lecture: { count: 0, minutes: 0 },
    mosque_event: { count: 0, minutes: 0 },
    book_reading: { count: 0, minutes: 0 },
    online_study: { count: 0, minutes: 0 },
    other: { count: 0, minutes: 0 },
  };
  const monthBuckets: Record<string, { count: number; minutes: number }> = {};
  const activeDatesSet = new Set<string>();

  for (const e of entries) {
    const mins = getEffectiveAwammMinutes(e);
    totalMinutes += mins;

    if (typeof e.pagesRead === 'number' && e.pagesRead > 0) {
      totalPagesRead += e.pagesRead;
    }
    if (e.studiedEpisodes && e.studiedEpisodes.length > 0) {
      totalEpisodesStudied += e.studiedEpisodes.length;
    }

    const cat = e.category in catCounts ? e.category : 'other';
    catCounts[cat].count += 1;
    catCounts[cat].minutes += mins;

    let distributedSessionMins = 0;
    if (e.studiedEpisodes && e.studiedEpisodes.length > 0) {
      for (const ep of e.studiedEpisodes) {
        if (ep.sessions && ep.sessions.length > 0) {
          for (const s of ep.sessions) {
            if (typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date)) {
              activeDatesSet.add(s.date);
              const smk = s.date.slice(0, 7);
              const smb = (monthBuckets[smk] ??= { count: 0, minutes: 0 });
              const sMins =
                typeof s.durationMinutes === 'number' && s.durationMinutes > 0
                  ? s.durationMinutes
                  : 0;
              smb.minutes += sMins;
              distributedSessionMins += sMins;
            }
          }
        } else if (
          typeof ep.studiedDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(ep.studiedDate)
        ) {
          activeDatesSet.add(ep.studiedDate);
        }
        if (ep.reviews && ep.reviews.length > 0) {
          for (const r of ep.reviews) {
            if (typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
              activeDatesSet.add(r.date);
              const rmk = r.date.slice(0, 7);
              const rmb = (monthBuckets[rmk] ??= { count: 0, minutes: 0 });
              const rMins =
                typeof r.durationMinutes === 'number' && r.durationMinutes > 0
                  ? r.durationMinutes
                  : 0;
              rmb.minutes += rMins;
              distributedSessionMins += rMins;
            }
          }
        }
      }
    }
    if (e.reviews && e.reviews.length > 0) {
      for (const r of e.reviews) {
        if (typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
          activeDatesSet.add(r.date);
          const rmk = r.date.slice(0, 7);
          const rmb = (monthBuckets[rmk] ??= { count: 0, minutes: 0 });
          const rMins =
            typeof r.durationMinutes === 'number' && r.durationMinutes > 0
              ? r.durationMinutes
              : 0;
          rmb.minutes += rMins;
          distributedSessionMins += rMins;
        }
      }
    }

    if (typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)) {
      activeDatesSet.add(e.date);
      const mk = e.date.slice(0, 7);
      const mb = (monthBuckets[mk] ??= { count: 0, minutes: 0 });
      mb.count += 1;
      mb.minutes += Math.max(0, mins - distributedSessionMins);

      if (mk === thisMonthKey) thisMonthCount += 1;
      else if (mk === lastMonthKey) lastMonthCount += 1;

      if (e.date >= mondayKey && e.date <= todayDateKey) {
        thisWeekCount += 1;
      }
    }
  }

  const activeDates = Array.from(activeDatesSet).sort();
  let currentStreak = 0;
  let cursor = activeDatesSet.has(todayDateKey)
    ? todayDateKey
    : activeDatesSet.has(shiftDateKey(todayDateKey, -1))
      ? shiftDateKey(todayDateKey, -1)
      : '';
  while (cursor && activeDatesSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  let longestStreak = 0;
  let run = 0;
  let prev = '';
  for (const dk of activeDates) {
    if (prev && shiftDateKey(prev, 1) === dk) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = dk;
  }

  const totalEntries = entries.length;
  let topCategory: AwammCategory | null = null;
  let topCount = 0;
  const byCategory: AwammCategoryStat[] = AWAMM_CATEGORY_META.map((meta) => {
    const bucket = catCounts[meta.id];
    if (bucket.count > topCount) {
      topCount = bucket.count;
      topCategory = meta.id;
    }
    return {
      id: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      count: bucket.count,
      minutes: bucket.minutes,
      percent: totalEntries > 0 ? Math.round((bucket.count / totalEntries) * 100) : 0,
    };
  });

  const monthlySeries: AwammMonthlyPoint[] = [];
  for (let delta = -5; delta <= 0; delta++) {
    const { year, month, monthKey } = shiftMonthKey(todayYear, todayMonth, delta);
    const beShort = String((year + 543) % 100).padStart(2, '0');
    const bucket = monthBuckets[monthKey] ?? { count: 0, minutes: 0 };
    monthlySeries.push({
      monthKey,
      label: `${THAI_MONTH_SHORT[month - 1]} ${beShort}`,
      count: bucket.count,
      minutes: bucket.minutes,
    });
  }

  return {
    totalEntries,
    totalMinutes,
    totalPagesRead,
    totalEpisodesStudied,
    thisMonthCount,
    lastMonthCount,
    monthDelta: thisMonthCount - lastMonthCount,
    thisWeekCount,
    activeDaysCount: activeDatesSet.size,
    currentStreak,
    longestStreak,
    topCategory,
    byCategory,
    monthlySeries,
  };
}
