import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eye,
  Focus,
  Languages,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadYouTubeIframeApi,
  type YTPlayer,
  YTPlayerState,
} from '../../lib/youtubeIframeApi';
import {
  buildClipAyahKeys,
  resolveActiveAyahFromTime,
  type YouTubeRecitationClipView,
} from '../../lib/ytRecitations';

export type MushafYouTubeFocusMode = 'focused' | 'highlight-full';

interface YouTubeMushafPlayerBarProps {
  clip: YouTubeRecitationClipView;
  surahNameTh: string;
  activeAyah: number;
  focusMode: MushafYouTubeFocusMode;
  showTranslation?: boolean;
  onToggleFocusMode: () => void;
  onToggleTranslation?: () => void;
  onOpenReader?: () => void;
  onEditClip?: () => void;
  onActiveAyahChange: (ayahNumber: number) => void;
  onMarkAyahsRead: (ayahKeys: string[]) => void;
  onToast: (message: string) => void;
  onClose: () => void;
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function YouTubeMushafPlayerBar({
  clip,
  surahNameTh,
  activeAyah,
  focusMode,
  showTranslation = false,
  onToggleFocusMode,
  onToggleTranslation,
  onOpenReader,
  onEditClip,
  onActiveAyahChange,
  onMarkAyahsRead,
  onToast,
  onClose,
}: YouTubeMushafPlayerBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [playerReady, setPlayerReady] = useState(false);
  const [playerState, setPlayerState] = useState<number>(YTPlayerState.UNSTARTED);
  const [currentSec, setCurrentSec] = useState<number>(clip.start_sec ?? 0);
  const [durationSec, setDurationSec] = useState<number>(clip.end_sec ?? 0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const markedAyahsRef = useRef<Set<number>>(new Set());
  const completionReportedRef = useRef<boolean>(false);
  const lastReportedActiveRef = useRef<number>(clip.ayah_start);

  const onActiveAyahChangeRef = useRef(onActiveAyahChange);
  const onMarkAyahsReadRef = useRef(onMarkAyahsRead);
  const onToastRef = useRef(onToast);
  onActiveAyahChangeRef.current = onActiveAyahChange;
  onMarkAyahsReadRef.current = onMarkAyahsRead;
  onToastRef.current = onToast;

  // Reset tracking when switching clip
  useEffect(() => {
    markedAyahsRef.current = new Set();
    completionReportedRef.current = false;
    lastReportedActiveRef.current = clip.ayah_start;
    setCurrentSec(clip.start_sec ?? 0);
    setDurationSec(clip.end_sec ?? 0);
    setPlayerState(YTPlayerState.UNSTARTED);
    setLoadError(null);
  }, [clip.id, clip.ayah_start, clip.start_sec, clip.end_sec]);

  // Monitor online/offline state politely
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setLoadError(null);
    };
    const handleOffline = () => {
      setIsOnline(false);
      onToastRef.current('ขณะนี้ออฟไลน์ — ต้องใช้อินเทอร์เน็ตสำหรับเสียงจาก YouTube');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      handleOffline();
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const markRangeComplete = useCallback(() => {
    if (completionReportedRef.current) return;
    completionReportedRef.current = true;
    const allKeys = buildClipAyahKeys(clip.surah, clip.ayah_start, clip.ayah_end);
    for (let a = clip.ayah_start; a <= clip.ayah_end; a++) {
      markedAyahsRef.current.add(a);
    }
    onMarkAyahsReadRef.current(allKeys);
    onActiveAyahChangeRef.current(clip.ayah_end);
    const label =
      clip.ayah_start === clip.ayah_end
        ? `${clip.surah}:${clip.ayah_start}`
        : `${clip.surah}:${clip.ayah_start}–${clip.ayah_end}`;
    onToastRef.current(`บันทึกอ่านครบช่วง ${label} แล้ว`);
  }, [clip.surah, clip.ayah_start, clip.ayah_end]);

  // Initialize / recreate YT.Player when online & clip changes
  useEffect(() => {
    if (!isOnline || !playerHostRef.current) return;

    let cancelled = false;
    setPlayerReady(false);
    setLoadError(null);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !playerHostRef.current) return;

        // Destroy any prior instance safely before creating new one
        if (playerRef.current) {
          try {
            playerRef.current.destroy();
          } catch {
            // Ignore cleanup errors
          }
          playerRef.current = null;
        }

        // Dedicated mount node so React reconciliation never touches YT's iframe
        const host = playerHostRef.current;
        host.innerHTML = '';
        const targetEl = document.createElement('div');
        host.appendChild(targetEl);

        const origin =
          typeof window !== 'undefined' && window.location.origin.startsWith('http')
            ? window.location.origin
            : undefined;

        const instance = new YT.Player(targetEl, {
          width: 240,
          height: 200,
          videoId: clip.youtube_id,
          playerVars: {
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            enablejsapi: 1,
            ...(origin ? { origin } : {}),
            ...(clip.start_sec && clip.start_sec > 0 ? { start: clip.start_sec } : {}),
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              setPlayerReady(true);
              const d = ev.target.getDuration();
              if (Number.isFinite(d) && d > 0) {
                setDurationSec(clip.end_sec ? Math.min(d, clip.end_sec) : d);
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              setPlayerState(ev.data);
              if (ev.data === YTPlayerState.ENDED) {
                markRangeComplete();
              }
            },
            onError: () => {
              if (cancelled) return;
              setLoadError('ไม่สามารถโหลดวิดีโอ YouTube นี้ได้ในขณะนี้');
            },
          },
        });

        playerRef.current = instance;
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ YouTube Player ได้'
          );
        }
      });

    return () => {
      cancelled = true;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore destroy failure
        }
        playerRef.current = null;
      }
      if (playerHostRef.current) {
        playerHostRef.current.innerHTML = '';
      }
    };
  }, [clip.id, clip.youtube_id, clip.start_sec, clip.end_sec, isOnline, markRangeComplete]);

  // Poll getCurrentTime() every 250ms while playing to sync active ayah & reading progress
  useEffect(() => {
    if (!playerReady || playerState !== YTPlayerState.PLAYING) return;

    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;

      const t = player.getCurrentTime();
      const rawDur = player.getDuration();
      const effectiveDur =
        clip.end_sec && clip.end_sec > (clip.start_sec ?? 0)
          ? clip.end_sec
          : Number.isFinite(rawDur) && rawDur > 0
            ? rawDur
            : durationSec;

      if (Number.isFinite(effectiveDur) && effectiveDur > 0 && effectiveDur !== durationSec) {
        setDurationSec(effectiveDur);
      }

      if (!Number.isFinite(t)) return;
      setCurrentSec(t);

      const resolved = resolveActiveAyahFromTime(clip, t, effectiveDur);

      if (resolved.activeAyah !== lastReportedActiveRef.current) {
        lastReportedActiveRef.current = resolved.activeAyah;
        onActiveAyahChangeRef.current(resolved.activeAyah);
      }

      const newlyCompletedKeys: string[] = [];
      for (const a of resolved.completedAyahs) {
        if (!markedAyahsRef.current.has(a)) {
          markedAyahsRef.current.add(a);
          newlyCompletedKeys.push(`${clip.surah}:${a}`);
        }
      }
      if (newlyCompletedKeys.length > 0) {
        onMarkAyahsReadRef.current(newlyCompletedKeys);
      }

      if (resolved.reachedEnd) {
        markRangeComplete();
        if (clip.end_sec && clip.end_sec > 0) {
          try {
            player.pauseVideo();
          } catch {
            // Ignore pause error
          }
        }
      }
    }, 250);

    return () => {
      window.clearInterval(timer);
    };
  }, [playerReady, playerState, clip, durationSec, markRangeComplete]);

  const handleTogglePlayPause = () => {
    if (!isOnline) {
      onToastRef.current('ขณะนี้ออฟไลน์ — ต้องใช้อินเทอร์เน็ตเพื่อเล่นเสียงจาก YouTube');
      return;
    }
    const player = playerRef.current;
    if (!player) return;
    if (playerState === YTPlayerState.PLAYING) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }
  };

  const handleRestartClip = () => {
    if (!isOnline) {
      onToastRef.current('ขณะนี้ออฟไลน์ — ต้องใช้อินเทอร์เน็ตเพื่อเล่นเสียงจาก YouTube');
      return;
    }
    const player = playerRef.current;
    if (!player) return;
    const startAt = clip.start_sec ?? 0;
    player.seekTo(startAt, true);
    player.playVideo();
    onActiveAyahChange(clip.ayah_start);
  };

  const isPlayingNow = playerState === YTPlayerState.PLAYING;
  const rangeLabel =
    clip.ayah_start === clip.ayah_end
      ? `อายะฮ์ ${clip.ayah_start}`
      : `อายะฮ์ ${clip.ayah_start}–${clip.ayah_end}`;

  return (
    <div
      className="fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-4xl safe-bottom"
      role="region"
      aria-label="ตัวเล่นคลิปอ่านพิเศษ YouTube"
    >
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 shadow-2xl backdrop-blur-md">
        {/* Top Slim Control Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePlayPause}
              disabled={!isOnline || (!playerReady && !loadError)}
              aria-label={isPlayingNow ? 'พักคลิปชั่วคราว' : 'เล่นคลิป'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-xs hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {isPlayingNow ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 ml-0.5" />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Youtube className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                <span className="truncate text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                  {clip.reciter_name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                <span className="font-semibold text-[var(--accent-text)]">
                  {surahNameTh} ({rangeLabel})
                </span>
                <span>• กำลังซิงก์: อายะฮ์ {activeAyah}</span>
                <span>
                  • {formatClock(currentSec)}
                  {durationSec > 0 ? ` / ${formatClock(durationSec)}` : ''}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {onToggleTranslation && (
              <button
                type="button"
                onClick={onToggleTranslation}
                title={showTranslation ? 'ซ่อนคำแปลช่วงคลิป' : 'แสดงคำแปลช่วงคลิป'}
                aria-label={showTranslation ? 'ซ่อนคำแปลช่วงคลิป' : 'แสดงคำแปลช่วงคลิป'}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                  showTranslation
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Languages className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">คำแปล</span>
              </button>
            )}

            {onOpenReader && (
              <button
                type="button"
                onClick={onOpenReader}
                title="ไปหน้าคำแปลและตัฟซีร"
                aria-label="ไปหน้าคำแปลและตัฟซีร"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">ตัฟซีร</span>
              </button>
            )}

            {onEditClip && (
              <button
                type="button"
                onClick={onEditClip}
                title="แก้ไขคลิปนี้"
                aria-label="แก้ไขคลิปนี้"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={handleRestartClip}
              disabled={!isOnline || !playerReady}
              title="เริ่มจากต้นคลิป"
              aria-label="เริ่มจากต้นคลิป"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleFocusMode}
              title={
                focusMode === 'focused'
                  ? 'สลับเป็นแสดงเต็มซูเราะฮ์ (ไฮไลต์ช่วง)'
                  : 'สลับเป็นแสดงเฉพาะช่วงอายะฮ์ในคลิป'
              }
              className={`hidden sm:inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                focusMode === 'focused'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {focusMode === 'focused' ? (
                <>
                  <Focus className="h-3.5 w-3.5" />
                  <span>เฉพาะช่วง</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>เต็มซูเราะฮ์</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'ขยายกล่องวิดีโอ' : 'พับกล่องวิดีโอ'}
              title={collapsed ? 'ขยายกล่องวิดีโอ' : 'พับเก็บกล่องวิดีโอ (ยังเล่นเสียงต่อ)'}
              className="flex h-8 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {collapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span className="hidden xs:inline">แสดงวิดีโอ</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span className="hidden xs:inline">พับเก็บ</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="ออกจากโหมดคลิปพิเศษ"
              title="ปิดตัวเล่นและออกจากโหมดคลิปพิเศษ"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Collapsible Body: keeps 240x200 YT player mounted when collapsed so iPadOS/Android audio keeps playing */}
        <div
          className={
            collapsed
              ? 'pointer-events-none fixed bottom-0 right-0 -z-10 h-[200px] w-[240px] opacity-0'
              : 'border-t border-[var(--border-color)] px-3 py-3'
          }
        >
          {!isOnline ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-[var(--text-primary)]">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <div className="font-bold">ขณะนี้ออฟไลน์</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  ต้องเชื่อมต่ออินเทอร์เน็ตเพื่อเล่นเสียงจาก YouTube แต่คุณยังอ่านมุศฮัฟช่วงอายะฮ์นี้ได้ตามปกติ
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-3">
              {/* Strictly >= 220px x 200px per YouTube IFrame policy */}
              <div
                ref={playerHostRef}
                className="h-[200px] w-[240px] min-h-[200px] min-w-[220px] shrink-0 overflow-hidden rounded-xl border border-[var(--border-color)] bg-black"
              />

              <div className="min-w-0 flex-1 space-y-2 text-xs text-[var(--text-secondary)]">
                {loadError ? (
                  <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 font-medium text-[var(--danger)]">
                    {loadError}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2.5 space-y-1">
                    <div className="font-semibold text-[var(--text-primary)]">
                      {clip.tag}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      ระบบจะเลื่อนไฮไลต์และบันทึกสถิติการอ่านให้อัตโนมัติตามอายะฮ์ที่ฟังถึง
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
