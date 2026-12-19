export type TextAlign = 'left' | 'center' | 'right';
export type TableColumnAlign = 'left' | 'center' | 'right';

export type ArticleBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'arabic'; text: string; mushaf?: boolean }
  | { type: 'paragraph'; text: string }
  | { type: 'list-item'; text: string; indent?: boolean }
  | { type: 'ordered-list-item'; order: number; text: string }
  | { type: 'quote'; text: string }
  | { type: 'divider' }
  | { type: 'table'; headers: string[]; alignments: TableColumnAlign[]; rows: string[][] }
  | { type: 'image'; src: string; alt?: string }
  | { type: 'aligned'; align: TextAlign; blocks: ArticleBlock[] }
  | {
      type: 'quran-ref';
      raw: string;
      surah: number;
      fromAyah: number;
      toAyah: number;
      startWord?: number;
      endWord?: number;
      customThai?: string;
    }
  | { type: 'hadith-ref'; raw: string; collection: 'nawawi40' | 'hadeethenc'; id: string };

const QURAN_TAG_RE =
  /\[\[q:(\d{1,3}):(\d{1,3})(?::(\d{1,3}):(\d{1,3})|\s*[-–]\s*(\d{1,3}))?(?:\|((?:(?!\]\]).)+))?\]\]/gi;
const HADITH_TAG_RE = /\[\[h:(nawawi40|n|hadeethenc|he):([a-zA-Z0-9_-]+)\]\]/gi;
const IMAGE_MD_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const IMAGE_TAG_RE = /\[\[img:([^\]|]+?)(?:\|([^\]]*))?\]\]/gi;

const COMBINED_INLINE_TOKEN_RE =
  /(\[\[q:\d{1,3}:\d{1,3}(?::\d{1,3}:\d{1,3}|\s*[-–]\s*\d{1,3})?(?:\|(?:(?!\]\]).)+)?\]\]|\[\[h:(?:nawawi40|n|hadeethenc|he):[a-zA-Z0-9_-]+\]\]|\[\[img:[^\]]+\]\]|!\[[^\]]*\]\([^)\s]+\))/gi;

