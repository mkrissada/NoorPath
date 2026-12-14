export const RADIO_EQ_STORAGE_KEY = 'noorpath:radioEq:v1';

export const DEFAULT_NON_CORS_HOSTS = ['salafussaalih.net'] as const;

export const BROADCAST_WARMTH_PRESET = {
  warmthHz: 220,
  warmthGainDb: 3.5,
  presenceHz: 3200,
  presenceQ: 1.2,
  presenceGainDb: -2.0,
  airHz: 8500,
  airGainDb: 2.0,
  compressorThreshold: -22,
  compressorKnee: 24,
  compressorRatio: 3.5,
  compressorAttack: 0.015,
  compressorRelease: 0.25,
  reverbDurationSec: 0.8,
  dryGain: 0.88,
  wetGain: 0.13,
  makeupGain: 1.15,
} as const;

export interface AudioParamLike {
  value: number;
  setTargetAtTime?: (target: number, startTime: number, timeConstant: number) => void;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike | void;
}

export interface AudioGainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
  gain: AudioParamLike;
}

export interface DynamicsCompressorNodeLike extends AudioNodeLike {
  threshold: AudioParamLike;
  knee: AudioParamLike;
  ratio: AudioParamLike;
  attack: AudioParamLike;
  release: AudioParamLike;
}

export interface ConvolverNodeLike extends AudioNodeLike {
  buffer: AudioBuffer | null;
  normalize: boolean;
}

export interface AudioBufferLike {
  sampleRate: number;
  length: number;
  numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
}

export interface AudioContextLike {
  state: string;
  sampleRate: number;
  currentTime: number;
  destination: AudioNodeLike;
  resume(): Promise<void>;
  createMediaElementSource(mediaElement: HTMLMediaElement): AudioNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createDynamicsCompressor(): DynamicsCompressorNodeLike;
  createConvolver(): ConvolverNodeLike;
  createGain(): AudioGainNodeLike;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBufferLike;
}

export type AudioContextConstructorLike = new () => AudioContextLike;

export interface AudioEnhancerGraph {
  ctx: AudioContextLike;
  source: AudioNodeLike;
  warmthFilter: BiquadFilterNodeLike;
  presenceFilter: BiquadFilterNodeLike;
  airFilter: BiquadFilterNodeLike;
  compressor: DynamicsCompressorNodeLike;
  convolver: ConvolverNodeLike;
  dryGain: AudioGainNodeLike;
  wetGain: AudioGainNodeLike;
  makeupGain: AudioGainNodeLike;
  effectOutputGain: AudioGainNodeLike;
  bypassGain: AudioGainNodeLike;
}

const elementSourceMap = new WeakMap<object, AudioNodeLike>();
const elementGraphMap = new WeakMap<object, AudioEnhancerGraph>();

export function loadRadioEqEnabled(): boolean {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis) || !globalThis.localStorage) {
      return true;
    }
    const raw = globalThis.localStorage.getItem(RADIO_EQ_STORAGE_KEY);
    if (raw === null) return true;
    if (raw === 'false' || raw === '0') return false;
    if (raw === 'true' || raw === '1') return true;
    return Boolean(JSON.parse(raw));
  } catch {
    return true;
  }
}

export function saveRadioEqEnabled(enabled: boolean): void {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis) || !globalThis.localStorage) {
      return;
    }
    globalThis.localStorage.setItem(RADIO_EQ_STORAGE_KEY, JSON.stringify(Boolean(enabled)));
  } catch {
    // Ignore storage quota / private-browsing errors cleanly
  }
}

function getDefaultBaseOrigin(): string {
  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
  } catch {
    // Ignore
  }
  return 'http://localhost';
}

export function extractUrlHostname(url: string, baseOrigin = getDefaultBaseOrigin()): string | null {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed, baseOrigin);
    return parsed.hostname ? parsed.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function isSameOriginUrl(url: string, baseOrigin = getDefaultBaseOrigin()): boolean {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return true;
  try {
    const base = new URL(baseOrigin);
    const parsed = new URL(trimmed, base);
    return parsed.origin === base.origin;
  } catch {
    return !/^https?:\/\//i.test(trimmed);
  }
}

