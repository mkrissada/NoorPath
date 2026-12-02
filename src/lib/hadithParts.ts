import type { HifzStatus } from '../types/models.ts';

export type HadithPartKind = 'matn' | 'sanad' | 'details';

export interface HadithParts {
  sanad: string;
  matn: string;
  takhrij: string;
  sanadWords: string[];
  matnWords: string[];
  takhrijWords: string[];
}

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const SINGLE_DIACRITIC_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;
const SALAWAT_PATTERN =
  '(?:ﷺ|(?:\\(\\s*)?صلى\\s+الله\\s+عليه(?:\\s+وآله)?\\s+وسلم(?:\\s*\\))?)';

function stripDiacritics(input: string): string {
  return input.replace(ARABIC_DIACRITICS_RE, '');
}

function mapNormalizedIdxToRaw(raw: string, normIndex: number, includeTrailingDiacritics = false): number {
  let ni = 0;
  let oi = 0;
  while (oi < raw.length && ni < normIndex) {
    if (!SINGLE_DIACRITIC_RE.test(raw[oi])) {
      ni++;
    }
    oi++;
  }
  if (includeTrailingDiacritics) {
    while (oi < raw.length && SINGLE_DIACRITIC_RE.test(raw[oi])) {
      oi++;
    }
  }
  return oi;
}

export function splitHadithArabic(arabic: string): HadithParts {
  const raw = (arabic ?? '').trim();
  if (!raw) {
    return {
      sanad: '',
      matn: '',
      takhrij: '',
      sanadWords: [],
      matnWords: [],
      takhrijWords: [],
    };
  }

  let body = raw;
  let takhrij = '';

  const normFull = stripDiacritics(body);
  const tailRe = /(?:^|\n|\s)(?:\[?رواه\s|حديث\s+حسن|رويناه\s)/g;
  let tailMatch: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = tailRe.exec(normFull)) !== null) {
    if (m.index > 15 && m.index > normFull.length * 0.3) {
      tailMatch = m;
      break;
    }
  }

  if (tailMatch) {
    const rawSplit = mapNormalizedIdxToRaw(body, tailMatch.index, false);
    takhrij = body.slice(rawSplit).trim();
    body = body.slice(0, rawSplit).trim();
  }

  const normBody = stripDiacritics(body);
  let splitRawIdx = 0;

  // Companion blessing marker (longest-first to include هما / هم / ها / ه)
  const radRe = new RegExp(
    `^[\\s\\S]{3,160}?رضي\\s+الله\\s+عن(?:هما|هم|ها|ه)(?:\\s+أيضا)?(?:\\s+خادم\\s+رسول\\s+الله\\s+${SALAWAT_PATTERN})?\\s*[،,:.]?\\s*`
  );
  const radMatch = normBody.match(radRe);

  if (radMatch) {
    const afterRad = normBody.slice(radMatch[0].length);
    const propRe = new RegExp(
      `^(?:(?:قال|قالت)\\s*[:：]?\\s*)?(?:(?:سمعت|حدثنا|حفظت\\s+من|عن|أن)\\s+)?(?:رسول\\s+الله|النبي|نبي\\s+الله)\\s+${SALAWAT_PATTERN}(?:\\s*-\\s*[^-]{3,55}-)?(?:\\s*فيما\\s+يرويه\\s+عن\\s+ربه(?:\\s+تبارك\\s+وتعالى)?\\s*[،,]?)?(?:\\s*(?:أنه\\s+)?(?:قال|يقول))?\\s*[:：]?\\s*`
    );
    const propMatch = afterRad.match(propRe);
    const doubleQalRe = new RegExp(
      `^(?:قال|قالت)\\s*[:：]?\\s*(?:قال|قالت)\\s*[:：]?\\s*(?:رسول\\s+الله|النبي)\\s+${SALAWAT_PATTERN}\\s*[:：]?\\s*`
    );
    const dqMatch = afterRad.match(doubleQalRe);

    const chosenProp =
      dqMatch && dqMatch[0].length >= (propMatch ? propMatch[0].length : 0)
        ? dqMatch
        : propMatch;

    if (chosenProp && radMatch[0].length + chosenProp[0].length < normBody.length * 0.8) {
      splitRawIdx = mapNormalizedIdxToRaw(
        body,
        radMatch[0].length + chosenProp[0].length,
        true
      );
    } else {
      const qalAfter = afterRad.match(/^(?:قال|قالت)\s*[:：]?\s*/);
      const candLen = radMatch[0].length + (qalAfter ? qalAfter[0].length : 0);
      if (candLen < normBody.length * 0.8) {
        splitRawIdx = mapNormalizedIdxToRaw(body, candLen, true);
      }
    }
  } else {
    // Fallback 1: narration chain starting with عن ... قال:
    const simpleChainRe = /^عن\s+[\s\S]{3,110}?(?:قال|قالت)\s*[:：]\s*/;
    const chainMatch = normBody.match(simpleChainRe);
    if (chainMatch && chainMatch[0].length < normBody.length * 0.7) {
      splitRawIdx = mapNormalizedIdxToRaw(body, chainMatch[0].length, true);
    } else {
      // Fallback 2: up to first ﷺ / صلى الله عليه وسلم قال:
      const prophetFallbackRe = new RegExp(
        `^[\\s\\S]{3,180}?${SALAWAT_PATTERN}\\s*(?:أنه\\s+)?(?:قال|يقول)?\\s*[:：]?\\s*`
      );
      const pfMatch = normBody.match(prophetFallbackRe);
      if (pfMatch && pfMatch[0].length < normBody.length * 0.75) {
        splitRawIdx = mapNormalizedIdxToRaw(body, pfMatch[0].length, true);
      }
    }
  }

  const sanad = splitRawIdx > 0 ? body.slice(0, splitRawIdx).trim() : '';
  const matn = (splitRawIdx > 0 ? body.slice(splitRawIdx) : body).trim();

  return {
    sanad,
    matn,
    takhrij,
    sanadWords: sanad ? sanad.split(/\s+/).filter(Boolean) : [],
    matnWords: matn ? matn.split(/\s+/).filter(Boolean) : [],
    takhrijWords: takhrij ? takhrij.split(/\s+/).filter(Boolean) : [],
  };
}

export function hadithPartHifzKey(
  collection: 'nawawi40' | 'hadeethenc',
  id: string,
  part: HadithPartKind
): string {
  return `hadith-part:${collection}:${id}:${part}`;
}

export function getHadithPartStatuses(
  collection: 'nawawi40' | 'hadeethenc',
  id: string,
  getHifzStatus: (key: string) => HifzStatus
): {
  matn: HifzStatus;
  sanad: HifzStatus;
  details: HifzStatus;
  overall: HifzStatus;
} {
  const matnExplicit = getHifzStatus(hadithPartHifzKey(collection, id, 'matn'));
  const legacyOverall = getHifzStatus(`hadith:${collection}:${id}`);
  const matn = matnExplicit !== 'none' ? matnExplicit : legacyOverall;
  const sanad = getHifzStatus(hadithPartHifzKey(collection, id, 'sanad'));
  const details = getHifzStatus(hadithPartHifzKey(collection, id, 'details'));

  return {
    matn,
    sanad,
    details,
    overall: legacyOverall !== 'none' ? legacyOverall : matn,
  };
}
