import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { computeNextChromeHidden } from '../src/lib/useAutoHideChrome.ts';
import {
  computeScrollTopForTarget,
  pickCurrentReadingAyah,
  shouldShowScrollToTop,
} from '../src/lib/readingScroll.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('computeNextChromeHidden reveals near top and handles downward/upward thresholds without jitter', () => {
  // Near top (<= 48px) always reveals, including negative iOS overscroll
  assert.deepEqual(
    computeNextChromeHidden({
      currentY: -12,
      lastY: 10,
      anchorY: 10,
      maxScrollY: 1200,
      isHidden: true,
    }),
    { isHidden: false, nextAnchorY: 0 }
  );

  // Small downward jitter (< 14px) does not hide chrome
  assert.deepEqual(
    computeNextChromeHidden({
      currentY: 108,
      lastY: 100,
      anchorY: 100,
      maxScrollY: 1200,
      isHidden: false,
    }),
    { isHidden: false, nextAnchorY: 100 }
  );

  // Downward scroll past threshold (>= 14px) hides chrome
  assert.deepEqual(
    computeNextChromeHidden({
      currentY: 118,
      lastY: 108,
      anchorY: 100,
      maxScrollY: 1200,
      isHidden: false,
    }),
    { isHidden: true, nextAnchorY: 118 }
  );

  // Micro upward movement (< 10px) keeps chrome hidden
  assert.deepEqual(
    computeNextChromeHidden({
      currentY: 112,
      lastY: 118,
      anchorY: 118,
      maxScrollY: 1200,
      isHidden: true,
    }),
    { isHidden: true, nextAnchorY: 118 }
  );

  // Upward scroll past threshold (>= 10px) reveals chrome
  assert.deepEqual(
    computeNextChromeHidden({
      currentY: 104,
      lastY: 112,
      anchorY: 118,
      maxScrollY: 1200,
      isHidden: true,
    }),
    { isHidden: false, nextAnchorY: 104 }
  );

  // Bottom rubber-band bounce ignores reveal so chrome does not flash at end of document
  assert.deepEqual(
    computeNextChromeHidden({
      currentY: 1196,
      lastY: 1200,
      anchorY: 1200,
      maxScrollY: 1200,
      isHidden: true,
    }),
    { isHidden: true, nextAnchorY: 1196 }
  );

  // Direction reversal resets anchor cleanly
  assert.deepEqual(
    computeNextChromeHidden({
      currentY: 295,
      lastY: 300,
      anchorY: 220,
      maxScrollY: 1200,
      isHidden: true,
    }),
    { isHidden: true, nextAnchorY: 300 }
  );
});

