import type { ThemeMode } from '../types/models.ts';

const BASE = import.meta.env?.BASE_URL || './';

const loadedPages = new Set<number>();
const inFlightLoads = new Map<number, Promise<string>>();

const loadedV4Pages = new Set<number>();
const failedV4Pages = new Set<number>();
const inFlightV4Loads = new Map<number, Promise<string | null>>();
const registeredV4Palettes = new Set<number>();
let v4PaletteStyleEl: HTMLStyleElement | null = null;

function getCleanBase(): string {
  return BASE.endsWith('/') ? BASE : `${BASE}/`;
}

export function getQcfFontFamily(page: number): string {
  return `NoorPathQCF_P${page}`;
}

export function getQcfFontUrl(page: number): string {
  return `${getCleanBase()}fonts/qcf-v2/p${page}.woff2`;
}

export function isQcfPageFontLoaded(page: number): boolean {
  return loadedPages.has(page);
}

export async function ensureQcfPageFont(page: number): Promise<string> {
  const clamped = Math.max(1, Math.min(604, Math.floor(page)));
  const family = getQcfFontFamily(clamped);

  if (loadedPages.has(clamped)) {
    return family;
  }

  const existing = inFlightLoads.get(clamped);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    try {
      if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
        const url = getQcfFontUrl(clamped);
        const face = new FontFace(family, `url("${url}") format("woff2")`, {
          display: 'block',
        });
        const loaded = await face.load();
        document.fonts.add(loaded);
      }
      loadedPages.add(clamped);
      return family;
    } finally {
      inFlightLoads.delete(clamped);
    }
  })();

  inFlightLoads.set(clamped, promise);
  return promise;
}

export function getQcfV4FontFamily(page: number): string {
  return `NoorPathQCFV4_P${page}`;
}

export function getQcfV4FontUrl(page: number): string {
  return `${getCleanBase()}fonts/qcf-v4/p${page}.woff2`;
}

export function getQcfV4FontPalette(page: number, theme: ThemeMode): string {
  const clamped = Math.max(1, Math.min(604, Math.floor(page)));
  if (theme === 'night') return `--np-tajweed-dark-p${clamped}`;
  if (theme === 'parchment') return `--np-tajweed-sepia-p${clamped}`;
  return `--np-tajweed-light-p${clamped}`;
}

export function isQcfV4PageFontLoaded(page: number): boolean {
  return loadedV4Pages.has(page);
}

export function hasQcfV4PageFontFailed(page: number): boolean {
  return failedV4Pages.has(page);
}

function registerQcfV4Palettes(page: number): void {
  if (typeof document === 'undefined' || registeredV4Palettes.has(page)) return;
  registeredV4Palettes.add(page);
  if (!v4PaletteStyleEl) {
    v4PaletteStyleEl = document.getElementById('noorpath-qcf-v4-palettes') as HTMLStyleElement | null;
    if (!v4PaletteStyleEl) {
      v4PaletteStyleEl = document.createElement('style');
      v4PaletteStyleEl.id = 'noorpath-qcf-v4-palettes';
      document.head.appendChild(v4PaletteStyleEl);
    }
  }
  const family = getQcfV4FontFamily(page);
  v4PaletteStyleEl.appendChild(
    document.createTextNode(
      `@font-palette-values --np-tajweed-light-p${page}{font-family:"${family}";base-palette:0;}` +
        `@font-palette-values --np-tajweed-dark-p${page}{font-family:"${family}";base-palette:1;}` +
        `@font-palette-values --np-tajweed-sepia-p${page}{font-family:"${family}";base-palette:2;}`
    )
  );
}

export async function ensureQcfV4PageFont(page: number): Promise<string | null> {
  const clamped = Math.max(1, Math.min(604, Math.floor(page)));
  const family = getQcfV4FontFamily(clamped);

  if (loadedV4Pages.has(clamped)) {
    return family;
  }

  const existing = inFlightV4Loads.get(clamped);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<string | null> => {
    try {
      if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
        const url = getQcfV4FontUrl(clamped);
        const face = new FontFace(family, `url("${url}") format("woff2")`, {
          display: 'swap',
        });
        const loaded = await face.load();
        document.fonts.add(loaded);
        registerQcfV4Palettes(clamped);
      }
      failedV4Pages.delete(clamped);
      loadedV4Pages.add(clamped);
      return family;
    } catch {
      failedV4Pages.add(clamped);
      return null;
    } finally {
      inFlightV4Loads.delete(clamped);
    }
  })();

  inFlightV4Loads.set(clamped, promise);
  return promise;
}
