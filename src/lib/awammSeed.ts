import type { AwammEntry, AwammEpisodeItem } from '../types/models.ts';
import {
  HFC_FREEZETHETRUTH_ID,
  HFC_FREEZETHETRUTH_SEED,
  HFC_GENERAL_ID,
  HFC_GENERAL_SEED,
  HFC_ONLYONETRUTH_ID,
  HFC_ONLYONETRUTH_SEED,
  HFC_PIYASALAFI_ID,
  HFC_PIYASALAFI_SEED,
  HFC_SERIES_SEEDS,
  HFC_YASALAM_ID,
  HFC_YASALAM_SEED,
} from './awammSeedHfc.ts';
import { splitMinutesAcrossDates } from './awammStats.ts';
import { normalizeAwammEpisodes, sortAwammEntries } from './storage.ts';

export {
  HFC_FREEZETHETRUTH_ID,
  HFC_FREEZETHETRUTH_SEED,
  HFC_GENERAL_ID,
  HFC_GENERAL_SEED,
  HFC_ONLYONETRUTH_ID,
  HFC_ONLYONETRUTH_SEED,
  HFC_PIYASALAFI_ID,
  HFC_PIYASALAFI_SEED,
  HFC_SERIES_SEEDS,
  HFC_YASALAM_ID,
  HFC_YASALAM_SEED,
  splitMinutesAcrossDates,
};

export const AWAMM_SEED_VERSION = 'awamm-series-seed-v7';
export const HADITH_IMAN_SERIES_ID = 'awamm-series-hadith-iman-74';
export const KABAIR_SERIES_ID = 'awamm-series-kabair-44';

const SEED_TIMESTAMP = Date.UTC(2026, 11, 2, 0, 0, 0);
const KABAIR_SEED_TIMESTAMP = Date.UTC(2026, 11, 2, 0, 1, 0);

