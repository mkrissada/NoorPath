import type { TafsirContentBlock } from '../../types/models';
import { renderRichInlineText } from '../articles/ArticleContentRenderer';

interface TafsirBlocksViewProps {
  blocks: TafsirContentBlock[];
  thaiFontSize: number;
  arabicFontSize: number;
  compact?: boolean;
}

export function TafsirBlocksView({
  blocks,
  thaiFontSize,
  arabicFontSize,
  compact = false,
}: TafsirBlocksViewProps) {
  const effectiveThaiSize = compact ? Math.max(14, thaiFontSize - 1) : Math.max(15, thaiFontSize);
  const effectiveArabicSize = compact
    ? Math.max(20, Math.min(30, arabicFontSize - 4))
    : Math.max(22, Math.min(36, arabicFontSize - 2));

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <h4
              key={idx}
              className="font-thai m-0 pt-1 font-bold leading-snug text-[var(--accent-text)]"
              style={{ fontSize: `${effectiveThaiSize + 1}px` }}
            >
              {renderRichInlineText(block.text)}
            </h4>
          );
        }

        if (block.type === 'arabic') {
          return (
            <div
              key={idx}
              dir="rtl"
              className={`tafsir-arabic rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/85 whitespace-pre-line ${
                compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'
              }`}
              style={{ fontSize: `${effectiveArabicSize}px` }}
            >
              {block.text}
            </div>
          );
        }

        if (block.type === 'list-item') {
          return (
            <div
              key={idx}
              className="font-thai flex items-start gap-2 pl-2 text-[var(--text-primary)] leading-relaxed"
              style={{ fontSize: `${effectiveThaiSize}px` }}
            >
              <span className="mt-0.5 shrink-0 font-bold text-[var(--accent)]">•</span>
              <span className="whitespace-pre-line">{renderRichInlineText(block.text)}</span>
            </div>
          );
        }

        if (block.type === 'footnote') {
          return (
            <div
              key={idx}
              className="font-thai rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/75 px-3 py-2 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line"
            >
              {renderRichInlineText(block.text)}
            </div>
          );
        }

        return (
          <p
            key={idx}
            className="font-thai m-0 leading-relaxed whitespace-pre-line text-[var(--text-primary)]"
            style={{ fontSize: `${effectiveThaiSize}px` }}
          >
            {renderRichInlineText(block.text)}
          </p>
        );
      })}
    </div>
  );
}