export function shouldUseDirectAudio(
  url: string,
  nonCorsHosts: ReadonlySet<string>,
  baseOrigin = getDefaultBaseOrigin()
): boolean {
  if (isSameOriginUrl(url, baseOrigin)) return false;
  const host = extractUrlHostname(url, baseOrigin);
  if (!host) return false;
  return nonCorsHosts.has(host);
}

export function configureAudioSessionPlayback(navOverride?: unknown): boolean {
  try {
    const nav =
      navOverride ??
      (typeof navigator !== 'undefined' ? (navigator as unknown as Record<string, unknown>) : null);
    if (!nav || typeof nav !== 'object' || !('audioSession' in nav)) {
      return false;
    }
    const audioSession = (nav as { audioSession?: { type?: string } }).audioSession;
    if (!audioSession || typeof audioSession !== 'object') {
      return false;
    }
    audioSession.type = 'playback';
    return audioSession.type === 'playback';
  } catch {
    return false;
  }
}

export function createSyntheticMosqueImpulse(
  ctx: Pick<AudioContextLike, 'sampleRate' | 'createBuffer'>,
  durationSec: number = BROADCAST_WARMTH_PRESET.reverbDurationSec
): AudioBufferLike {
  const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
  const length = Math.max(1, Math.round(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const earlyTapSamples = [
    Math.round(sampleRate * 0.011),
    Math.round(sampleRate * 0.019),
    Math.round(sampleRate * 0.029),
    Math.round(sampleRate * 0.041),
  ];

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    // Deterministic pseudo-random seed per channel so output is warm and repeatable
    let seed = ch === 0 ? 0x51a9d3 : 0x73c2b1;
    let lpState = 0;
    const lpCoeff = 0.28; // Gentle warm damping (tames high-frequency metallic fizz)

    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      lpState = lpState + lpCoeff * (white - lpState);
      const decay = Math.pow(1 - i / length, 2.8);
      data[i] = lpState * decay * 0.42;
    }

    // Subtle soft early reflections for natural hall body
    for (let k = 0; k < earlyTapSamples.length; k++) {
      const idx = earlyTapSamples[k] + ch * 17;
      if (idx < length) {
        data[idx] += (k % 2 === 0 ? 1 : -1) * (0.22 / (k + 1));
      }
    }
  }

  return buffer;
}

function getDefaultAudioContextCtor(): AudioContextConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructorLike;
    webkitAudioContext?: AudioContextConstructorLike;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function setGainValue(gainNode: AudioGainNodeLike, target: number, currentTime: number, smooth: boolean): void {
  const param = gainNode.gain;
  if (smooth && typeof param.setTargetAtTime === 'function') {
    try {
      param.setTargetAtTime(target, currentTime, 0.025);
      return;
    } catch {
      // Fallback below
    }
  }
  param.value = target;
}

export interface AudioEnhancerController {
  getContext: () => AudioContextLike | null;
  getOrCreateAudioContext: (ctorOverride?: AudioContextConstructorLike) => AudioContextLike | null;
  attachElement: (audioEl: HTMLMediaElement, enabled: boolean) => AudioEnhancerGraph | null;
  setEnabled: (audioEl: HTMLMediaElement, enabled: boolean) => void;
  ensureAudioContextActive: () => Promise<boolean>;
}