const SEED_EPISODES: AwammEpisodeItem[] = normalizeAwammEpisodes([
  {
    episodeNumber: 1,
    title: 'ความสำคัญของหะดีษญิบรีล',
    clipDurationHms: '02:21:48',
    clipDurationMinutes: 142,
    studiedDate: '2026-11-17',
    sessions: splitMinutesAcrossDates(142, ['2026-11-09', '2026-11-17']),
    note: 'ความยาวเต็ม 2 ชม. 21 นาที 48 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 2,
    title: 'ความประเสริฐของท่านอุมัร',
    clipDurationHms: '02:22:26',
    clipDurationMinutes: 142,
    studiedDate: '2026-11-23',
    sessions: splitMinutesAcrossDates(142, ['2026-11-19', '2026-11-23']),
    note: 'ความยาวเต็ม 2 ชม. 22 นาที 26 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 3,
    title: 'อิสลามและอีมาน',
    clipDurationHms: '01:29:11',
    clipDurationMinutes: 89,
    studiedDate: '2026-11-24',
    sessions: splitMinutesAcrossDates(89, ['2026-11-23', '2026-11-24']),
    note: 'ความยาวเต็ม 1 ชม. 29 นาที 11 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 4,
    title: 'ความสัมพันธ์ระหว่างศาสนาอิสลามกับดินแดนอาหรับ',
    clipDurationHms: '02:41:41',
    clipDurationMinutes: 162,
    studiedDate: '2026-11-27',
    sessions: splitMinutesAcrossDates(162, ['2026-11-26', '2026-11-27']),
    note: 'ความยาวเต็ม 2 ชม. 41 นาที 41 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 5,
    title: 'มารยาทของท่านญิบรีล',
    clipDurationHms: '03:20:16',
    clipDurationMinutes: 200,
    studiedDate: '2026-12-01',
    sessions: splitMinutesAcrossDates(200, ['2026-11-30', '2026-12-01']),
    note: 'ความยาวเต็ม 3 ชม. 20 นาที 16 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 64,
    title: 'การสร้างของพระเจ้าคืออะไร',
    clipDurationHms: '03:25:27',
    clipDurationMinutes: 205,
    studiedDate: '2026-11-04',
    sessions: splitMinutesAcrossDates(205, ['2026-11-01', '2026-11-04']),
    note: 'ความยาวเต็ม 3 ชม. 25 นาที 27 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 67,
    title: 'สัญญาณเล็กก่อนวันกิยามะฮ์',
    clipDurationHms: '03:08:30',
    clipDurationMinutes: 189,
    studiedDate: '2026-11-04',
    sessions: splitMinutesAcrossDates(189, ['2026-11-04']),
    note: 'ความยาวเต็ม 3 ชม. 8 นาที 30 วินาที',
  },
  {
    episodeNumber: 68,
    title: 'เมื่อหญิงทาสให้กำเนิดเจ้านายของนางออกมา',
    clipDurationHms: '04:00:21',
    clipDurationMinutes: 240,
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

const KABAIR_SEED_EPISODES: AwammEpisodeItem[] = normalizeAwammEpisodes([
  {
    episodeNumber: 1,
    title: 'ปกป้องตนเองและครอบครัวให้พ้นจากไฟนรกอย่างเป็นรูปธรรม ทำอย่างไร?',
    clipDurationHms: '03:17:45',
    clipDurationMinutes: 198,
    studiedDate: '2026-11-13',
    sessions: splitMinutesAcrossDates(198, ['2026-11-13']),
    note: 'ความยาวเต็ม 3 ชม. 17 นาที 45 วินาที',
  },
  {
    episodeNumber: 6,
    title: 'อย่าหลงดีใจกับความสุขในดุนยา',
    clipDurationHms: '03:07:05',
    clipDurationMinutes: 187,
    studiedDate: '2026-06-29',
    sessions: splitMinutesAcrossDates(187, ['2026-06-29']),
    note: 'ความยาวเต็ม 3 ชม. 7 นาที 5 วินาที',
  },
  {
    episodeNumber: 7,
    title: 'อย่าสิ้นหวังในความเมตตาและอย่าตายใจกับขั้นตอนการลงโทษ',
    clipDurationHms: '03:11:25',
    clipDurationMinutes: 191,
    studiedDate: '2026-11-15',
    sessions: splitMinutesAcrossDates(191, ['2026-06-02', '2026-11-15']),
    note: 'ความยาวเต็ม 3 ชม. 11 นาที 25 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 8,
    title: 'อันตรายของการคิดแง่ร้ายกับพระองค์อัลลอฮ์',
    clipDurationHms: '03:02:57',
    clipDurationMinutes: 183,
    studiedDate: '2026-05-21',
    sessions: splitMinutesAcrossDates(183, ['2026-05-21']),
    note: 'ความยาวเต็ม 3 ชม. 2 นาที 57 วินาที',
  },
  {
    episodeNumber: 9,
    title: 'อย่าหลงระเริงกับความเป็นใหญ่ในดุนยาจนสร้างความเสียหายบนหน้าแผ่นดิน',
    clipDurationHms: '03:12:48',
    clipDurationMinutes: 193,
    studiedDate: '2026-05-23',
    sessions: splitMinutesAcrossDates(193, ['2026-05-23']),
    note: 'ความยาวเต็ม 3 ชม. 12 นาที 48 วินาที',
  },
  {
    episodeNumber: 15,
    title: 'ลิ้นของผู้ศรัทธา',
    clipDurationHms: '02:38:16',
    clipDurationMinutes: 158,
    studiedDate: '2026-05-19',
    sessions: splitMinutesAcrossDates(158, ['2026-05-19']),
    note: 'ความยาวเต็ม 2 ชม. 38 นาที 16 วินาที',
  },
  {
    episodeNumber: 16,
    title: 'ผู้ศรัทธากับคำพูดในหนทางของศาสนา',
    clipDurationHms: '03:16:14',
    clipDurationMinutes: 196,
    studiedDate: '2026-05-20',
    sessions: splitMinutesAcrossDates(196, ['2026-05-20']),
    note: 'ความยาวเต็ม 3 ชม. 16 นาที 14 วินาที',
  },
  {
    episodeNumber: 29,
    title: 'หัวใจมีโรคและตายด้าน บาปใหญ่ที่ต้องตระหนัก',
    clipDurationHms: '05:07:04',
    clipDurationMinutes: 307,
    studiedDate: '2026-07-01',
    sessions: splitMinutesAcrossDates(307, ['2026-07-01']),
    note: 'ความยาวเต็ม 5 ชม. 7 นาที 4 วินาที',
  },
  {
    episodeNumber: 37,
    title: 'อันตรายของภาวะหัวร้อน, ขี้ขลาดและตระหนี่',
    clipDurationHms: '04:30:05',
    clipDurationMinutes: 270,
    studiedDate: '2026-04-05',
    sessions: splitMinutesAcrossDates(270, ['2026-04-01', '2026-04-05']),
    note: 'ความยาวเต็ม 4 ชม. 30 นาที 5 วินาที (เฉลี่ย 2 วันเบื้องต้น)',
  },
  {
    episodeNumber: 38,
    title: 'การงกเงินและบทลงโทษตามหลักการศาสนา',
    clipDurationHms: '04:38:09',
    clipDurationMinutes: 278,
    studiedDate: '2026-09-13',
    sessions: splitMinutesAcrossDates(278, ['2026-05-04', '2026-05-25', '2026-09-13']),
    note: 'ความยาวเต็ม 4 ชม. 38 นาที 9 วินาที (เฉลี่ย 3 วันเบื้องต้น)',
  },
  {
    episodeNumber: 41,
    title: 'ภัยร้ายของการโกหกใส่อัลลอฮ์และเราะซูล',
    clipDurationHms: '04:36:20',
    clipDurationMinutes: 276,
    studiedDate: '2026-07-23',
    sessions: splitMinutesAcrossDates(276, ['2026-07-23']),
    note: 'ความยาวเต็ม 4 ชม. 36 นาที 20 วินาที',
  },
]);

export const KABAIR_SERIES_SEED: AwammEntry = {
  id: KABAIR_SERIES_ID,
  date: '2026-11-15',
  category: 'online_study',
  title: 'บาปใหญ่: อัลกะบาอิร',
  totalEpisodes: 44,
  durationMinutes: KABAIR_SEED_EPISODES.reduce((sum, ep) => sum + (ep.durationMinutes ?? 0), 0),
  studiedEpisodes: KABAIR_SEED_EPISODES,
  keyTakeaways:
    'บันทึกการศึกษาซีรีส์ บาปใหญ่: อัลกะบาอิร (44 ตอน) — ตอนที่ศึกษาเกิน 1 วันเฉลี่ยนาทีลงแต่ละวันไว้เบื้องต้น สามารถกดแก้ไขปรับเวลาแต่ละวันได้ภายหลัง',
  tags: ['บาปใหญ่', 'อัลกะบาอิร', 'ตัซกียะฮ์'],
  createdAt: KABAIR_SEED_TIMESTAMP,
  updatedAt: KABAIR_SEED_TIMESTAMP,
};

const BUILTIN_SERIES_SEEDS: Array<{ seed: AwammEntry; matchTitleKeyword: string }> = [
  { seed: HADITH_IMAN_SERIES_SEED, matchTitleKeyword: 'หะดีษนบีว่าด้วยหลักศรัทธา' },
  { seed: KABAIR_SERIES_SEED, matchTitleKeyword: 'อัลกะบาอิร' },
  { seed: HFC_ONLYONETRUTH_SEED, matchTitleKeyword: 'OnlyOneTruth' },
  { seed: HFC_YASALAM_SEED, matchTitleKeyword: 'Ya Salam' },
  { seed: HFC_FREEZETHETRUTH_SEED, matchTitleKeyword: 'FreezeTheTruth' },
  { seed: HFC_PIYASALAFI_SEED, matchTitleKeyword: 'Piya Salafi' },
  { seed: HFC_GENERAL_SEED, matchTitleKeyword: 'Halal Fried Chicken' },
];

export interface ApplyBuiltInAwammSeedOptions {
  restoreIds?: string[];
}

export function applyBuiltInAwammSeed(
  existingEntries: AwammEntry[],
  tombstones: Record<string, number>,
  options?: ApplyBuiltInAwammSeedOptions
): {
  entries: AwammEntry[];
  changedEntries: AwammEntry[];
  changedEntry: AwammEntry | null;
  clearedTombstoneKeys: string[];
} {
  const now = Date.now();
  let nextEntries = [...existingEntries];
  const changedEntries: AwammEntry[] = [];
  const clearedTombstoneKeys: string[] = [];

  for (const { seed, matchTitleKeyword } of BUILTIN_SERIES_SEEDS) {
    const seedKey = `awamm:${seed.id}`;
    const tombstoneTs = tombstones[seedKey] ?? 0;
    const forceRestore = Boolean(options?.restoreIds?.includes(seed.id));
    if (tombstoneTs > 0 && !forceRestore) {
      continue;
    }

    const matchingIdx = nextEntries.findIndex(
      (e) =>
        e.id === seed.id ||
        (e.category === 'online_study' && e.title.includes(matchTitleKeyword))
    );

    if (matchingIdx >= 0) {
      const existing = nextEntries[matchingIdx];
      const existingEps = existing.studiedEpisodes ?? [];
      const existingNums = new Set(existingEps.map((ep) => ep.episodeNumber));
      const seedEps = seed.studiedEpisodes ?? [];
      const seedClipByEp = new Map<
        number,
        { clipDurationMinutes?: number; clipDurationHms?: string }
      >();
      for (const sEp of seedEps) {
        if (
          (typeof sEp.clipDurationMinutes === 'number' && sEp.clipDurationMinutes > 0) ||
          sEp.clipDurationHms
        ) {
          seedClipByEp.set(sEp.episodeNumber, {
            clipDurationMinutes: sEp.clipDurationMinutes,
            clipDurationHms: sEp.clipDurationHms,
          });
        }
      }

      let backfilledClipCount = 0;
      const existingWithClipBackfill = existingEps.map((ep) => {
        const seedClip = seedClipByEp.get(ep.episodeNumber);
        if (!seedClip) return ep;
        const nextEp = { ...ep };
        let changed = false;
        if (ep.clipDurationMinutes === undefined && seedClip.clipDurationMinutes) {
          nextEp.clipDurationMinutes = seedClip.clipDurationMinutes;
          changed = true;
        }
        if (ep.clipDurationHms === undefined && seedClip.clipDurationHms) {
          nextEp.clipDurationHms = seedClip.clipDurationHms;
          changed = true;
        }
        if (changed) {
          backfilledClipCount++;
          return nextEp;
        }
        return ep;
      });

      const isExactSeedId = existing.id === seed.id;
      const missingEps =
        isExactSeedId && existingEps.length > 0
          ? []
          : seedEps.filter((ep) => !existingNums.has(ep.episodeNumber));
      const needsTotalEpisodes = Boolean(seed.totalEpisodes && !existing.totalEpisodes);
      const needsSource = Boolean(seed.source && !existing.source);

      if (
        missingEps.length === 0 &&
        backfilledClipCount === 0 &&
        !needsTotalEpisodes &&
        !needsSource
      ) {
        if (tombstoneTs > 0 && forceRestore) {
          clearedTombstoneKeys.push(seedKey);
        }
        continue;
      }

      const mergedEpisodes = normalizeAwammEpisodes([...existingWithClipBackfill, ...missingEps]);
      const epMins = mergedEpisodes.reduce((sum, ep) => sum + (ep.durationMinutes ?? 0), 0);
      let latestDate = existing.date;
      for (const ep of mergedEpisodes) {
        if (ep.studiedDate && ep.studiedDate > latestDate) {
          latestDate = ep.studiedDate;
        }
      }

      const updatedEntry: AwammEntry = {
        ...existing,
        source: existing.source || seed.source,
        totalEpisodes: existing.totalEpisodes || seed.totalEpisodes,
        studiedEpisodes: mergedEpisodes,
        durationMinutes: epMins > 0 ? epMins : existing.durationMinutes,
        date: latestDate,
        updatedAt: Math.max(now, (existing.updatedAt ?? 0) + 1, tombstoneTs + 1),
      };

      nextEntries = nextEntries.map((e, i) => (i === matchingIdx ? updatedEntry : e));
      changedEntries.push(updatedEntry);
      if (tombstoneTs > 0) {
        clearedTombstoneKeys.push(seedKey);
      }
    } else {
      const freshSeed: AwammEntry = {
        ...seed,
        updatedAt: Math.max(seed.updatedAt, now, tombstoneTs + 1),
      };
      nextEntries = [freshSeed, ...nextEntries];
      changedEntries.push(freshSeed);
      if (tombstoneTs > 0) {
        clearedTombstoneKeys.push(seedKey);
      }
    }
  }

  const sorted = changedEntries.length > 0 ? sortAwammEntries(nextEntries) : existingEntries;
  return {
    entries: sorted,
    changedEntries,
    changedEntry: changedEntries[0] ?? null,
    clearedTombstoneKeys,
  };
}
