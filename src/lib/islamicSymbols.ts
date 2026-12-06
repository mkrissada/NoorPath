export type IslamicSymbolCategoryId = 'allah' | 'prophets' | 'companions';

export interface IslamicSpecialSymbolItem {
  id: string;
  category: IslamicSymbolCategoryId;
  categoryLabel: string;
  display: string;
  insertText: string;
  labelTh: string;
  isSymbolGlyph?: boolean;
}

export const ISLAMIC_SYMBOL_CATEGORIES: Array<{
  id: IslamicSymbolCategoryId;
  label: string;
}> = [
  { id: 'allah', label: 'อัลลอฮ์' },
  { id: 'prophets', label: 'นบีและเราะซูล' },
  { id: 'companions', label: 'เศาะฮาบะฮ์และอุละมาอ์' },
];

export const ISLAMIC_SPECIAL_SYMBOLS: IslamicSpecialSymbolItem[] = [
  // Allah
  {
    id: 'jalla-jalaluhu',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: 'ﷻ',
    insertText: 'ﷻ',
    labelTh: 'ญัลละ ญะลาลุฮู',
    isSymbolGlyph: true,
  },
  {
    id: 'subhanahu-wa-taala',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: 'سُبْحَانَهُ وَتَعَالَى',
    insertText: 'سُبْحَانَهُ وَتَعَالَى',
    labelTh: 'ซุบฮานะฮู วะตะอาลา',
  },
  {
    id: 'azza-wa-jall',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: 'عَزَّ وَجَلَّ',
    insertText: 'عَزَّ وَجَلَّ',
    labelTh: 'อัซซะ วะญัลละ',
  },
  {
    id: 'taala',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: 'تَعَالَى',
    insertText: 'تَعَالَى',
    labelTh: 'ตะอาลา',
  },
  {
    id: 'basmala-glyph',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: '﷽',
    insertText: '﷽',
    labelTh: 'บิสมิลลาฮ์',
    isSymbolGlyph: true,
  },

  // Prophets
  {
    id: 'pbuh-glyph',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: 'ﷺ',
    insertText: 'ﷺ',
    labelTh: 'ศ็อลลัลลอฮุ อะลัยฮิ วะซัลลัม',
    isSymbolGlyph: true,
  },
  {
    id: 'pbuh-full',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: 'صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ',
    insertText: 'صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ',
    labelTh: 'ฉบับเต็มอาหรับ',
  },
  {
    id: 'alayhi-salam',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: 'عَلَيْهِ السَّلَامُ',
    insertText: 'عَلَيْهِ السَّلَامُ',
    labelTh: 'อะลัยฮิสสลาม (1 ท่าน)',
  },
  {
    id: 'alayhima-salam',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: 'عَلَيْهِمَا السَّلَامُ',
    insertText: 'عَلَيْهِمَا السَّلَامُ',
    labelTh: 'อะลัยฮิมัสสลาม (2 ท่าน)',
  },
  {
    id: 'alayhim-salam',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: 'عَلَيْهِمُ السَّلَامُ',
    insertText: 'عَلَيْهِمُ السَّلَامُ',
    labelTh: 'อะลัยฮิมุสสลาม (หลายท่าน)',
  },

  // Companions & Scholars
  {
    id: 'ra-m',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: 'رَضِيَ اللَّهُ عَنْهُ',
    insertText: 'رَضِيَ اللَّهُ عَنْهُ',
    labelTh: 'เราะฎิยัลลอฮุ อันฮุ (ชาย)',
  },
  {
    id: 'ra-f',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: 'رَضِيَ اللَّهُ عَنْهَا',
    insertText: 'رَضِيَ اللَّهُ عَنْهَا',
    labelTh: 'เราะฎิยัลลอฮุ อันฮา (หญิง)',
  },
  {
    id: 'ra-dual',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: 'رَضِيَ اللَّهُ عَنْهُمَا',
    insertText: 'رَضِيَ اللَّهُ عَنْهُمَا',
    labelTh: 'เราะฎิยัลลอฮุ อันฮุมา (2 ท่าน)',
  },
  {
    id: 'ra-pl',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: 'رَضِيَ اللَّهُ عَنْهُمْ',
    insertText: 'رَضِيَ اللَّهُ عَنْهُمْ',
    labelTh: 'เราะฎิยัลลอฮุ อันฮุม (หลายท่าน)',
  },
  {
    id: 'rahimahu-allah',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: 'رَحِمَهُ اللَّهُ',
    insertText: 'رَحِمَهُ اللَّهُ',
    labelTh: 'เราะฮิมะฮุลลอฮ์ (อุละมาอ์)',
  },
  {
    id: 'rahimahum-allah',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: 'رَحِمَهُمُ اللَّهُ',
    insertText: 'رَحِمَهُمُ اللَّهُ',
    labelTh: 'เราะฮิมะฮุมุลลอฮ์ (หลายท่าน)',
  },
];

export type InlineIslamicToken =
  | { kind: 'text'; text: string }
  | { kind: 'symbol'; text: string }
  | { kind: 'arabic-inline'; text: string };

const SYMBOL_CHARS_RE = /^[\uFDFA\uFDFB\uFDFD]$/;

// Arabic letters & marks excluding the three standalone ligature glyphs (\uFDFA, \uFDFB, \uFDFD)
const AR_CHAR = '[\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDF9\\uFDFC\\uFDFE-\\uFEFF]';
const INLINE_ISLAMIC_RE = new RegExp(
  `([\\uFDFA\\uFDFB\\uFDFD]|\\(\\s*${AR_CHAR}[${AR_CHAR.slice(1, -1)}\\s،؛؟.\\-]*\\)|${AR_CHAR}+(?:\\s+${AR_CHAR}+)*)`,
  'g'
);

export function tokenizeInlineIslamicText(text: string): InlineIslamicToken[] {
  if (!text) return [];
  const tokens: InlineIslamicToken[] = [];
  let lastIndex = 0;
  INLINE_ISLAMIC_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = INLINE_ISLAMIC_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', text: text.slice(lastIndex, match.index) });
    }
    const matchedText = match[0];
    if (SYMBOL_CHARS_RE.test(matchedText)) {
      tokens.push({ kind: 'symbol', text: matchedText });
    } else {
      tokens.push({ kind: 'arabic-inline', text: matchedText });
    }
    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', text: text.slice(lastIndex) });
  }

  return tokens;
}

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

export function toArabicIndicDigits(num: number): string {
  return String(Math.max(0, Math.floor(num))).replace(
    /[0-9]/g,
    (d) => ARABIC_INDIC_DIGITS[Number(d)]
  );
}

/**
 * Remove any stray whitespace immediately preceding Quranic waqf / combining marks
 * (U+06D6..U+06DC) so CoreText (iPadOS) and HarfBuzz (Android) attach them directly
 * to the preceding letter instead of rendering a dotted-circle placeholder.
 */
export function cleanQuranArabicMarks(text: string): string {
  return text.replace(/\s+([\u06D6-\u06DC])/g, '$1');
}

/**
 * Strip Quranic annotation/waqf marks (U+06D6..U+06ED) for plain-Unicode contexts
 * such as native <select><option> dropdowns or transient fallback text before QCF V2 loads,
 * preventing solid/dotted-circle artifacts on marks like U+06DF, U+06D6, U+06E5/U+06E6.
 */
export function cleanPlainArabicForSelect(text: string): string {
  return text.replace(/[\u06D6-\u06ED]/g, '').replace(/\s+/g, ' ').trim();
}