test('layout and CSS use native document scroll, edge-to-edge reading, auto-hide transforms, safe-area, and content-visibility', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('viewport-fit=cover'));

  const css = fs.readFileSync(path.join(ROOT_DIR, 'src', 'index.css'), 'utf8');
  assert.equal(/(?<![-\w])height:\s*100(?:%|vh|dvh)/.test(css), false);
  assert.equal(/overflow:\s*hidden/.test(css), false);
  assert.ok(css.includes('min-height: 100dvh;'));
  assert.ok(css.includes('max-width: 820px;'));
  assert.ok(css.includes('@media (max-width: 1024px)'));
  assert.ok(css.includes('transform: translateY(-100%);'));
  assert.ok(css.includes('transform: translateY(100%);'));
  assert.ok(css.includes('env(safe-area-inset-bottom)'));
  assert.ok(css.includes('content-visibility: auto;'));
  assert.ok(css.includes('contain-intrinsic-size:'));

  const appShell = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'layout', 'AppShell.tsx'),
    'utf8'
  );
  assert.ok(appShell.includes('min-h-dvh'));
  assert.equal(appShell.includes('flex h-dvh w-full flex-col overflow-hidden'), false);
  assert.equal(appShell.includes('min-h-0 flex-1 overflow-y-auto'), false);
  // Persistent left rail removed; single website icon opens navigation drawer + mushaf removed from NAV_ITEMS
  assert.equal(appShell.includes('md:w-20 lg:w-60'), false);
  assert.equal(/id:\s*'mushaf'/.test(appShell), false);
  assert.ok(appShell.includes("selectTab('dashboard')"));
  assert.equal(appShell.includes('aria-label="Dashboard"'), false);
  assert.match(
    appShell,
    /aria-label="เปิดเมนูนำทาง"[\s\S]*?<img[\s\S]*?src="\.\/icons\/icon\.svg"/
  );

  const appContext = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'context', 'AppContext.tsx'),
    'utf8'
  );
  assert.ok(appContext.includes("useState<AppTab>('dashboard')"));
  assert.ok(appContext.includes('quranViewMode'));

  const quranHeaderBar = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'quran', 'QuranHeaderBar.tsx'),
    'utf8'
  );
  assert.ok(quranHeaderBar.includes('onPrev'));
  assert.ok(quranHeaderBar.includes('onNext'));
  assert.ok(quranHeaderBar.includes('onOpenSurahPicker'));
  assert.ok(quranHeaderBar.includes('onSelectReader'));
  assert.ok(quranHeaderBar.includes('onSelectMushaf'));
  assert.ok(quranHeaderBar.includes('onOpenSettings'));
  assert.ok(quranHeaderBar.includes('onToggleFullscreen'));
  assert.ok(
    quranHeaderBar.indexOf('onClick={onToggleFullscreen}') <
      quranHeaderBar.indexOf('onClick={onSelectReader}'),
    'Fullscreen toggle icon must appear to the left of the Quran/Mushaf switcher'
  );
  assert.equal(quranHeaderBar.includes('หน้าแรก'), false);
  assert.equal(quranHeaderBar.includes('สารบัญ'), false);

  assert.ok(appContext.includes('isFullWidth'));
  assert.ok(appContext.includes('toggleFullWidth'));
  assert.ok(css.includes('.reading-container.is-full-width'));

  const mushafView = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'mushaf', 'MushafView.tsx'),
    'utf8'
  );
  assert.equal(mushafView.includes('top-1/2 -translate-y-1/2'), false);
  assert.equal(mushafView.includes('Bottom Centered Page Navigator'), false);

  const athkarView = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'athkar', 'AthkarView.tsx'),
    'utf8'
  );
  assert.ok(athkarView.includes('getMushafQcfPages'));
  assert.ok(athkarView.includes('getQcfFontFamily'));
  assert.ok(athkarView.includes('jumpToMushaf'));
  assert.ok(athkarView.includes('เปิดในหน้ามุศฮัฟ'));

  assert.ok(appShell.includes('<ScrollToTopButton'));
  const scrollToTopBtn = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'layout', 'ScrollToTopButton.tsx'),
    'utf8'
  );
  assert.ok(scrollToTopBtn.includes('shouldShowScrollToTop'));
  assert.ok(scrollToTopBtn.includes('กลับด้านบน'));

  const readerView = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'reader', 'ReaderView.tsx'),
    'utf8'
  );
  assert.equal(readerView.includes('เลือกบุ๊กมาร์กหลายอายะฮ์'), false);
  assert.ok(readerView.includes('bookmarkComposerOpen'));

  assert.equal(mushafView.includes('เลือกหลายอายะฮ์'), false);
  assert.ok(mushafView.includes('bookmarkPanelOpen'));

  const dashboardView = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'dashboard', 'DashboardView.tsx'),
    'utf8'
  );
  const topBookmarksIdx = dashboardView.indexOf('Top Bookmarks Visual Strip');
  const calIdx = dashboardView.indexOf('<ActivityCalendarCard');
  const hadithDetailsIdx = dashboardView.indexOf('รายละเอียดฮะดีษ');
  const quranSegIdx = dashboardView.indexOf("{segment === 'quran' && (");
  assert.ok(topBookmarksIdx >= 0 && calIdx > topBookmarksIdx);
  assert.ok(hadithDetailsIdx > calIdx && hadithDetailsIdx < quranSegIdx);
});

test('shouldShowScrollToTop shows only when scrolled past one viewport height', () => {
  assert.equal(shouldShowScrollToTop(0, 900), false);
  assert.equal(shouldShowScrollToTop(900, 900), false);
  assert.equal(shouldShowScrollToTop(901, 900), true);
  assert.equal(shouldShowScrollToTop(500, 0), false);
});

test('computeScrollTopForTarget and pickCurrentReadingAyah prevent 4:10 -> 4:6 drift', () => {
  assert.equal(computeScrollTopForTarget(1200, 320, 80), 1440);
  assert.equal(computeScrollTopForTarget(40, 10, 80), 0);

  // Top of surah always returns first ayah (e.g. Al-Baqarah -> 2:1 -> Page 2)
  assert.equal(
    pickCurrentReadingAyah({
      rects: [
        { ayah: 1, top: 140, bottom: 380 },
        { ayah: 2, top: 380, bottom: 620 },
      ],
      scrollY: 12,
      viewportHeight: 900,
    }),
    1
  );

  // When 4:6 barely peeks below header (bottom: 92) while 4:10 spans focal anchor (140px), picks 4:10 (not 4:6)
  assert.equal(
    pickCurrentReadingAyah({
      rects: [
        { ayah: 6, top: -220, bottom: 92 },
        { ayah: 7, top: 92, bottom: 130 },
        { ayah: 10, top: 130, bottom: 420 },
      ],
      scrollY: 1800,
      viewportHeight: 900,
    }),
    10
  );

  // Pinned target ayah takes priority when still rendered in DOM
  assert.equal(
    pickCurrentReadingAyah({
      rects: [
        { ayah: 8, top: -150, bottom: 200 },
        { ayah: 9, top: 200, bottom: 400 },
        { ayah: 10, top: 400, bottom: 650 },
      ],
      scrollY: 1600,
      viewportHeight: 900,
      pinnedAyah: 10,
    }),
    10
  );

  // Divider gap between ayahs selects the visible ayah closest to headerOffsetPx
  assert.equal(
    pickCurrentReadingAyah({
      rects: [
        { ayah: 9, top: -100, bottom: 120 },
        { ayah: 10, top: 160, bottom: 410 },
      ],
      scrollY: 1500,
      viewportHeight: 900,
    }),
    10
  );
});