export function createAudioEnhancerController(
  ctorOverride?: AudioContextConstructorLike
): AudioEnhancerController {
  let ctx: AudioContextLike | null = null;

  const getOrCreateAudioContext = (explicitCtor?: AudioContextConstructorLike): AudioContextLike | null => {
    if (ctx) return ctx;
    const Ctor = explicitCtor ?? ctorOverride ?? getDefaultAudioContextCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      return ctx;
    } catch {
      return null;
    }
  };

  const applyMode = (graph: AudioEnhancerGraph, enabled: boolean, smooth: boolean): void => {
    const now = graph.ctx.currentTime || 0;
    setGainValue(graph.effectOutputGain, enabled ? 1 : 0, now, smooth);
    setGainValue(graph.bypassGain, enabled ? 0 : 1, now, smooth);
  };

  const attachElement = (audioEl: HTMLMediaElement, enabled: boolean): AudioEnhancerGraph | null => {
    const existingGraph = elementGraphMap.get(audioEl);
    if (existingGraph) {
      applyMode(existingGraph, enabled, false);
      return existingGraph;
    }

    const activeCtx = getOrCreateAudioContext();
    if (!activeCtx) return null;

    let source = elementSourceMap.get(audioEl);
    if (!source) {
      try {
        source = activeCtx.createMediaElementSource(audioEl);
        elementSourceMap.set(audioEl, source);
      } catch {
        return null;
      }
    }

    const p = BROADCAST_WARMTH_PRESET;

    // 1. Warmth EQ (Low-shelf 220 Hz, +3.5 dB)
    const warmthFilter = activeCtx.createBiquadFilter();
    warmthFilter.type = 'lowshelf';
    warmthFilter.frequency.value = p.warmthHz;
    warmthFilter.gain.value = p.warmthGainDb;

    // 2. Presence & De-harsh EQ (Peaking 3200 Hz, Q 1.2, -2.0 dB)
    const presenceFilter = activeCtx.createBiquadFilter();
    presenceFilter.type = 'peaking';
    presenceFilter.frequency.value = p.presenceHz;
    presenceFilter.Q.value = p.presenceQ;
    presenceFilter.gain.value = p.presenceGainDb;

    // 3. Air & Clarity EQ (High-shelf 8500 Hz, +2.0 dB)
    const airFilter = activeCtx.createBiquadFilter();
    airFilter.type = 'highshelf';
    airFilter.frequency.value = p.airHz;
    airFilter.gain.value = p.airGainDb;

    // 4. Broadcast Compressor
    const compressor = activeCtx.createDynamicsCompressor();
    compressor.threshold.value = p.compressorThreshold;
    compressor.knee.value = p.compressorKnee;
    compressor.ratio.value = p.compressorRatio;
    compressor.attack.value = p.compressorAttack;
    compressor.release.value = p.compressorRelease;

    // 5. Subtle Mosque Ambience (~0.8s synthetic IR, Dry 88% / Wet 13%)
    const convolver = activeCtx.createConvolver();
    convolver.normalize = true;
    convolver.buffer = createSyntheticMosqueImpulse(activeCtx, p.reverbDurationSec) as unknown as AudioBuffer;

    const dryGain = activeCtx.createGain();
    dryGain.gain.value = p.dryGain;

    const wetGain = activeCtx.createGain();
    wetGain.gain.value = p.wetGain;

    // 6. Makeup Gain (1.15)
    const makeupGain = activeCtx.createGain();
    makeupGain.gain.value = p.makeupGain;

    // Parallel output faders for click-free toggling
    const effectOutputGain = activeCtx.createGain();
    const bypassGain = activeCtx.createGain();

    // Wire bypass branch: source -> bypassGain -> destination
    source.connect(bypassGain);
    bypassGain.connect(activeCtx.destination);

    // Wire Broadcast Warmth branch:
    // source -> warmth -> presence -> air -> compressor -> [dryGain, convolver -> wetGain] -> makeupGain -> effectOutputGain -> destination
    source.connect(warmthFilter);
    warmthFilter.connect(presenceFilter);
    presenceFilter.connect(airFilter);
    airFilter.connect(compressor);

    compressor.connect(dryGain);
    dryGain.connect(makeupGain);

    compressor.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(makeupGain);

    makeupGain.connect(effectOutputGain);
    effectOutputGain.connect(activeCtx.destination);

    const graph: AudioEnhancerGraph = {
      ctx: activeCtx,
      source,
      warmthFilter,
      presenceFilter,
      airFilter,
      compressor,
      convolver,
      dryGain,
      wetGain,
      makeupGain,
      effectOutputGain,
      bypassGain,
    };

    elementGraphMap.set(audioEl, graph);
    applyMode(graph, enabled, false);
    return graph;
  };

  const setEnabled = (audioEl: HTMLMediaElement, enabled: boolean): void => {
    const graph = elementGraphMap.get(audioEl);
    if (!graph) return;
    applyMode(graph, enabled, true);
  };

  const ensureAudioContextActive = async (): Promise<boolean> => {
    configureAudioSessionPlayback();
    if (!ctx) return false;
    const state = ctx.state;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        await ctx.resume();
        return ctx.state === 'running';
      } catch {
        return false;
      }
    }
    return state === 'running';
  };

  return {
    getContext: () => ctx,
    getOrCreateAudioContext,
    attachElement,
    setEnabled,
    ensureAudioContextActive,
  };
}
