import type {
  AthkarMemoryStatus,
  AthkarStatsState,
  AwammEntry,
  BookmarkItem,
  DonationEntry,
  HifzProgressEntry,
  KhatmHistory,
  LastReadState,
  MushafPageState,
  QuranNote,
  RamadanKhatmState,
  ReadingLog,
  SavingsGoal,
  SyncConfig,
  SyncRecord,
  YouTubeRecitationClip,
} from '../types/models.ts';
import { ensureDefaultSavingsGoals } from './donationStats.ts';
import { normalizeRamadanKhatmState } from './ramadanKhatm.ts';
import { normalizeQuranNotes, sortQuranNotes } from './quranNotes.ts';
import { normalizeYouTubeClip, sortCustomYouTubeClips } from './ytRecitations.ts';
import {
  createEmptyAthkarStats,
  loadSyncOutbox,
  loadSyncTombstones,
  normalizeAwammEntries,
  normalizeDonationEntries,
  normalizeSavingsGoals,
  saveSyncOutbox,
  saveSyncTombstones,
  sortAwammEntries,
  sortDonationEntries,
} from './storage.ts';

export interface LocalSyncState {
  hifzProgress: Record<string, HifzProgressEntry>;
  bookmarks: BookmarkItem[];
  quranNotes?: QuranNote[];
  customYtClips?: YouTubeRecitationClip[];
  readingLog: ReadingLog;
  athkarStats?: AthkarStatsState;
  awammEntries?: AwammEntry[];
  donationEntries?: DonationEntry[];
  savingsGoals?: SavingsGoal[];
  lastRead: LastReadState;
  mushafPage: MushafPageState;
  ramadanKhatm?: RamadanKhatmState;
  tombstones: Record<string, number>;
}

export interface SyncRunResult {
  ok: boolean;
  offline?: boolean;
  error?: string;
  serverTime?: number;
  pushedCount: number;
  pulledCount: number;
  pulledRecords?: SyncRecord[];
  mergedState: LocalSyncState;
  stateChanged: boolean;
  nextLastPulledAt: number;
  pendingCount: number;
}

export interface SyncNowOptions {
  full?: boolean;
}

const BATCH_SIZE = 400;

export function makeHifzRecord(
  hifzKey: string,
  entry: HifzProgressEntry | null,
  deviceId: string,
  now = Date.now()
): SyncRecord {
  const updatedAt = entry ? entry.updatedAt ?? entry.lastReviewedAt ?? now : now;
  const deleted = !entry || entry.deleted || entry.status === 'none';
  return {
    key: `hifz:${hifzKey}`,
    type: 'hifz',
    value: deleted ? null : { ...entry, updatedAt },
    updatedAt,
    deviceId,
    deleted: Boolean(deleted),
  };
}

export function makeBookmarkRecord(
  bookmarkId: string,
  bookmark: BookmarkItem | null,
  deviceId: string,
  now = Date.now()
): SyncRecord {
  const updatedAt = bookmark ? bookmark.updatedAt ?? bookmark.createdAt ?? now : now;
  return {
    key: `bookmark:${bookmarkId}`,
    type: 'bookmark',
    value: bookmark ? { ...bookmark, updatedAt } : null,
    updatedAt,
    deviceId,
    deleted: !bookmark,
  };
}

export function makeReadAyahRecord(
  ayahKey: string,
  readAt: number,
  deviceId: string
): SyncRecord {
  return {
    key: `read:${ayahKey}`,
    type: 'read',
    value: { readAt },
    updatedAt: readAt,
    deviceId,
    deleted: false,
  };
}

export function makeReadHadithRecord(
  hadithKey: string,
  readAt: number,
  deviceId: string
): SyncRecord {
  return {
    key: `readHadith:${hadithKey}`,
    type: 'readHadith',
    value: { readAt },
    updatedAt: readAt,
    deviceId,
    deleted: false,
  };
}

export function makeDailyRecord(
  dateKey: string,
  deviceId: string,
  count: number,
  now = Date.now()
): SyncRecord {
  return {
    key: `daily:${dateKey}:${deviceId}`,
    type: 'daily',
    value: { count },
    updatedAt: now,
    deviceId,
    deleted: false,
  };
}

export function makeAthkarDailyRecord(
  dateKey: string,
  deviceId: string,
  log: {
    tapCount: number;
    sabah_completed?: boolean;
    masaa_completed?: boolean;
    completedCategories?: string[];
  },
  now = Date.now()
): SyncRecord {
  const completedCategories = Array.isArray(log.completedCategories)
    ? Array.from(new Set(log.completedCategories.filter((c) => typeof c === 'string' && c.length > 0)))
    : [];
  return {
    key: `athkarDaily:${dateKey}:${deviceId}`,
    type: 'athkarDaily',
    value: {
      tapCount: Math.max(0, Math.floor(log.tapCount || 0)),
      ...(log.sabah_completed ? { sabah_completed: true } : {}),
      ...(log.masaa_completed ? { masaa_completed: true } : {}),
      ...(completedCategories.length > 0 ? { completedCategories } : {}),
    },
    updatedAt: now,
    deviceId,
    deleted: false,
  };
}

export function makeAthkarReadRecord(
  itemKey: string,
  deviceId: string,
  count: number,
  now = Date.now()
): SyncRecord {
  return {
    key: `athkarRead:${itemKey}:${deviceId}`,
    type: 'athkarRead',
    value: { count: Math.max(0, Math.floor(count || 0)) },
    updatedAt: now,
    deviceId,
    deleted: false,
  };
}

export function makeAthkarMemoryRecord(
  itemKey: string,
  status: AthkarMemoryStatus,
  deviceId: string,
  updatedAt = Date.now()
): SyncRecord {
  return {
    key: `athkarMemory:${itemKey}`,
    type: 'athkarMemory',
    value: { status },
    updatedAt,
    deviceId,
    deleted: false,
  };
}

export function makeLastReadRecord(state: LastReadState, deviceId: string): SyncRecord {
  return {
    key: 'singleton:lastRead',
    type: 'singleton',
    value: state,
    updatedAt: state.timestamp,
    deviceId,
    deleted: false,
  };
}

