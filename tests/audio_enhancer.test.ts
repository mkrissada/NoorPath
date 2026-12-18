import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  type AudioBufferLike,
  type AudioContextLike,
  type AudioGainNodeLike,
  type AudioNodeLike,
  type BiquadFilterNodeLike,
  BROADCAST_WARMTH_PRESET,
  configureAudioSessionPlayback,
  type ConvolverNodeLike,
  createAudioEnhancerController,
  createSyntheticMosqueImpulse,
  DEFAULT_NON_CORS_HOSTS,
  type DynamicsCompressorNodeLike,
  extractUrlHostname,
  isSameOriginUrl,
  loadRadioEqEnabled,
  RADIO_EQ_STORAGE_KEY,
  saveRadioEqEnabled,
  shouldUseDirectAudio,
} from '../src/lib/audioEnhancer.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function installMockLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
    },
  });
  return store;
}

function makeParam(initial = 0) {
  return {
    value: initial,
    lastTarget: null as number | null,
    setTargetAtTime(target: number) {
      this.value = target;
      this.lastTarget = target;
    },
  };
}

function createMockAudioContext(initialState = 'suspended') {
  let createSourceCalls = 0;
  const createdFilters: BiquadFilterNodeLike[] = [];
  const createdCompressors: DynamicsCompressorNodeLike[] = [];
  const createdConvolvers: ConvolverNodeLike[] = [];
  const createdGains: AudioGainNodeLike[] = [];
  const connections: Array<[AudioNodeLike, AudioNodeLike]> = [];
  let resumeCalls = 0;

  const destination: AudioNodeLike = { connect: () => {} };

  const ctx: AudioContextLike = {
    state: initialState,
    sampleRate: 44100,
    currentTime: 10,
    destination,
    async resume() {
      resumeCalls++;
      this.state = 'running';
    },
    createMediaElementSource() {
      createSourceCalls++;
      const node: AudioNodeLike = {
        connect(dest: AudioNodeLike) {
          connections.push([node, dest]);
          return dest;
        },
      };
      return node;
    },
    createBiquadFilter() {
      const node: BiquadFilterNodeLike = {
        type: 'lowshelf',
        frequency: makeParam(0),
        Q: makeParam(1),
        gain: makeParam(0),
        connect(dest: AudioNodeLike) {
          connections.push([node, dest]);
          return dest;
        },
      };
      createdFilters.push(node);
      return node;
    },
    createDynamicsCompressor() {
      const node: DynamicsCompressorNodeLike = {
        threshold: makeParam(0),
        knee: makeParam(0),
        ratio: makeParam(1),
        attack: makeParam(0),
        release: makeParam(0),
        connect(dest: AudioNodeLike) {
          connections.push([node, dest]);
          return dest;
        },
      };
      createdCompressors.push(node);
      return node;
    },
    createConvolver() {
      const node: ConvolverNodeLike = {
        buffer: null,
        normalize: false,
        connect(dest: AudioNodeLike) {
          connections.push([node, dest]);
          return dest;
        },
      };
      createdConvolvers.push(node);
      return node;
    },
    createGain() {
      const node: AudioGainNodeLike = {
        gain: makeParam(1),
        connect(dest: AudioNodeLike) {
          connections.push([node, dest]);
          return dest;
        },
      };
      createdGains.push(node);
      return node;
    },
    createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike {
      const arrays = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        sampleRate,
        length,
        numberOfChannels: channels,
        getChannelData: (ch: number) => arrays[ch],
      };
    },
  };

  return {
    ctx,
    getCreateSourceCalls: () => createSourceCalls,
    getResumeCalls: () => resumeCalls,
    createdFilters,
    createdCompressors,
    createdConvolvers,
    createdGains,
    connections,
  };
}

test('loadRadioEqEnabled defaults to true and persists toggle in localStorage', () => {
  const store = installMockLocalStorage();
  assert.equal(loadRadioEqEnabled(), true);

  saveRadioEqEnabled(false);
  assert.equal(store.get(RADIO_EQ_STORAGE_KEY), 'false');
  assert.equal(loadRadioEqEnabled(), false);

  saveRadioEqEnabled(true);
  assert.equal(store.get(RADIO_EQ_STORAGE_KEY), 'true');
  assert.equal(loadRadioEqEnabled(), true);
});

