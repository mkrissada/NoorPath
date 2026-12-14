import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  type AudioEnhancerController,
  configureAudioSessionPlayback,
  createAudioEnhancerController,
  DEFAULT_NON_CORS_HOSTS,
  extractUrlHostname,
  isSameOriginUrl,
  loadRadioEqEnabled,
  saveRadioEqEnabled,
  shouldUseDirectAudio,
} from '../lib/audioEnhancer';
import { getAudioCatalog, getDataFileUrl } from '../lib/dataLoader';
import {
  buildSheikhMissingSurahFallbackReason,
  buildSheikhTrackFallbackReason,
  getSheikhFallbackReciterConfig,
  getSheikhFallbackSurahUrl,
  isTrackSegmentComplete,
  padSurah3,
  SHEIKH_FALLBACK_RECITER_ID,
  SHEIKH_PRIMARY_RECITER_ID,
} from '../lib/sheikhFallbackAudio';
import type { ReciterConfig, SheikhManifest, SheikhTrack } from '../types/models';
import { useApp } from './AppContext';

export interface HifzLoopConfig {
  surah: number;
  startAyah: number;
  endAyah: number;
  repeatPerAyah: number; // 0 = infinite loop on single ayah
  pauseSec: number;
  reciterId?: string;
}

interface HifzLoopRuntime extends HifzLoopConfig {
  active: boolean;
  currentRepeat: number;
  isWaitingPause: boolean;
}

interface ABLoopState {
  pointA: number | null;
  pointB: number | null;
  enabled: boolean;
}

interface AudioContextValue {
  reciters: ReciterConfig[];
  sheikhManifest: SheikhManifest | null;
  activeReciterId: string;
  setActiveReciterId: (id: string) => void;
  switchReciter: (id: string) => void;
  effectiveReciter: ReciterConfig | null;
  fallbackReason: string | null;
  radioEqEnabled: boolean;
  setRadioEqEnabled: (enabled: boolean) => void;
  toggleRadioEq: () => void;
  enhancerBypassedReason: string | null;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  audioError: string | null;
  currentTime: number;
  duration: number;
  playbackRate: number;
  setPlaybackRate: (rate: number) => void;
  currentSurah: number | null;
  currentAyah: number | null;
  currentTrack: SheikhTrack | null;
  abLoop: ABLoopState;
  setPointA: () => void;
  setPointB: () => void;
  toggleABLoop: () => void;
  clearABLoop: () => void;
  hifzLoop: HifzLoopRuntime | null;
  startHifzRangeLoop: (cfg: HifzLoopConfig) => void;
  stopHifzLoop: () => void;
  sleepRemainingSec: number | null;
  setSleepTimer: (minutes: number | null) => void;
  playSurah: (surahNumber: number, preferredReciterId?: string, trackId?: string) => void;
  playAyah: (surahNumber: number, ayahNumber: number, preferredReciterId?: string) => void;
  togglePlayPause: () => void;
  stopPlayback: () => void;
  seekTo: (seconds: number) => void;
  skipNext: () => void;
  skipPrev: () => void;
}

const BYPASS_REASON_TEXT =
  'โหมดเสียงนุ่มพักชั่วคราวสำหรับเซิร์ฟเวอร์นี้ (ไม่รองรับ CORS) — เล่นเสียงปกติ';

