import { AlertCircle, ArrowUpRight, BookOpen, BookText } from 'lucide-react';
import type { SurahAyahLookupResult } from '../../lib/surahSearch';

interface SurahAyahJumpCardProps {
  lookup: SurahAyahLookupResult;
  onJumpToQuran: (surah: number, ayah: number) => void;
  onJumpToMushaf?: (surah: number, ayah: number) => void;
}

export function SurahAyahJumpCard({
  lookup,
  onJumpToQuran,
  onJumpToMushaf,
}: SurahAyahJumpCardProps) {
  if (lookup.kind === 'none') {
    return null;
  }

  if (lookup.kind === 'invalid') {
    return (
      <div
        role="alert"
        className="flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 text-left text-xs text-[var(--danger)]"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 space-y-0.5">
          <div className="font-bold">ไม่พบอายะฮ์ดังกล่าว</div>
          <div className="leading-relaxed opacity-90">{lookup.message}</div>
        </div>
      </div>
    );
  }

  const { surah, ayah } = lookup;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onJumpToQuran(surah.number, ayah)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onJumpToQuran(surah.number, ayah);
        }
      }}
      className="group cursor-pointer rounded-xl border border-[var(--accent)]/60 bg-[var(--accent-soft)]/70 p-3 text-left transition-colors hover:bg-[var(--accent-soft)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <span>
              ไปที่อัลกุรอาน {surah.number}:{ayah}
            </span>
          </div>
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            ซูเราะฮ์ {surah.nameTh} ({surah.nameEn}) • อายะฮ์ที่ {ayah}/{surah.ayahCount}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            กด Enter หรือคลิกเพื่อไปที่อายะฮ์นี้
          </div>
        </div>
        <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </div>

      {onJumpToMushaf && (
        <div className="mt-2 flex items-center gap-2 pt-1.5 border-t border-[var(--accent)]/20">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onJumpToMushaf(surah.number, ayah);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <BookText className="h-3 w-3 text-[var(--accent-text)]" />
            เปิดในมุศฮัฟ
          </button>
        </div>
      )}
    </div>
  );
}