test('AudioEnhancerController builds Broadcast Warmth chain and attaches MediaElementSource once via WeakMap', () => {
  const mock = createMockAudioContext('suspended');
  class MockCtor {
    constructor() {
      return mock.ctx as unknown as MockCtor;
    }
  }

  const controller = createAudioEnhancerController(
    MockCtor as unknown as new () => AudioContextLike
  );
  const mockAudioEl = {} as HTMLMediaElement;

  const graph1 = controller.attachElement(mockAudioEl, true);
  assert.ok(graph1);
  assert.equal(mock.getCreateSourceCalls(), 1);

  // Attaching again to the same HTMLAudioElement MUST NOT recreate MediaElementSourceNode
  const graph2 = controller.attachElement(mockAudioEl, true);
  assert.equal(graph2, graph1);
  assert.equal(mock.getCreateSourceCalls(), 1);

  // Verify EQ chain settings
  assert.equal(graph1.warmthFilter.type, 'lowshelf');
  assert.equal(graph1.warmthFilter.frequency.value, BROADCAST_WARMTH_PRESET.warmthHz);
  assert.equal(graph1.warmthFilter.gain.value, BROADCAST_WARMTH_PRESET.warmthGainDb);

  assert.equal(graph1.presenceFilter.type, 'peaking');
  assert.equal(graph1.presenceFilter.frequency.value, BROADCAST_WARMTH_PRESET.presenceHz);
  assert.equal(graph1.presenceFilter.Q.value, BROADCAST_WARMTH_PRESET.presenceQ);
  assert.equal(graph1.presenceFilter.gain.value, BROADCAST_WARMTH_PRESET.presenceGainDb);

  assert.equal(graph1.airFilter.type, 'highshelf');
  assert.equal(graph1.airFilter.frequency.value, BROADCAST_WARMTH_PRESET.airHz);
  assert.equal(graph1.airFilter.gain.value, BROADCAST_WARMTH_PRESET.airGainDb);

  // Verify Broadcast Compressor
  assert.equal(graph1.compressor.threshold.value, -22);
  assert.equal(graph1.compressor.knee.value, 24);
  assert.equal(graph1.compressor.ratio.value, 3.5);
  assert.equal(graph1.compressor.attack.value, 0.015);
  assert.equal(graph1.compressor.release.value, 0.25);

  // Verify Subtle Mosque Ambience (0.8s IR, Dry 88%, Wet ~13%, Makeup 1.15)
  const ir = graph1.convolver.buffer as unknown as AudioBufferLike;
  assert.equal(ir.numberOfChannels, 2);
  assert.equal(ir.length, Math.round(44100 * 0.8));
  assert.equal(graph1.dryGain.gain.value, 0.88);
  assert.ok(graph1.wetGain.gain.value >= 0.12 && graph1.wetGain.gain.value <= 0.15);
  assert.equal(graph1.makeupGain.gain.value, 1.15);

  // Verify toggle ON/OFF crossfade gains
  assert.equal(graph1.effectOutputGain.gain.value, 1);
  assert.equal(graph1.bypassGain.gain.value, 0);

  controller.setEnabled(mockAudioEl, false);
  assert.equal(graph1.effectOutputGain.gain.value, 0);
  assert.equal(graph1.bypassGain.gain.value, 1);

  controller.setEnabled(mockAudioEl, true);
  assert.equal(graph1.effectOutputGain.gain.value, 1);
  assert.equal(graph1.bypassGain.gain.value, 0);
});

test('createSyntheticMosqueImpulse produces decaying stereo impulse response', () => {
  const mock = createMockAudioContext();
  const ir = createSyntheticMosqueImpulse(mock.ctx, 0.8);
  assert.equal(ir.numberOfChannels, 2);
  assert.equal(ir.length, 35280);
  const ch0 = ir.getChannelData(0);
  const ch1 = ir.getChannelData(1);
  assert.notEqual(ch0[100], 0);
  assert.notEqual(ch1[100], ch0[100]);
  assert.ok(Math.abs(ch0[ir.length - 1]) < 0.01);
});

