import type { AwammEntry, AwammEpisodeItem, AwammEpisodeSession } from '../types/models.ts';
import { normalizeAwammEpisodes, sortAwammEntries } from './storage.ts';

export const AWAMM_SEED_VERSION = 'hadith-iman-74-v1';
export const HADITH_IMAN_SERIES_ID = 'awamm-series-hadith-iman-74';

const SEED_TIMESTAMP = Date.UTC(2026, 11, 2, 0, 0, 0);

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

const SEED_EPISODES: AwammEpisodeItem[] = normalizeAwammEpisodes([
  {
    episodeNumber: 1,
    title: 'ความสำคัญของหะดีษญิบรีล',
    studiedDate: '2026-11-17',
    sessions: splitMinutesAcrossDates(142, ['2026-11-09', '2026-11-17']),
    note: 'ความยาวเต็ม 2 ชม. 21 นาที 48 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 2,
    title: 'ความประเสริฐของท่านอุมัร',
    studiedDate: '2026-11-23',
    sessions: splitMinutesAcrossDates(142, ['2026-11-19', '2026-11-23']),
    note: 'ความยาวเต็ม 2 ชม. 22 นาที 26 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 3,
    title: 'อิสลามและอีมาน',
    studiedDate: '2026-11-24',
    sessions: splitMinutesAcrossDates(89, ['2026-11-23', '2026-11-24']),
    note: 'ความยาวเต็ม 1 ชม. 29 นาที 11 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 4,
    title: 'ความสัมพันธ์ระหว่างศาสนาอิสลามกับดินแดนอาหรับ',
    studiedDate: '2026-11-27',
    sessions: splitMinutesAcrossDates(162, ['2026-11-26', '2026-11-27']),
    note: 'ความยาวเต็ม 2 ชม. 41 นาที 41 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 5,
    title: 'มารยาทของท่านญิบรีล',
    studiedDate: '2026-12-01',
    sessions: splitMinutesAcrossDates(200, ['2026-11-30', '2026-12-01']),
    note: 'ความยาวเต็ม 3 ชม. 20 นาที 16 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 64,
    title: 'การสร้างของพระเจ้าคืออะไร',
    studiedDate: '2026-11-04',
    sessions: splitMinutesAcrossDates(205, ['2026-11-01', '2026-11-04']),
    note: 'ความยาวเต็ม 3 ชม. 25 นาที 27 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 67,
    title: 'สัญญาณเล็กก่อนวันกิยามะฮ์',
    studiedDate: '2026-11-04',
    sessions: splitMinutesAcrossDates(189, ['2026-11-04']),
    note: 'ความยาวเต็ม 3 ชม. 8 นาที 30 วินาที',
  },
  {
    episodeNumber: 68,
    title: 'เมื่อหญิงทาสให้กำเนิดเจ้านายของนางออกมา',
    studiedDate: '2026-11-05',
    sessions: splitMinutesAcrossDates(240, ['2026-11-05']),
    note: 'ความยาวเต็ม 4 ชม. 0 นาที 21 วินาที',
  },
]);

export const HADITH_IMAN_SERIES_SEED: AwammEntry = {
  id: HADITH_IMAN_SERIES_ID,
  date: '2026-12-01',
  category: 'online_study',
  title: 'ซีรีส์ หะดีษนบีว่าด้วยหลักศรัทธา',
  source: 'อ.อามีน ลอนา',
  totalEpisodes: 74,
  durationMinutes: SEED_EPISODES.reduce((sum, ep) => sum + (ep.durationMinutes ?? 0), 0),
  studiedEpisodes: SEED_EPISODES,
  keyTakeaways:
    'บันทึกการศึกษาซีรีส์หะดีษญิบรีลว่าด้วยหลักศรัทธา (74 ตอน) — ตอนที่ศึกษาเกิน 1 วันเฉลี่ยนาทีลงแต่ละวันไว้เบื้องต้น สามารถกดแก้ไขปรับเวลาแต่ละวันได้ภายหลัง',
  tags: ['หลักศรัทธา', 'หะดีษญิบรีล', 'อะกีดะฮ์'],
  createdAt: SEED_TIMESTAMP,
  updatedAt: SEED_TIMESTAMP,
};

export function applyBuiltInAwammSeed(
  existingEntries: AwammEntry[],
  tombstones: Record<string, number>
): { entries: AwammEntry[]; changedEntry: AwammEntry | null } {
  const seedKey = `awamm:${HADITH_IMAN_SERIES_ID}`;
  if ((tombstones[seedKey] ?? 0) > 0) {
    return { entries: existingEntries, changedEntry: null };
  }

  if (existingEntries.some((e) => e.id === HADITH_IMAN_SERIES_ID)) {
    return { entries: existingEntries, changedEntry: null };
  }

  const matchingIdx = existingEntries.findIndex(
    (e) =>
      e.category === 'online_study' &&
      e.title.includes('หะดีษนบีว่าด้วยหลักศรัทธา')
  );

  if (matchingIdx >= 0) {
    const existing = existingEntries[matchingIdx];
    const existingEps = existing.studiedEpisodes ?? [];
    const existingNums = new Set(existingEps.map((ep) => ep.episodeNumber));
    const missingEps = SEED_EPISODES.filter((ep) => !existingNums.has(ep.episodeNumber));

    if (
      missingEps.length === 0 &&
      existing.totalEpisodes &&
      existing.source
    ) {
      return { entries: existingEntries, changedEntry: null };
    }

    const mergedEpisodes = normalizeAwammEpisodes([...existingEps, ...missingEps]);
    const epMins = mergedEpisodes.reduce((sum, ep) => sum + (ep.durationMinutes ?? 0), 0);
    let latestDate = existing.date;
    for (const ep of mergedEpisodes) {
      if (ep.studiedDate && ep.studiedDate > latestDate) {
        latestDate = ep.studiedDate;
      }
    }

    const updatedEntry: AwammEntry = {
      ...existing,
      source: existing.source || HADITH_IMAN_SERIES_SEED.source,
      totalEpisodes: existing.totalEpisodes || HADITH_IMAN_SERIES_SEED.totalEpisodes,
      studiedEpisodes: mergedEpisodes,
      durationMinutes: epMins > 0 ? epMins : existing.durationMinutes,
      date: latestDate,
      updatedAt: Date.now(),
    };

    const nextEntries = sortAwammEntries(
      existingEntries.map((e, i) => (i === matchingIdx ? updatedEntry : e))
    );
    return { entries: nextEntries, changedEntry: updatedEntry };
  }

  const nextEntries = sortAwammEntries([HADITH_IMAN_SERIES_SEED, ...existingEntries]);
  return { entries: nextEntries, changedEntry: HADITH_IMAN_SERIES_SEED };
}