export function makeMushafPageRecord(state: MushafPageState, deviceId: string): SyncRecord {
  return {
    key: 'singleton:mushafPage',
    type: 'singleton',
    value: state,
    updatedAt: state.updatedAt,
    deviceId,
    deleted: false,
  };
}

export function makeKhatmRecord(khatm: KhatmHistory, deviceId: string): SyncRecord {
  return {
    key: 'singleton:khatm',
    type: 'singleton',
    value: khatm,
    updatedAt: khatm.updatedAt,
    deviceId,
    deleted: false,
  };
}

export function makeRamadanKhatmRecord(
  ramadanKhatm: RamadanKhatmState,
  deviceId: string
): SyncRecord {
  return {
    key: 'singleton:ramadanKhatm:1448',
    type: 'singleton',
    value: ramadanKhatm,
    updatedAt: ramadanKhatm.updatedAt,
    deviceId,
    deleted: false,
  };
}

export function makeAwammRecord(
  entryId: string,
  entry: AwammEntry | null,
  deviceId: string,
  now = Date.now()
): SyncRecord {
  const updatedAt = entry ? entry.updatedAt ?? entry.createdAt ?? now : now;
  return {
    key: `awamm:${entryId}`,
    type: 'awamm',
    value: entry ? { ...entry, updatedAt } : null,
    updatedAt,
    deviceId,
    deleted: !entry,
  };
}

export function makeDonationRecord(
  entryId: string,
  entry: DonationEntry | null,
  deviceId: string,
  now = Date.now()
): SyncRecord {
  const updatedAt = entry ? entry.updatedAt ?? entry.createdAt ?? now : now;
  return {
    key: `donation:${entryId}`,
    type: 'donation',
    value: entry ? { ...entry, updatedAt } : null,
    updatedAt,
    deviceId,
    deleted: !entry,
  };
}

export function makeSavingsGoalRecord(
  goalId: string,
  goal: SavingsGoal | null,
  deviceId: string,
  now = Date.now()
): SyncRecord {
  const updatedAt = goal ? goal.updatedAt ?? goal.createdAt ?? now : now;
  return {
    key: `savingsGoal:${goalId}`,
    type: 'savingsGoal',
    value: goal ? { ...goal, updatedAt } : null,
    updatedAt,
    deviceId,
    deleted: !goal,
  };
}

export function makeQuranNoteRecord(
  noteId: string,
  note: QuranNote | null,
  deviceId: string,
  now = Date.now()
): SyncRecord {
  const updatedAt = note ? note.updatedAt ?? note.createdAt ?? now : now;
  return {
    key: `quranNote:${noteId}`,
    type: 'quranNote',
    value: note ? { ...note, updatedAt } : null,
    updatedAt,
    deviceId,
    deleted: !note,
  };
}

export function makeYouTubeClipRecord(
  clipId: string,
  clip: YouTubeRecitationClip | null,
  deviceId: string,
  now = Date.now()
): SyncRecord {
  const updatedAt = clip ? clip.updatedAt ?? clip.createdAt ?? 1 : now;
  return {
    key: `ytClip:${clipId}`,
    type: 'ytClip',
    value: clip ? { ...clip, updatedAt } : null,
    updatedAt,
    deviceId,
    deleted: !clip,
  };
}

export function enqueueSyncRecords(records: SyncRecord[]): number {
  if (records.length === 0) return Object.keys(loadSyncOutbox()).length;
  const outbox = loadSyncOutbox();
  const tombstones = loadSyncTombstones();
  let tombstonesDirty = false;

  for (const rec of records) {
    const existing = outbox[rec.key];
    if (!existing || rec.updatedAt >= existing.updatedAt) {
      outbox[rec.key] = rec;
    }
    if (rec.deleted) {
      if ((tombstones[rec.key] ?? 0) < rec.updatedAt) {
        tombstones[rec.key] = rec.updatedAt;
        tombstonesDirty = true;
      }
    } else if (tombstones[rec.key] && rec.updatedAt > tombstones[rec.key]) {
      delete tombstones[rec.key];
      tombstonesDirty = true;
    }
  }

  saveSyncOutbox(outbox);
  if (tombstonesDirty) {
    saveSyncTombstones(tombstones);
  }
  return Object.keys(outbox).length;
}

