import {
  ArrowLeft,
  BookOpen,
  Brain,
  LayoutDashboard,
  Menu,
  Moon,
  Newspaper,
  NotebookPen,
  ScrollText,
  Settings,
  Sparkles,
  Sun,
  SwatchBook,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useAudio } from '../../context/AudioContext';
import { HeaderSlotContext } from '../../context/HeaderSlotContext';
import { useAutoHideChrome } from '../../lib/useAutoHideChrome';
import type { AppTab, ThemeMode } from '../../types/models';
import { AudioDock } from './AudioDock';
import { ScrollToTopButton } from './ScrollToTopButton';

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  mobilePrimary?: boolean;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'reader', label: 'Quran', shortLabel: 'Quran', icon: BookOpen, mobilePrimary: true },
  { id: 'hifz', label: 'Hifz', shortLabel: 'Hifz', icon: Brain, mobilePrimary: true },
  { id: 'hadith', label: 'Hadith', shortLabel: 'Hadith', icon: ScrollText, mobilePrimary: true },
  { id: 'athkar', label: 'Azkar', shortLabel: 'Azkar', icon: Sparkles, mobilePrimary: true },
  { id: 'awamm', label: 'Awamm+', shortLabel: 'Awamm+', icon: NotebookPen },
  { id: 'tafsir', label: 'Articles', shortLabel: 'Articles', icon: Newspaper },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_PRIMARY_ITEMS = NAV_ITEMS.filter((item) => item.mobilePrimary);
const MOBILE_MORE_ITEMS = NAV_ITEMS.filter((item) => !item.mobilePrimary);

