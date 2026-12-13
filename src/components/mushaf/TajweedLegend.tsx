import { ChevronDown, ChevronUp, Palette } from 'lucide-react';
import { useState } from 'react';
import {
  TAJWEED_LEGEND_GROUPS,
  loadTajweedLegendOpen,
  saveTajweedLegendOpen,
} from '../../lib/tajweed';
import type { ThemeMode } from '../../types/models';

interface TajweedLegendProps {
  theme: ThemeMode;
  fallbackNotice?: boolean;
}

export function TajweedLegend({ theme, fallbackNotice = false }: TajweedLegendProps) {
  const [open, setOpen] = useState<boolean>(loadTajweedLegendOpen);
  const isDark = theme === 'night';

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      saveTajweedLegendOpen(next);
      return next;
    });
  };

  return (
    <div className="mb-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 text-left font-semibold text-[var(--text-primary)] hover:text-[var(--accent)]"
        >
          <Palette className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>ความหมายสีตัจญวีด (4 กลุ่มหลัก)</span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            <span className="hidden sm:inline-flex items-center gap-1">
              {TAJWEED_LEGEND_GROUPS.map((g) => (
                <span
                  key={g.id}
                  className="inline-block h-2.5 w-2.5 rounded-full border border-black/10 dark:border-white/15"
                  style={{ backgroundColor: isDark ? g.swatchDark : g.swatchLight }}
                  title={g.title}
                />
              ))}
            </span>
            {open ? (
              <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
            )}
          </span>
        </button>
      </div>

      {fallbackNotice && (
        <div className="mt-2 rounded-lg bg-[var(--gold-soft)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
          บางหน้ายังโหลดฟอนต์สีตัจญวีดไม่สำเร็จ (อาจกำลังออฟไลน์) — แสดงผลด้วยฟอนต์ Uthmani ปกติชั่วคราว
        </div>
      )}

      {open && (
        <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-[var(--border-color)] pt-2.5 sm:grid-cols-2">
          {TAJWEED_LEGEND_GROUPS.map((group) => (
            <div
              key={group.id}
              className="flex items-start gap-2 rounded-xl bg-[var(--bg-subtle)]/70 px-2.5 py-2"
            >
              <span
                className="mt-1 h-3 w-3 shrink-0 rounded-full border border-black/10"
                style={{ backgroundColor: isDark ? group.swatchDark : group.swatchLight }}
              />
              <div className="min-w-0 leading-relaxed">
                <span className="font-semibold text-[var(--text-primary)]">{group.title}: </span>
                <span className="text-[var(--text-secondary)]">{group.description}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
