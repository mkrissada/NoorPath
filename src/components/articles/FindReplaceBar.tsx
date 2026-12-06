import { Replace, RotateCcw, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  countTextOccurrences,
  replaceAllOccurrences,
  replaceFirstOccurrence,
} from '../../lib/textReplace';

interface FindReplaceBarProps {
  text: string;
  onChangeText: (nextText: string) => void;
  onClose: () => void;
  onReplaced?: (summary: string) => void;
}

const PRESETS: Array<{ find: string; replace: string }> = [
  { find: 'เราะซูล', replace: 'รอซูล' },
  { find: 'หะดีษ', replace: 'ฮะดีษ' },
  { find: 'อัลลอหฺ', replace: 'อัลลอฮ์' },
  { find: 'เศาะหาบะฮ์', replace: 'เศาะฮาบะฮ์' },
];

export function FindReplaceBar({
  text,
  onChangeText,
  onClose,
  onReplaced,
}: FindReplaceBarProps) {
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');
  const [undoSnapshot, setUndoSnapshot] = useState<string | null>(null);

  const matchCount = useMemo(
    () => countTextOccurrences(text, findTerm),
    [text, findTerm]
  );

  const handleReplaceFirst = () => {
    if (!findTerm) return;
    const prev = text;
    const { result, replaced } = replaceFirstOccurrence(text, findTerm, replaceTerm);
    if (!replaced) return;
    setUndoSnapshot(prev);
    onChangeText(result);
    onReplaced?.(`แทนที่ “${findTerm}” → “${replaceTerm}” 1 จุด`);
  };

  const handleReplaceAll = () => {
    if (!findTerm) return;
    const prev = text;
    const { result, count } = replaceAllOccurrences(text, findTerm, replaceTerm);
    if (count === 0) return;
    setUndoSnapshot(prev);
    onChangeText(result);
    onReplaced?.(`แทนที่ “${findTerm}” → “${replaceTerm}” ทั้งหมด ${count} จุด`);
  };

  const handleUndo = () => {
    if (undoSnapshot === null) return;
    const snapshot = undoSnapshot;
    setUndoSnapshot(null);
    onChangeText(snapshot);
    onReplaced?.('ย้อนกลับการแทนที่คำล่าสุดแล้ว');
  };

  return (
    <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--bg-elevated)] p-3 space-y-2.5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
            <Replace className="h-3.5 w-3.5 text-[var(--accent)]" />
            ค้นหาและแทนที่คำทั้งบทความ
          </span>
          {findTerm && (
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                matchCount > 0
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {matchCount > 0 ? `พบ ${matchCount} จุด` : 'ไม่พบคำนี้'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดแถบค้นหาและแทนที่"
          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={findTerm}
          onChange={(e) => setFindTerm(e.target.value)}
          placeholder="ค้นหาคำ (เช่น เราะซูล)"
          className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
        <input
          type="text"
          value={replaceTerm}
          onChange={(e) => setReplaceTerm(e.target.value)}
          placeholder="แทนที่ด้วย (เช่น รอซูล)"
          className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-[var(--text-muted)] mr-1">คำที่ใช้บ่อย:</span>
          {PRESETS.map((p) => (
            <button
              key={`${p.find}->${p.replace}`}
              type="button"
              onClick={() => {
                setFindTerm(p.find);
                setReplaceTerm(p.replace);
              }}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              {p.find} → {p.replace}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {undoSnapshot !== null && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>เลิกทำล่าสุด</span>
            </button>
          )}
          <button
            type="button"
            disabled={matchCount === 0}
            onClick={handleReplaceFirst}
            className="min-h-[32px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-40"
          >
            แทนที่ 1 จุด
          </button>
          <button
            type="button"
            disabled={matchCount === 0}
            onClick={handleReplaceAll}
            className="min-h-[32px] rounded-lg bg-[var(--accent)] px-3 text-xs font-bold text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            แทนที่ทั้งหมด ({matchCount})
          </button>
        </div>
      </div>
    </div>
  );
}
