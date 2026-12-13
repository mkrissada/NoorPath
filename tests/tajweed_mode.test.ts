import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ensureQcfV4PageFont,
  getQcfV4FontFamily,
  getQcfV4FontPalette,
  getQcfV4FontUrl,
  hasQcfV4PageFontFailed,
  isQcfV4PageFontLoaded,
} from '../src/lib/qcfFontLoader.ts';
import {
  TAJWEED_LEGEND_GROUPS,
  TAJWEED_LEGEND_OPEN_KEY,
  TAJWEED_STORAGE_KEY,
  loadTajweedLegendOpen,
  loadTajweedMode,
  saveTajweedLegendOpen,
  saveTajweedMode,
} from '../src/lib/tajweed.ts';

function createMockLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('QCF V4 Tajweed COLRv1/CPAL 604-page fonts exist and have valid wOF2 headers', () => {
  const fontsDir = path.join(ROOT_DIR, 'public', 'fonts', 'qcf-v4');
  assert.ok(fs.existsSync(fontsDir), 'public/fonts/qcf-v4 directory must exist');

  for (let page = 1; page <= 604; page++) {
    const filePath = path.join(fontsDir, `p${page}.woff2`);
    assert.ok(fs.existsSync(filePath), `Missing QCF V4 Tajweed font p${page}.woff2`);
    const stat = fs.statSync(filePath);
    assert.ok(stat.size > 500, `Font p${page}.woff2 is unexpectedly small (${stat.size} bytes)`);
    const fd = fs.openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(4);
      fs.readSync(fd, header, 0, 4, 0);
      assert.equal(header.toString('ascii'), 'wOF2', `Invalid wOF2 header in p${page}.woff2`);
    } finally {
      fs.closeSync(fd);
    }
  }
});

test('loadTajweedMode and saveTajweedMode persist np_tajweed_mode in localStorage', () => {
  const prevStorage = globalThis.localStorage;
  const mockStorage = createMockLocalStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });

  try {
    assert.equal(TAJWEED_STORAGE_KEY, 'np_tajweed_mode');
    assert.equal(TAJWEED_LEGEND_OPEN_KEY, 'np_tajweed_legend_open');
    assert.equal(loadTajweedMode(), false);

    saveTajweedMode(true);
    assert.equal(mockStorage.getItem('np_tajweed_mode'), 'true');
    assert.equal(loadTajweedMode(), true);

    saveTajweedMode(false);
    assert.equal(mockStorage.getItem('np_tajweed_mode'), 'false');
    assert.equal(loadTajweedMode(), false);

    assert.equal(loadTajweedLegendOpen(), false);
    saveTajweedLegendOpen(true);
    assert.equal(loadTajweedLegendOpen(), true);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('QCF V4 helpers return expected font family, URL, and theme palettes', () => {
  assert.equal(getQcfV4FontFamily(1), 'NoorPathQCFV4_P1');
  assert.equal(getQcfV4FontFamily(604), 'NoorPathQCFV4_P604');
  assert.equal(getQcfV4FontUrl(1), './fonts/qcf-v4/p1.woff2');
  assert.equal(getQcfV4FontPalette(12, 'light'), '--np-tajweed-light-p12');
  assert.equal(getQcfV4FontPalette(12, 'parchment'), '--np-tajweed-sepia-p12');
  assert.equal(getQcfV4FontPalette(12, 'night'), '--np-tajweed-dark-p12');
});

test('ensureQcfV4PageFont falls back gracefully without throwing when FontFace fails', async () => {
  const prevFontFace = globalThis.FontFace;
  const prevDoc = globalThis.document;

  class FailingFontFace {
    async load(): Promise<FontFace> {
      throw new Error('offline font load failed');
    }
  }

  Object.defineProperty(globalThis, 'FontFace', {
    value: FailingFontFace,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: { fonts: { add: () => undefined } },
    configurable: true,
    writable: true,
  });

  try {
    const res = await ensureQcfV4PageFont(604);
    assert.equal(res, null);
    assert.equal(isQcfV4PageFontLoaded(604), false);
    assert.equal(hasQcfV4PageFontFailed(604), true);
  } finally {
    Object.defineProperty(globalThis, 'FontFace', {
      value: prevFontFace,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: prevDoc,
      configurable: true,
      writable: true,
    });
  }
});

test('index.css, index.html, MushafView, and TajweedLegend configure COLR/CPAL Tajweed mode properly', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  const indexCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'index.css'), 'utf8');
  const mushafView = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'mushaf', 'MushafView.tsx'),
    'utf8'
  );
  const legendFile = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'mushaf', 'TajweedLegend.tsx'),
    'utf8'
  );

  assert.ok(indexHtml.includes('UthmanicTajweed'));
  assert.ok(indexHtml.includes('./fonts/uthmanic-tajweed.woff2'));
  assert.ok(indexCss.includes('@font-palette-values --tajweed-dark'));
  assert.ok(indexCss.includes('.tajweed-enabled'));
  assert.ok(indexCss.includes('html[data-theme="night"] .tajweed-enabled'));
  assert.ok(mushafView.includes('tajweedMode'));
  assert.ok(mushafView.includes('TajweedLegend'));
  assert.ok(mushafView.includes('ensureQcfV4PageFont'));
  assert.ok(mushafView.includes('getQcfV4FontPalette'));
  assert.equal(TAJWEED_LEGEND_GROUPS.length, 4);
  assert.ok(legendFile.includes('TAJWEED_LEGEND_GROUPS'));
});