test('configureAudioSessionPlayback sets playback mode when audioSession exists and ignores otherwise', () => {
  const navWithSession = { audioSession: { type: 'auto' } };
  assert.equal(configureAudioSessionPlayback(navWithSession), true);
  assert.equal(navWithSession.audioSession.type, 'playback');

  const navWithoutSession = {};
  assert.equal(configureAudioSessionPlayback(navWithoutSession), false);
});

test('ensureAudioContextActive resumes suspended and interrupted AudioContext states', async () => {
  const mock = createMockAudioContext('suspended');
  class MockCtor {
    constructor() {
      return mock.ctx as unknown as MockCtor;
    }
  }
  const controller = createAudioEnhancerController(
    MockCtor as unknown as new () => AudioContextLike
  );
  controller.getOrCreateAudioContext();

  assert.equal(await controller.ensureAudioContextActive(), true);
  assert.equal(mock.ctx.state, 'running');
  assert.equal(mock.getResumeCalls(), 1);

  // Simulate iPadOS interruption when returning from lock screen / background app
  mock.ctx.state = 'interrupted';
  assert.equal(await controller.ensureAudioContextActive(), true);
  assert.equal(mock.ctx.state, 'running');
  assert.equal(mock.getResumeCalls(), 2);
});

test('shouldUseDirectAudio routes CORS-enabled CDNs & same-origin to enhanced audio, and non-CORS hosts to direct bypass', () => {
  const nonCors = new Set<string>(DEFAULT_NON_CORS_HOSTS);
  const origin = 'https://noorpath.example.com';

  assert.equal(isSameOriginUrl('./audio/sheikh-abdallah/001.mp3', origin), true);
  assert.equal(shouldUseDirectAudio('./audio/sheikh-abdallah/001.mp3', nonCors, origin), false);
  assert.equal(
    shouldUseDirectAudio('https://server8.mp3quran.net/ahmad_huth/031.mp3', nonCors, origin),
    false
  );
  assert.equal(
    shouldUseDirectAudio('https://everyayah.com/data/Alafasy_128kbps/001001.mp3', nonCors, origin),
    false
  );

  // Known non-CORS host salafussaalih.net routes to direct playback
  assert.equal(
    shouldUseDirectAudio(
      'https://salafussaalih.net/wp-content/uploads/2024/04/001.-Surat-Al-Faatihah.mp3',
      nonCors,
      origin
    ),
    true
  );

  // Runtime-discovered non-CORS host routes to direct playback once recorded
  const discovered = extractUrlHostname('https://legacy.audio.example/001.mp3', origin);
  assert.equal(discovered, 'legacy.audio.example');
  nonCors.add(discovered!);
  assert.equal(shouldUseDirectAudio('https://legacy.audio.example/001.mp3', nonCors, origin), true);
});

test('AudioContext, AudioDock, SettingsView, and vite.config.ts wire Web Audio enhancer, iPadOS hooks, and SW v21', () => {
  const audioCtxSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'context', 'AudioContext.tsx'),
    'utf8'
  );
  assert.ok(audioCtxSrc.includes("enhancedAudio.crossOrigin = 'anonymous'"));
  assert.ok(audioCtxSrc.includes('configureAudioSessionPlayback'));
  assert.ok(audioCtxSrc.includes('ensureAudioContextActive'));
  assert.ok(audioCtxSrc.includes("'touchstart'"));
  assert.ok(audioCtxSrc.includes("'pointerdown'"));
  assert.ok(audioCtxSrc.includes("'visibilitychange'"));
  assert.ok(audioCtxSrc.includes("'pageshow'"));
  assert.ok(audioCtxSrc.includes('passive: true'));

  const dockSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'layout', 'AudioDock.tsx'),
    'utf8'
  );
  assert.ok(dockSrc.includes('โหมดเสียงนุ่ม (Radio EQ)'));

  const settingsSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'settings', 'SettingsView.tsx'),
    'utf8'
  );
  assert.ok(settingsSrc.includes('โหมดเสียงนุ่ม (Radio EQ'));

  const viteSrc = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8');
  const swMatch = viteSrc.match(/noorpath-layout-v(\d+)/);
  assert.ok(swMatch && Number(swMatch[1]) >= 21);
});