export function buildInitialOutboxFromLocalState(
  local: LocalSyncState,
  deviceId: string
): SyncRecord[] {
  const records: SyncRecord[] = [];
  const resetAt = local.readingLog.khatm?.resetAt || 0;

  for (const [k, entry] of Object.entries(local.hifzProgress)) {
    if (!entry || entry.deleted || entry.status === 'none') continue;
    records.push(makeHifzRecord(k, entry, deviceId));
  }

  for (const bm of local.bookmarks) {
    records.push(makeBookmarkRecord(bm.id, bm, deviceId));
  }

  for (const [ayahKey, readAt] of Object.entries(local.readingLog.readAyahs)) {
    if (readAt > resetAt) {
      records.push(makeReadAyahRecord(ayahKey, readAt, deviceId));
    }
  }

  for (const [hadithKey, readAt] of Object.entries(local.readingLog.readHadith)) {
    if (readAt > 0) {
      records.push(makeReadHadithRecord(hadithKey, readAt, deviceId));
    }
  }

  for (const [dateKey, devMap] of Object.entries(local.readingLog.dailyByDevice)) {
    for (const [devId, count] of Object.entries(devMap)) {
      if (count > 0) {
        records.push({
          key: `daily:${dateKey}:${devId}`,
          type: 'daily',
          value: { count },
          updatedAt: Date.now(),
          deviceId: devId,
          deleted: false,
        });
      }
    }
  }

  if (local.lastRead.timestamp > 0) {
    records.push(makeLastReadRecord(local.lastRead, deviceId));
  }
  if (local.mushafPage.updatedAt > 0) {
    records.push(makeMushafPageRecord(local.mushafPage, deviceId));
  }
  if (
    local.readingLog.khatm.updatedAt > 0 ||
    local.readingLog.khatm.count > 0 ||
    local.readingLog.khatm.resetAt > 0
  ) {
    records.push(makeKhatmRecord(local.readingLog.khatm, deviceId));
  }
  if (local.ramadanKhatm && local.ramadanKhatm.updatedAt > 0) {
    records.push(makeRamadanKhatmRecord(local.ramadanKhatm, deviceId));
  }

  for (const entry of local.awammEntries ?? []) {
    records.push(makeAwammRecord(entry.id, entry, deviceId));
  }

  for (const entry of local.donationEntries ?? []) {
    records.push(makeDonationRecord(entry.id, entry, deviceId));
  }

  for (const goal of local.savingsGoals ?? []) {
    records.push(makeSavingsGoalRecord(goal.id, goal, deviceId));
  }

  for (const note of local.quranNotes ?? []) {
    records.push(makeQuranNoteRecord(note.id, note, deviceId));
  }

  for (const clip of local.customYtClips ?? []) {
    records.push(makeYouTubeClipRecord(clip.id, clip, deviceId));
  }

  if (local.athkarStats) {
    for (const [dateKey, day] of Object.entries(local.athkarStats.daily ?? {})) {
      if (!day) continue;
      const byDev = day.tapCountByDevice;
      if (byDev && Object.keys(byDev).length > 0) {
        let emittedForDay = false;
        for (const [devId, count] of Object.entries(byDev)) {
          if (count > 0) {
            records.push(
              makeAthkarDailyRecord(dateKey, devId, {
                tapCount: count,
                sabah_completed: day.sabah_completed,
                masaa_completed: day.masaa_completed,
                completedCategories: day.completedCategories,
              })
            );
            emittedForDay = true;
          }
        }
        if (
          !emittedForDay &&
          (day.sabah_completed || day.masaa_completed || (day.completedCategories?.length ?? 0) > 0)
        ) {
          records.push(
            makeAthkarDailyRecord(dateKey, deviceId, {
              tapCount: 0,
              sabah_completed: day.sabah_completed,
              masaa_completed: day.masaa_completed,
              completedCategories: day.completedCategories,
            })
          );
        }
      } else if (
        (day.tapCount || 0) > 0 ||
        day.sabah_completed ||
        day.masaa_completed ||
        (day.completedCategories?.length ?? 0) > 0
      ) {
        records.push(makeAthkarDailyRecord(dateKey, deviceId, day));
      }
    }

    for (const [itemKey, count] of Object.entries(local.athkarStats.readCounts ?? {})) {
      const byDev = local.athkarStats.readCountsByDevice?.[itemKey];
      if (byDev && Object.keys(byDev).length > 0) {
        for (const [devId, devCount] of Object.entries(byDev)) {
          if (devCount > 0) {
            records.push(makeAthkarReadRecord(itemKey, devId, devCount));
          }
        }
      } else if (count > 0) {
        records.push(makeAthkarReadRecord(itemKey, deviceId, count));
      }
    }

    for (const [itemKey, status] of Object.entries(local.athkarStats.memoryStatus ?? {})) {
      const updatedAt = local.athkarStats.memoryUpdatedAt?.[itemKey] ?? 1;
      records.push(makeAthkarMemoryRecord(itemKey, status, deviceId, updatedAt));
    }
  }

  return records;
}

function makeTombstoneRecord(
  key: string,
  ts: number,
  deviceId: string
): SyncRecord | null {
  if (key.startsWith('hifz:')) {
    return makeHifzRecord(key.slice('hifz:'.length), null, deviceId, ts);
  }
  if (key.startsWith('bookmark:')) {
    return makeBookmarkRecord(key.slice('bookmark:'.length), null, deviceId, ts);
  }
  if (key.startsWith('quranNote:')) {
    return makeQuranNoteRecord(key.slice('quranNote:'.length), null, deviceId, ts);
  }
  if (key.startsWith('ytClip:')) {
    return makeYouTubeClipRecord(key.slice('ytClip:'.length), null, deviceId, ts);
  }
  if (key.startsWith('awamm:')) {
    return makeAwammRecord(key.slice('awamm:'.length), null, deviceId, ts);
  }
  if (key.startsWith('donation:')) {
    return makeDonationRecord(key.slice('donation:'.length), null, deviceId, ts);
  }
  if (key.startsWith('savingsGoal:')) {
    return makeSavingsGoalRecord(key.slice('savingsGoal:'.length), null, deviceId, ts);
  }
  return null;
}

