import type { HadeethCategory, HadithItem } from '../types/models.ts';

export type HadithGradeFilter = 'all' | 'sahih' | 'hasan' | 'daif';

export const NAWAWI_CATEGORY_ID = 'nawawi40';

export const NAWAWI_ROOT_CATEGORY: HadeethCategory = {
  id: NAWAWI_CATEGORY_ID,
  title: '40 ฮะดีษ อิมาม นะวาวีย์',
  hadeethsCount: 42,
  parentId: null,
};

export interface CategoryIndex {
  byId: Map<string, HadeethCategory>;
  roots: HadeethCategory[];
  childrenByParent: Map<string, HadeethCategory[]>;
  itemCountById: Map<string, number>;
}

export function matchesHadithGrade(
  gradeTh: string,
  filter: HadithGradeFilter
): boolean {
  if (filter === 'all') return true;
  const g = gradeTh || '';
  if (filter === 'sahih') return /เศาะฮี[หฮ]|ศอฮี[หฮ]|ศอเฮี๊ยะฮ์/.test(g);
  if (filter === 'hasan') return /[หฮ]ะ[ซส]ัน/.test(g);
  if (filter === 'daif') return /เฎาะอีฟ/.test(g);
  return true;
}

function compareCategoryIds(a: HadeethCategory, b: HadeethCategory): number {
  const numA = Number(a.id);
  const numB = Number(b.id);
  if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.id.localeCompare(b.id);
}

export function buildCategoryIndex(
  categories: HadeethCategory[],
  items: HadithItem[]
): CategoryIndex {
  const byId = new Map<string, HadeethCategory>();
  const roots: HadeethCategory[] = [];
  const childrenByParent = new Map<string, HadeethCategory[]>();
  const itemCountById = new Map<string, number>();

  for (const cat of categories) {
    byId.set(cat.id, cat);
  }

  let nawawiCount = 0;
  for (const item of items) {
    const seen = new Set<string>();
    for (const cid of item.categoryIds ?? []) {
      if (seen.has(cid)) continue;
      seen.add(cid);
      itemCountById.set(cid, (itemCountById.get(cid) ?? 0) + 1);
    }
    if (item.collection === 'nawawi40') {
      nawawiCount += 1;
      if (!seen.has(NAWAWI_CATEGORY_ID)) {
        itemCountById.set(NAWAWI_CATEGORY_ID, (itemCountById.get(NAWAWI_CATEGORY_ID) ?? 0) + 1);
      }
    }
  }

  const includeNawawi = nawawiCount > 0 || byId.has(NAWAWI_CATEGORY_ID);
  const nawawiCategory: HadeethCategory = {
    ...(byId.get(NAWAWI_CATEGORY_ID) ?? NAWAWI_ROOT_CATEGORY),
    hadeethsCount: nawawiCount || (byId.get(NAWAWI_CATEGORY_ID)?.hadeethsCount ?? NAWAWI_ROOT_CATEGORY.hadeethsCount),
  };
  if (includeNawawi) {
    byId.set(NAWAWI_CATEGORY_ID, nawawiCategory);
  }

  for (const cat of categories) {
    if (cat.id === NAWAWI_CATEGORY_ID) continue;
    if (!cat.parentId || !byId.has(cat.parentId)) {
      roots.push(cat);
    } else {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat);
      childrenByParent.set(cat.parentId, list);
    }
  }

  roots.sort(compareCategoryIds);
  // Keep 40 Nawawi as the very first root category when unified items include Nawawi
  if (includeNawawi) {
    roots.unshift(nawawiCategory);
  }
  for (const list of childrenByParent.values()) {
    list.sort(compareCategoryIds);
  }

  return { byId, roots, childrenByParent, itemCountById };
}

export function getCategoryPath(
  categoryId: string,
  byId: Map<string, HadeethCategory>
): HadeethCategory[] {
  const path: HadeethCategory[] = [];
  const seen = new Set<string>();
  let currId: string | null = categoryId;

  while (currId && !seen.has(currId)) {
    seen.add(currId);
    const cat = byId.get(currId);
    if (!cat) break;
    path.push(cat);
    currId = cat.parentId;
  }

  path.reverse();
  return path;
}

export function getHadithCategoryPaths(
  item: Pick<HadithItem, 'categoryIds'> & { collection?: HadithItem['collection'] },
  byId: Map<string, HadeethCategory>
): HadeethCategory[][] {
  const ids = (item.categoryIds ?? []).filter((id) => byId.has(id));
  if (ids.length === 0) {
    if (item.collection === 'nawawi40') {
      return [[byId.get(NAWAWI_CATEGORY_ID) ?? NAWAWI_ROOT_CATEGORY]];
    }
    return [];
  }

  const idSet = new Set(ids);
  const parentIdsUsed = new Set<string>();
  for (const id of idSet) {
    const cat = byId.get(id);
    if (cat?.parentId && idSet.has(cat.parentId)) {
      parentIdsUsed.add(cat.parentId);
    }
  }

  const leafIds = ids.filter((id) => !parentIdsUsed.has(id));
  const targetIds = leafIds.length > 0 ? leafIds : ids;

  const seenKeys = new Set<string>();
  const paths: HadeethCategory[][] = [];
  for (const id of targetIds) {
    const path = getCategoryPath(id, byId);
    if (path.length === 0) continue;
    const key = path.map((c) => c.id).join('>');
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      paths.push(path);
    }
  }
  return paths;
}
