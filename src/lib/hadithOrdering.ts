import type { HadithItem } from '../types/models';

export const HADITH_READ_COUNTS_KEY = 'noorpath:hadith-read-counts';

export function loadHadithReadCounts(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(HADITH_READ_COUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        result[k] = Math.floor(v);
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveHadithReadCounts(counts: Record<string, number>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(HADITH_READ_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // Ignore storage quota errors
  }
}

export function incrementHadithReadCount(
  collection: 'nawawi40' | 'hadeethenc',
  id: string
): Record<string, number> {
  const key = `${collection}:${id}`;
  const current = loadHadithReadCounts();
  const next: Record<string, number> = {
    ...current,
    [key]: (current[key] ?? 0) + 1,
  };
  saveHadithReadCounts(next);
  return next;
}

export function getEffectiveHadithReadCount(
  item: Pick<HadithItem, 'collection' | 'id'>,
  readMap: Record<string, number>,
  readCounts: Record<string, number>
): number {
  const key = `${item.collection}:${item.id}`;
  const count = readCounts[key] ?? 0;
  const markedRead = (readMap[key] ?? 0) > 0 ? 1 : 0;
  return Math.max(count, markedRead);
}

export function sampleRandomUnreadIds(
  items: HadithItem[],
  readMap: Record<string, number>,
  count = 3,
  rng: () => number = Math.random
): string[] {
  const unread = items.filter((item) => !((readMap[`${item.collection}:${item.id}`] ?? 0) > 0));
  if (unread.length === 0 || count <= 0) return [];
  const copy = [...unread];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, count).map((item) => item.id);
}

export interface OrderedHadeethEncResult {
  orderedItems: HadithItem[];
  randomUnread: HadithItem[];
  frequentRead: HadithItem[];
  remainingUnread: HadithItem[];
  effectiveCounts: Record<string, number>;
}

export function orderHadeethEncList({
  items,
  readMap,
  readCounts,
  randomUnreadIds,
  unreadSampleSize = 3,
}: {
  items: HadithItem[];
  readMap: Record<string, number>;
  readCounts: Record<string, number>;
  randomUnreadIds: string[];
  unreadSampleSize?: number;
}): OrderedHadeethEncResult {
  const byId = new Map<string, HadithItem>();
  const effectiveCounts: Record<string, number> = {};

  for (const item of items) {
    byId.set(item.id, item);
    effectiveCounts[item.id] = getEffectiveHadithReadCount(item, readMap, readCounts);
  }

  const randomUnread: HadithItem[] = [];
  const usedIds = new Set<string>();
  for (const id of randomUnreadIds) {
    if (randomUnread.length >= unreadSampleSize) break;
    if (usedIds.has(id)) continue;
    const item = byId.get(id);
    if (item) {
      randomUnread.push(item);
      usedIds.add(id);
    }
  }

  const frequentRead: HadithItem[] = [];
  const remainingUnread: HadithItem[] = [];

  for (const item of items) {
    if (usedIds.has(item.id)) continue;
    if (effectiveCounts[item.id] > 0) {
      frequentRead.push(item);
    } else {
      remainingUnread.push(item);
    }
  }

  frequentRead.sort((a, b) => {
    const countDiff = effectiveCounts[b.id] - effectiveCounts[a.id];
    if (countDiff !== 0) return countDiff;
    const tsA = readMap[`${a.collection}:${a.id}`] ?? 0;
    const tsB = readMap[`${b.collection}:${b.id}`] ?? 0;
    if (tsB !== tsA) return tsB - tsA;
    const numDiff = (Number(a.number) || 0) - (Number(b.number) || 0);
    if (numDiff !== 0) return numDiff;
    return a.id.localeCompare(b.id);
  });

  return {
    orderedItems: [...randomUnread, ...frequentRead, ...remainingUnread],
    randomUnread,
    frequentRead,
    remainingUnread,
    effectiveCounts,
  };
}