export function computeMissingOrNewerLocalRecords(
  local: LocalSyncState,
  remoteRecords: SyncRecord[],
  deviceId: string,
  alreadyPushedKeys?: Set<string>
): SyncRecord[] {
  const remoteByKey = new Map<string, SyncRecord>();
  for (const rec of remoteRecords) {
    if (!rec || typeof rec.key !== 'string') continue;
    const prev = remoteByKey.get(rec.key);
    if (!prev || (rec.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
      remoteByKey.set(rec.key, rec);
    }
  }

  const out: SyncRecord[] = [];
  const emittedKeys = new Set<string>();
  const localRecords = buildInitialOutboxFromLocalState(local, deviceId);

  for (const rec of localRecords) {
    if (alreadyPushedKeys?.has(rec.key)) continue;
    const remote = remoteByKey.get(rec.key);
    if (!remote) {
      out.push(rec);
      emittedKeys.add(rec.key);
      continue;
    }

    if (rec.type === 'daily') {
      const localCount =
        typeof (rec.value as { count?: number } | null)?.count === 'number'
          ? (rec.value as { count: number }).count
          : 0;
      const remoteCount =
        !remote.deleted && typeof (remote.value as { count?: number } | null)?.count === 'number'
          ? (remote.value as { count: number }).count
          : 0;
      if (localCount > remoteCount) {
        out.push(rec);
        emittedKeys.add(rec.key);
      }
      continue;
    }

    if (rec.type === 'athkarDaily') {
      const localVal = (rec.value ?? {}) as {
        tapCount?: number;
        sabah_completed?: boolean;
        masaa_completed?: boolean;
        completedCategories?: string[];
      };
      const remoteVal = (!remote.deleted && remote.value ? remote.value : {}) as {
        tapCount?: number;
        sabah_completed?: boolean;
        masaa_completed?: boolean;
        completedCategories?: string[];
      };
      const localTap = typeof localVal.tapCount === 'number' ? localVal.tapCount : 0;
      const remoteTap = typeof remoteVal.tapCount === 'number' ? remoteVal.tapCount : 0;
      const remoteCats = new Set(
        Array.isArray(remoteVal.completedCategories) ? remoteVal.completedCategories : []
      );
      const hasNewCat =
        Array.isArray(localVal.completedCategories) &&
        localVal.completedCategories.some((c) => !remoteCats.has(c));
      if (
        localTap > remoteTap ||
        (localVal.sabah_completed && !remoteVal.sabah_completed) ||
        (localVal.masaa_completed && !remoteVal.masaa_completed) ||
        hasNewCat
      ) {
        out.push(rec);
        emittedKeys.add(rec.key);
      }
      continue;
    }

    if (rec.type === 'athkarRead') {
      const localCount =
        typeof (rec.value as { count?: number } | null)?.count === 'number'
          ? (rec.value as { count: number }).count
          : 0;
      const remoteCount =
        !remote.deleted && typeof (remote.value as { count?: number } | null)?.count === 'number'
          ? (remote.value as { count: number }).count
          : 0;
      if (localCount > remoteCount) {
        out.push(rec);
        emittedKeys.add(rec.key);
      }
      continue;
    }

    if (rec.updatedAt > (remote.updatedAt ?? 0)) {
      out.push(rec);
      emittedKeys.add(rec.key);
    }
  }

  for (const [key, tombstoneTs] of Object.entries(local.tombstones ?? {})) {
    if (alreadyPushedKeys?.has(key) || emittedKeys.has(key)) continue;
    const remote = remoteByKey.get(key);
    if (!remote || remote.deleted) continue;
    if (tombstoneTs > (remote.updatedAt ?? 0)) {
      const delRec = makeTombstoneRecord(key, tombstoneTs, deviceId);
      if (delRec) {
        out.push(delRec);
        emittedKeys.add(key);
      }
    }
  }

  return out;
}

function unwrapRecordValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    return value;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

export function mergeRemoteRecords(
  local: LocalSyncState,
  remoteRecords: SyncRecord[],
  localDeviceId?: string
): { next: LocalSyncState; changed: boolean } {
  const nextHifz: Record<string, HifzProgressEntry> = { ...local.hifzProgress };
  const bookmarkMap = new Map<string, BookmarkItem>();
  for (const b of local.bookmarks) {
    bookmarkMap.set(b.id, b);
  }
  const nextReading: ReadingLog = {
    readAyahs: { ...local.readingLog.readAyahs },
    readHadith: { ...local.readingLog.readHadith },
    dailyByDevice: Object.fromEntries(
      Object.entries(local.readingLog.dailyByDevice).map(([d, m]) => [d, { ...m }])
    ),
    khatm: {
      count: local.readingLog.khatm.count,
      completedAt: [...local.readingLog.khatm.completedAt],
      resetAt: local.readingLog.khatm.resetAt,
      updatedAt: local.readingLog.khatm.updatedAt,
    },
  };
  const baseAthkar = local.athkarStats ?? createEmptyAthkarStats();
  const nextAthkar: AthkarStatsState = {
    readCounts: { ...baseAthkar.readCounts },
    ...(baseAthkar.readCountsByDevice
      ? {
          readCountsByDevice: Object.fromEntries(
            Object.entries(baseAthkar.readCountsByDevice).map(([k, m]) => [k, { ...m }])
          ),
        }
      : {}),
    memoryStatus: { ...baseAthkar.memoryStatus },
    ...(baseAthkar.memoryUpdatedAt ? { memoryUpdatedAt: { ...baseAthkar.memoryUpdatedAt } } : {}),
    daily: Object.fromEntries(
      Object.entries(baseAthkar.daily).map(([d, log]) => [
        d,
        {
          ...log,
          ...(log.tapCountByDevice ? { tapCountByDevice: { ...log.tapCountByDevice } } : {}),
          ...(log.completedCategories ? { completedCategories: [...log.completedCategories] } : {}),
        },
      ])
    ),
  };
  let touchedAthkar = Boolean(local.athkarStats);
  let nextLastRead: LastReadState = { ...local.lastRead };
  let nextMushafPage: MushafPageState = { ...local.mushafPage };
  let nextRamadanKhatm: RamadanKhatmState | undefined = local.ramadanKhatm;
  const awammMap = new Map<string, AwammEntry>();
  for (const entry of local.awammEntries ?? []) {
    awammMap.set(entry.id, entry);
  }
  const donationMap = new Map<string, DonationEntry>();
  for (const entry of local.donationEntries ?? []) {
    donationMap.set(entry.id, entry);
  }
  const goalMap = new Map<string, SavingsGoal>();
  for (const goal of local.savingsGoals ?? []) {
    goalMap.set(goal.id, goal);
  }
  const quranNoteMap = new Map<string, QuranNote>();
  for (const note of local.quranNotes ?? []) {
    quranNoteMap.set(note.id, note);
  }
  const ytClipMap = new Map<string, YouTubeRecitationClip>();
  for (const clip of local.customYtClips ?? []) {
    ytClipMap.set(clip.id, clip);
  }
  const nextTombstones: Record<string, number> = { ...local.tombstones };

  let changed = false;

  for (const rec of remoteRecords) {
    if (!rec || typeof rec.key !== 'string') continue;
    const rawVal = unwrapRecordValue(rec.value);

    if (rec.key.startsWith('hifz:')) {
      const hifzKey = rec.key.slice('hifz:'.length);
      const existing = nextHifz[hifzKey];
      const localTs = Math.max(
        existing ? existing.updatedAt ?? existing.lastReviewedAt ?? 0 : 0,
        nextTombstones[rec.key] ?? 0
      );
      if (rec.updatedAt <= localTs) continue;

      if (rec.deleted || !rawVal) {
        if (existing) changed = true;
        delete nextHifz[hifzKey];
        nextTombstones[rec.key] = rec.updatedAt;
      } else {
        const val = rawVal as Partial<HifzProgressEntry>;
        if (
          val.status === 'learning' ||
          val.status === 'memorized' ||
          val.status === 'review'
        ) {
          delete nextTombstones[rec.key];
          nextHifz[hifzKey] = {
            status: val.status,
            reviewCount: typeof val.reviewCount === 'number' ? val.reviewCount : 1,
            lastReviewedAt:
              typeof val.lastReviewedAt === 'number' ? val.lastReviewedAt : rec.updatedAt,
            updatedAt: rec.updatedAt,
          };
          changed = true;
        }
      }
    } else if (rec.key.startsWith('bookmark:')) {
      const bmId = rec.key.slice('bookmark:'.length);
      const existing = bookmarkMap.get(bmId);
      const localTs = Math.max(
        existing ? existing.updatedAt ?? existing.createdAt ?? 0 : 0,
        nextTombstones[rec.key] ?? 0
      );
      if (rec.updatedAt <= localTs) continue;

      if (rec.deleted || !rawVal) {
        if (existing) changed = true;
        bookmarkMap.delete(bmId);
        nextTombstones[rec.key] = rec.updatedAt;
      } else {
        const val = rawVal as BookmarkItem;
        delete nextTombstones[rec.key];
        bookmarkMap.set(bmId, {
          ...val,
          id: bmId,
          updatedAt: rec.updatedAt,
        });
        changed = true;
      }
    } else if (rec.key.startsWith('read:')) {
      if (rec.deleted) continue;
      const ayahKey = rec.key.slice('read:'.length);
      const val = rawVal as { readAt?: number } | null;
      const remoteReadAt = typeof val?.readAt === 'number' ? val.readAt : rec.updatedAt;
      const localReadAt = nextReading.readAyahs[ayahKey] ?? 0;
      if (remoteReadAt > localReadAt) {
        nextReading.readAyahs[ayahKey] = remoteReadAt;
        changed = true;
      }
    } else if (rec.key.startsWith('readHadith:')) {
      if (rec.deleted) continue;
      const hadithKey = rec.key.slice('readHadith:'.length);
      const val = rawVal as { readAt?: number } | null;
      const remoteReadAt = typeof val?.readAt === 'number' ? val.readAt : rec.updatedAt;
      const localReadAt = nextReading.readHadith[hadithKey] ?? 0;
      if (remoteReadAt > localReadAt) {
        nextReading.readHadith[hadithKey] = remoteReadAt;
        changed = true;
      }
    } else if (rec.key.startsWith('daily:')) {
      if (rec.deleted) continue;
      const rest = rec.key.slice('daily:'.length);
      const sepIdx = rest.indexOf(':');
      if (sepIdx <= 0) continue;
      const dateKey = rest.slice(0, sepIdx);
      const devId = rest.slice(sepIdx + 1);
      if (!devId) continue;
      const val = rawVal as { count?: number } | null;
      const remoteCount = typeof val?.count === 'number' ? val.count : 0;
      const prevCount = nextReading.dailyByDevice[dateKey]?.[devId] ?? 0;
      if (remoteCount > prevCount) {
        if (!nextReading.dailyByDevice[dateKey]) {
          nextReading.dailyByDevice[dateKey] = {};
        }
        nextReading.dailyByDevice[dateKey][devId] = remoteCount;
        changed = true;
      }
    } else if (rec.key.startsWith('athkarDaily:')) {
      if (rec.deleted) continue;
      const rest = rec.key.slice('athkarDaily:'.length);
      const sepIdx = rest.indexOf(':');
      if (sepIdx <= 0) continue;
      const dateKey = rest.slice(0, sepIdx);
      const devId = rest.slice(sepIdx + 1);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !devId) continue;

      const val = rawVal as {
        tapCount?: number;
        sabah_completed?: boolean;
        masaa_completed?: boolean;
        completedCategories?: unknown;
      } | null;
      const remoteTap =
        typeof val?.tapCount === 'number' && Number.isFinite(val.tapCount) && val.tapCount > 0
          ? Math.floor(val.tapCount)
          : 0;
      const remoteSabah = Boolean(val?.sabah_completed);
      const remoteMasaa = Boolean(val?.masaa_completed);
      const remoteCats = Array.isArray(val?.completedCategories)
        ? val.completedCategories.filter((c): c is string => typeof c === 'string' && c.length > 0)
        : [];

      if (remoteTap === 0 && !remoteSabah && !remoteMasaa && remoteCats.length === 0) {
        continue;
      }

      touchedAthkar = true;
      const prevDay = nextAthkar.daily[dateKey];
      const byDev: Record<string, number> = { ...(prevDay?.tapCountByDevice ?? {}) };
      if (Object.keys(byDev).length === 0 && (prevDay?.tapCount || 0) > 0) {
        byDev[localDeviceId || 'local'] = prevDay!.tapCount;
      }

      let dayChanged = !prevDay;
      if (remoteTap > (byDev[devId] ?? 0)) {
        byDev[devId] = remoteTap;
        dayChanged = true;
      }
      const nextTapCount =
        Object.keys(byDev).length > 0
          ? Object.values(byDev).reduce((sum, n) => sum + n, 0)
          : prevDay?.tapCount ?? 0;
      if (nextTapCount !== (prevDay?.tapCount ?? 0)) {
        dayChanged = true;
      }

      const nextSabah = Boolean(prevDay?.sabah_completed || remoteSabah);
      const nextMasaa = Boolean(prevDay?.masaa_completed || remoteMasaa);
      if (nextSabah !== Boolean(prevDay?.sabah_completed) || nextMasaa !== Boolean(prevDay?.masaa_completed)) {
        dayChanged = true;
      }

      const mergedCats = new Set<string>(prevDay?.completedCategories ?? []);
      for (const c of remoteCats) {
        if (!mergedCats.has(c)) {
          mergedCats.add(c);
          dayChanged = true;
        }
      }

      if (dayChanged) {
        const nextCats = Array.from(mergedCats);
        nextAthkar.daily[dateKey] = {
          tapCount: nextTapCount,
          ...(Object.keys(byDev).length > 0 ? { tapCountByDevice: byDev } : {}),
          ...(nextSabah ? { sabah_completed: true } : {}),
          ...(nextMasaa ? { masaa_completed: true } : {}),
          ...(nextCats.length > 0 ? { completedCategories: nextCats } : {}),
        };
        changed = true;
      }
    } else if (rec.key.startsWith('athkarRead:')) {
      if (rec.deleted) continue;
      const rest = rec.key.slice('athkarRead:'.length);
      const sepIdx = rest.lastIndexOf(':');
      if (sepIdx <= 0) continue;
      const itemKey = rest.slice(0, sepIdx);
      const devId = rest.slice(sepIdx + 1);
      if (!itemKey || !devId) continue;

      const val = rawVal as { count?: number } | null;
      const remoteCount =
        typeof val?.count === 'number' && Number.isFinite(val.count) && val.count > 0
          ? Math.floor(val.count)
          : 0;
      if (remoteCount <= 0) continue;

      touchedAthkar = true;
      nextAthkar.readCountsByDevice = nextAthkar.readCountsByDevice ?? {};
      const itemByDev: Record<string, number> = {
        ...(nextAthkar.readCountsByDevice[itemKey] ?? {}),
      };
      if (Object.keys(itemByDev).length === 0 && (nextAthkar.readCounts[itemKey] || 0) > 0) {
        itemByDev[localDeviceId || 'local'] = nextAthkar.readCounts[itemKey];
      }
      if (remoteCount > (itemByDev[devId] ?? 0)) {
        itemByDev[devId] = remoteCount;
        nextAthkar.readCountsByDevice[itemKey] = itemByDev;
        nextAthkar.readCounts[itemKey] = Object.values(itemByDev).reduce((sum, n) => sum + n, 0);
        changed = true;
      }
    } else if (rec.key.startsWith('athkarMemory:')) {
      if (rec.deleted || !rawVal) continue;
      const itemKey = rec.key.slice('athkarMemory:'.length);
      if (!itemKey) continue;
      const val = rawVal as { status?: string };
      if (val.status !== 'learning' && val.status !== 'review' && val.status !== 'memorized') {
        continue;
      }
      touchedAthkar = true;
      const localStatus = nextAthkar.memoryStatus[itemKey];
      const localTs = nextAthkar.memoryUpdatedAt?.[itemKey] ?? (localStatus ? 1 : 0);
      if (rec.updatedAt > localTs || (!localStatus && rec.updatedAt >= localTs)) {
        nextAthkar.memoryStatus[itemKey] = val.status;
        nextAthkar.memoryUpdatedAt = nextAthkar.memoryUpdatedAt ?? {};
        nextAthkar.memoryUpdatedAt[itemKey] = rec.updatedAt;
        changed = true;
      }
    } else if (rec.key === 'singleton:lastRead') {
      if (rec.deleted || !rawVal) continue;
      const val = rawVal as Partial<LastReadState>;
      const remoteTs = typeof val.timestamp === 'number' ? val.timestamp : rec.updatedAt;
      if (remoteTs > (nextLastRead.timestamp ?? 0) && typeof val.surah === 'number') {
        nextLastRead = {
          surah: val.surah,
          ayah: typeof val.ayah === 'number' ? val.ayah : 1,
          timestamp: remoteTs,
        };
        changed = true;
      }
    } else if (rec.key === 'singleton:mushafPage') {
      if (rec.deleted || !rawVal) continue;
      const val = rawVal as Partial<MushafPageState>;
      const remoteTs = typeof val.updatedAt === 'number' ? val.updatedAt : rec.updatedAt;
      if (remoteTs > (nextMushafPage.updatedAt ?? 0) && typeof val.page === 'number') {
        nextMushafPage = {
          page: Math.max(1, Math.min(604, Math.floor(val.page))),
          updatedAt: remoteTs,
        };
        changed = true;
      }
    } else if (rec.key === 'singleton:khatm') {
      if (rec.deleted || !rawVal) continue;
      const val = rawVal as Partial<KhatmHistory>;
      const remoteTs = typeof val.updatedAt === 'number' ? val.updatedAt : rec.updatedAt;
      if (remoteTs > (nextReading.khatm.updatedAt ?? 0)) {
        nextReading.khatm = {
          count: typeof val.count === 'number' ? val.count : nextReading.khatm.count,
          completedAt: Array.isArray(val.completedAt)
            ? val.completedAt.filter((n): n is number => typeof n === 'number')
            : nextReading.khatm.completedAt,
          resetAt: typeof val.resetAt === 'number' ? val.resetAt : nextReading.khatm.resetAt,
          updatedAt: remoteTs,
        };
        changed = true;
      }
    } else if (rec.key === 'singleton:ramadanKhatm:1448') {
      if (rec.deleted || !rawVal) continue;
      const val = rawVal as Partial<RamadanKhatmState>;
      const remoteTs = typeof val.updatedAt === 'number' ? val.updatedAt : rec.updatedAt;
      if (remoteTs > (nextRamadanKhatm?.updatedAt ?? 0)) {
        nextRamadanKhatm = normalizeRamadanKhatmState({
          ...val,
          updatedAt: remoteTs,
        });
        changed = true;
      }
    } else if (rec.key.startsWith('awamm:')) {
      const entryId = rec.key.slice('awamm:'.length);
      const existing = awammMap.get(entryId);
      const localTs = Math.max(
        existing ? existing.updatedAt ?? existing.createdAt ?? 0 : 0,
        nextTombstones[rec.key] ?? 0
      );
      if (rec.updatedAt <= localTs) continue;

      if (rec.deleted || !rawVal) {
        if (existing) changed = true;
        awammMap.delete(entryId);
        nextTombstones[rec.key] = rec.updatedAt;
      } else {
        const val = rawVal as Partial<AwammEntry>;
        const normalized = normalizeAwammEntries([
          { ...val, id: entryId, updatedAt: rec.updatedAt },
        ]);
        if (normalized[0]) {
          delete nextTombstones[rec.key];
          awammMap.set(entryId, normalized[0]);
          changed = true;
        }
      }
    } else if (rec.key.startsWith('donation:')) {
      const entryId = rec.key.slice('donation:'.length);
      const existing = donationMap.get(entryId);
      const localTs = Math.max(
        existing ? existing.updatedAt ?? existing.createdAt ?? 0 : 0,
        nextTombstones[rec.key] ?? 0
      );
      if (rec.updatedAt <= localTs) continue;

      if (rec.deleted || !rawVal) {
        if (existing) changed = true;
        donationMap.delete(entryId);
        nextTombstones[rec.key] = rec.updatedAt;
      } else {
        const val = rawVal as Partial<DonationEntry>;
        const normalized = normalizeDonationEntries([
          { ...val, id: entryId, updatedAt: rec.updatedAt },
        ]);
        if (normalized[0]) {
          delete nextTombstones[rec.key];
          donationMap.set(entryId, normalized[0]);
          changed = true;
        }
      }
    } else if (rec.key.startsWith('savingsGoal:')) {
      const goalId = rec.key.slice('savingsGoal:'.length);
      const existing = goalMap.get(goalId);
      const localTs = Math.max(
        existing ? existing.updatedAt ?? existing.createdAt ?? 0 : 0,
        nextTombstones[rec.key] ?? 0
      );
      if (rec.updatedAt <= localTs) continue;

      if (rec.deleted || !rawVal) {
        if (existing && !existing.isPreset) changed = true;
        goalMap.delete(goalId);
        nextTombstones[rec.key] = rec.updatedAt;
      } else {
        const val = rawVal as Partial<SavingsGoal>;
        const normalized = normalizeSavingsGoals([
          { ...val, id: goalId, updatedAt: rec.updatedAt },
        ]);
        const matched = normalized.find((g) => g.id === goalId);
        if (matched) {
          delete nextTombstones[rec.key];
          goalMap.set(goalId, matched);
          changed = true;
        }
      }
    } else if (rec.key.startsWith('quranNote:')) {
      const noteId = rec.key.slice('quranNote:'.length);
      const existing = quranNoteMap.get(noteId);
      const localTs = Math.max(
        existing ? existing.updatedAt ?? existing.createdAt ?? 0 : 0,
        nextTombstones[rec.key] ?? 0
      );
      if (rec.updatedAt <= localTs) continue;

      if (rec.deleted || !rawVal) {
        if (existing) changed = true;
        quranNoteMap.delete(noteId);
        nextTombstones[rec.key] = rec.updatedAt;
      } else {
        const val = rawVal as Partial<QuranNote>;
        const normalized = normalizeQuranNotes([
          { ...val, id: noteId, updatedAt: rec.updatedAt },
        ]);
        if (normalized[0]) {
          delete nextTombstones[rec.key];
          quranNoteMap.set(noteId, normalized[0]);
          changed = true;
        }
      }
    } else if (rec.key.startsWith('ytClip:')) {
      const clipId = rec.key.slice('ytClip:'.length);
      const existing = ytClipMap.get(clipId);
      const localTs = Math.max(
        existing ? existing.updatedAt ?? existing.createdAt ?? 1 : 0,
        nextTombstones[rec.key] ?? 0
      );
      if (rec.updatedAt <= localTs) continue;

      if (rec.deleted || !rawVal) {
        if (existing) changed = true;
        ytClipMap.delete(clipId);
        nextTombstones[rec.key] = rec.updatedAt;
      } else {
        const val = rawVal as Record<string, unknown>;
        const normalized = normalizeYouTubeClip({
          ...val,
          id: clipId,
          updatedAt: rec.updatedAt,
        });
        if (normalized) {
          delete nextTombstones[rec.key];
          ytClipMap.set(clipId, normalized);
          changed = true;
        }
      }
    }
  }

  const nextBookmarks = Array.from(bookmarkMap.values()).sort(
    (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)
  );
  const nextQuranNotes = sortQuranNotes(Array.from(quranNoteMap.values()));
  const nextCustomYtClips = sortCustomYouTubeClips(Array.from(ytClipMap.values()));
  const nextAwammEntries = sortAwammEntries(Array.from(awammMap.values()));
  const nextDonationEntries = sortDonationEntries(Array.from(donationMap.values()));
  const nextSavingsGoals =
    goalMap.size > 0
      ? ensureDefaultSavingsGoals(Array.from(goalMap.values()))
      : local.savingsGoals;

  return {
    next: {
      hifzProgress: nextHifz,
      bookmarks: nextBookmarks,
      quranNotes: nextQuranNotes,
      customYtClips: nextCustomYtClips,
      readingLog: nextReading,
      ...(touchedAthkar ? { athkarStats: nextAthkar } : {}),
      awammEntries: nextAwammEntries,
      donationEntries: nextDonationEntries,
      savingsGoals: nextSavingsGoals,
      lastRead: nextLastRead,
      mushafPage: nextMushafPage,
      ...(nextRamadanKhatm ? { ramadanKhatm: nextRamadanKhatm } : {}),
      tombstones: nextTombstones,
    },
    changed,
  };
}