const AudioContext = createContext<AudioContextValue | null>(null);

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const { settings, surahsIndex, updateSettings } = useApp();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const enhancedAudioRef = useRef<HTMLAudioElement | null>(null);
  const directAudioRef = useRef<HTMLAudioElement | null>(null);
  const enhancerRef = useRef<AudioEnhancerController | null>(null);
  if (!enhancerRef.current) {
    enhancerRef.current = createAudioEnhancerController();
  }
  const nonCorsHostsRef = useRef<Set<string>>(new Set(DEFAULT_NON_CORS_HOSTS));
  const pendingFallbackDirectRef = useRef<{ url: string; startSec?: number } | null>(null);
  const playRequestIdRef = useRef(0);
  const pauseTimerRef = useRef<number | null>(null);
  const segmentSwitchingRef = useRef(false);

  const [reciters, setReciters] = useState<ReciterConfig[]>([]);
  const [sheikhManifest, setSheikhManifest] = useState<SheikhManifest | null>(null);

  const [activeReciterId, setActiveReciterIdState] = useState<string>(settings.primaryReciterId);
  const [effectiveReciterId, setEffectiveReciterId] = useState<string>(settings.primaryReciterId);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [radioEqEnabled, setRadioEqEnabledState] = useState<boolean>(() => loadRadioEqEnabled());
  const [enhancerBypassedReason, setEnhancerBypassedReason] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(1);

  const [currentSurah, setCurrentSurah] = useState<number | null>(null);
  const [currentAyah, setCurrentAyah] = useState<number | null>(null);
  const [currentTrack, setCurrentTrack] = useState<SheikhTrack | null>(null);

  const [abLoop, setAbLoop] = useState<ABLoopState>({
    pointA: null,
    pointB: null,
    enabled: false,
  });

  const [hifzLoop, setHifzLoop] = useState<HifzLoopRuntime | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // Refs to keep event handlers fresh
  const stateRef = useRef({
    reciters,
    sheikhManifest,
    surahsIndex,
    activeReciterId,
    effectiveReciterId,
    fallbackReason,
    radioEqEnabled,
    isPlaying,
    isLoadingAudio,
    currentSurah,
    currentAyah,
    currentTrack,
    abLoop,
    hifzLoop,
    playbackRate,
    settings,
  });
  stateRef.current = {
    reciters,
    sheikhManifest,
    surahsIndex,
    activeReciterId,
    effectiveReciterId,
    fallbackReason,
    radioEqEnabled,
    isPlaying,
    isLoadingAudio,
    currentSurah,
    currentAyah,
    currentTrack,
    abLoop,
    hifzLoop,
    playbackRate,
    settings,
  };

  useEffect(() => {
    setActiveReciterIdState(settings.primaryReciterId);
  }, [settings.primaryReciterId]);

  useEffect(() => {
    getAudioCatalog()
      .then((cat) => {
        setReciters(cat.reciters);
        setSheikhManifest(cat.sheikhManifest);
      })
      .catch(() => {
        // Handled cleanly in UI
      });
  }, []);

  const clearPauseTimer = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  }, []);

  const setActiveReciterId = useCallback(
    (id: string) => {
      setActiveReciterIdState(id);
      updateSettings({ primaryReciterId: id });
    },
    [updateSettings]
  );

  const getReciterById = useCallback(
    (id: string): ReciterConfig | undefined =>
      stateRef.current.reciters.find((r) => r.id === id),
    []
  );

  const resolveAyahReciter = useCallback(
    (preferredId?: string): { reciter: ReciterConfig | null; reason: string | null } => {
      const targetId = preferredId ?? stateRef.current.activeReciterId;
      const candidate = getReciterById(targetId);
      if (candidate && candidate.mode === 'ayah') {
        return { reciter: candidate, reason: null };
      }
      const configuredFallback = getReciterById(stateRef.current.settings.fallbackReciterId);
      const fallback =
        (configuredFallback && configuredFallback.mode === 'ayah' ? configuredFallback : undefined) ??
        stateRef.current.reciters.find((r) => r.mode === 'ayah') ??
        null;
      return {
        reciter: fallback,
        reason:
          `${candidate?.nameTh ?? 'นักอ่านที่เลือก'} เป็นไฟล์เสียงรวมรายซูเราะฮ์ จึงสลับใช้นักอ่านสำรองสำหรับเล่น/วนลูปรายอายะฮ์ชั่วคราว`,
      };
    },
    [getReciterById]
  );

  const setRadioEqEnabled = useCallback((enabled: boolean) => {
    setRadioEqEnabledState(enabled);
    saveRadioEqEnabled(enabled);
    const enhanced = enhancedAudioRef.current;
    if (enhanced) {
      enhancerRef.current?.setEnabled(enhanced, enabled);
    }
    if (enabled && audioRef.current === directAudioRef.current && audioRef.current?.src) {
      setEnhancerBypassedReason(BYPASS_REASON_TEXT);
    } else if (!enabled) {
      setEnhancerBypassedReason(null);
    }
  }, []);

  const toggleRadioEq = useCallback(() => {
    setRadioEqEnabled(!stateRef.current.radioEqEnabled);
  }, [setRadioEqEnabled]);

  const playOnDirectElement = useCallback(
    async (
      chosenUrl: string,
      startSec: number | undefined,
      reqId: number,
      showBypassNote: boolean
    ): Promise<void> => {
      const directAudio = directAudioRef.current;
      const enhancedAudio = enhancedAudioRef.current;
      if (!directAudio || playRequestIdRef.current !== reqId) return;

      if (enhancedAudio && !enhancedAudio.paused) {
        enhancedAudio.pause();
      }
      pendingFallbackDirectRef.current = null;
      audioRef.current = directAudio;
      setEnhancerBypassedReason(
        showBypassNote && stateRef.current.radioEqEnabled ? BYPASS_REASON_TEXT : null
      );

      if (directAudio.src !== chosenUrl) {
        directAudio.src = chosenUrl;
      }
      if (typeof startSec === 'number' && Number.isFinite(startSec)) {
        directAudio.currentTime = Math.max(0, startSec);
      }
      directAudio.playbackRate = stateRef.current.playbackRate;

      try {
        await directAudio.play();
        if (playRequestIdRef.current === reqId) {
          setAudioError(null);
          setIsPlaying(true);
        }
      } catch (err) {
        if (playRequestIdRef.current !== reqId) return;
        const msg = err instanceof Error ? err.message : 'ไม่สามารถเล่นเสียงได้';
        if (!msg.toLowerCase().includes('abort')) {
          setAudioError('เล่นเสียงไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อหรือลองใหม่อีกครั้ง');
        }
        setIsPlaying(false);
      } finally {
        if (playRequestIdRef.current === reqId) {
          setIsLoadingAudio(false);
        }
      }
    },
    []
  );

  const loadAndPlayUrl = useCallback(
    async (url: string, options?: { fallbackRemoteUrl?: string; startSec?: number }) => {
      const enhancedAudio = enhancedAudioRef.current;
      const directAudio = directAudioRef.current;
      if (!enhancedAudio && !directAudio) return;

      const reqId = ++playRequestIdRef.current;
      segmentSwitchingRef.current = false;
      pendingFallbackDirectRef.current = null;
      setAudioError(null);
      setIsLoadingAudio(true);

      // Synchronously unlock audioSession + AudioContext inside the user gesture before any await
      configureAudioSessionPlayback();
      const enhancer = enhancerRef.current;
      if (enhancedAudio && stateRef.current.radioEqEnabled) {
        enhancer?.attachElement(enhancedAudio, true);
      }
      void enhancer?.ensureAudioContextActive();

      let chosenUrl = url;
      const fallbackRemoteUrl = options?.fallbackRemoteUrl;
      if (fallbackRemoteUrl && url !== fallbackRemoteUrl) {
        try {
          const res = await fetch(url, { method: 'HEAD' });
          if (!res.ok) chosenUrl = fallbackRemoteUrl;
        } catch {
          chosenUrl = fallbackRemoteUrl;
        }
      }
      if (playRequestIdRef.current !== reqId) return;

      if (shouldUseDirectAudio(chosenUrl, nonCorsHostsRef.current) || !enhancedAudio) {
        await playOnDirectElement(chosenUrl, options?.startSec, reqId, true);
        return;
      }

      if (directAudio && !directAudio.paused) {
        directAudio.pause();
      }
      audioRef.current = enhancedAudio;
      setEnhancerBypassedReason(null);

      // IMPORTANT: Set crossOrigin = 'anonymous' BEFORE assigning src for Web Audio API
      if (enhancedAudio.crossOrigin !== 'anonymous') {
        enhancedAudio.crossOrigin = 'anonymous';
      }
      if (enhancedAudio.src !== chosenUrl) {
        enhancedAudio.src = chosenUrl;
      }
      if (typeof options?.startSec === 'number' && Number.isFinite(options.startSec)) {
        enhancedAudio.currentTime = Math.max(0, options.startSec);
      }
      enhancedAudio.playbackRate = stateRef.current.playbackRate;

      const eqEnabled = stateRef.current.radioEqEnabled;
      enhancer?.attachElement(enhancedAudio, eqEnabled);
      enhancer?.setEnabled(enhancedAudio, eqEnabled);
      await enhancer?.ensureAudioContextActive();
      if (playRequestIdRef.current !== reqId) return;

      const fallbackMeta = isSameOriginUrl(chosenUrl)
        ? null
        : { url: chosenUrl, startSec: options?.startSec };
      pendingFallbackDirectRef.current = fallbackMeta;

      try {
        await enhancedAudio.play();
        if (playRequestIdRef.current === reqId) {
          setIsPlaying(true);
          setIsLoadingAudio(false);
        }
      } catch (err) {
        if (playRequestIdRef.current !== reqId) return;
        const msg = err instanceof Error ? err.message : 'ไม่สามารถเล่นเสียงได้';
        if (msg.toLowerCase().includes('abort')) {
          setIsLoadingAudio(false);
          return;
        }
        // Automatic CORS bypass fallback for external CDN files that lack Access-Control-Allow-Origin
        if (fallbackMeta) {
          const host = extractUrlHostname(fallbackMeta.url);
          if (host) nonCorsHostsRef.current.add(host);
          await playOnDirectElement(fallbackMeta.url, fallbackMeta.startSec, reqId, true);
          return;
        }
        setAudioError('เล่นเสียงไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อหรือลองใหม่อีกครั้ง');
        setIsPlaying(false);
        setIsLoadingAudio(false);
      }
    },
    [playOnDirectElement]
  );

  const updateMediaSession = useCallback(
    (surahNum: number, ayahNum: number | null, reciterName: string, trackLabel?: string) => {
      if (!('mediaSession' in navigator)) return;
      const meta = stateRef.current.surahsIndex.find((s) => s.number === surahNum);
      const title = meta
        ? ayahNum
          ? `ซูเราะฮ์ ${meta.nameTh} — อายะฮ์ที่ ${ayahNum}`
          : `ซูเราะฮ์ ${meta.nameTh}${trackLabel ? ` (${trackLabel})` : ''}`
        : `ซูเราะฮ์ที่ ${surahNum}`;
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: reciterName,
        album: 'NoorPath — อัลกุรอาน',
      });
    },
    []
  );

  const playAyahInternal = useCallback(
    (surahNumber: number, ayahNumber: number, reciter: ReciterConfig, reason: string | null) => {
      clearPauseTimer();
      const url = `${reciter.baseUrl}/${padSurah3(surahNumber)}${padSurah3(ayahNumber)}.mp3`;
      setEffectiveReciterId(reciter.id);
      setFallbackReason(reason);
      setCurrentSurah(surahNumber);
      setCurrentAyah(ayahNumber);
      setCurrentTrack(null);
      setAbLoop({ pointA: null, pointB: null, enabled: false });
      updateMediaSession(surahNumber, ayahNumber, reciter.nameTh);
      void loadAndPlayUrl(url);
    },
    [clearPauseTimer, loadAndPlayUrl, updateMediaSession]
  );

  const playAyah = useCallback(
    (surahNumber: number, ayahNumber: number, preferredReciterId?: string) => {
      setHifzLoop(null);
      const { reciter, reason } = resolveAyahReciter(preferredReciterId);
      if (!reciter) {
        setAudioError('ยังไม่ได้โหลดรายการนักอ่าน');
        return;
      }
      playAyahInternal(surahNumber, ayahNumber, reciter, reason);
    },
    [playAyahInternal, resolveAyahReciter]
  );

  const playSurah = useCallback(
    (surahNumber: number, preferredReciterId?: string, trackId?: string) => {
      clearPauseTimer();
      setHifzLoop(null);
      const targetReciterId = preferredReciterId ?? stateRef.current.activeReciterId;
      const reciter = getReciterById(targetReciterId);

      if (reciter?.mode === 'surah-tracks') {
        const tracks = stateRef.current.sheikhManifest?.surahs[String(surahNumber)] ?? [];
        if (tracks.length > 0) {
          const track = trackId ? tracks.find((t) => t.id === trackId) ?? tracks[0] : tracks[0];

          if (track.isFallback) {
            const fallbackRec = getSheikhFallbackReciterConfig(
              stateRef.current.reciters,
              stateRef.current.sheikhManifest
            );
            const fallbackId = track.fallbackReciterId ?? fallbackRec.id;
            const fallbackNameTh = track.fallbackReciterNameTh ?? fallbackRec.nameTh;

            setEffectiveReciterId(fallbackId);
            setFallbackReason(buildSheikhTrackFallbackReason(surahNumber, track));
            setCurrentSurah(surahNumber);
            setCurrentAyah(null);
            setCurrentTrack(track);
            setAbLoop({ pointA: null, pointB: null, enabled: false });
            updateMediaSession(surahNumber, null, fallbackNameTh, track.partLabel);
            void loadAndPlayUrl(track.remoteUrl, { startSec: track.startSec ?? 0 });
            return;
          }

          const useLocal = Boolean(stateRef.current.settings.useLocalSheikhAudio && track.localUrl);
          const localResolved = track.localUrl ? getDataFileUrl(track.localUrl) : track.remoteUrl;
          const urlToUse = useLocal ? localResolved : track.remoteUrl;

          setEffectiveReciterId(reciter.id);
          setFallbackReason(null);
          setCurrentSurah(surahNumber);
          setCurrentAyah(null);
          setCurrentTrack(track);
          setAbLoop({ pointA: null, pointB: null, enabled: false });
          updateMediaSession(surahNumber, null, reciter.nameTh, track.partLabel);
          void loadAndPlayUrl(urlToUse, {
            fallbackRemoteUrl: useLocal ? track.remoteUrl : undefined,
            startSec: track.startSec ?? 0,
          });
          return;
        }

        // Sheikh Abdallah does not cover this Surah -> fallback to Sheikh Ahmad bin Ali Al-Hudhaify
        const fallbackRec = getSheikhFallbackReciterConfig(
          stateRef.current.reciters,
          stateRef.current.sheikhManifest
        );
        const url = getSheikhFallbackSurahUrl(surahNumber, fallbackRec.baseUrl);
        setEffectiveReciterId(fallbackRec.id);
        setFallbackReason(buildSheikhMissingSurahFallbackReason(surahNumber, fallbackRec.nameTh));
        setCurrentSurah(surahNumber);
        setCurrentAyah(null);
        setCurrentTrack(null);
        setAbLoop({ pointA: null, pointB: null, enabled: false });
        updateMediaSession(surahNumber, null, fallbackRec.nameTh, 'เสียงสำรอง');
        void loadAndPlayUrl(url, { startSec: 0 });
        return;
      }

      if (reciter?.mode === 'surah' && reciter.baseUrl) {
        const url = `${reciter.baseUrl}/${padSurah3(surahNumber)}.mp3`;
        setEffectiveReciterId(reciter.id);
        setFallbackReason(null);
        setCurrentSurah(surahNumber);
        setCurrentAyah(null);
        setCurrentTrack(null);
        setAbLoop({ pointA: null, pointB: null, enabled: false });
        updateMediaSession(surahNumber, null, reciter.nameTh);
        void loadAndPlayUrl(url);
        return;
      }

      const { reciter: ayahReciter, reason } = resolveAyahReciter(targetReciterId);
      if (ayahReciter) {
        playAyahInternal(surahNumber, 1, ayahReciter, reason);
      }
    },
    [clearPauseTimer, getReciterById, loadAndPlayUrl, playAyahInternal, resolveAyahReciter, updateMediaSession]
  );

  const startHifzRangeLoop = useCallback(
    (cfg: HifzLoopConfig) => {
      clearPauseTimer();
      const { reciter, reason } = resolveAyahReciter(cfg.reciterId);
      if (!reciter) return;
      const start = Math.max(1, cfg.startAyah);
      const end = Math.max(start, cfg.endAyah);
      setHifzLoop({
        ...cfg,
        startAyah: start,
        endAyah: end,
        active: true,
        currentRepeat: 1,
        isWaitingPause: false,
      });
      playAyahInternal(cfg.surah, start, reciter, reason);
    },
    [clearPauseTimer, playAyahInternal, resolveAyahReciter]
  );

  const stopHifzLoop = useCallback(() => {
    clearPauseTimer();
    setHifzLoop(null);
  }, [clearPauseTimer]);

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.src) return;
    if (audio.paused) {
      configureAudioSessionPlayback();
      if (audio === enhancedAudioRef.current) {
        if (stateRef.current.radioEqEnabled) {
          enhancerRef.current?.attachElement(audio, true);
        }
        void enhancerRef.current?.ensureAudioContextActive();
      }
      void audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      clearPauseTimer();
      audio.pause();
      setIsPlaying(false);
    }
  }, [clearPauseTimer]);

  const stopPlayback = useCallback(() => {
    clearPauseTimer();
    playRequestIdRef.current++;
    pendingFallbackDirectRef.current = null;
    for (const el of [enhancedAudioRef.current, directAudioRef.current]) {
      if (el) {
        el.pause();
        try {
          el.currentTime = 0;
        } catch {
          // Ignore if no media loaded
        }
      }
    }
    setIsPlaying(false);
    setHifzLoop(null);
  }, [clearPauseTimer]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    const curTrack = stateRef.current.currentTrack;
    const minSec = typeof curTrack?.startSec === 'number' ? curTrack.startSec : 0;
    const maxSec =
      typeof curTrack?.endSec === 'number'
        ? Math.max(minSec, curTrack.endSec - 0.1)
        : audio.duration || seconds;
    segmentSwitchingRef.current = false;
    audio.currentTime = Math.max(minSec, Math.min(seconds, maxSec));
    setCurrentTime(audio.currentTime);
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    setPlaybackRateState(rate);
    if (enhancedAudioRef.current) {
      enhancedAudioRef.current.playbackRate = rate;
    }
    if (directAudioRef.current) {
      directAudioRef.current.playbackRate = rate;
    }
  }, []);

  const skipNext = useCallback(() => {
    const st = stateRef.current;
    if (!st.currentSurah) return;
    if (st.currentAyah !== null) {
      const meta = st.surahsIndex.find((s) => s.number === st.currentSurah);
      const maxAyah = meta?.ayahCount ?? 999;
      if (st.currentAyah < maxAyah) {
        const rec = getReciterById(st.effectiveReciterId);
        if (rec && rec.mode === 'ayah') {
          playAyahInternal(st.currentSurah, st.currentAyah + 1, rec, st.fallbackReason);
        }
      }
    } else if (st.currentTrack && st.sheikhManifest) {
      const tracks = st.sheikhManifest.surahs[String(st.currentSurah)] ?? [];
      const idx = tracks.findIndex((t) => t.id === st.currentTrack?.id);
      if (idx >= 0 && idx + 1 < tracks.length) {
        playSurah(st.currentSurah, st.sheikhManifest.reciterId, tracks[idx + 1].id);
      } else if (st.currentSurah < 114) {
        playSurah(st.currentSurah + 1, st.sheikhManifest.reciterId);
      }
    } else if (st.currentSurah < 114) {
      if (st.activeReciterId === SHEIKH_PRIMARY_RECITER_ID) {
        playSurah(st.currentSurah + 1, SHEIKH_PRIMARY_RECITER_ID);
      } else {
        const rec = getReciterById(st.effectiveReciterId);
        if (rec?.mode === 'surah') {
          playSurah(st.currentSurah + 1, st.effectiveReciterId);
        }
      }
    }
  }, [getReciterById, playAyahInternal, playSurah]);

  const skipPrev = useCallback(() => {
    const st = stateRef.current;
    if (!st.currentSurah) return;
    if (st.currentAyah !== null && st.currentAyah > 1) {
      const rec = getReciterById(st.effectiveReciterId);
      if (rec && rec.mode === 'ayah') {
        playAyahInternal(st.currentSurah, st.currentAyah - 1, rec, st.fallbackReason);
      }
    } else if (st.currentTrack && st.sheikhManifest) {
      const tracks = st.sheikhManifest.surahs[String(st.currentSurah)] ?? [];
      const idx = tracks.findIndex((t) => t.id === st.currentTrack?.id);
      if (idx > 0) {
        playSurah(st.currentSurah, st.sheikhManifest.reciterId, tracks[idx - 1].id);
      } else if (st.currentSurah > 1) {
        playSurah(st.currentSurah - 1, st.sheikhManifest.reciterId);
      }
    } else if (st.currentSurah > 1) {
      if (st.activeReciterId === SHEIKH_PRIMARY_RECITER_ID) {
        playSurah(st.currentSurah - 1, SHEIKH_PRIMARY_RECITER_ID);
      } else {
        const rec = getReciterById(st.effectiveReciterId);
        if (rec?.mode === 'surah') {
          playSurah(st.currentSurah - 1, st.effectiveReciterId);
        }
      }
    }
  }, [getReciterById, playAyahInternal, playSurah]);

  // A-B Loop helpers
  const setPointA = useCallback(() => {
    const t = audioRef.current?.currentTime ?? 0;
    setAbLoop((prev) => ({
      pointA: t,
      pointB: prev.pointB !== null && prev.pointB > t ? prev.pointB : null,
      enabled: prev.pointB !== null && prev.pointB > t,
    }));
  }, []);

  const setPointB = useCallback(() => {
    const t = audioRef.current?.currentTime ?? 0;
    setAbLoop((prev) => {
      const a = prev.pointA ?? 0;
      if (t <= a + 0.3) return prev;
      return { pointA: a, pointB: t, enabled: true };
    });
  }, []);

  const toggleABLoop = useCallback(() => {
    setAbLoop((prev) => {
      if (prev.pointA === null || prev.pointB === null) return prev;
      return { ...prev, enabled: !prev.enabled };
    });
  }, []);

  const clearABLoop = useCallback(() => {
    setAbLoop({ pointA: null, pointB: null, enabled: false });
  }, []);

  // Sleep timer countdown
  const setSleepTimer = useCallback((minutes: number | null) => {
    if (minutes === null || minutes <= 0) {
      setSleepRemainingSec(null);
    } else {
      setSleepRemainingSec(minutes * 60);
    }
  }, []);

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          audioRef.current?.pause();
          setIsPlaying(false);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec !== null]);

  // Audio element lifecycle, iPadOS unlock/resume hooks, & ended handler
  useEffect(() => {
    configureAudioSessionPlayback();

    const enhancedAudio = new Audio();
    // IMPORTANT: crossOrigin MUST be set before assigning src for Web Audio API
    enhancedAudio.crossOrigin = 'anonymous';
    enhancedAudio.preload = 'metadata';

    // Direct bypass element: NEVER set crossOrigin and NEVER attach to MediaElementAudioSourceNode
    const directAudio = new Audio();
    directAudio.preload = 'metadata';

    enhancedAudioRef.current = enhancedAudio;
    directAudioRef.current = directAudio;
    audioRef.current = enhancedAudio;

    const handleTimeUpdateFor = (targetEl: HTMLAudioElement) => () => {
      if (audioRef.current !== targetEl) return;
      const t = targetEl.currentTime;
      setCurrentTime(t);
      const st = stateRef.current;
      const curTrack = st.currentTrack;
      if (
        curTrack &&
        st.currentSurah !== null &&
        st.sheikhManifest &&
        !segmentSwitchingRef.current &&
        isTrackSegmentComplete(curTrack, t)
      ) {
        const tracks = st.sheikhManifest.surahs[String(st.currentSurah)] ?? [];
        const idx = tracks.findIndex((tr) => tr.id === curTrack.id);
        if (idx >= 0 && idx + 1 < tracks.length) {
          segmentSwitchingRef.current = true;
          targetEl.pause();
          playSurah(st.currentSurah, st.sheikhManifest.reciterId, tracks[idx + 1].id);
          return;
        }
      }
      const ab = st.abLoop;
      if (ab.enabled && ab.pointA !== null && ab.pointB !== null && t >= ab.pointB) {
        targetEl.currentTime = ab.pointA;
      }
    };

    const handleLoadedMetadataFor = (targetEl: HTMLAudioElement) => () => {
      if (audioRef.current !== targetEl) return;
      if (targetEl === enhancedAudio) {
        pendingFallbackDirectRef.current = null;
      }
      const rawDuration = Number.isFinite(targetEl.duration) ? targetEl.duration : 0;
      const endSec = stateRef.current.currentTrack?.endSec;
      setDuration(
        typeof endSec === 'number' && Number.isFinite(endSec)
          ? Math.min(rawDuration || endSec, endSec)
          : rawDuration
      );
      targetEl.playbackRate = stateRef.current.playbackRate;
    };

    const handleEndedFor = (targetEl: HTMLAudioElement) => () => {
      if (audioRef.current !== targetEl) return;
      const st = stateRef.current;
      const loop = st.hifzLoop;

      if (loop && loop.active && st.currentSurah === loop.surah && st.currentAyah !== null) {
        const rec = getReciterById(st.effectiveReciterId);
        if (!rec) return;

        const schedulePlay = (nextAyah: number, nextRepeat: number) => {
          const delayMs = loop.pauseSec * 1000;
          if (delayMs > 0) {
            setHifzLoop((prev) => (prev ? { ...prev, isWaitingPause: true } : prev));
            pauseTimerRef.current = window.setTimeout(() => {
              setHifzLoop((prev) =>
                prev ? { ...prev, currentRepeat: nextRepeat, isWaitingPause: false } : prev
              );
              playAyahInternal(loop.surah, nextAyah, rec, st.fallbackReason);
            }, delayMs);
          } else {
            setHifzLoop((prev) =>
              prev ? { ...prev, currentRepeat: nextRepeat, isWaitingPause: false } : prev
            );
            playAyahInternal(loop.surah, nextAyah, rec, st.fallbackReason);
          }
        };

        if (loop.repeatPerAyah === 0 || loop.currentRepeat < loop.repeatPerAyah) {
          schedulePlay(st.currentAyah, loop.currentRepeat + 1);
          return;
        }
        const nextAyah = st.currentAyah < loop.endAyah ? st.currentAyah + 1 : loop.startAyah;
        schedulePlay(nextAyah, 1);
        return;
      }

      // Normal continuous playback across ayahs in Surah
      if (st.currentSurah && st.currentAyah !== null) {
        const meta = st.surahsIndex.find((s) => s.number === st.currentSurah);
        if (meta && st.currentAyah < meta.ayahCount) {
          const rec = getReciterById(st.effectiveReciterId);
          if (rec && rec.mode === 'ayah') {
            playAyahInternal(st.currentSurah, st.currentAyah + 1, rec, st.fallbackReason);
            return;
          }
        }
      }

      // Multi-part surah track continuation
      if (st.currentSurah && st.currentTrack && st.sheikhManifest) {
        const tracks = st.sheikhManifest.surahs[String(st.currentSurah)] ?? [];
        const idx = tracks.findIndex((t) => t.id === st.currentTrack?.id);
        if (idx >= 0 && idx + 1 < tracks.length) {
          playSurah(st.currentSurah, st.sheikhManifest.reciterId, tracks[idx + 1].id);
          return;
        }
        if (st.currentSurah < 114 && st.activeReciterId === SHEIKH_PRIMARY_RECITER_ID) {
          playSurah(st.currentSurah + 1, SHEIKH_PRIMARY_RECITER_ID);
          return;
        }
      }

      // Full-surah continuous playback
      if (st.currentSurah && st.currentAyah === null && !st.currentTrack && st.currentSurah < 114) {
        if (st.activeReciterId === SHEIKH_PRIMARY_RECITER_ID) {
          playSurah(st.currentSurah + 1, SHEIKH_PRIMARY_RECITER_ID);
          return;
        }
        const rec = getReciterById(st.effectiveReciterId);
        if (rec?.mode === 'surah') {
          playSurah(st.currentSurah + 1, st.effectiveReciterId);
          return;
        }
      }

      setIsPlaying(false);
    };

    const handleErrorFor = (targetEl: HTMLAudioElement) => () => {
      if (audioRef.current !== targetEl) return;
      if (targetEl === enhancedAudio && pendingFallbackDirectRef.current) {
        const pending = pendingFallbackDirectRef.current;
        pendingFallbackDirectRef.current = null;
        const host = extractUrlHostname(pending.url);
        if (host) nonCorsHostsRef.current.add(host);
        void playOnDirectElement(pending.url, pending.startSec, playRequestIdRef.current, true);
        return;
      }
      setIsLoadingAudio(false);
      setIsPlaying(false);
      setAudioError('ไม่สามารถโหลดไฟล์เสียงจากเซิร์ฟเวอร์ได้');
    };

    const onEnhTimeUpdate = handleTimeUpdateFor(enhancedAudio);
    const onEnhLoadedMetadata = handleLoadedMetadataFor(enhancedAudio);
    const onEnhEnded = handleEndedFor(enhancedAudio);
    const onEnhError = handleErrorFor(enhancedAudio);

    const onDirTimeUpdate = handleTimeUpdateFor(directAudio);
    const onDirLoadedMetadata = handleLoadedMetadataFor(directAudio);
    const onDirEnded = handleEndedFor(directAudio);
    const onDirError = handleErrorFor(directAudio);

    enhancedAudio.addEventListener('timeupdate', onEnhTimeUpdate);
    enhancedAudio.addEventListener('loadedmetadata', onEnhLoadedMetadata);
    enhancedAudio.addEventListener('ended', onEnhEnded);
    enhancedAudio.addEventListener('error', onEnhError);

    directAudio.addEventListener('timeupdate', onDirTimeUpdate);
    directAudio.addEventListener('loadedmetadata', onDirLoadedMetadata);
    directAudio.addEventListener('ended', onDirEnded);
    directAudio.addEventListener('error', onDirError);

    const handleUnlockGesture = () => {
      configureAudioSessionPlayback();
      if (stateRef.current.radioEqEnabled) {
        enhancerRef.current?.attachElement(enhancedAudio, true);
      }
      void enhancerRef.current?.ensureAudioContextActive();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        configureAudioSessionPlayback();
        void enhancerRef.current?.ensureAudioContextActive();
      }
    };

    const handlePageShow = () => {
      configureAudioSessionPlayback();
      void enhancerRef.current?.ensureAudioContextActive();
    };

    window.addEventListener('touchstart', handleUnlockGesture, { passive: true });
    window.addEventListener('pointerdown', handleUnlockGesture, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => {
        const activeEl = audioRef.current;
        if (!activeEl) return;
        configureAudioSessionPlayback();
        if (activeEl === enhancedAudio) {
          void enhancerRef.current?.ensureAudioContextActive();
        }
        void activeEl.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        audioRef.current?.pause();
        setIsPlaying(false);
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => skipPrev());
      navigator.mediaSession.setActionHandler('nexttrack', () => skipNext());
    }

    return () => {
      clearPauseTimer();
      enhancedAudio.pause();
      directAudio.pause();
      enhancedAudio.removeEventListener('timeupdate', onEnhTimeUpdate);
      enhancedAudio.removeEventListener('loadedmetadata', onEnhLoadedMetadata);
      enhancedAudio.removeEventListener('ended', onEnhEnded);
      enhancedAudio.removeEventListener('error', onEnhError);
      directAudio.removeEventListener('timeupdate', onDirTimeUpdate);
      directAudio.removeEventListener('loadedmetadata', onDirLoadedMetadata);
      directAudio.removeEventListener('ended', onDirEnded);
      directAudio.removeEventListener('error', onDirError);
      window.removeEventListener('touchstart', handleUnlockGesture);
      window.removeEventListener('pointerdown', handleUnlockGesture);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [
    clearPauseTimer,
    getReciterById,
    playAyahInternal,
    playOnDirectElement,
    playSurah,
    skipNext,
    skipPrev,
  ]);

  const switchReciter = useCallback(
    (id: string) => {
      setActiveReciterId(id);
      const st = stateRef.current;
      if (st.currentSurah === null || (!st.isPlaying && !st.isLoadingAudio)) {
        return;
      }
      if (st.hifzLoop?.active) {
        startHifzRangeLoop({ ...st.hifzLoop, reciterId: id });
        return;
      }
      if (st.currentAyah !== null) {
        const target = getReciterById(id);
        if (target?.mode === 'ayah') {
          playAyah(st.currentSurah, st.currentAyah, id);
        } else {
          playSurah(st.currentSurah, id);
        }
        return;
      }
      playSurah(st.currentSurah, id);
    },
    [getReciterById, playAyah, playSurah, setActiveReciterId, startHifzRangeLoop]
  );

  const effectiveReciter =
    reciters.find((r) => r.id === effectiveReciterId) ??
    (effectiveReciterId === SHEIKH_FALLBACK_RECITER_ID
      ? getSheikhFallbackReciterConfig(reciters, sheikhManifest)
      : undefined) ??
    reciters.find((r) => r.id === activeReciterId) ??
    null;

  return (
    <AudioContext.Provider
      value={{
        reciters,
        sheikhManifest,
        activeReciterId,
        setActiveReciterId,
        switchReciter,
        effectiveReciter,
        fallbackReason,
        radioEqEnabled,
        setRadioEqEnabled,
        toggleRadioEq,
        enhancerBypassedReason,
        isPlaying,
        isLoadingAudio,
        audioError,
        currentTime,
        duration,
        playbackRate,
        setPlaybackRate,
        currentSurah,
        currentAyah,
        currentTrack,
        abLoop,
        setPointA,
        setPointB,
        toggleABLoop,
        clearABLoop,
        hifzLoop,
        startHifzRangeLoop,
        stopHifzLoop,
        sleepRemainingSec,
        setSleepTimer,
        playSurah,
        playAyah,
        togglePlayPause,
        stopPlayback,
        seekTo,
        skipNext,
        skipPrev,
      }}
    >
      {children}
    </AudioContext.Provider>
  );
}

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioContext);
  if (!ctx) throw new Error('useAudio must be used inside AudioProvider');
  return ctx;
}
