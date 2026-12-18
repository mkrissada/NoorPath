import type { YouTubeRecitationClip, YouTubeRecitationCue } from '../types/models.ts';

export type { YouTubeRecitationClip, YouTubeRecitationCue };

export const CUSTOM_YT_CLIPS_STORAGE_KEY = 'np_custom_yt_clips';
export const SEED_YT_CLIPS_CACHE_KEY = 'np_seed_yt_clips_cache';

export const DEFAULT_AUDIO_RECITER_NAMES: readonly string[] = [
  'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์',
  'เชค อะห์มัด บิน อะลี อัล-หุซัยฟีย์',
  'เชค มิชารี รอชิด อัล-อะฟาซีย์',
  'เชค มะหฺมูด เคาะลีล อัล-ฮุศอรีย์',
  'เชค ยาซิร อัด-เดาซะรีย์',
  'เชค อับดุรเราะห์มาน อัล-เอาซีย์',
  'เชค เราะอ์ด อัล-กุรดี',
];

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

export function normalizeReciterName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'ไม่ระบุชื่อกอรี';
  const stripped = trimmed.replace(/\s*\([A-Za-z0-9\s.'-]+\)\s*$/, '').trim();
  if (stripped && DEFAULT_AUDIO_RECITER_NAMES.includes(stripped)) {
    return stripped;
  }
  return trimmed;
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
      ? normalizeReciterName(obj.reciter_name)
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

  const recitationTimeline = normalizeRecitationTimeline(
    obj.recitation_timeline,
    ayahStart,
    ayahEnd
  );

  const rawStartWord =
    typeof obj.start_word === 'number' && Number.isFinite(obj.start_word) && obj.start_word >= 0
      ? Math.floor(obj.start_word)
      : undefined;
  let endWord =
    typeof obj.end_word === 'number' && Number.isFinite(obj.end_word) && obj.end_word >= 1
      ? Math.floor(obj.end_word)
      : undefined;
  const startWord =
    rawStartWord !== undefined && (rawStartWord > 0 || endWord !== undefined)
      ? rawStartWord
      : undefined;
  if (
    ayahStart === ayahEnd &&
    startWord !== undefined &&
    endWord !== undefined &&
    endWord <= startWord
  ) {
    endWord = undefined;
  }

  let customTranslations: Record<string, string> | undefined;
  if (obj.custom_translations && typeof obj.custom_translations === 'object') {
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj.custom_translations as Record<string, unknown>)) {
      const aNum = Number(k);
      if (
        Number.isInteger(aNum) &&
        aNum >= ayahStart &&
        aNum <= ayahEnd &&
        typeof v === 'string' &&
        v.trim()
      ) {
        cleaned[String(aNum)] = v.trim();
      }
    }
    if (Object.keys(cleaned).length > 0) {
      customTranslations = cleaned;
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
    ...(recitationTimeline ? { recitation_timeline: recitationTimeline } : {}),
    ...(startWord !== undefined ? { start_word: startWord } : {}),
    ...(endWord !== undefined ? { end_word: endWord } : {}),
    ...(customTranslations ? { custom_translations: customTranslations } : {}),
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

export function buildClipAyahNumbers(
  ayahStart: number,
  ayahEnd: number
): number[] {
  const low = Math.max(1, Math.floor(Math.min(ayahStart, ayahEnd)));
  const high = Math.max(low, Math.floor(Math.max(ayahStart, ayahEnd)));
  const out: number[] = [];
  for (let a = low; a <= high; a++) {
    out.push(a);
  }
  return out;
}

export function normalizeRecitationTimeline(
  raw: unknown,
  ayahStart: number,
  ayahEnd: number
): YouTubeRecitationCue[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const low = Math.max(1, Math.floor(ayahStart));
  const high = Math.max(low, Math.floor(ayahEnd));

  const valid: YouTubeRecitationCue[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const secRaw = Number(rec.sec);
    const ayahRaw = Number(rec.ayah);
    if (!Number.isFinite(secRaw) || secRaw < 0) continue;
    if (!Number.isInteger(ayahRaw) || ayahRaw < low || ayahRaw > high) continue;
    valid.push({
      sec: Math.round(secRaw * 10) / 10,
      ayah: ayahRaw,
    });
  }

  if (valid.length === 0) return undefined;

  // Sort ascending by sec, deduplicating identical seconds (keep latest entry)
  const dedupedBySec = new Map<number, YouTubeRecitationCue>();
  for (const cue of valid) {
    dedupedBySec.set(cue.sec, cue);
  }
  return Array.from(dedupedBySec.values()).sort((a, b) => a.sec - b.sec);
}

export function upsertTimelineCue(
  timeline: YouTubeRecitationCue[],
  sec: number,
  ayah: number
): YouTubeRecitationCue[] {
  const safeSec = Math.max(0, Math.round(sec * 10) / 10);
  const safeAyah = Math.max(1, Math.floor(ayah));
  const filtered = timeline.filter((c) => Math.abs(c.sec - safeSec) >= 0.3);
  filtered.push({ sec: safeSec, ayah: safeAyah });
  filtered.sort((a, b) => a.sec - b.sec);
  return filtered;
}

export function computeAyahWordWeights(
  ayahs: Array<{ number: number; arabic: string }>,
  ayahStart: number,
  ayahEnd: number
): Record<number, number> {
  const low = Math.max(1, Math.floor(ayahStart));
  const high = Math.max(low, Math.floor(ayahEnd));
  const weights: Record<number, number> = {};
  for (const a of ayahs) {
    if (a.number < low || a.number > high) continue;
    const stripped = a.arabic
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    weights[a.number] = Math.max(8, stripped.length);
  }
  return weights;
}

export function expandRecitationTimeline(
  timelineCues: YouTubeRecitationCue[],
  options: {
    ayahStart: number;
    ayahEnd: number;
    startSec: number;
    effectiveEnd: number;
    ayahWeights?: Record<number, number>;
  }
): YouTubeRecitationCue[] {
  const low = Math.max(1, Math.floor(options.ayahStart));
  const high = Math.max(low, Math.floor(options.ayahEnd));
  const startSec = Math.max(0, options.startSec);
  const effectiveEnd = Math.max(startSec + 1, options.effectiveEnd);
  if (timelineCues.length === 0) return [];

  const getWeight = (ayah: number): number => {
    const w = options.ayahWeights?.[ayah];
    return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : 1;
  };

  const pushWeightedSpan = (
    out: YouTubeRecitationCue[],
    fromAyah: number,
    toAyah: number,
    fromSec: number,
    toSec: number,
    includeEndAyah: boolean
  ) => {
    const lastAyah = includeEndAyah ? toAyah : toAyah - 1;
    if (lastAyah < fromAyah) return;
    let totalWeight = 0;
    for (let a = fromAyah; a <= lastAyah; a++) {
      totalWeight += getWeight(a);
    }
    const spanSec = Math.max(0, toSec - fromSec);
    let cursor = fromSec;
    for (let a = fromAyah; a <= lastAyah; a++) {
      out.push({ sec: cursor, ayah: a });
      cursor += totalWeight > 0 ? (spanSec * getWeight(a)) / totalWeight : 0;
    }
  };

  const expanded: YouTubeRecitationCue[] = [];

  // 1) Leading gap: automatically start at ayahStart from startSec up to first explicit cue
  const first = timelineCues[0];
  if (first.ayah > low && first.sec > startSec + 0.2) {
    pushWeightedSpan(expanded, low, first.ayah, startSec, first.sec, false);
  }

  // 2) Explicit cues + interpolate skipped forward spans; preserve repeats & rewinds verbatim
  for (let i = 0; i < timelineCues.length - 1; i++) {
    const curr = timelineCues[i];
    const next = timelineCues[i + 1];
    if (next.ayah > curr.ayah + 1 && next.sec > curr.sec) {
      pushWeightedSpan(expanded, curr.ayah, next.ayah, curr.sec, next.sec, false);
    } else {
      expanded.push({ sec: curr.sec, ayah: curr.ayah });
    }
  }

  // 3) Trailing gap: continue automatically from last explicit cue through ayahEnd
  const last = timelineCues[timelineCues.length - 1];
  if (last.ayah < high && effectiveEnd > last.sec + 0.5) {
    pushWeightedSpan(expanded, last.ayah, high, last.sec, effectiveEnd, true);
  } else {
    expanded.push({ sec: last.sec, ayah: last.ayah });
  }

  return expanded;
}

export interface ResolvedClipPlaybackProgress {
  activeAyah: number;
  completedAyahs: number[];
  reachedEnd: boolean;
}

/**
 * Determine currently recited ayah and passed ayahs at `currentSec`.
 * Priority:
 * 1) `recitation_timeline` hybrid expansion (exact cues + repeats/rewinds, auto-filling gaps)
 * 2) `ayah_timestamps` sparse anchor interpolation
 * 3) Proportional pacing weighted by `ayahWeights` (or uniform if omitted)
 */
export function resolveActiveAyahFromTime(
  clip: Pick<
    YouTubeRecitationClip,
    'ayah_start' | 'ayah_end' | 'start_sec' | 'end_sec' | 'ayah_timestamps' | 'recitation_timeline'
  >,
  currentSec: number,
  durationSec: number,
  ayahWeights?: Record<number, number>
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

  // Priority 1: Hybrid timeline (explicit cues + repeats/rewinds + auto-filled leading/middle/trailing spans)
  const rawTimelineCues = normalizeRecitationTimeline(clip.recitation_timeline, low, high);
  if (rawTimelineCues && rawTimelineCues.length > 0) {
    const timelineCues = expandRecitationTimeline(rawTimelineCues, {
      ayahStart: low,
      ayahEnd: high,
      startSec,
      effectiveEnd,
      ayahWeights,
    });
    let activeIdx = 0;
    for (let i = 0; i < timelineCues.length; i++) {
      if (currentSec + 0.15 >= timelineCues[i].sec) {
        activeIdx = i;
      } else {
        break;
      }
    }
    const activeAyah = timelineCues[activeIdx].ayah;
    const completedSet = new Set<number>();
    for (let i = 0; i < activeIdx; i++) {
      const a = timelineCues[i].ayah;
      if (a !== activeAyah) completedSet.add(a);
    }
    return {
      activeAyah,
      completedAyahs: Array.from(completedSet).sort((x, y) => x - y),
      reachedEnd: false,
    };
  }

  // Priority 2: Build sorted anchor points (ayah -> sec) within [low, high]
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
    let totalWeight = 0;
    if (ayahWeights) {
      for (let a = low; a <= high; a++) {
        const w = ayahWeights[a];
        if (typeof w === 'number' && Number.isFinite(w) && w > 0) {
          totalWeight += w;
        }
      }
    }

    if (ayahWeights && totalWeight > 0) {
      let cursor = startSec;
      for (let a = low; a <= high; a++) {
        ayahStartTimes.set(a, cursor);
        const w = ayahWeights[a];
        const validW = typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : totalWeight / count;
        cursor += (totalSpan * validW) / totalWeight;
      }
    } else {
      const perAyah = totalSpan / count;
      for (let i = 0; i < count; i++) {
        ayahStartTimes.set(low + i, startSec + i * perAyah);
      }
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

export function buildYouTubeReciterOptions(
  audioReciters: Array<{ nameTh: string }>,
  clips: Array<{ reciter_name: string }>
): { audioReciterNames: string[]; extraReciterNames: string[] } {
  const sourceAudio =
    audioReciters.length > 0
      ? audioReciters.map((r) => r.nameTh)
      : [...DEFAULT_AUDIO_RECITER_NAMES];

  const audioSeen = new Set<string>();
  const audioReciterNames: string[] = [];
  for (const raw of sourceAudio) {
    const name = raw.trim();
    if (!name || audioSeen.has(name)) continue;
    audioSeen.add(name);
    audioReciterNames.push(name);
  }

  const extraSeen = new Set<string>();
  const extraReciterNames: string[] = [];
  for (const c of clips) {
    const rawName = c.reciter_name?.trim() ?? '';
    if (!rawName) continue;
    const name = normalizeReciterName(rawName);
    if (!name || name === 'ไม่ระบุชื่อกอรี') continue;
    if (audioSeen.has(name) || extraSeen.has(name)) continue;
    extraSeen.add(name);
    extraReciterNames.push(name);
  }

  return { audioReciterNames, extraReciterNames };
}

export function buildReciterFilterList(
  clips: Array<{ reciter_name: string }>,
  audioReciters: Array<{ nameTh: string }> = []
): Array<{ reciterName: string; count: number; hasAudio: boolean }> {
  const counts = new Map<string, number>();
  const appearanceIdx = new Map<string, number>();

  for (const c of clips) {
    const name = normalizeReciterName(c.reciter_name ?? '');
    if (!counts.has(name)) {
      appearanceIdx.set(name, appearanceIdx.size);
      counts.set(name, 0);
    }
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  const catalogNames =
    audioReciters.length > 0
      ? audioReciters.map((r) => normalizeReciterName(r.nameTh)).filter(Boolean)
      : [...DEFAULT_AUDIO_RECITER_NAMES];
  const catalogOrder = new Map<string, number>();
  catalogNames.forEach((name, idx) => {
    if (!catalogOrder.has(name)) catalogOrder.set(name, idx);
  });

  const out: Array<{ reciterName: string; count: number; hasAudio: boolean }> = [];
  for (const [reciterName, count] of counts.entries()) {
    out.push({
      reciterName,
      count,
      hasAudio: catalogOrder.has(reciterName),
    });
  }

  out.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.hasAudio !== b.hasAudio) return a.hasAudio ? -1 : 1;
    if (a.hasAudio && b.hasAudio) {
      return (catalogOrder.get(a.reciterName) ?? 0) - (catalogOrder.get(b.reciterName) ?? 0);
    }
    return (appearanceIdx.get(a.reciterName) ?? 0) - (appearanceIdx.get(b.reciterName) ?? 0);
  });

  return out;
}

export function filterYouTubeClips(
  clips: YouTubeRecitationClipView[],
  options: {
    reciter?: string;
    query?: string;
    surahsByNum?: Map<
      number,
      { number: number; nameTh: string; nameEn: string; nameAr: string; meaningTh: string }
    >;
  }
): YouTubeRecitationClipView[] {
  const reciterFilter = options.reciter && options.reciter !== 'ALL' ? options.reciter : null;
  const q = options.query?.trim().toLowerCase() ?? '';

  return clips.filter((clip) => {
    if (reciterFilter && normalizeReciterName(clip.reciter_name) !== reciterFilter) {
      return false;
    }
    if (!q) return true;

    const sMeta = options.surahsByNum?.get(clip.surah);
    const rangeText =
      clip.ayah_start === clip.ayah_end
        ? `${clip.ayah_start}`
        : `${clip.ayah_start}-${clip.ayah_end} ${clip.ayah_start}–${clip.ayah_end}`;
    const haystack = [
      normalizeReciterName(clip.reciter_name),
      clip.reciter_name,
      clip.tag,
      String(clip.surah),
      `${clip.surah}:${clip.ayah_start}`,
      rangeText,
      sMeta?.nameTh ?? '',
      sMeta?.nameEn ?? '',
      sMeta?.nameAr ?? '',
      sMeta?.meaningTh ?? '',
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

export function parseAndValidateAyahRange(
  startRaw: string,
  endRaw: string,
  maxAyah: number
): { ok: true; ayahStart: number; ayahEnd: number } | { ok: false; error: string } {
  const safeMax = Math.max(1, Math.floor(maxAyah));
  const sTrim = startRaw.trim();
  const eTrim = endRaw.trim();

  let ayahStart = 1;
  if (sTrim !== '') {
    if (!/^\d+$/.test(sTrim)) {
      return { ok: false, error: `อายะฮ์เริ่มต้นต้องอยู่ระหว่าง 1 ถึง ${safeMax}` };
    }
    ayahStart = Number.parseInt(sTrim, 10);
    if (!Number.isFinite(ayahStart) || ayahStart < 1 || ayahStart > safeMax) {
      return { ok: false, error: `อายะฮ์เริ่มต้นต้องอยู่ระหว่าง 1 ถึง ${safeMax}` };
    }
  }

  let ayahEnd = ayahStart;
  if (eTrim !== '') {
    if (!/^\d+$/.test(eTrim)) {
      return {
        ok: false,
        error: `อายะฮ์สิ้นสุดต้องไม่เกิน ${safeMax} (จำนวนอายะฮ์ของซูเราะฮ์นี้)`,
      };
    }
    ayahEnd = Number.parseInt(eTrim, 10);
    if (!Number.isFinite(ayahEnd) || ayahEnd < ayahStart) {
      return {
        ok: false,
        error: `อายะฮ์สิ้นสุดต้องไม่น้อยกว่าอายะฮ์เริ่มต้น (${ayahStart})`,
      };
    }
    if (ayahEnd > safeMax) {
      return {
        ok: false,
        error: `อายะฮ์สิ้นสุดต้องไม่เกิน ${safeMax} (จำนวนอายะฮ์ของซูเราะฮ์นี้)`,
      };
    }
  }

  return { ok: true, ayahStart, ayahEnd };
}

export function hasClipPartialAyah(
  clip: Pick<YouTubeRecitationClip, 'start_word' | 'end_word'>
): boolean {
  return Boolean(
    (clip.start_word !== undefined && clip.start_word > 0) ||
      clip.end_word !== undefined
  );
}

export interface AyahWordSliceBounds {
  startWord: number;
  endWord: number;
  isPartial: boolean;
  includeEndMarker: boolean;
}

export function getClipAyahWordBounds(
  clip: Pick<YouTubeRecitationClip, 'ayah_start' | 'ayah_end' | 'start_word' | 'end_word'>,
  ayahNumber: number,
  totalWordsInAyah: number
): AyahWordSliceBounds {
  const total = Math.max(0, Math.floor(totalWordsInAyah));
  if (total === 0) {
    return {
      startWord: 0,
      endWord: 0,
      isPartial: false,
      includeEndMarker: true,
    };
  }

  let startWord = 0;
  if (ayahNumber === clip.ayah_start && clip.start_word !== undefined) {
    startWord = Math.max(0, Math.min(total - 1, Math.floor(clip.start_word)));
  }

  let endWord = total;
  if (ayahNumber === clip.ayah_end && clip.end_word !== undefined) {
    endWord = Math.max(startWord + 1, Math.min(total, Math.floor(clip.end_word)));
  }

  return {
    startWord,
    endWord,
    isPartial: startWord > 0 || endWord < total,
    includeEndMarker: endWord >= total,
  };
}

export function splitTextByHighlight(
  fullText: string,
  excerpt?: string
): { before: string; match: string; after: string } | null {
  if (!excerpt) return null;
  const cleaned = excerpt
    .trim()
    .replace(/^(?:\.{3}|…)+\s*/, '')
    .replace(/\s*(?:\.{3}|…)+$/, '')
    .trim();
  if (!cleaned) return null;
  const idx = fullText.indexOf(cleaned);
  if (idx === -1) return null;
  return {
    before: fullText.slice(0, idx),
    match: fullText.slice(idx, idx + cleaned.length),
    after: fullText.slice(idx + cleaned.length),
  };
}

export function parseClipTimeToSeconds(
  raw: string
): { ok: true; seconds: number | undefined } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { ok: true, seconds: undefined };
  }

  const hmsMatch = /^(\d+):(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  if (hmsMatch) {
    const h = Number.parseInt(hmsMatch[1], 10);
    const m = Number.parseInt(hmsMatch[2], 10);
    const s = Number.parseInt(hmsMatch[3], 10);
    if (m >= 60 || s >= 60) {
      return {
        ok: false,
        error: 'นาทีและวินาทีต้องน้อยกว่า 60 (รูปแบบ hh:mm:ss หรือ mm:ss)',
      };
    }
    return { ok: true, seconds: h * 3600 + m * 60 + s };
  }

  const msMatch = /^(\d+):(\d{1,2})$/.exec(trimmed);
  if (msMatch) {
    const m = Number.parseInt(msMatch[1], 10);
    const s = Number.parseInt(msMatch[2], 10);
    if (s >= 60) {
      return {
        ok: false,
        error: 'วินาทีต้องน้อยกว่า 60 (รูปแบบ hh:mm:ss หรือ mm:ss)',
      };
    }
    return { ok: true, seconds: m * 60 + s };
  }

  const secMatch = /^(\d+)$/.exec(trimmed);
  if (secMatch) {
    return { ok: true, seconds: Number.parseInt(secMatch[1], 10) };
  }

  return {
    ok: false,
    error: 'รูปแบบเวลาไม่ถูกต้อง กรุณากรอกเป็น hh:mm:ss หรือ mm:ss (เช่น 00:01:30 หรือ 01:30)',
  };
}

export function formatSecondsToClipTime(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '';
  }
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function normalizeSurahToken(value: string): string {
  return value.toLowerCase().replace(/[-'’\s]+/g, '');
}

export function filterSurahsByQuery<
  T extends { number: number; nameTh: string; nameEn: string; nameAr?: string; meaningTh?: string }
>(surahs: T[], query: string): T[] {
  const trimmed = query.trim();
  if (!trimmed) return surahs;

  const qLower = trimmed.toLowerCase();
  const qNorm = normalizeSurahToken(trimmed);
  const isDigits = /^\d+$/.test(trimmed);

  const matched = surahs.filter((s) => {
    if (String(s.number).includes(trimmed)) return true;
    const thLower = s.nameTh.toLowerCase();
    const enLower = s.nameEn.toLowerCase();
    if (thLower.includes(qLower) || enLower.includes(qLower)) return true;
    if (qNorm !== '') {
      if (
        normalizeSurahToken(s.nameTh).includes(qNorm) ||
        normalizeSurahToken(s.nameEn).includes(qNorm)
      ) {
        return true;
      }
    }
    if ((s.nameAr ?? '').includes(trimmed)) return true;
    if ((s.meaningTh ?? '').toLowerCase().includes(qLower)) return true;
    return false;
  });

  if (!isDigits) return matched;

  return [...matched].sort((a, b) => {
    const aNum = String(a.number);
    const bNum = String(b.number);
    const aExact = aNum === trimmed ? 0 : aNum.startsWith(trimmed) ? 1 : 2;
    const bExact = bNum === trimmed ? 0 : bNum.startsWith(trimmed) ? 1 : 2;
    if (aExact !== bExact) return aExact - bExact;
    return a.number - b.number;
  });
}

export interface ArabicLineEstimateOptions {
  containerWidth?: number;
  fontSize?: number;
  includeEndMarker?: boolean;
  includeLeadingSpace?: boolean;
}

export function estimateArabicAyahLines(
  arabicText: string,
  options: ArabicLineEstimateOptions = {}
): number {
  const stripped = arabicText
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const markerChars = options.includeEndMarker === false ? 1.0 : 2.5;
  const leadingSpaceChars = options.includeLeadingSpace ? 1.0 : 0;
  const effectiveChars = stripped.length + markerChars + leadingSpaceChars;

  const safeWidth =
    options.containerWidth && options.containerWidth > 0 ? options.containerWidth : 680;
  const safeFontSize = Math.max(
    16,
    options.fontSize && options.fontSize > 0 ? options.fontSize : 28
  );
  const charsPerLine = Math.max(12, safeWidth / (safeFontSize * 0.5));

  return effectiveChars / charsPerLine;
}

export interface ClipAyahChunkItem<T> {
  ayahNumber: number;
  visibleArabicText: string;
  includeEndMarker?: boolean;
  data: T;
}

export interface ClipAyahChunk<T> {
  ayahs: T[];
  ayahNumbers: number[];
  estimatedLines: number;
}

export function groupClipAyahsIntoTranslationChunks<T>(
  items: ClipAyahChunkItem<T>[],
  options: {
    containerWidth?: number;
    fontSize?: number;
    maxLines?: number;
  } = {}
): ClipAyahChunk<T>[] {
  const maxLines = options.maxLines ?? 2;
  const chunks: ClipAyahChunk<T>[] = [];
  let currentItems: ClipAyahChunkItem<T>[] = [];
  let accumulatedLines = 0;

  for (const item of items) {
    const lines = estimateArabicAyahLines(item.visibleArabicText, {
      containerWidth: options.containerWidth,
      fontSize: options.fontSize,
      includeEndMarker: item.includeEndMarker,
      includeLeadingSpace: currentItems.length > 0,
    });
    currentItems.push(item);
    accumulatedLines += lines;

    if (accumulatedLines > maxLines) {
      chunks.push({
        ayahs: currentItems.map((i) => i.data),
        ayahNumbers: currentItems.map((i) => i.ayahNumber),
        estimatedLines: accumulatedLines,
      });
      currentItems = [];
      accumulatedLines = 0;
    }
  }

  if (currentItems.length > 0) {
    chunks.push({
      ayahs: currentItems.map((i) => i.data),
      ayahNumbers: currentItems.map((i) => i.ayahNumber),
      estimatedLines: accumulatedLines,
    });
  }

  return chunks;
}

export function formatClipTranslationReference(
  surah: number,
  ayahNumbers: number[]
): string {
  const uniqueSorted = Array.from(
    new Set(
      ayahNumbers
        .filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 1)
        .map((n) => Math.floor(n))
    )
  ).sort((a, b) => a - b);
  if (uniqueSorted.length === 0) return '';
  const first = uniqueSorted[0];
  const last = uniqueSorted[uniqueSorted.length - 1];
  return first === last ? `(${surah}:${first})` : `(${surah}:${first}-${last})`;
}

export function getTimelineCueRelation(
  cues: YouTubeRecitationCue[],
  index: number
): 'start' | 'next' | 'repeat' | 'rewind' {
  if (index <= 0 || index >= cues.length) return 'start';
  const curr = cues[index].ayah;
  const prev = cues[index - 1].ayah;
  if (curr === prev) return 'repeat';
  if (curr < prev) return 'rewind';
  return 'next';
}
