import type { HadithItem, HadithTypoFix } from '../types/models.ts';

export interface RawCustomHadeethItem {
  id: string;
  source_name?: string;
  source_url?: string;
  source_book?: string;
  category_ids?: string[];
  title?: string;
  hadeeth?: string;
  hadeeth_ar?: string;
  attribution?: string;
  grade?: string;
  explanation?: string;
  hints?: string[];
  reference?: string;
  app_notes?: string[];
  typo_fixes?: HadithTypoFix[];
}

export interface RawCustomHadeethFile {
  schema_version?: number;
  description?: string;
  updated_at?: string;
  hadeeths?: RawCustomHadeethItem[];
}

export function normalizeCustomHadithItems(
  raw: RawCustomHadeethFile | null | undefined
): HadithItem[] {
  const list = raw?.hadeeths ?? [];
  return list
    .filter((h) => Boolean(h?.id && h?.title && (h?.hadeeth_ar || h?.hadeeth)))
    .map((h) => {
      const id = String(h.id);
      const arabic = (h.hadeeth_ar ?? '').trim();
      const cleanHints = (h.hints ?? [])
        .map((x) => x.replace(/\r/g, '').trim())
        .filter(Boolean);
      const sourceName = (h.source_name ?? 'SalafiLibrary').trim() || 'SalafiLibrary';
      const sourceUrl = (h.source_url ?? '').trim() || undefined;
      const sourceBook = (h.source_book ?? '').trim() || undefined;

      return {
        id,
        collection: 'hadeethenc',
        number: id,
        titleTh: (h.title ?? '').trim(),
        arabic,
        words: arabic ? arabic.split(/\s+/).filter(Boolean) : [],
        thaiText: (h.hadeeth ?? '').trim(),
        englishText: '',
        explanationTh: (h.explanation ?? '').trim(),
        hints: cleanHints,
        benefitsTh: cleanHints.join('\n'),
        gradeTh: (h.grade ?? '').trim(),
        takhrijTh: (h.attribution ?? '').trim(),
        referenceTh: (h.reference ?? '').trim() || undefined,
        categoryIds: (h.category_ids ?? []).map(String),
        appNotes: (h.app_notes ?? []).filter(Boolean),
        typoFixes: h.typo_fixes ?? [],
        link: sourceUrl,
        sourceName,
        sourceUrl,
        sourceBook,
        isCustom: true,
      };
    });
}

export function mergeHadeethEncWithCustom(
  baseItems: HadithItem[],
  customItems: HadithItem[]
): HadithItem[] {
  if (customItems.length === 0) return baseItems;
  const seenIds = new Set(baseItems.map((i) => String(i.id)));
  const uniqueCustom = customItems.filter((item) => {
    const id = String(item.id);
    if (seenIds.has(id)) return false;
    seenIds.add(id);
    return true;
  });
  return [...baseItems, ...uniqueCustom];
}
