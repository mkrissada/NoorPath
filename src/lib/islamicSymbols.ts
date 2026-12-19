export type IslamicSymbolCategoryId = 'allah' | 'prophets' | 'companions';

export interface IslamicSpecialSymbolItem {
  id: string;
  category: IslamicSymbolCategoryId;
  categoryLabel: string;
  display: string;
  insertText: string;
  labelTh: string;
  fullArabic?: string;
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
    display: '\uFDFB',
    insertText: '\uFDFB',
    labelTh: 'ญัลละ ญะลาลุฮู',
    fullArabic: 'جَلَّ جَلَالُهُ',
    isSymbolGlyph: true,
  },
  {
    id: 'subhanahu-wa-taala',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: '\uFDFE',
    insertText: '\uFDFE',
    labelTh: 'ซุบฮานะฮู วะตะอาลา',
    fullArabic: 'سُبْحَانَهُ وَتَعَالَىٰ',
    isSymbolGlyph: true,
  },
  {
    id: 'tabaraka-wa-taala',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: '\uFD4E',
    insertText: '\uFD4E',
    labelTh: 'ตะบารอกะ วะตะอาลา',
    fullArabic: 'تَبَارَكَ وَتَعَالَىٰ',
    isSymbolGlyph: true,
  },
  {
    id: 'azza-wa-jall',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: '\uFDFF',
    insertText: '\uFDFF',
    labelTh: 'อัซซะ วะญัลละ',
    fullArabic: 'عَزَّ وَجَلَّ',
    isSymbolGlyph: true,
  },
  {
    id: 'taala',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: 'تَعَالَىٰ',
    insertText: 'تَعَالَىٰ',
    labelTh: 'ตะอาลา',
    fullArabic: 'تَعَالَىٰ',
  },
  {
    id: 'basmala-glyph',
    category: 'allah',
    categoryLabel: 'อัลลอฮ์',
    display: '\uFDFD',
    insertText: '\uFDFD',
    labelTh: 'บิสมิลลาฮ์',
    fullArabic: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
    isSymbolGlyph: true,
  },

  // Prophets
  {
    id: 'pbuh-glyph',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: '\uFDFA',
    insertText: '\uFDFA',
    labelTh: 'ศ็อลลัลลอฮุ อะลัยฮิ วะซัลลัม',
    fullArabic: 'صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ',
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
    display: '\uFD47',
    insertText: '\uFD47',
    labelTh: 'อะลัยฮิสสลาม (1 ท่าน)',
    fullArabic: 'عَلَيْهِ السَّلَامُ',
    isSymbolGlyph: true,
  },
  {
    id: 'alayha-salam',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: '\uFD4D',
    insertText: '\uFD4D',
    labelTh: 'อะลัยฮัสสลาม (หญิง)',
    fullArabic: 'عَلَيْهَا السَّلَامُ',
    isSymbolGlyph: true,
  },
  {
    id: 'alayhima-salam',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: '\uFD49',
    insertText: '\uFD49',
    labelTh: 'อะลัยฮิมัสสลาม (2 ท่าน)',
    fullArabic: 'عَلَيْهِمَا السَّلَامُ',
    isSymbolGlyph: true,
  },
  {
    id: 'alayhim-salam',
    category: 'prophets',
    categoryLabel: 'นบีและเราะซูล',
    display: '\uFD48',
    insertText: '\uFD48',
    labelTh: 'อะลัยฮิมุสสลาม (หลายท่าน)',
    fullArabic: 'عَلَيْهِمُ السَّلَامُ',
    isSymbolGlyph: true,
  },

  // Companions & Scholars
  {
    id: 'ra-m',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: '\uFD41',
    insertText: '\uFD41',
    labelTh: 'เราะฎิยัลลอฮุ อันฮุ (ชาย)',
    fullArabic: 'رَضِيَ اللَّهُ عَنْهُ',
    isSymbolGlyph: true,
  },
  {
    id: 'ra-f',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: '\uFD42',
    insertText: '\uFD42',
    labelTh: 'เราะฎิยัลลอฮุ อันฮา (หญิง)',
    fullArabic: 'رَضِيَ اللَّهُ عَنْهَا',
    isSymbolGlyph: true,
  },
  {
    id: 'ra-dual',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: '\uFD44',
    insertText: '\uFD44',
    labelTh: 'เราะฎิยัลลอฮุ อันฮุมา (2 ท่าน)',
    fullArabic: 'رَضِيَ اللَّهُ عَنْهُمَا',
    isSymbolGlyph: true,
  },
  {
    id: 'ra-pl',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: '\uFD43',
    insertText: '\uFD43',
    labelTh: 'เราะฎิยัลลอฮุ อันฮุม (หลายท่าน)',
    fullArabic: 'رَضِيَ اللَّهُ عَنْهُمْ',
    isSymbolGlyph: true,
  },
  {
    id: 'ra-fpl',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: '\uFD45',
    insertText: '\uFD45',
    labelTh: 'เราะฎิยัลลอฮุ อันฮุนนะ (หญิงหลายคน)',
    fullArabic: 'رَضِيَ اللَّهُ عَنْهُنَّ',
    isSymbolGlyph: true,
  },
  {
    id: 'rahimahu-allah',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: '\uFD40',
    insertText: '\uFD40',
    labelTh: 'เราะฮิมะฮุลลอฮ์ (อุละมาอ์)',
    fullArabic: 'رَحِمَهُ اللَّهُ',
    isSymbolGlyph: true,
  },
  {
    id: 'rahimahum-allah',
    category: 'companions',
    categoryLabel: 'เศาะฮาบะฮ์และอุละมาอ์',
    display: '\uFD4F',
    insertText: '\uFD4F',
    labelTh: 'เราะฮิมะฮุมุลลอฮ์ (หลายท่าน)',
    fullArabic: 'رَحِمَهُمُ اللَّهُ',
    isSymbolGlyph: true,
  },
];

