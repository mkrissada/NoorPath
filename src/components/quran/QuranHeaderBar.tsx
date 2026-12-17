import {
  BookOpen,
  BookText,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  Moon,
  Settings,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { useHeaderSlot } from '../../context/HeaderSlotContext';
import type { QuranViewMode } from '../../types/models';

interface QuranHeaderBarProps {
  mode: QuranViewMode;
  surahLabel: string;
  prevDisabled: boolean;
  nextDisabled: boolean;
  prevTitle: string;
  nextTitle: string;
  onPrev: () => void;
  onNext: () => void;
  onOpenSurahPicker: () => void;
  onSelectDashboard: () => void;
  onSelectRamadan?: () => void;
  onSelectReader: () => void;
  onSelectMushaf: () => void;
  onOpenSettings: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  settingsOpen: boolean;
  hasActiveBadge?: boolean;
}

/**
 * Shared top-header controls for the unified Quran / Mushaf experience,
 * portaled into AppShell's auto-hiding header slot.
 */
export function QuranHeaderBar({
  mode,
  surahLabel,
  prevDisabled,
  nextDisabled,
  prevTitle,
  nextTitle,
  onPrev,
  onNext,
  onOpenSurahPicker,
  onSelectDashboard,
  onSelectRamadan,
  onSelectReader,
  onSelectMushaf,
  onOpenSettings,
  isFullscreen,
  onToggleFullscreen,
  settingsOpen,
  hasActiveBadge = false,
}: QuranHeaderBarProps) {
  const { headerSlotEl } = useHeaderSlot();
  if (!headerSlotEl) return null;

  return createPortal(
    <div className="flex min-w-0 flex-1 items-center justify-between gap-1.5 sm:gap-3">
      {/* Left/Center: [<] Current Surah Name ▾ [>] */}
      <div className="flex min-w-0 items-center gap-0.5 sm:gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5">
        <button
          type="button"
          disabled={prevDisabled}
          onClick={onPrev}
          title={prevTitle}
          aria-label={prevTitle}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSurahPicker}
          title="เปลี่ยนซูเราะฮ์"
          className="flex min-h-[32px] min-w-0 items-center gap-1 rounded-lg px-2 sm:px-2.5 text-xs sm:text-sm font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          <span className="truncate max-w-[130px] sm:max-w-[240px]">{surahLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        </button>

        <button
          type="button"
          disabled={nextDisabled}
          onClick={onNext}
          title={nextTitle}
          aria-label={nextTitle}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Right: Fullscreen + Quran/Mushaf Icon Switcher + Gear Settings Icon */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'ออกจากโหมดเต็มจอ' : 'โหมดอ่านเต็มจอ'}
          title={isFullscreen ? 'ออกจากโหมดเต็มจอ (Esc)' : 'โหมดอ่านเต็มจอ'}
          className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
            isFullscreen
              ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
              : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>

        <div
          className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5"
          role="group"
          aria-label="สลับโหมดอัลกุรอานและมุศฮัฟ"
        >
          <button
            type="button"
            onClick={onSelectDashboard}
            aria-pressed={mode === 'dashboard'}
            aria-label="Quran"
            title="Quran"
            className={`flex h-8 w-9 items-center justify-center rounded-lg transition-colors ${
              mode === 'dashboard'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
          </button>
          {onSelectRamadan && (
            <button
              type="button"
              onClick={onSelectRamadan}
              aria-pressed={mode === 'ramadan'}
              aria-label="แผนคอตัมรอมฎอน 1448"
              title="แผนคอตัมรอมฎอน 1448"
              className={`flex h-8 w-9 items-center justify-center rounded-lg transition-colors ${
                mode === 'ramadan'
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Moon className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onSelectReader}
            aria-pressed={mode === 'reader'}
            aria-label="โหมดอัลกุรอานพร้อมคำแปล"
            title="อัลกุรอานพร้อมคำแปล"
            className={`flex h-8 w-9 items-center justify-center rounded-lg transition-colors ${
              mode === 'reader'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BookOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onSelectMushaf}
            aria-pressed={mode === 'mushaf'}
            aria-label="โหมดมุศฮัฟ"
            title="มุศฮัฟ (หน้าเล่มจริง)"
            className={`flex h-8 w-9 items-center justify-center rounded-lg transition-colors ${
              mode === 'mushaf'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BookText className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="ตั้งค่าการอ่าน"
          aria-expanded={settingsOpen}
          title="ตั้งค่าและตัวเลือกการอ่าน"
          className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
            settingsOpen
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Settings className="h-4 w-4" />
          {hasActiveBadge && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--gold)]" />
          )}
        </button>
      </div>
    </div>,
    headerSlotEl
  );
}