interface AppsScriptResponse {
  ok: boolean;
  error?: string;
  serverTime?: number;
  applied?: number;
  totalRecords?: number;
  records?: SyncRecord[];
}

async function parseAppsScriptResponse(res: Response): Promise<AppsScriptResponse> {
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`เซิร์ฟเวอร์ตอบกลับสถานะ ${res.status} — กรุณาตรวจสอบสิทธิ์ Web App (Anyone)`);
  }
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('เซิร์ฟเวอร์ตอบกลับว่างเปล่า');
  }
  try {
    return JSON.parse(trimmed) as AppsScriptResponse;
  } catch {
    throw new Error(
      'Web App ไม่ได้ส่งกลับเป็น JSON (อาจติดหน้าอนุญาตสิทธิ์ Google หรือ Deploy เวอร์ชันเก่า)'
    );
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 25_000
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error('หมดเวลาเชื่อมต่อ Google Sheets — กรุณาลองซิงก์ใหม่');
    }
    throw err;
  } finally {
    clearTimeout(timerId);
  }
}

async function postAppsScript(
  url: string,
  payload: Record<string, unknown>
): Promise<AppsScriptResponse> {
  // Important: text/plain avoids CORS OPTIONS preflight which Apps Script rejects
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    redirect: 'follow',
    cache: 'no-store',
    credentials: 'omit',
    body: JSON.stringify(payload),
  });
  return parseAppsScriptResponse(res);
}