export type InlineIslamicToken =
  | { kind: 'text'; text: string }
  | { kind: 'symbol'; text: string }
  | { kind: 'arabic-inline'; text: string };

export const ISLAMIC_SYMBOL_CHARS_RANGE = '\\uFD40-\\uFD4F\\uFDFA\\uFDFB\\uFDFD-\\uFDFF';
const SYMBOL_CHARS_RE = /^[\uFD40-\uFD4F\uFDFA\uFDFB\uFDFD-\uFDFF]$/;

// Arabic letters & marks excluding standalone single-character honorific ligatures
const AR_CHAR = '[\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFD3F\\uFD50-\\uFDF9\\uFDFC\\uFE70-\\uFEFF]';
const INLINE_ISLAMIC_RE = new RegExp(
  `([${ISLAMIC_SYMBOL_CHARS_RANGE}]|\\(\\s*${AR_CHAR}[${AR_CHAR.slice(1, -1)}\\s،؛؟.\\-]*\\)|${AR_CHAR}+(?:\\s+${AR_CHAR}+)*)`,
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
 * Sanitize Quranic Arabic combining marks so CoreText (iPadOS) and HarfBuzz (Android)
 * never render dotted-circle (U+25CC) placeholders:
 * 1. Remove stray whitespace immediately preceding Quranic Dabt/waqf combining marks
 *    (U+06D6..U+06DC, U+06DF..U+06E4, U+06E7..U+06E8, U+06EA..U+06ED), leaving spacing
 *    symbols (۝, ۞, ۥ, ۦ, ۩) and basic vowel lists (ً ٍ ٌ) untouched.
 * 2. Anchor any orphan Arabic/Quranic combining mark at start-of-string or after a
 *    non-Arabic character onto a tatweel (ـ, U+0640).
 */
export function cleanQuranArabicMarks(text: string): string {
  const attached = text.replace(
    /([\u0621-\u065F\u0670-\u06DC\u06DF-\u06ED])\s+([\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED])/g,
    '$1$2'
  );
  return attached.replace(
    /(^|[^\u0621-\u065F\u0670-\u06DC\u06DF-\u06ED])([\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED])/g,
    '$1\u0640$2'
  );
}

/**
 * Returns true if the text contains Quranic Uthmani / Dabt marks such as
 * maddah (U+0653), superscript alef (U+0670), alef wasla (U+0671), or
 * Quranic annotation / waqf / sifr / sajdah marks (U+06D6..U+06ED).
 */
export function hasQuranDabtMarks(text: string): boolean {
  return /[\u0653\u0670\u0671\u06D6-\u06ED]/.test(text);
}

/**
 * Strip Quranic annotation/waqf marks (U+06D6..U+06ED) for plain-Unicode contexts
 * such as native <select><option> dropdowns or transient fallback text before QCF V2 loads,
 * preventing solid/dotted-circle artifacts on marks like U+06DF, U+06D6, U+06E5/U+06E6.
 */
export function cleanPlainArabicForSelect(text: string): string {
  return text.replace(/[\u06D6-\u06ED]/g, '').replace(/\s+/g, ' ').trim();
}
