import type { YouTubeRecitationClip } from '../types/models.ts';

export type { YouTubeRecitationClip };

export const CUSTOM_YT_CLIPS_STORAGE_KEY = 'np_custom_yt_clips';
export const SEED_YT_CLIPS_CACHE_KEY = 'np_seed_yt_clips_cache';

export interface YouTubeRecitationClipView extends YouTubeRecitationClip {
  isCustom: boolean;
}

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extract 11-character YouTube video ID from youtu.be, youtube.com/watch,
 * m.youtube.com, youtube.com/shorts, youtube.com/embed, youtube.com/live, or raw ID.
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YT_ID_RE.test(trimmed)) {
    return trimmed;
  }

  const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(normalizedUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return YT_ID_RE.test(candidate) ? candidate : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v') ?? '';
      if (YT_ID_RE.test(vParam)) {
        return vParam;
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === 'shorts' ||
          segments[0] === 'embed' ||
          segments[0] === 'live' ||
          segments[0] === 'v')
      ) {
        return YT_ID_RE.test(segments[1]) ? segments[1] : null;
      }
    }
  } catch {
    // Fall back to regex matching for malformed or partial strings
  }

  const fallbackMatch = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([a-zA-Z0-9_-]{11})/i
  );
  if (fallbackMatch && YT_ID_RE.test(fallbackMatch[1])) {
    return fallbackMatch[1];
  }

  return null;
}

export function normalizeYouTubeClip(raw: unknown): YouTubeRecitationClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
  const rawYt = typeof obj.youtube_id === 'string' ? obj.youtube_id : '';
  const youtubeId = extractYouTubeVideoId(rawYt);
  if (!youtubeId) return null;

  const surah = Number(obj.surah);
  const ayahStartRaw = Number(obj.ayah_start);
  const ayahEndRaw = Number(obj.ayah_end);
  if (!Number.isFinite(surah) || surah < 1 || surah > 114) return null;
  if (!Number.isFinite(ayahStartRaw) || ayahStartRaw < 1) return null;
  const ayahStart = Math.floor(ayahStartRaw);
  const ayahEnd = Number.isFinite(ayahEndRaw)
    ? Math.max(ayahStart, Math.floor(ayahEndRaw))
    : ayahStart;

  const reciterName =
    typeof obj.reciter_name === 'string' && obj.reciter_name.trim()
      ? obj.reciter_name.trim()
      : 'ไม่ระบุชื่อกอรี';
  const tag =
    typeof obj.tag === 'string' && obj.tag.trim()
      ? obj.tag.trim()
      : 'Emotional / Tilawah';

  const startSec =
    typeof obj.start_sec === 'number' && Number.isFinite(obj.start_sec) && obj.start_sec >= 0
      ? Math.floor(obj.start_sec)
      : undefined;
  const endSec =
    typeof obj.end_sec === 'number' && Number.isFinite(obj.end_sec) && obj.end_sec > (startSec ?? 0)
      ? Math.floor(obj.end_sec)
      : undefined;

  let ayahTimestamps: Record<string, number> | undefined;
  if (obj.ayah_timestamps && typeof obj.ayah_timestamps === 'object') {
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj.ayah_timestamps as Record<string, unknown>)) {
      const aNum = Number(k);
      const sec = Number(v);
      if (
        Number.isInteger(aNum) &&
        aNum >= ayahStart &&
        aNum <= ayahEnd &&
        Number.isFinite(sec) &&
        sec >= 0
      ) {
        cleaned[String(aNum)] = sec;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      ayahTimestamps = cleaned;
    }
  }

  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) && obj.createdAt > 0
      ? obj.createdAt
      : undefined;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
      ? obj.updatedAt
      : undefined;

  return {
    id: rawId || `yt_${Math.floor(surah)}_${ayahStart}_${ayahEnd}_${youtubeId}`,
    reciter_name: reciterName,
    tag,
    surah: Math.floor(surah),
    ayah_start: ayahStart,
    ayah_end: ayahEnd,
    youtube_id: youtubeId,
    ...(startSec !== undefined ? { start_sec: startSec } : {}),
    ...(endSec !== undefined ? { end_sec: endSec } : {}),
    ...(ayahTimestamps ? { ayah_timestamps: ayahTimestamps } : {}),
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

export function sortCustomYouTubeClips(
  clips: YouTubeRecitationClip[]
): YouTubeRecitationClip[] {
  return [...clips].sort(
    (a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0)
  );
}

export function normalizeYouTubeClipList(raw: unknown): YouTubeRecitationClip[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: YouTubeRecitationClip[] = [];
  for (const item of raw) {
    const normalized = normalizeYouTubeClip(item);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    out.push(normalized);
  }
  return out;
}

export function loadCustomYouTubeClips(): YouTubeRecitationClip[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_YT_CLIPS_STORAGE_KEY);
    if (!raw) return [];
    return normalizeYouTubeClipList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCustomYouTubeClips(clips: YouTubeRecitationClip[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CUSTOM_YT_CLIPS_STORAGE_KEY, JSON.stringify(clips));
  } catch {
    // Ignore storage quota errors
  }
}

export function addCustomYouTubeClip(clip: YouTubeRecitationClip): YouTubeRecitationClip[] {
  const existing = loadCustomYouTubeClips();
  const normalized = normalizeYouTubeClip(clip);
  if (!normalized) return existing;
  const now = Date.now();
  const stamped: YouTubeRecitationClip = {
    ...normalized,
    createdAt: normalized.createdAt ?? now,
    updatedAt: normalized.updatedAt ?? now,
  };
  const next = sortCustomYouTubeClips([stamped, ...existing.filter((c) => c.id !== stamped.id)]);
  saveCustomYouTubeClips(next);
  return next;
}