async function pullRemoteWithFallback(
  url: string,
  tok: string,
  config: SyncConfig,
  since: number
): Promise<AppsScriptResponse> {
  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetchWithTimeout(
      `${url}${sep}action=pull&since=${since}&token=${encodeURIComponent(tok)}&_t=${Date.now()}`,
      { method: 'GET', redirect: 'follow', cache: 'no-store', credentials: 'omit' }
    );
    const data = await parseAppsScriptResponse(res);
    if (!data.ok) {
      throw new Error(data.error || 'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ');
    }
    return data;
  } catch {
    const data = await postAppsScript(url, {
      token: tok,
      deviceId: config.deviceId,
      deviceName: config.deviceName,
      records: [],
      pull: true,
      since,
    });
    if (!data.ok) {
      throw new Error(data.error || 'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ');
    }
    return data;
  }
}

export async function pingSyncEndpoint(
  webAppUrl: string,
  token: string
): Promise<{ ok: boolean; error?: string; totalRecords?: number }> {
  const url = webAppUrl.trim();
  const tok = token.trim();
  if (!url || !tok) {
    return { ok: false, error: 'กรุณากรอก Web App URL และ Token ให้ครบ' };
  }
  try {
    let data: AppsScriptResponse;
    try {
      const sep = url.includes('?') ? '&' : '?';
      const res = await fetchWithTimeout(
        `${url}${sep}action=ping&token=${encodeURIComponent(tok)}&_t=${Date.now()}`,
        { method: 'GET', redirect: 'follow', cache: 'no-store', credentials: 'omit' }
      );
      data = await parseAppsScriptResponse(res);
    } catch {
      data = await postAppsScript(url, {
        token: tok,
        deviceId: 'ping',
        deviceName: 'ping',
        records: [],
        pull: false,
      });
    }
    if (!data.ok) {
      return { ok: false, error: data.error || 'การตอบกลับไม่ถูกต้อง' };
    }
    return { ok: true, totalRecords: data.totalRecords };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Web App ได้',
    };
  }
}

