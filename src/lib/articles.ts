import type {
  ArticleCategoryGroup,
  ArticleSection,
  CustomArticle,
  CustomArticlesDataset,
} from '../types/models.ts';

export const DRAFT_ARTICLES_STORAGE_KEY = 'noorpath_draft_articles';

export type MergedArticleItem = CustomArticle & {
  source: 'published' | 'draft' | 'edited-draft';
};

function getStorage(): Storage | null {
  try {
    return typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function normalizeArticleSection(raw: unknown): ArticleSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const content = typeof obj.content === 'string' ? obj.content : '';
  if (!id || (!title && !content.trim())) return null;

  const section: ArticleSection = {
    id,
    title: title || 'ตอนย่อย',
    content,
  };
  if (typeof obj.subtitle === 'string' && obj.subtitle.trim()) {
    section.subtitle = obj.subtitle.trim();
  }
  if (typeof obj.sourceName === 'string' && obj.sourceName.trim()) {
    section.sourceName = obj.sourceName.trim();
  }
  if (typeof obj.sourceUrl === 'string' && obj.sourceUrl.trim()) {
    section.sourceUrl = obj.sourceUrl.trim();
  }
  if (typeof obj.editedNote === 'string' && obj.editedNote.trim()) {
    section.editedNote = obj.editedNote.trim();
  }
  if (typeof obj.originalContent === 'string' && obj.originalContent.trim()) {
    section.originalContent = obj.originalContent;
  }
  return section;
}

export function normalizeArticleGroup(raw: unknown): ArticleCategoryGroup | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const sections = Array.isArray(obj.sections)
    ? obj.sections
        .map(normalizeArticleSection)
        .filter((s): s is ArticleSection => s !== null)
    : [];
  if (!id || (!title && sections.length === 0)) return null;

  const group: ArticleCategoryGroup = {
    id,
    title: title || 'หมวดย่อย',
    sections,
  };
  if (typeof obj.description === 'string' && obj.description.trim()) {
    group.description = obj.description.trim();
  }
  if (typeof obj.sourceName === 'string' && obj.sourceName.trim()) {
    group.sourceName = obj.sourceName.trim();
  }
  if (typeof obj.sourceUrl === 'string' && obj.sourceUrl.trim()) {
    group.sourceUrl = obj.sourceUrl.trim();
  }
  return group;
}

export function normalizeCustomArticle(raw: unknown): CustomArticle | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const content = typeof obj.content === 'string' ? obj.content : '';
  const sections = Array.isArray(obj.sections)
    ? obj.sections
        .map(normalizeArticleSection)
        .filter((s): s is ArticleSection => s !== null)
    : [];
  const groups = Array.isArray(obj.groups)
    ? obj.groups
        .map(normalizeArticleGroup)
        .filter((g): g is ArticleCategoryGroup => g !== null)
    : [];
  if (!id || (!title && !content.trim() && sections.length === 0 && groups.length === 0)) {
    return null;
  }

  const now = Date.now();
  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? obj.createdAt
      : now;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : createdAt;

  const article: CustomArticle = {
    id,
    title: title || 'บทความไม่มีชื่อ',
    content,
    createdAt,
    updatedAt,
  };

  if (typeof obj.subtitle === 'string' && obj.subtitle.trim()) {
    article.subtitle = obj.subtitle.trim();
  }
  if (typeof obj.category === 'string' && obj.category.trim()) {
    article.category = obj.category.trim();
  }
  if (typeof obj.author === 'string' && obj.author.trim()) {
    article.author = obj.author.trim();
  }
  if (typeof obj.coverImage === 'string' && obj.coverImage.trim()) {
    article.coverImage = obj.coverImage.trim();
  }
  if (typeof obj.sourceName === 'string' && obj.sourceName.trim()) {
    article.sourceName = obj.sourceName.trim();
  }
  if (typeof obj.sourceUrl === 'string' && obj.sourceUrl.trim()) {
    article.sourceUrl = obj.sourceUrl.trim();
  }
  if (typeof obj.editedNote === 'string' && obj.editedNote.trim()) {
    article.editedNote = obj.editedNote.trim();
  }
  if (typeof obj.originalContent === 'string' && obj.originalContent.trim()) {
    article.originalContent = obj.originalContent;
  }
  if (sections.length > 0) {
    article.sections = sections;
  }
  if (groups.length > 0) {
    article.groups = groups;
  }

  return article;
}

export function isSeriesArticle(article: Pick<CustomArticle, 'groups' | 'sections'>): boolean {
  return Boolean(
    (article.groups && article.groups.length > 0) ||
      (article.sections && article.sections.length > 0)
  );
}

export function countArticleSubArticles(
  article: Pick<CustomArticle, 'groups' | 'sections'>
): number {
  if (article.groups && article.groups.length > 0) {
    return article.groups.reduce((sum, g) => sum + g.sections.length, 0);
  }
  return article.sections?.length ?? 0;
}

