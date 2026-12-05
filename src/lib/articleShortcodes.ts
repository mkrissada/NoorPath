export type ArticleBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list-item'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'image'; src: string; alt?: string }
  | { type: 'quran-ref'; raw: string; surah: number; fromAyah: number; toAyah: number }
  | { type: 'hadith-ref'; raw: string; collection: 'nawawi40' | 'hadeethenc'; id: string };

const QURAN_TAG_RE = /\[\[q:(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\]\]/gi;
const HADITH_TAG_RE = /\[\[h:(nawawi40|n|hadeethenc|he):([a-zA-Z0-9_-]+)\]\]/gi;
const IMAGE_MD_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const IMAGE_TAG_RE = /\[\[img:([^\]|]+?)(?:\|([^\]]*))?\]\]/gi;

const COMBINED_INLINE_TOKEN_RE =
  /(\[\[q:\d{1,3}:\d{1,3}(?:\s*[-–]\s*\d{1,3})?\]\]|\[\[h:(?:nawawi40|n|hadeethenc|he):[a-zA-Z0-9_-]+\]\]|\[\[img:[^\]]+\]\]|!\[[^\]]*\]\([^)\s]+\))/gi;

function parseQuranShortcode(raw: string): ArticleBlock | null {
  QURAN_TAG_RE.lastIndex = 0;
  const match = QURAN_TAG_RE.exec(raw.trim());
  if (!match) return null;
  const surah = Number(match[1]);
  const a1 = Number(match[2]);
  const a2 = match[3] ? Number(match[3]) : a1;
  if (!Number.isFinite(surah) || surah < 1 || surah > 114) return null;
  if (!Number.isFinite(a1) || a1 < 1 || !Number.isFinite(a2) || a2 < 1) return null;
  const fromAyah = Math.min(a1, a2);
  const toAyah = Math.max(a1, a2);
  return {
    type: 'quran-ref',
    raw: match[0],
    surah,
    fromAyah,
    toAyah,
  };
}

function parseHadithShortcode(raw: string): ArticleBlock | null {
  HADITH_TAG_RE.lastIndex = 0;
  const match = HADITH_TAG_RE.exec(raw.trim());
  if (!match) return null;
  const colRaw = match[1].toLowerCase();
  const idRaw = match[2].trim();
  if (colRaw === 'nawawi40' || colRaw === 'n') {
    const id = /^\d+$/.test(idRaw) ? `nawawi-${idRaw}` : idRaw;
    return {
      type: 'hadith-ref',
      raw: match[0],
      collection: 'nawawi40',
      id,
    };
  }
  return {
    type: 'hadith-ref',
    raw: match[0],
    collection: 'hadeethenc',
    id: idRaw,
  };
}

function parseImageToken(raw: string): ArticleBlock | null {
  const trimmed = raw.trim();
  const mdMatch = IMAGE_MD_RE.exec(trimmed);
  if (mdMatch) {
    const src = mdMatch[2].trim();
    const alt = mdMatch[1].trim();
    if (!src) return null;
    return alt ? { type: 'image', src, alt } : { type: 'image', src };
  }
  IMAGE_TAG_RE.lastIndex = 0;
  const tagMatch = IMAGE_TAG_RE.exec(trimmed);
  if (tagMatch) {
    const src = tagMatch[1].trim();
    const alt = (tagMatch[2] ?? '').trim();
    if (!src) return null;
    return alt ? { type: 'image', src, alt } : { type: 'image', src };
  }
  return null;
}

function pushTextSegmentsWithInlineTags(target: ArticleBlock[], text: string, kind: 'paragraph' | 'quote' | 'list-item'): void {
  const parts = text.split(COMBINED_INLINE_TOKEN_RE);
  for (const part of parts) {
    if (!part) continue;
    const trimmed = part.trim();
    if (!trimmed) continue;

    const qBlock = parseQuranShortcode(trimmed);
    if (qBlock) {
      target.push(qBlock);
      continue;
    }

    const hBlock = parseHadithShortcode(trimmed);
    if (hBlock) {
      target.push(hBlock);
      continue;
    }

    const imgBlock = parseImageToken(trimmed);
    if (imgBlock) {
      target.push(imgBlock);
      continue;
    }

    target.push({ type: kind, text: trimmed });
  }
}

export function parseArticleContent(content: string): ArticleBlock[] {
  const normalized = content.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: ArticleBlock[] = [];
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.join('\n').trim();
    paragraphLines = [];
    if (joined) {
      pushTextSegmentsWithInlineTags(blocks, joined, 'paragraph');
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    // Standalone image or shortcode line
    if (
      IMAGE_MD_RE.test(trimmed) ||
      /^\[\[img:[^\]]+\]\]$/i.test(trimmed) ||
      /^\[\[q:\d{1,3}:\d{1,3}(?:\s*[-–]\s*\d{1,3})?\]\]$/i.test(trimmed) ||
      /^\[\[h:(?:nawawi40|n|hadeethenc|he):[a-zA-Z0-9_-]+\]\]$/i.test(trimmed)
    ) {
      flushParagraph();
      const parsed =
        parseQuranShortcode(trimmed) ??
        parseHadithShortcode(trimmed) ??
        parseImageToken(trimmed);
      if (parsed) {
        blocks.push(parsed);
        continue;
      }
    }

    if (trimmed.startsWith('### ')) {
      flushParagraph();
      const text = trimmed.slice(4).trim();
      if (text) blocks.push({ type: 'heading', level: 3, text });
      continue;
    }

    if (trimmed.startsWith('## ')) {
      flushParagraph();
      const text = trimmed.slice(3).trim();
      if (text) blocks.push({ type: 'heading', level: 2, text });
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
      flushParagraph();
      const text = trimmed.slice(2).trim();
      if (text) pushTextSegmentsWithInlineTags(blocks, text, 'list-item');
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushParagraph();
      const text = trimmed.slice(2).trim();
      if (text) pushTextSegmentsWithInlineTags(blocks, text, 'quote');
      continue;
    }

    paragraphLines.push(rawLine);
  }

  flushParagraph();
  return blocks;
}

export function extractQuranSurahsFromBlocks(blocks: ArticleBlock[]): number[] {
  const set = new Set<number>();
  for (const b of blocks) {
    if (b.type === 'quran-ref') set.add(b.surah);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function hasHadithRefs(blocks: ArticleBlock[]): { nawawi40: boolean; hadeethenc: boolean } {
  let nawawi40 = false;
  let hadeethenc = false;
  for (const b of blocks) {
    if (b.type === 'hadith-ref') {
      if (b.collection === 'nawawi40') nawawi40 = true;
      else hadeethenc = true;
    }
  }
  return { nawawi40, hadeethenc };
}

export function formatQuranShortcode(surah: number, fromAyah: number, toAyah?: number): string {
  const s = Math.max(1, Math.min(114, Math.floor(surah)));
  const a1 = Math.max(1, Math.floor(fromAyah));
  const a2 = toAyah !== undefined ? Math.max(1, Math.floor(toAyah)) : a1;
  const from = Math.min(a1, a2);
  const to = Math.max(a1, a2);
  return from === to ? `[[q:${s}:${from}]]` : `[[q:${s}:${from}-${to}]]`;
}

export function formatHadithShortcode(
  collection: 'nawawi40' | 'hadeethenc',
  idOrNumber: string | number
): string {
  const raw = String(idOrNumber).trim();
  if (collection === 'nawawi40') {
    const clean = raw.replace(/^nawawi-/i, '');
    return `[[h:nawawi40:${clean}]]`;
  }
  return `[[h:hadeethenc:${raw}]]`;
}