export async function syncNow(
  config: SyncConfig,
  currentLocal: LocalSyncState,
  options?: SyncNowOptions
): Promise<SyncRunResult> {
  const url = config.webAppUrl.trim();
  const tok = config.token.trim();
  const pendingOutbox = loadSyncOutbox();

  if (!config.enabled || !url || !tok) {
    return {
      ok: false,
      error: 'ยังไม่ได้เปิดใช้งานหรือกรอกข้อมูลซิงก์ไม่ครบ',
      pushedCount: 0,
      pulledCount: 0,
      mergedState: currentLocal,
      stateChanged: false,
      nextLastPulledAt: config.lastPulledAt,
      pendingCount: Object.keys(pendingOutbox).length,
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      offline: true,
      error: 'อุปกรณ์อยู่ในโหมด Offline — ข้อมูลถูกเก็บในคิวและจะซิงก์เมื่อต่อเน็ต',
      pushedCount: 0,
      pulledCount: 0,
      mergedState: currentLocal,
      stateChanged: false,
      nextLastPulledAt: config.lastPulledAt,
      pendingCount: Object.keys(pendingOutbox).length,
    };
  }

  try {
    const isFullSync = Boolean(options?.full) || config.lastPulledAt === 0;
    const since = isFullSync ? 0 : Math.max(0, config.lastPulledAt - 60_000);
    const recordsToPush = Object.values(pendingOutbox);
    const pushedKeys = new Set<string>(recordsToPush.map((r) => r.key));
    let serverTime = Date.now();
    let pullServerTime = serverTime;
    let pulledRecords: SyncRecord[] = [];
    let pushedCount = 0;

    // Step 1: Push pending outbox (if any) and pull remote records since `since`
    if (recordsToPush.length === 0) {
      const data = await pullRemoteWithFallback(url, tok, config, since);
      serverTime = data.serverTime ?? serverTime;
      pullServerTime = serverTime;
      pulledRecords = data.records ?? [];
    } else {
      let gotPullRecords = false;
      for (let i = 0; i < recordsToPush.length; i += BATCH_SIZE) {
        const chunk = recordsToPush.slice(i, i + BATCH_SIZE);
        const isLast = i + BATCH_SIZE >= recordsToPush.length;
        const data = await postAppsScript(url, {
          token: tok,
          deviceId: config.deviceId,
          deviceName: config.deviceName,
          records: chunk,
          pull: isLast,
          since: isLast ? since : undefined,
        });
        if (!data.ok) {
          throw new Error(data.error || 'ส่งข้อมูลไป Google Sheets ไม่สำเร็จ');
        }
        serverTime = data.serverTime ?? serverTime;
        pushedCount += chunk.length;
        if (isLast) {
          pullServerTime = serverTime;
          if (Array.isArray(data.records)) {
            pulledRecords = data.records;
            gotPullRecords = true;
          }
        }
      }

      // Remove pushed records from outbox only if they weren't updated while in flight
      const freshOutbox = loadSyncOutbox();
      for (const pushed of recordsToPush) {
        const cur = freshOutbox[pushed.key];
        if (cur && cur.updatedAt <= pushed.updatedAt) {
          delete freshOutbox[pushed.key];
        }
      }
      saveSyncOutbox(freshOutbox);

      if (!gotPullRecords) {
        const pullData = await pullRemoteWithFallback(url, tok, config, since);
        serverTime = pullData.serverTime ?? serverTime;
        pullServerTime = pullData.serverTime ?? pullServerTime;
        pulledRecords = pullData.records ?? [];
      }
    }

    // Step 2 (Full Sync only): Push local records missing from remote or newer than remote
    if (isFullSync) {
      const missingOrNewer = computeMissingOrNewerLocalRecords(
        currentLocal,
        pulledRecords,
        config.deviceId,
        pushedKeys
      );
      for (let i = 0; i < missingOrNewer.length; i += BATCH_SIZE) {
        const chunk = missingOrNewer.slice(i, i + BATCH_SIZE);
        const data = await postAppsScript(url, {
          token: tok,
          deviceId: config.deviceId,
          deviceName: config.deviceName,
          records: chunk,
          pull: false,
        });
        if (!data.ok) {
          throw new Error(data.error || 'ส่งข้อมูลไป Google Sheets ไม่สำเร็จ');
        }
        serverTime = data.serverTime ?? serverTime;
        pushedCount += chunk.length;
      }
    }

    // Step 3: Merge pulled records into local state
    const { next, changed } = mergeRemoteRecords(currentLocal, pulledRecords, config.deviceId);
    if (changed) {
      saveSyncTombstones(next.tombstones);
    }

    return {
      ok: true,
      serverTime,
      pushedCount,
      pulledCount: pulledRecords.length,
      pulledRecords,
      mergedState: next,
      stateChanged: changed,
      nextLastPulledAt: pullServerTime,
      pendingCount: Object.keys(loadSyncOutbox()).length,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างซิงก์',
      pushedCount: 0,
      pulledCount: 0,
      mergedState: currentLocal,
      stateChanged: false,
      nextLastPulledAt: config.lastPulledAt,
      pendingCount: Object.keys(loadSyncOutbox()).length,
    };
  }
}