export function getArticleGroups(
  article: Pick<CustomArticle, 'groups' | 'sections'>
): ArticleCategoryGroup[] {
  if (article.groups && article.groups.length > 0) {
    return article.groups;
  }
  if (article.sections && article.sections.length > 0) {
    return [
      {
        id: 'group-default',
        title: 'เนื้อหาหลัก',
        sections: article.sections,
      },
    ];
  }
  return [];
}

export function loadDraftArticles(): CustomArticle[] {
  const ls = getStorage();
  if (!ls) return [];
  try {
    const raw = ls.getItem(DRAFT_ARTICLES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).articles)
        ? ((parsed as Record<string, unknown>).articles as unknown[])
        : [];
    return arr
      .map(normalizeCustomArticle)
      .filter((a): a is CustomArticle => a !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveDraftArticles(articles: CustomArticle[]): void {
  const ls = getStorage();
  if (!ls) return;
  try {
    const clean = articles
      .map(normalizeCustomArticle)
      .filter((a): a is CustomArticle => a !== null);
    ls.setItem(DRAFT_ARTICLES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function upsertDraftArticle(article: CustomArticle): CustomArticle[] {
  const existing = loadDraftArticles();
  const now = Date.now();
  const cleanSections = Array.isArray(article.sections)
    ? article.sections
        .map(normalizeArticleSection)
        .filter((s): s is ArticleSection => s !== null)
    : undefined;
  const cleanGroups = Array.isArray(article.groups)
    ? article.groups
        .map(normalizeArticleGroup)
        .filter((g): g is ArticleCategoryGroup => g !== null)
    : undefined;
  const hasGroups = Boolean(cleanGroups && cleanGroups.length > 0);
  const normalized: CustomArticle = {
    ...article,
    title: article.title.trim() || 'บทความไม่มีชื่อ',
    subtitle: article.subtitle?.trim() || undefined,
    category: article.category?.trim() || undefined,
    author: article.author?.trim() || undefined,
    coverImage: article.coverImage?.trim() || undefined,
    sections: hasGroups ? undefined : cleanSections && cleanSections.length > 0 ? cleanSections : undefined,
    groups: hasGroups ? cleanGroups : undefined,
    sourceName: article.sourceName?.trim() || undefined,
    sourceUrl: article.sourceUrl?.trim() || undefined,
    editedNote: article.editedNote?.trim() || undefined,
    originalContent: article.originalContent?.trim() ? article.originalContent : undefined,
    createdAt: article.createdAt || now,
    updatedAt: now,
  };
  const filtered = existing.filter((a) => a.id !== normalized.id);
  const next = [normalized, ...filtered];
  saveDraftArticles(next);
  return next;
}

export function deleteDraftArticle(id: string): CustomArticle[] {
  const next = loadDraftArticles().filter((a) => a.id !== id);
  saveDraftArticles(next);
  return next;
}

export function createNewDraftArticle(): CustomArticle {
  const now = Date.now();
  const rand = Math.random().toString(36).slice(2, 6);
  return {
    id: `article-${now}-${rand}`,
    title: '',
    subtitle: '',
    category: 'ทั่วไป',
    author: '',
    coverImage: '',
    content: '',
    createdAt: now,
    updatedAt: now,
  };
}

export function mergePublishedAndDraftArticles(
  published: CustomArticle[],
  drafts: CustomArticle[]
): MergedArticleItem[] {
  const publishedMap = new Map<string, CustomArticle>();
  for (const p of published) {
    const norm = normalizeCustomArticle(p);
    if (norm) publishedMap.set(norm.id, norm);
  }

  const draftMap = new Map<string, CustomArticle>();
  for (const d of drafts) {
    const norm = normalizeCustomArticle(d);
    if (norm) draftMap.set(norm.id, norm);
  }

  const merged: MergedArticleItem[] = [];

  for (const [id, d] of draftMap) {
    const isOverride = publishedMap.has(id);
    merged.push({
      ...d,
      source: isOverride ? 'edited-draft' : 'draft',
    });
  }

  for (const [id, p] of publishedMap) {
    if (!draftMap.has(id)) {
      merged.push({
        ...p,
        source: 'published',
      });
    }
  }

  return merged.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function buildArticlesExportPayload(
  published: CustomArticle[],
  drafts: CustomArticle[]
): CustomArticlesDataset {
  const merged = mergePublishedAndDraftArticles(published, drafts).map(
    ({ source: _source, ...rest }) => rest
  );
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    articles: merged,
  };
}

export function parseImportedArticlesJson(rawJson: string): CustomArticle[] {
  const parsed = JSON.parse(rawJson) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).articles)
      ? ((parsed as Record<string, unknown>).articles as unknown[])
      : [];
  return arr
    .map(normalizeCustomArticle)
    .filter((a): a is CustomArticle => a !== null);
}
