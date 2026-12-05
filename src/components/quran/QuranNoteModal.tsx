import {
  Check,
  MessageSquarePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatAyahSelectionLabel,
  normalizeAyahNumbers,
} from '../../lib/bookmarks';
import { buildAyahRange } from '../../lib/quranNotes';
import type { QuranNote } from '../../types/models';

export interface QuranNoteModalProps {
  open: boolean;
  surah: number;
  surahNameTh: string;
  maxAyah: number;
  anchorAyah: number;
  initialAyahs?: number[];
  editingNote?: QuranNote | null;
  existingAyahNotes?: QuranNote[];
  ayahPreviewText?: string;
  onSave: (payload: {
    id?: string;
    surah: number;
    surahNameTh: string;
    ayahs: number[];
    content: string;
  }) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

export function QuranNoteModal({
  open,
  surah,
  surahNameTh,
  maxAyah,
  anchorAyah,
  initialAyahs,
  editingNote = null,
  existingAyahNotes = [],
  ayahPreviewText,
  onSave,
  onDelete,
  onClose,
}: QuranNoteModalProps) {
  const [activeNoteId, setActiveNoteId] = useState<string | undefined>(undefined);
  const [scopeMode, setScopeMode] = useState<'single' | 'multi'>('single');
  const [singleAyah, setSingleAyah] = useState<number>(anchorAyah);
  const [selectedAyahs, setSelectedAyahs] = useState<number[]>([anchorAyah]);
  const [rangeStart, setRangeStart] = useState<number>(anchorAyah);
  const [rangeEnd, setRangeEnd] = useState<number>(anchorAyah);
  const [content, setContent] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadDraftFromState = (
    targetNote: QuranNote | null | undefined,
    fallbackAyahs: number[]
  ) => {
    const base = targetNote ? targetNote.ayahs : fallbackAyahs;
    const norm = normalizeAyahNumbers(base.length > 0 ? base : [anchorAyah]);
    const isMulti = norm.length > 1;
    setActiveNoteId(targetNote?.id);
    setScopeMode(isMulti ? 'multi' : 'single');
    setSingleAyah(norm[0] ?? anchorAyah);
    setSelectedAyahs(norm);
    setRangeStart(norm[0] ?? anchorAyah);
    setRangeEnd(norm[norm.length - 1] ?? anchorAyah);
    setContent(targetNote?.content ?? '');
    setConfirmDelete(false);
  };

  useEffect(() => {
    if (!open) return;
    const fallback =
      initialAyahs && initialAyahs.length > 0 ? initialAyahs : [anchorAyah];
    loadDraftFromState(editingNote, fallback);
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchorAyah, editingNote?.id, surah]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const effectiveAyahs = useMemo(() => {
    const safeLimit = Math.max(1, maxAyah || 1);
    if (scopeMode === 'single') {
      const clamped = Math.max(1, Math.min(safeLimit, Math.floor(singleAyah) || anchorAyah));
      return [clamped];
    }
    const clampedList = normalizeAyahNumbers(selectedAyahs).filter(
      (n) => n >= 1 && n <= safeLimit
    );
    return clampedList.length > 0 ? clampedList : [anchorAyah];
  }, [scopeMode, singleAyah, selectedAyahs, maxAyah, anchorAyah]);

  const quickChips = useMemo(() => {
    const safeLimit = Math.max(1, maxAyah || 1);
    const start = Math.max(1, anchorAyah - 2);
    const end = Math.min(safeLimit, anchorAyah + 6);
    const base: number[] = [];
    for (let a = start; a <= end; a++) base.push(a);
    return normalizeAyahNumbers([...base, ...effectiveAyahs]);
  }, [anchorAyah, maxAyah, effectiveAyahs]);

  if (!open) return null;

  const toggleChipAyah = (num: number) => {
    setSelectedAyahs((prev) => {
      const exists = prev.includes(num);
      if (exists && prev.length <= 1) return prev;
      return exists
        ? prev.filter((n) => n !== num)
        : normalizeAyahNumbers([...prev, num]);
    });
  };

  const applyRange = () => {
    const next = buildAyahRange(rangeStart, rangeEnd, maxAyah);
    setSelectedAyahs(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;
    onSave({
      id: activeNoteId,
      surah,
      surahNameTh,
      ayahs: effectiveAyahs,
      content: trimmed,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quran-note-modal-title"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="ปิดหน้าต่างโน้ต"
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
      />

      {/* Modal Panel */}
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-2xl space-y-4 safe-bottom"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MessageSquarePlus className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <h3
                id="quran-note-modal-title"
                className="text-sm sm:text-base font-bold text-[var(--text-primary)]"
              >
                {activeNoteId ? 'แก้ไขโน้ตส่วนตัว / Reflection' : 'จดโน้ตส่วนตัว / Reflection'}
              </h3>
            </div>
            <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-bold text-[var(--accent-text)] tabular-nums">
                ซูเราะฮ์ {surahNameTh} ({surah}:{formatAyahSelectionLabel(effectiveAyahs)})
              </span>
              <span className="text-[var(--text-muted)] tabular-nums">
                • {effectiveAyahs.length} อายะฮ์
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Switch between creating a new note or editing existing notes on this ayah */}
        {existingAyahNotes.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
            <button
              type="button"
              onClick={() => loadDraftFromState(null, initialAyahs ?? [anchorAyah])}
              className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 font-semibold transition-colors ${
                !activeNoteId
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
              }`}
            >
              <Plus className="h-3 w-3" />
              โน้ตใหม่
            </button>
            {existingAyahNotes.map((note) => {
              const selected = activeNoteId === note.id;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => loadDraftFromState(note, note.ayahs)}
                  className={`inline-flex max-w-[190px] shrink-0 items-center gap-1 truncate rounded-xl border px-2.5 py-1 font-medium transition-colors ${
                    selected
                      ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)] font-semibold'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--gold)]'
                  }`}
                  title={note.content}
                >
                  <span className="tabular-nums font-bold">
                    {surah}:{formatAyahSelectionLabel(note.ayahs)}
                  </span>
                  <span className="truncate opacity-80">{note.content}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Scope Mode Switcher: Single Ayah vs Multi-Ayah */}
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-secondary)]">
              ขอบเขตของโน้ต
            </span>
            <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setScopeMode('single');
                  setSingleAyah(effectiveAyahs[0] ?? anchorAyah);
                }}
                className={`rounded-lg px-3 py-1 font-semibold transition-colors ${
                  scopeMode === 'single'
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                อายะฮ์เดียว
              </button>
              <button
                type="button"
                onClick={() => {
                  setScopeMode('multi');
                  setSelectedAyahs((prev) =>
                    prev.length > 0 ? prev : [singleAyah || anchorAyah]
                  );
                }}
                className={`rounded-lg px-3 py-1 font-semibold transition-colors ${
                  scopeMode === 'multi'
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                หลายอายะฮ์
              </button>
            </div>
          </div>

          {scopeMode === 'single' ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-muted)]">อายะฮ์ที่:</span>
              <input
                type="number"
                min={1}
                max={maxAyah}
                value={singleAyah}
                onChange={(e) => setSingleAyah(Number(e.target.value))}
                aria-label="หมายเลขอาญะฮ์"
                className="min-h-[34px] w-20 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-center font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                / {maxAyah}
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Range Picker */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[var(--text-muted)]">เลือกช่วง:</span>
                <input
                  type="number"
                  min={1}
                  max={maxAyah}
                  value={rangeStart}
                  onChange={(e) => setRangeStart(Number(e.target.value))}
                  aria-label="จากอายะฮ์"
                  className="min-h-[32px] w-16 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-center font-bold tabular-nums text-[var(--text-primary)]"
                />
                <span className="text-[var(--text-muted)]">–</span>
                <input
                  type="number"
                  min={1}
                  max={maxAyah}
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(Number(e.target.value))}
                  aria-label="ถึงอายะฮ์"
                  className="min-h-[32px] w-16 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-center font-bold tabular-nums text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={applyRange}
                  className="min-h-[32px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  เลือกช่วงนี้
                </button>
              </div>

              {/* Quick Interactive Ayah Chips */}
              <div className="flex flex-wrap items-center gap-1">
                {quickChips.map((num) => {
                  const active = effectiveAyahs.includes(num);
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => toggleChipAyah(num)}
                      aria-pressed={active}
                      className={`inline-flex min-w-[34px] h-7 items-center justify-center gap-0.5 rounded-lg border px-1.5 text-[11px] font-bold tabular-nums transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {active && <Check className="h-2.5 w-2.5" />}
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Optional Ayah Preview */}
        {ayahPreviewText && (
          <div className="rounded-xl bg-[var(--bg-subtle)]/55 px-3 py-2 text-xs text-[var(--text-secondary)]">
            <p className="m-0 line-clamp-2 font-thai leading-relaxed">{ayahPreviewText}</p>
          </div>
        )}

        {/* Reflection Textarea */}
        <div className="space-y-1.5">
          <label
            htmlFor="quran-note-textarea"
            className="block text-xs font-semibold text-[var(--text-muted)]"
          >
            บันทึกข้อคิด / Reflection ส่วนตัว (ไม่ต้องสร้างบุ๊กมาร์กก็บันทึกได้)
          </label>
          <textarea
            id="quran-note-textarea"
            ref={textareaRef}
            rows={5}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="จดสิ่งที่ได้ใคร่ครวญ คำเตือนใจ ความเชื่อมโยงกับตัฟซีร หรือแนวทางนำไปปฏิบัติ..."
            className="font-thai w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            {activeNoteId && onDelete && (
              !confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 text-xs font-semibold text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  ลบโน้ตนี้
                </button>
              ) : (
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(activeNoteId);
                      onClose();
                    }}
                    className="min-h-[36px] rounded-xl bg-[var(--danger)] px-3 font-semibold text-white"
                  >
                    ยืนยันลบ
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[36px] rounded-xl border border-[var(--border-color)] px-2.5 text-[var(--text-secondary)]"
                  >
                    ยกเลิก
                  </button>
                </div>
              )
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-secondary)]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={!content.trim()}
              className="min-h-[38px] rounded-xl bg-[var(--accent)] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              บันทึกโน้ต
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