function parseQuranShortcode(raw: string): ArticleBlock | null {
  QURAN_TAG_RE.lastIndex = 0;
  const match = QURAN_TAG_RE.exec(raw.trim());
  if (!match) return null;
  const surah = Number(match[1]);
  const a1 = Number(match[2]);
  if (!Number.isFinite(surah) || surah < 1 || surah > 114) return null;
  if (!Number.isFinite(a1) || a1 < 1) return null;

  const customThai = match[6]?.trim() || undefined;

  if (match[3] !== undefined && match[4] !== undefined) {
    const startWord = Number(match[3]);
    const endWord = Number(match[4]);
    if (!Number.isFinite(startWord) || !Number.isFinite(endWord) || startWord < 0 || endWord <= startWord) {
      return null;
    }
    return {
      type: 'quran-ref',
      raw: match[0],
      surah,
      fromAyah: a1,
      toAyah: a1,
      startWord,
      endWord,
      ...(customThai ? { customThai } : {}),
    };
  }

  const a2 = match[5] ? Number(match[5]) : a1;
  if (!Number.isFinite(a2) || a2 < 1) return null;
  const fromAyah = Math.min(a1, a2);
  const toAyah = Math.max(a1, a2);
  return {
    type: 'quran-ref',
    raw: match[0],
    surah,
    fromAyah,
    toAyah,
    ...(customThai ? { customThai } : {}),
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

function isTableRowLine(trimmed: string): boolean {
  if (!trimmed.startsWith('|')) return false;
  for (let i = 1; i < trimmed.length; i++) {
    if (trimmed[i] === '|' && trimmed[i - 1] !== '\\') {
      return true;
    }
  }
  return false;
}

function parseTableCells(trimmed: string): string[] {
  let inner = trimmed;
  if (inner.startsWith('|')) {
    inner = inner.slice(1);
  }
  if (inner.endsWith('|') && !inner.endsWith('\\|')) {
    inner = inner.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && i + 1 < inner.length && inner[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableDelimiterRow(trimmed: string): TableColumnAlign[] | null {
  if (!isTableRowLine(trimmed)) return null;
  const cells = parseTableCells(trimmed);
  if (cells.length === 0) return null;
  const aligns: TableColumnAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{2,}:?$/.test(cell)) return null;
    if (cell.startsWith(':') && cell.endsWith(':')) {
      aligns.push('center');
    } else if (cell.endsWith(':')) {
      aligns.push('right');
    } else {
      aligns.push('left');
    }
  }
  return aligns;
}

function pushTextSegmentsWithInlineTags(
  target: ArticleBlock[],
  text: string,
  kind: 'paragraph' | 'quote' | 'list-item' | 'ordered-list-item',
  opts?: { indent?: boolean; order?: number }
): void {
  const parts = text.split(COMBINED_INLINE_TOKEN_RE);
  let placedOrder = false;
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

    if (kind === 'list-item') {
      target.push(opts?.indent ? { type: 'list-item', text: trimmed, indent: true } : { type: 'list-item', text: trimmed });
    } else if (kind === 'ordered-list-item' && !placedOrder && opts?.order !== undefined) {
      placedOrder = true;
      target.push({ type: 'ordered-list-item', order: opts.order, text: trimmed });
    } else if (kind === 'ordered-list-item') {
      target.push({ type: 'paragraph', text: trimmed });
    } else {
      target.push({ type: kind, text: trimmed });
    }
  }
}

export function parseArticleContent(content: string): ArticleBlock[] {
  const normalized = content.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: ArticleBlock[] = [];
  let paragraphLines: string[] = [];
  let inArabicBlock = false;
  let inMushafBlock = false;
  let arabicLines: string[] = [];
  let inAlignBlock: TextAlign | null = null;
  let alignLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.join('\n').trim();
    paragraphLines = [];
    if (joined) {
      pushTextSegmentsWithInlineTags(blocks, joined, 'paragraph');
    }
  };

  const flushArabic = () => {
    const joined = arabicLines.join('\n').trim();
    const isMushaf = inMushafBlock;
    arabicLines = [];
    inArabicBlock = false;
    inMushafBlock = false;
    if (joined) {
      blocks.push(isMushaf ? { type: 'arabic', text: joined, mushaf: true } : { type: 'arabic', text: joined });
    }
  };

  const flushAlign = () => {
    const align = inAlignBlock;
    const innerRaw = alignLines.join('\n').trim();
    alignLines = [];
    inAlignBlock = null;
    if (align && innerRaw) {
      const innerBlocks = parseArticleContent(innerRaw);
      if (innerBlocks.length > 0) {
        blocks.push({ type: 'aligned', align, blocks: innerBlocks });
      }
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (inAlignBlock) {
      const endIdx = rawLine.search(/\[\[\/align\]\]/i);
      if (endIdx !== -1) {
        const beforeEnd = rawLine.slice(0, endIdx).trim();
        if (beforeEnd) alignLines.push(beforeEnd);
        flushAlign();
        const afterEnd = rawLine.slice(endIdx + '[[/align]]'.length).trim();
        if (afterEnd) paragraphLines.push(afterEnd);
      } else {
        alignLines.push(rawLine);
      }
      continue;
    }

    if (inArabicBlock || inMushafBlock) {
      const closeRe = inMushafBlock ? /\[\[\/mushaf\]\]/i : /\[\[\/ar\]\]/i;
      const closeLen = inMushafBlock ? '[[/mushaf]]'.length : '[[/ar]]'.length;
      const endIdx = rawLine.search(closeRe);
      if (endIdx !== -1) {
        const beforeEnd = rawLine.slice(0, endIdx).trim();
        if (beforeEnd) arabicLines.push(beforeEnd);
        flushArabic();
        const afterEnd = rawLine.slice(endIdx + closeLen).trim();
        if (afterEnd) paragraphLines.push(afterEnd);
      } else {
        arabicLines.push(rawLine);
      }
      continue;
    }

    const singleLineAlign = /^\[\[align:(left|center|right)\]\]([\s\S]*?)\[\[\/align\]\]$/i.exec(trimmed);
    if (singleLineAlign) {
      flushParagraph();
      const align = singleLineAlign[1].toLowerCase() as TextAlign;
      const inner = parseArticleContent(singleLineAlign[2].trim());
      if (inner.length > 0) {
        blocks.push({ type: 'aligned', align, blocks: inner });
      }
      continue;
    }

    const startAlignMatch = /^\[\[align:(left|center|right)\]\]/i.exec(trimmed);
    if (startAlignMatch) {
      flushParagraph();
      inAlignBlock = startAlignMatch[1].toLowerCase() as TextAlign;
      const rest = trimmed.slice(startAlignMatch[0].length).trim();
      if (rest) alignLines.push(rest);
      continue;
    }

    const singleLineMushaf = /^\[\[mushaf\]\]([\s\S]*?)\[\[\/mushaf\]\]$/i.exec(trimmed);
    if (singleLineMushaf) {
      flushParagraph();
      const arText = singleLineMushaf[1].trim();
      if (arText) blocks.push({ type: 'arabic', text: arText, mushaf: true });
      continue;
    }

    if (/^\[\[mushaf\]\]/i.test(trimmed)) {
      flushParagraph();
      inMushafBlock = true;
      const rest = trimmed.replace(/^\[\[mushaf\]\]/i, '').trim();
      if (rest) arabicLines.push(rest);
      continue;
    }

    const singleLineAr = /^\[\[ar\]\]([\s\S]*?)\[\[\/ar\]\]$/i.exec(trimmed);
    if (singleLineAr) {
      flushParagraph();
      const arText = singleLineAr[1].trim();
      if (arText) blocks.push({ type: 'arabic', text: arText });
      continue;
    }

    if (/^\[\[ar\]\]/i.test(trimmed)) {
      flushParagraph();
      inArabicBlock = true;
      const rest = trimmed.replace(/^\[\[ar\]\]/i, '').trim();
      if (rest) arabicLines.push(rest);
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    // Markdown table block lookahead
    if (isTableRowLine(trimmed) && i + 1 < lines.length) {
      const delimAligns = parseTableDelimiterRow(lines[i + 1].trim());
      if (delimAligns) {
        const headers = parseTableCells(trimmed);
        if (headers.length > 0) {
          flushParagraph();
          const alignments: TableColumnAlign[] = headers.map((_, idx) => delimAligns[idx] ?? 'left');
          const rows: string[][] = [];
          i += 2;
          while (i < lines.length && isTableRowLine(lines[i].trim())) {
            const rawCells = parseTableCells(lines[i].trim());
            const normalizedRow = headers.map((_, idx) => rawCells[idx] ?? '');
            rows.push(normalizedRow);
            i++;
          }
          i--;
          blocks.push({ type: 'table', headers, alignments, rows });
          continue;
        }
      }
    }

    // Horizontal divider
    if (/^(?:---+|\*\*\*+)$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: 'divider' });
      continue;
    }

    // Standalone image or shortcode line
    if (
      IMAGE_MD_RE.test(trimmed) ||
      /^\[\[img:[^\]]+\]\]$/i.test(trimmed) ||
      /^\[\[q:\d{1,3}:\d{1,3}(?::\d{1,3}:\d{1,3}|\s*[-–]\s*\d{1,3})?(?:\|(?:(?!\]\]).)+)?\]\]$/i.test(trimmed) ||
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

    if (trimmed.startsWith('#### ')) {
      flushParagraph();
      const text = trimmed.slice(5).trim();
      if (text) blocks.push({ type: 'heading', level: 3, text });
      continue;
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

    if (trimmed.startsWith('# ')) {
      flushParagraph();
      const text = trimmed.slice(2).trim();
      if (text) blocks.push({ type: 'heading', level: 2, text });
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('• ') || trimmed.startsWith('* ')) {
      flushParagraph();
      const isIndented = /^\s{2,}/.test(rawLine);
      const text = trimmed.slice(2).trim();
      if (text) pushTextSegmentsWithInlineTags(blocks, text, 'list-item', isIndented ? { indent: true } : undefined);
      continue;
    }

    const orderedMatch = /^(\d{1,2})\.\s+(.+)$/.exec(trimmed);
    if (orderedMatch) {
      flushParagraph();
      const order = Number(orderedMatch[1]);
      const text = orderedMatch[2].trim();
      if (text) pushTextSegmentsWithInlineTags(blocks, text, 'ordered-list-item', { order });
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

  if (inAlignBlock) {
    flushAlign();
  }
  if (inArabicBlock || inMushafBlock) {
    flushArabic();
  }
  flushParagraph();
  return blocks;
}

export function extractQuranSurahsFromBlocks(blocks: ArticleBlock[]): number[] {
  const set = new Set<number>();
  const walk = (list: ArticleBlock[]) => {
    for (const b of list) {
      if (b.type === 'quran-ref') set.add(b.surah);
      else if (b.type === 'aligned') walk(b.blocks);
    }
  };
  walk(blocks);
  return Array.from(set).sort((a, b) => a - b);
}

export function hasHadithRefs(blocks: ArticleBlock[]): { nawawi40: boolean; hadeethenc: boolean } {
  let nawawi40 = false;
  let hadeethenc = false;
  const walk = (list: ArticleBlock[]) => {
    for (const b of list) {
      if (b.type === 'hadith-ref') {
        if (b.collection === 'nawawi40') nawawi40 = true;
        else hadeethenc = true;
      } else if (b.type === 'aligned') {
        walk(b.blocks);
      }
    }
  };
  walk(blocks);
  return { nawawi40, hadeethenc };
}

export interface ThaiWordSegment {
  text: string;
  start: number;
  end: number;
}

export function segmentThaiWords(text: string): ThaiWordSegment[] {
  if (!text) return [];
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
    const result: ThaiWordSegment[] = [];
    for (const seg of segmenter.segment(text)) {
      if (seg.isWordLike !== false && seg.segment.trim().length > 0) {
        result.push({
          text: seg.segment,
          start: seg.index,
          end: seg.index + seg.segment.length,
        });
      }
    }
    return result;
  }

  const fallback: ThaiWordSegment[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    if (m.index !== undefined) {
      fallback.push({
        text: m[0],
        start: m.index,
        end: m.index + m[0].length,
      });
    }
  }
  return fallback;
}

export function sliceThaiTranslation(
  fullText: string,
  startWord: number,
  endWord: number,
  segments?: ThaiWordSegment[]
): string {
  const segs = segments ?? segmentThaiWords(fullText);
  if (segs.length === 0) return '';

  const sW = Math.max(0, Math.min(segs.length - 1, Math.floor(startWord)));
  const eW = Math.max(sW + 1, Math.min(segs.length, Math.floor(endWord)));
  const core = fullText.slice(segs[sW].start, segs[eW - 1].end).trim();
  if (!core) return '';

  const prefix = sW > 0 ? '... ' : '';
  const suffix = eW < segs.length ? ' ...' : '';
  return `${prefix}${core}${suffix}`;
}

export function formatQuranShortcode(
  surah: number,
  fromAyah: number,
  toAyah?: number,
  startWord?: number,
  endWord?: number,
  customThai?: string
): string {
  const s = Math.max(1, Math.min(114, Math.floor(surah)));
  const a1 = Math.max(1, Math.floor(fromAyah));
  const a2 = toAyah !== undefined ? Math.max(1, Math.floor(toAyah)) : a1;
  const from = Math.min(a1, a2);
  const to = Math.max(a1, a2);
  const cleanThai = customThai ? customThai.replace(/\]\]/g, ']').trim() : '';
  const thaiSuffix = cleanThai ? `|${cleanThai}` : '';
  if (
    from === to &&
    startWord !== undefined &&
    endWord !== undefined &&
    startWord >= 0 &&
    endWord > startWord
  ) {
    return `[[q:${s}:${from}:${Math.floor(startWord)}:${Math.floor(endWord)}${thaiSuffix}]]`;
  }
  return from === to
    ? `[[q:${s}:${from}${thaiSuffix}]]`
    : `[[q:${s}:${from}-${to}${thaiSuffix}]]`;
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
