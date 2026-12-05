const ARABIC_DIACRITICS_AND_JOINERS_RE =
  /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C\u200D]/g;
const ARABIC_PUNCTUATION_RE = /[«»""''؟،؛.!:()\[\]{}﴿﴾\-–—]/g;
const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

/**
 * Normalizes Arabic text for diacritic- and punctuation-insensitive substring search.
 */
export function normalizeArabicForSearch(text: string): string {
  if (!text) return '';
  return text
    .replace(ARABIC_DIACRITICS_AND_JOINERS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(ARABIC_PUNCTUATION_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasArabicChars(text: string): boolean {
  return ARABIC_CHAR_RE.test(text);
}

/**
 * Checks whether `targetArabic` matches `query` either verbatim or after
 * stripping tashkeel/punctuation and normalizing Alef/Ya/Ta-Marbuta forms.
 */
export function matchesArabicQuery(targetArabic: string, query: string): boolean {
  const trimmed = query.trim();
  if (!targetArabic || !trimmed) return false;
  if (targetArabic.includes(trimmed)) return true;
  if (!hasArabicChars(trimmed)) return false;

  const normQuery = normalizeArabicForSearch(trimmed);
  if (!normQuery) return false;
  return normalizeArabicForSearch(targetArabic).includes(normQuery);
}
