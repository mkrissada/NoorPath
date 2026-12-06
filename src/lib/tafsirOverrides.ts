import type {
  TafsirContentBlock,
  TafsirItemOverride,
  TafsirOverridesFile,
} from '../types/models.ts';

export const TAFSIR_OVERRIDES_STORAGE_KEY = 'noorpath_tafsir_overrides';

export type MergedTafsirOverride = TafsirItemOverride & { isLocal: boolean };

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

export function tafsirBlocksToEditableText(blocks: TafsirContentBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === 'heading') return `## ${block.text}`;
      if (block.type === 'arabic') return `[[ar]]\n${block.text}\n[[/ar]]`;
      if (block.type === 'list-item') return `- ${block.text}`;
      if (block.type === 'footnote') return `> ${block.text}`;
      return block.text;
    })
    .join('\n\n');
}

export function normalizeTafsirOverride(raw: unknown): TafsirItemOverride | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const itemKey = typeof obj.itemKey === 'string' ? obj.itemKey.trim() : '';
  const content = typeof obj.content === 'string' ? obj.content : '';
  if (!itemKey || !content.trim()) return null;

  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : Date.now();

  const item: TafsirItemOverride = {
    itemKey,
    content,
    updatedAt,
  };

  if (typeof obj.sourceName === 'string' && obj.sourceName.trim()) {
    item.sourceName = obj.sourceName.trim();
  }
  if (typeof obj.sourceUrl === 'string' && obj.sourceUrl.trim()) {
    item.sourceUrl = obj.sourceUrl.trim();
  }
  if (typeof obj.editedNote === 'string' && obj.editedNote.trim()) {
    item.editedNote = obj.editedNote.trim();
  }

  return item;
}

export function loadLocalTafsirOverrides(): Record<string, TafsirItemOverride> {
  const ls = getStorage();
  if (!ls) return {};
  try {
    const raw = ls.getItem(TAFSIR_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const record = parsed as Record<string, unknown>;
    const sourceMap =
      record.overrides && typeof record.overrides === 'object'
        ? (record.overrides as Record<string, unknown>)
        : record;
    const out: Record<string, TafsirItemOverride> = {};
    for (const [k, v] of Object.entries(sourceMap)) {
      const norm = normalizeTafsirOverride(v);
      if (norm) out[norm.itemKey || k] = norm;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLocalTafsirOverrides(map: Record<string, TafsirItemOverride>): void {
  const ls = getStorage();
  if (!ls) return;
  try {
    const clean: Record<string, TafsirItemOverride> = {};
    for (const [k, v] of Object.entries(map)) {
      const norm = normalizeTafsirOverride(v);
      if (norm) clean[norm.itemKey || k] = norm;
    }
    ls.setItem(TAFSIR_OVERRIDES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function upsertLocalTafsirOverride(
  override: TafsirItemOverride
): Record<string, TafsirItemOverride> {
  const existing = loadLocalTafsirOverrides();
  const norm = normalizeTafsirOverride({
    ...override,
    updatedAt: Date.now(),
  });
  if (!norm) return existing;
  const next = { ...existing, [norm.itemKey]: norm };
  saveLocalTafsirOverrides(next);
  return next;
}

export function deleteLocalTafsirOverride(
  itemKey: string
): Record<string, TafsirItemOverride> {
  const existing = loadLocalTafsirOverrides();
  if (!(itemKey in existing)) return existing;
  const next = { ...existing };
  delete next[itemKey];
  saveLocalTafsirOverrides(next);
  return next;
}

export function mergeTafsirOverrides(
  published: Record<string, TafsirItemOverride>,
  local: Record<string, TafsirItemOverride>
): Record<string, MergedTafsirOverride> {
  const merged: Record<string, MergedTafsirOverride> = {};
  for (const [k, v] of Object.entries(published)) {
    const norm = normalizeTafsirOverride(v);
    if (norm) merged[norm.itemKey || k] = { ...norm, isLocal: false };
  }
  for (const [k, v] of Object.entries(local)) {
    const norm = normalizeTafsirOverride(v);
    if (norm) merged[norm.itemKey || k] = { ...norm, isLocal: true };
  }
  return merged;
}

export function buildTafsirOverridesExportPayload(
  published: Record<string, TafsirItemOverride>,
  local: Record<string, TafsirItemOverride>
): TafsirOverridesFile {
  const merged = mergeTafsirOverrides(published, local);
  const overrides: Record<string, TafsirItemOverride> = {};
  for (const [k, v] of Object.entries(merged)) {
    const { isLocal: _isLocal, ...rest } = v;
    overrides[k] = rest;
  }
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    overrides,
  };
}
