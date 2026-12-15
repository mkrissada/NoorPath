import { Check, Film, Plus, Play, Trash2, Youtube } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  buildClipAyahKeys,
  extractYouTubeVideoId,
  type YouTubeRecitationClip,
  type YouTubeRecitationClipView,
} from '../../lib/ytRecitations';
import type { SurahMeta } from '../../types/models';
import { ModalDialog } from '../shared/ModalDialog';

interface YouTubeClipsModalProps {
  open: boolean;
  onClose: () => void;
  currentSurah: number;
  surahsIndex: SurahMeta[];
  clips: YouTubeRecitationClipView[];
  activeClipId?: string | null;
  onSelectClip: (clip: YouTubeRecitationClipView) => void;
  onAddClip: (clip: YouTubeRecitationClip) => void;
  onDeleteClip: (id: string) => void;
}

function formatSecBadge(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function YouTubeClipsModal({
  open,
  onClose,
  currentSurah,
  surahsIndex,
  clips,
  activeClipId,
  onSelectClip,
  onAddClip,
  onDeleteClip,
}: YouTubeClipsModalProps) {
  const [scopeTab, setScopeTab] = useState<'surah' | 'all'>('surah');
  const [showAddForm, setShowAddForm] = useState(false);

  // Quick Add Form state
  const [urlInput, setUrlInput] = useState('');
  const [reciterInput, setReciterInput] = useState('เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์');
  const [tagInput, setTagInput] = useState('Emotional / Tilawah');
  const [formSurah, setFormSurah] = useState<number>(currentSurah);
  const [ayahStart, setAyahStart] = useState<number>(1);
  const [ayahEnd, setAyahEnd] = useState<number>(5);
  const [startSecInput, setStartSecInput] = useState<string>('');
  const [endSecInput, setEndSecInput] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const surahMetaMap = useMemo(() => {
    const map = new Map<number, SurahMeta>();
    for (const s of surahsIndex) map.set(s.number, s);
    return map;
  }, [surahsIndex]);

  const surahClips = useMemo(
    () => clips.filter((c) => c.surah === currentSurah),
    [clips, currentSurah]
  );
  const visibleClips = scopeTab === 'surah' ? surahClips : clips;

  const reciterSuggestions = useMemo(() => {
    const set = new Set<string>([
      'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์',
      'เชค มะหฺมูด เคาะลีล อัล-ฮุศอรีย์',
      'เชค ยาซิร อัด-เดาซะรีย์',
      'เชค มิชารี รอชิด อัล-อะฟาซีย์',
    ]);
    for (const c of clips) {
      if (c.reciter_name) set.add(c.reciter_name);
    }
    return Array.from(set);
  }, [clips]);

  const extractedVideoId = useMemo(
    () => extractYouTubeVideoId(urlInput),
    [urlInput]
  );

  const selectedFormSurahMeta = surahMetaMap.get(formSurah);
  const maxFormAyah = selectedFormSurahMeta?.ayahCount ?? 286;

  const handleOpenAddForm = () => {
    setFormSurah(currentSurah);
    const max = surahMetaMap.get(currentSurah)?.ayahCount ?? 7;
    setAyahStart(1);
    setAyahEnd(Math.min(10, max));
    setFormError(null);
    setShowAddForm((v) => !v);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ytId = extractYouTubeVideoId(urlInput);
    if (!ytId) {
      setFormError('กรุณาวางลิงก์ YouTube ที่ถูกต้อง (รองรับ youtu.be, watch?v= หรือ shorts/)');
      return;
    }

    const s = Math.max(1, Math.min(114, Math.floor(formSurah)));
    const aMax = surahMetaMap.get(s)?.ayahCount ?? 286;
    const a1 = Math.max(1, Math.min(aMax, Math.floor(ayahStart || 1)));
    const a2 = Math.max(a1, Math.min(aMax, Math.floor(ayahEnd || a1)));

    const startNum = startSecInput.trim() === '' ? undefined : Math.max(0, Number(startSecInput));
    const endNum = endSecInput.trim() === '' ? undefined : Math.max(0, Number(endSecInput));
    if (
      startNum !== undefined &&
      endNum !== undefined &&
      endNum > 0 &&
      endNum <= startNum
    ) {
      setFormError('วินาทีสิ้นสุดต้องมากกว่าวินาทีเริ่มต้น');
      return;
    }

    const newClip: YouTubeRecitationClip = {
      id: `yt_${s}_${a1}_${a2}_${ytId}_${Date.now().toString(36)}`,
      reciter_name: reciterInput.trim() || 'ไม่ระบุชื่อกอรี',
      tag: tagInput.trim() || 'Emotional / Tilawah',
      surah: s,
      ayah_start: a1,
      ayah_end: a2,
      youtube_id: ytId,
      ...(startNum !== undefined && Number.isFinite(startNum) && startNum > 0
        ? { start_sec: Math.floor(startNum) }
        : {}),
      ...(endNum !== undefined && Number.isFinite(endNum) && endNum > 0
        ? { end_sec: Math.floor(endNum) }
        : {}),
    };

    onAddClip(newClip);
    setUrlInput('');
    setStartSecInput('');
    setEndSecInput('');
    setFormError(null);
    setShowAddForm(false);
    setScopeTab(s === currentSurah ? 'surah' : 'all');
  };

  const currentMeta = surahMetaMap.get(currentSurah);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="🎬 คลิปอ่านพิเศษ (YouTube)"
      subtitle={
        currentMeta
          ? `เลือกคลิปอ่านอัลกุรอานเฉพาะช่วงอายะฮ์ หรือเพิ่มคลิปใหม่ (ซูเราะฮ์ปัจจุบัน: ${currentMeta.nameTh})`
          : 'เลือกคลิปอ่านอัลกุรอานเฉพาะช่วงอายะฮ์ หรือเพิ่มคลิปใหม่'
      }
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Top Controls: Scope Switch + Quick Add Button */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScopeTab('surah')}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                scopeTab === 'surah'
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              ซูเราะฮ์นี้ ({surahClips.length})
            </button>
            <button
              type="button"
              onClick={() => setScopeTab('all')}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                scopeTab === 'all'
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              ทุกซูเราะฮ์ ({clips.length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenAddForm}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-4 w-4" />
            <span>{showAddForm ? 'ซ่อนฟอร์มเพิ่มคลิป' : 'เพิ่มคลิป YouTube ใหม่'}</span>
          </button>
        </div>

        {/* Quick Add Form */}
        {showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-elevated)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
                <Youtube className="h-4 w-4" />
                <span>เพิ่มคลิปด่วน (บันทึกและซิงก์ข้ามอุปกรณ์อัตโนมัติ)</span>
              </div>
              {extractedVideoId && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                  <Check className="h-3 w-3" />
                  ID: {extractedVideoId}
                </span>
              )}
            </div>

            {formError && (
              <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
                {formError}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                ลิงก์ YouTube (watch?v=, youtu.be/ หรือ shorts/)
              </label>
              <input
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setFormError(null);
                }}
                placeholder="https://www.youtube.com/watch?v=... หรือ https://youtu.be/..."
                className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  ชื่อกอรี (เลือกหรือพิมพ์ใหม่)
                </label>
                <input
                  type="text"
                  list="np-yt-reciters"
                  value={reciterInput}
                  onChange={(e) => setReciterInput(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <datalist id="np-yt-reciters">
                  {reciterSuggestions.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  ป้ายกำกับ (Tag)
                </label>
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="เช่น Emotional / Tilawah, Taraweeh"
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-6 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  ซูเราะฮ์ (1–114)
                </label>
                <select
                  value={formSurah}
                  onChange={(e) => {
                    const nextS = Number(e.target.value);
                    const nextMax = surahMetaMap.get(nextS)?.ayahCount ?? 286;
                    setFormSurah(nextS);
                    setAyahStart(1);
                    setAyahEnd((prev) => Math.min(nextMax, Math.max(1, prev)));
                  }}
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {surahsIndex.map((s) => (
                    <option key={s.number} value={s.number}>
                      {s.number}. {s.nameTh} ({s.ayahCount} อายะฮ์)
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  อายะฮ์เริ่ม
                </label>
                <input
                  type="number"
                  min={1}
                  max={maxFormAyah}
                  value={ayahStart}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(maxFormAyah, Number(e.target.value) || 1));
                    setAyahStart(val);
                    if (ayahEnd < val) setAyahEnd(val);
                  }}
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  อายะฮ์สิ้นสุด
                </label>
                <input
                  type="number"
                  min={ayahStart}
                  max={maxFormAyah}
                  value={ayahEnd}
                  onChange={(e) =>
                    setAyahEnd(
                      Math.max(ayahStart, Math.min(maxFormAyah, Number(e.target.value) || ayahStart))
                    )
                  }
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                  วินาทีเริ่มต้น (ไม่บังคับ)
                </label>
                <input
                  type="number"
                  min={0}
                  value={startSecInput}
                  onChange={(e) => setStartSecInput(e.target.value)}
                  placeholder="0 (เริ่มตั้งแต่ต้น)"
                  className="min-h-[36px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                  วินาทีสิ้นสุด (ไม่บังคับ)
                </label>
                <input
                  type="number"
                  min={0}
                  value={endSecInput}
                  onChange={(e) => setEndSecInput(e.target.value)}
                  placeholder="จนจบคลิป"
                  className="min-h-[36px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-secondary)]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="min-h-[36px] rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                บันทึกคลิป
              </button>
            </div>
          </form>
        )}

        {/* Clips List */}
        {visibleClips.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-6 text-center space-y-2">
            <Film className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
            <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
              {scopeTab === 'surah'
                ? 'ยังไม่มีคลิปอ่านพิเศษในซูเราะฮ์นี้'
                : 'ยังไม่มีรายการคลิปอ่านพิเศษ'}
            </div>
            <p className="m-0 text-xs text-[var(--text-muted)]">
              กดปุ่ม “เพิ่มคลิป YouTube ใหม่” เพื่อบันทึกช่วงอายะฮ์ที่ชอบไว้ฟังคู่กับมุศฮัฟได้เลย
            </p>
          </div>
        ) : (
          <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {visibleClips.map((clip) => {
              const sMeta = surahMetaMap.get(clip.surah);
              const isPlayingClip = activeClipId === clip.id;
              const ayahCountInClip = buildClipAyahKeys(
                clip.surah,
                clip.ayah_start,
                clip.ayah_end
              ).length;
              const rangeLabel =
                clip.ayah_start === clip.ayah_end
                  ? `อายะฮ์ ${clip.ayah_start}`
                  : `อายะฮ์ ${clip.ayah_start}–${clip.ayah_end}`;

              return (
                <div
                  key={clip.id}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    isPlayingClip
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--gold)]/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                          {clip.surah}. {sMeta?.nameTh ?? `ซูเราะฮ์ที่ ${clip.surah}`} • {rangeLabel}
                        </span>
                        <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          {clip.tag}
                        </span>
                        {clip.isCustom && (
                          <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                            คลิปของฉัน
                          </span>
                        )}
                      </div>

                      <div className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                        {clip.reciter_name}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                        <span>{ayahCountInClip} อายะฮ์</span>
                        {(clip.start_sec !== undefined || clip.end_sec !== undefined) && (
                          <span>
                            • ช่วงเวลา {formatSecBadge(clip.start_sec ?? 0)}
                            {clip.end_sec ? ` – ${formatSecBadge(clip.end_sec)}` : ' เป็นต้นไป'}
                          </span>
                        )}
                        {clip.ayah_timestamps && (
                          <span>• ซิงก์ตามเวลาอายะฮ์</span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {clip.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteClip(clip.id)}
                          aria-label="ลบคลิปนี้"
                          title="ลบคลิปนี้"
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)] hover:opacity-90"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectClip(clip);
                          onClose();
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{isPlayingClip ? 'กำลังเปิด' : 'เล่นในมุศฮัฟ'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