const THEME_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'parchment', label: 'กระดาษ', icon: SwatchBook },
  { id: 'light', label: 'สว่าง', icon: Sun },
  { id: 'night', label: 'กลางคืน', icon: Moon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeTab,
    setActiveTab,
    canGoBack,
    previousTab,
    goBack,
    quranViewMode,
    readerTarget,
    isFullscreen,
    settings,
    updateSettings,
  } = useApp();
  const { currentSurah, isLoadingAudio } = useAudio();
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [dashboardSettingsOpen, setDashboardSettingsOpen] = useState(false);
  const [headerSlotEl, setHeaderSlotEl] = useState<HTMLDivElement | null>(null);
  const dashboardSettingsRef = useRef<HTMLDivElement | null>(null);
  const readerTargetRef = useRef(readerTarget);
  readerTargetRef.current = readerTarget;

  const isQuranScreen = activeTab === 'reader' || activeTab === 'mushaf';
  const isMushafOpen = isQuranScreen && quranViewMode === 'mushaf';
  const showBackButton = !isMushafOpen && (canGoBack || activeTab !== 'dashboard');
  const previousTabLabel = previousTab
    ? NAV_ITEMS.find((item) => item.id === previousTab)?.label
    : undefined;
  const isMoreTabActive = MOBILE_MORE_ITEMS.some((item) => item.id === activeTab);
  const hasAudioDock = currentSurah !== null || isLoadingAudio;

  const { chromeHidden, showChrome, handleReadingAreaClick } = useAutoHideChrome({
    disabled: moreMenuOpen || navDrawerOpen || dashboardSettingsOpen,
    resetKey: `${activeTab}:${quranViewMode}`,
  });

  useEffect(() => {
    setDashboardSettingsOpen(false);
  }, [activeTab]);

  useEffect(() => {
    if (!dashboardSettingsOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        dashboardSettingsRef.current &&
        !dashboardSettingsRef.current.contains(e.target as Node)
      ) {
        setDashboardSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDashboardSettingsOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dashboardSettingsOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const recentReaderJump =
      (activeTab === 'reader' || activeTab === 'mushaf') &&
      quranViewMode === 'reader' &&
      readerTargetRef.current !== null &&
      Date.now() - readerTargetRef.current.nonce < 2500;
    if (recentReaderJump) return;
    window.scrollTo(0, 0);
  }, [activeTab, quranViewMode]);

  useEffect(() => {
    if (!navDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navDrawerOpen]);

  const selectTab = (tab: AppTab) => {
    setActiveTab(tab);
    setMoreMenuOpen(false);
    setNavDrawerOpen(false);
  };

  const handleGoBack = () => {
    setMoreMenuOpen(false);
    setNavDrawerOpen(false);
    if (canGoBack) {
      goBack();
    } else {
      setActiveTab('dashboard');
    }
  };

  const adjustArabicSize = (delta: number) => {
    const next = Math.max(20, Math.min(48, settings.arabicFontSize + delta));
    updateSettings({ arabicFontSize: next });
  };

  const mainBottomPad = !isFullscreen
    ? hasAudioDock
      ? 'pb-[calc(11.5rem+env(safe-area-inset-bottom))] md:pb-[calc(8.5rem+env(safe-area-inset-bottom))]'
      : 'pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8'
    : hasAudioDock
      ? 'pb-[calc(8.5rem+env(safe-area-inset-bottom))]'
      : 'pb-8';

  const scrollTopBottomClass = chromeHidden
    ? 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'
    : !isFullscreen && hasAudioDock
      ? 'bottom-[calc(11.5rem+env(safe-area-inset-bottom))] md:bottom-[calc(7.5rem+env(safe-area-inset-bottom))]'
      : !isFullscreen
        ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-[calc(1.25rem+env(safe-area-inset-bottom))]'
        : hasAudioDock
          ? 'bottom-[calc(7.5rem+env(safe-area-inset-bottom))]'
          : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]';

  return (
    <div className="flex min-h-dvh w-full flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Slide-over Navigation Sidebar Drawer (opened via Menu icon) */}
      {!isFullscreen && navDrawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="ปิดเมนูนำทาง"
            onClick={() => setNavDrawerOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
          />
          <aside
            className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col justify-between overflow-y-auto border-r border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-4 shadow-2xl safe-top safe-bottom"
            aria-label="เมนูหลัก"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  onClick={() => selectTab('dashboard')}
                  className="flex min-w-0 items-center gap-3 rounded-xl p-1 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                >
                  <img
                    src="./icons/icon.svg"
                    alt="NoorPath"
                    className="h-9 w-9 shrink-0 rounded-xl shadow-sm"
                  />
                  <div className="min-w-0">
                    <div className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                      NoorPath
                    </div>
                    <div className="truncate text-xs text-[var(--text-muted)]">
                      Quran • Hifz • Hadith
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setNavDrawerOpen(false)}
                  aria-label="ปิดแถบข้าง"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav className="space-y-1.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.id === 'reader' ? isQuranScreen : activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[var(--accent)] text-white shadow-sm'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="mt-6 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/70 p-3 text-xs text-[var(--text-secondary)]">
              <div className="font-semibold text-[var(--text-primary)]">Private iPad PWA</div>
              <div className="mt-0.5 leading-relaxed">
                ข้อมูล Bookmark และความคืบหน้าท่องจำทั้งหมดเก็บไว้ในเครื่องแบบ Zero-Cost
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        {!isFullscreen && (
          <header
            className={`chrome-header safe-top sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-2.5 sm:px-5 py-2 sm:py-2.5 ${
              chromeHidden ? 'is-hidden' : ''
            }`}
          >
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNavDrawerOpen(true)}
                aria-label="เปิดเมนูนำทาง"
                aria-expanded={navDrawerOpen}
                title="เปิดเมนูเลือกหมวด"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all hover:opacity-90 ${
                  navDrawerOpen
                    ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                    : ''
                }`}
              >
                <img
                  src="./icons/icon.svg"
                  alt="NoorPath"
                  className="h-8 w-8 rounded-lg shadow-xs"
                />
              </button>

              {showBackButton && (
                <button
                  type="button"
                  onClick={handleGoBack}
                  aria-label={previousTabLabel ? `กลับไป ${previousTabLabel}` : 'กลับไปหน้าก่อน'}
                  title={previousTabLabel ? `กลับไป ${previousTabLabel}` : 'กลับไปหน้าก่อน'}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 sm:px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">Back</span>
                </button>
              )}
            </div>

            {isQuranScreen ? (
              <div
                ref={setHeaderSlotEl}
                className="flex min-w-0 flex-1 items-center justify-between gap-1.5 sm:gap-2"
              />
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <h1 className="truncate text-sm sm:text-lg font-bold text-[var(--text-primary)]">
                    {NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'NoorPath'}
                  </h1>
                </div>

                {activeTab === 'dashboard' ? (
                  <div ref={dashboardSettingsRef} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setDashboardSettingsOpen((v) => !v)}
                      aria-expanded={dashboardSettingsOpen}
                      aria-label="ตั้งค่าการแสดงผล Dashboard"
                      title="ตั้งค่าการแสดงผล"
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                        dashboardSettingsOpen
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Settings className="h-4.5 w-4.5" />
                    </button>

                    {dashboardSettingsOpen && (
                      <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 shadow-xl space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[var(--text-primary)]">
                            ตั้งค่าการแสดงผลด่วน
                          </span>
                          <button
                            type="button"
                            onClick={() => setDashboardSettingsOpen(false)}
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                            aria-label="ปิดเมนูตั้งค่า"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            ขนาดตัวอักษรอาหรับ
                          </div>
                          <div className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1 text-xs">
                            <button
                              type="button"
                              onClick={() => adjustArabicSize(-2)}
                              className="min-h-[34px] flex-1 rounded-lg font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                              title="ลดขนาดตัวอักษรอาหรับ"
                            >
                              ع-
                            </button>
                            <span className="px-3 text-xs font-bold tabular-nums text-[var(--text-primary)]">
                              {settings.arabicFontSize}px
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustArabicSize(2)}
                              className="min-h-[34px] flex-1 rounded-lg font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                              title="เพิ่มขนาดตัวอักษรอาหรับ"
                            >
                              ع+
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            ธีมการอ่าน
                          </div>
                          <div
                            className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1"
                            role="group"
                            aria-label="ธีมการอ่าน"
                          >
                            {THEME_OPTIONS.map((opt) => {
                              const Icon = opt.icon;
                              const selected = settings.theme === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => updateSettings({ theme: opt.id })}
                                  className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors ${
                                    selected
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                  title={`ธีม${opt.label}`}
                                >
                                  <Icon className="h-3.5 w-3.5" />
                                  <span>{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setDashboardSettingsOpen(false);
                            selectTab('settings');
                          }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] py-2 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                        >
                          เปิดหน้าตั้งค่าทั้งหมด →
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                    {/* Quick Arabic font stepper */}
                    <div className="flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => adjustArabicSize(-2)}
                        className="min-h-[34px] px-2 sm:px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        title="ลดขนาดตัวอักษรอาหรับ"
                      >
                        ع-
                      </button>
                      <span className="px-1 sm:px-1.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                        {settings.arabicFontSize}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustArabicSize(2)}
                        className="min-h-[34px] px-2 sm:px-2.5 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        title="เพิ่มขนาดตัวอักษรอาหรับ"
                      >
                        ع+
                      </button>
                    </div>

                    {/* Quick 3-theme pill switcher */}
                    <div
                      className="flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5"
                      role="group"
                      aria-label="ธีมการอ่าน"
                    >
                      {THEME_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const selected = settings.theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateSettings({ theme: opt.id })}
                            className={`flex min-h-[34px] items-center gap-1 rounded-lg px-2 sm:px-2.5 text-xs font-medium transition-colors ${
                              selected
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                            title={`ธีม${opt.label}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </header>
        )}

        {/* Active Module Native Document Body */}
        <HeaderSlotContext.Provider value={{ headerSlotEl, chromeHidden }}>
          <main onClick={handleReadingAreaClick} className={`flex-1 ${mainBottomPad}`}>
            {children}
          </main>
        </HeaderSlotContext.Provider>

        {/* Mobile "More" Drawer Sheet */}
        {!isFullscreen && moreMenuOpen && (
          <div className="fixed inset-0 z-40 flex flex-col justify-end md:hidden">
            <button
              type="button"
              aria-label="ปิดเมนูเพิ่มเติม"
              onClick={() => setMoreMenuOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
            />
            <div className="relative z-10 rounded-t-2xl border-t border-[var(--border-color)] bg-[var(--bg-surface)] px-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-bold text-[var(--text-primary)]">More</span>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  aria-label="ปิด"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {MOBILE_MORE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`flex min-h-[52px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Global Back-to-Top Button across all sections */}
        <ScrollToTopButton
          bottomOffsetClass={scrollTopBottomClass}
          hidden={navDrawerOpen || moreMenuOpen}
          resetKey={`${activeTab}:${quranViewMode}`}
          onBeforeScrollTop={showChrome}
        />

        {/* Fixed Auto-Hiding Bottom Chrome (Audio Dock + Mobile Tab Bar) */}
        {(hasAudioDock || !isFullscreen) && (
          <div
            className={`chrome-bottom fixed bottom-0 left-0 right-0 z-[45] ${
              chromeHidden ? 'is-hidden' : ''
            }`}
          >
            <AudioDock isBottomMostOnMobile={isFullscreen} />

            {!isFullscreen && (
              <nav
                className="safe-bottom flex items-center justify-around border-t border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-1 pt-1 md:hidden"
                aria-label="เมนูหลักมือถือ"
              >
                {MOBILE_PRIMARY_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active =
                    (item.id === 'reader' ? isQuranScreen : activeTab === item.id) &&
                    !moreMenuOpen;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[11px] font-medium ${
                        active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                      <span className="max-w-full truncate">{item.shortLabel}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((prev) => !prev)}
                  aria-expanded={moreMenuOpen}
                  className={`flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[11px] font-medium ${
                    moreMenuOpen || isMoreTabActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Menu className="h-5 w-5" />
                  <span className="max-w-full truncate">More</span>
                </button>
              </nav>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