export function deleteCustomYouTubeClip(id: string): YouTubeRecitationClip[] {
  const existing = loadCustomYouTubeClips();
  const next = existing.filter((c) => c.id !== id);
  saveCustomYouTubeClips(next);
  return next;
}

export function mergeYouTubeClips(
  seedClips: YouTubeRecitationClip[],
  customClips: YouTubeRecitationClip[]
): YouTubeRecitationClipView[] {
  const map = new Map<string, YouTubeRecitationClipView>();
  for (const c of customClips) {
    map.set(c.id, { ...c, isCustom: true });
  }
  for (const s of seedClips) {
    if (!map.has(s.id)) {
      map.set(s.id, { ...s, isCustom: false });
    }
  }
  return Array.from(map.values());
}

export function getClipsForSurah(
  clips: YouTubeRecitationClipView[],
  surah: number
): YouTubeRecitationClipView[] {
  return clips.filter((c) => c.surah === surah);
}

export function buildClipAyahKeys(
  surah: number,
  ayahStart: number,
  ayahEnd: number
): string[] {
  const low = Math.max(1, Math.min(ayahStart, ayahEnd));
  const high = Math.max(low, Math.max(ayahStart, ayahEnd));
  const keys: string[] = [];
  for (let a = low; a <= high; a++) {
    keys.push(`${surah}:${a}`);
  }
  return keys;
}

export interface ResolvedClipPlaybackProgress {
  activeAyah: number;
  completedAyahs: number[];
  reachedEnd: boolean;
}

/**
 * Determine currently recited ayah and passed ayahs at `currentSec`.
 * Uses `ayah_timestamps` (interpolating intermediate ayahs between sparse anchors)
 * or falls back to dividing `(end_sec || durationSec) - start_sec` evenly.
 */
export function resolveActiveAyahFromTime(
  clip: Pick<YouTubeRecitationClip, 'ayah_start' | 'ayah_end' | 'start_sec' | 'end_sec' | 'ayah_timestamps'>,
  currentSec: number,
  durationSec: number
): ResolvedClipPlaybackProgress {
  const low = Math.max(1, Math.floor(clip.ayah_start));
  const high = Math.max(low, Math.floor(clip.ayah_end));
  const count = high - low + 1;
  const startSec = Math.max(0, clip.start_sec ?? 0);
  const rawEnd = clip.end_sec && clip.end_sec > startSec ? clip.end_sec : durationSec;
  const effectiveEnd = rawEnd > startSec ? rawEnd : startSec + count * 10;
  const reachedEnd =
    effectiveEnd > startSec && currentSec >= effectiveEnd - 0.5;

  if (reachedEnd) {
    const allAyahs: number[] = [];
    for (let a = low; a <= high; a++) allAyahs.push(a);
    return {
      activeAyah: high,
      completedAyahs: allAyahs,
      reachedEnd: true,
    };
  }

  // Build sorted anchor points (ayah -> sec) within [low, high]
  const anchorPairs: Array<{ ayah: number; sec: number }> = [];
  if (clip.ayah_timestamps) {
    for (const [k, v] of Object.entries(clip.ayah_timestamps)) {
      const a = Number(k);
      const sec = Number(v);
      if (Number.isInteger(a) && a >= low && a <= high && Number.isFinite(sec) && sec >= 0) {
        anchorPairs.push({ ayah: a, sec });
      }
    }
    anchorPairs.sort((x, y) => x.ayah - y.ayah);
  }

  const ayahStartTimes = new Map<number, number>();
  if (anchorPairs.length > 0) {
    // Ensure anchor coverage from low and through high
    const anchors = [...anchorPairs];
    if (anchors[0].ayah > low) {
      anchors.unshift({ ayah: low, sec: startSec });
    }
    if (anchors[anchors.length - 1].ayah < high) {
      const tailEnd = Math.max(anchors[anchors.length - 1].sec + 5, effectiveEnd - 10);
      anchors.push({ ayah: high, sec: tailEnd });
    }

    for (let i = 0; i < anchors.length; i++) {
      const curr = anchors[i];
      ayahStartTimes.set(curr.ayah, curr.sec);
      if (i + 1 < anchors.length) {
        const next = anchors[i + 1];
        const spanAyahs = next.ayah - curr.ayah;
        const spanSecs = Math.max(0, next.sec - curr.sec);
        for (let step = 1; step < spanAyahs; step++) {
          ayahStartTimes.set(curr.ayah + step, curr.sec + (spanSecs * step) / spanAyahs);
        }
      }
    }
  } else {
    const totalSpan = Math.max(1, effectiveEnd - startSec);
    const perAyah = totalSpan / count;
    for (let i = 0; i < count; i++) {
      ayahStartTimes.set(low + i, startSec + i * perAyah);
    }
  }

  let activeAyah = low;
  for (let a = low; a <= high; a++) {
    const t = ayahStartTimes.get(a) ?? startSec;
    if (currentSec + 0.15 >= t) {
      activeAyah = a;
    } else {
      break;
    }
  }

  const completedAyahs: number[] = [];
  for (let a = low; a < activeAyah; a++) {
    completedAyahs.push(a);
  }

  return {
    activeAyah,
    completedAyahs,
    reachedEnd: false,
  };
}
