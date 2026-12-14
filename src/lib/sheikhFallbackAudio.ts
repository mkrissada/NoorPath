import type { ReciterConfig, SheikhManifest, SheikhTrack } from '../types/models.ts';

export const SHEIKH_PRIMARY_RECITER_ID = 'sheikh-abdallah-humeid';
export const SHEIKH_FALLBACK_RECITER_ID = 'ahmad-al-hudhaify';
export const SHEIKH_FALLBACK_RECITER_NAME_TH = 'เชค อะห์มัด บิน อะลี อัล-หุซัยฟีย์';
export const SHEIKH_FALLBACK_RECITER_NAME_EN = 'Ahmad bin Ali Al-Hudhaify';
export const SHEIKH_FALLBACK_CDN_BASE = 'https://server8.mp3quran.net/ahmad_huth';
export const SURAH_31_LUQMAN_FALLBACK_END_SEC = 162.6;

export const SHEIKH_MISSING_SURAHS = [
  4, 6, 10, 11, 15, 22, 25, 30, 33, 34, 35, 39, 40, 41, 42, 43, 45, 51, 64, 83, 97, 98,
] as const;

export function padSurah3(surahNumber: number): string {
  return String(Math.max(1, Math.min(114, Math.floor(surahNumber)))).padStart(3, '0');
}

export function getSheikhFallbackSurahUrl(
  surahNumber: number,
  baseUrl = SHEIKH_FALLBACK_CDN_BASE
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/${padSurah3(surahNumber)}.mp3`;
}

export function getSheikhFallbackReciterConfig(
  reciters: ReciterConfig[],
  manifest?: SheikhManifest | null
): ReciterConfig {
  const fromCatalog = reciters.find((r) => r.id === SHEIKH_FALLBACK_RECITER_ID);
  if (fromCatalog) return fromCatalog;

  const meta = manifest?.fallbackReciter;
  return {
    id: meta?.id || SHEIKH_FALLBACK_RECITER_ID,
    nameTh: meta?.nameTh || SHEIKH_FALLBACK_RECITER_NAME_TH,
    nameEn: meta?.nameEn || SHEIKH_FALLBACK_RECITER_NAME_EN,
    styleTh: 'เสียงอ่านรายซูเราะฮ์ (MP3Quran ครบ 114 ซูเราะฮ์ • เสียงสำรองหลักของเชค อับดุลลอฮ์)',
    mode: 'surah',
    baseUrl: meta?.baseUrl || SHEIKH_FALLBACK_CDN_BASE,
    isPartial: false,
  };
}

export function buildSheikhMissingSurahFallbackReason(
  surahNumber: number,
  reciterNameTh = SHEIKH_FALLBACK_RECITER_NAME_TH
): string {
  return `เชค อับดุลลอฮ์ ฮุมัยด์ ไม่มีไฟล์เสียงซูเราะฮ์ที่ ${surahNumber} — เล่นเสียงสำรอง (${reciterNameTh}) แทน`;
}

export function buildSheikhTrackFallbackReason(
  surahNumber: number,
  track: SheikhTrack
): string | null {
  if (!track.isFallback) return null;
  const reciterName = track.fallbackReciterNameTh || SHEIKH_FALLBACK_RECITER_NAME_TH;
  if (surahNumber === 31) {
    return `ซูเราะฮ์ลุกมาน อายะฮ์ 1–11 เล่นเสียงสำรอง (${reciterName}) และจะสลับเข้าเสียงเชค อับดุลลอฮ์ ในอายะฮ์ที่ 12 อัตโนมัติ`;
  }
  return `กำลังเล่นช่วง ${track.partLabel} ด้วยเสียงสำรอง (${reciterName})`;
}

export function isTrackSegmentComplete(
  track: SheikhTrack | null | undefined,
  currentTimeSec: number
): boolean {
  if (!track || typeof track.endSec !== 'number' || !Number.isFinite(track.endSec)) {
    return false;
  }
  return currentTimeSec >= track.endSec;
}
