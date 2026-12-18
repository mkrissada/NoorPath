import { Sparkles, X } from 'lucide-react';
import {
  ISLAMIC_SPECIAL_SYMBOLS,
  ISLAMIC_SYMBOL_CATEGORIES,
} from '../../lib/islamicSymbols';

interface SpecialSymbolsBarProps {
  onInsert: (snippet: string) => void;
  onClose: () => void;
}

export function SpecialSymbolsBar({ onInsert, onClose }: SpecialSymbolsBarProps) {
  return (
    <div className="rounded-xl border border-[var(--gold)]/45 bg-[var(--bg-elevated)] p-3 space-y-3 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
          แทรกอักขระพิเศษและคำสรรเสริญภาษาอาหรับ
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดแถบอักขระพิเศษ"
          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-2.5">
        {ISLAMIC_SYMBOL_CATEGORIES.map((cat) => {
          const items = ISLAMIC_SPECIAL_SYMBOLS.filter((s) => s.category === cat.id);
          return (
            <div key={cat.id} className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                {cat.label}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onInsert(` ${item.insertText} `)}
                    title={`${item.labelTh}${item.fullArabic ? ` (${item.fullArabic})` : ''}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/35"
                  >
                    <span
                      dir="rtl"
                      className={
                        item.isSymbolGlyph
                          ? 'islamic-symbol text-lg leading-none text-[var(--text-primary)]'
                          : 'islamic-inline-ar text-sm text-[var(--text-primary)]'
                      }
                    >
                      {item.display}
                    </span>
                    <span className="font-thai text-[11px] text-[var(--text-secondary)]">
                      {item.labelTh}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
