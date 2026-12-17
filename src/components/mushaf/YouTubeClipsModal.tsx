import {
  Check,
  ChevronDown,
  Clock,
  Film,
  Loader2,
  Pencil,
  Plus,
  Play,
  Search,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAudio } from '../../context/AudioContext';
import { segmentThaiWords, sliceThaiTranslation } from '../../lib/articleShortcodes';
import { getSurah } from '../../lib/dataLoader';
import { cleanPlainArabicForSelect } from '../../lib/islamicSymbols';
import {
  buildClipAyahKeys,
  buildYouTubeReciterOptions,
  extractYouTubeVideoId,
  filterSurahsByQuery,
  formatSecondsToClipTime,
  hasClipPartialAyah,
  normalizeRecitationTimeline,
  normalizeReciterName,
  parseAndValidateAyahRange,
  parseClipTimeToSeconds,
  type YouTubeRecitationClip,
  type YouTubeRecitationClipView,
  type YouTubeRecitationCue,
} from '../../lib/ytRecitations';
import type { SurahMeta, SurahPayload } from '../../types/models';
import { ModalDialog } from '../shared/ModalDialog';

const CUSTOM_RECITER_OPTION = '__CUSTOM__';

interface YouTubeClipsModalProps {
  open: boolean;
  onClose: () => void;
  currentSurah: number;
  surahsIndex: SurahMeta[];
  clips: YouTubeRecitationClipView[];
  activeClipId?: string | null;
  initialShowAddForm?: boolean;
  initialEditingClip?: YouTubeRecitationClipView | null;
  onSelectClip: (clip: YouTubeRecitationClipView) => void;
  onAddClip: (clip: YouTubeRecitationClip) => void;
  onDeleteClip: (id: string) => void;
}

function formatSecBadge(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function YouTubeClipsModal({
  open,
  onClose,
  currentSurah,
  surahsIndex,
  clips,
  activeClipId,
  initialShowAddForm = false,
  initialEditingClip = null,
  onSelectClip,
  onAddClip,
  onDeleteClip,
}: YouTubeClipsModalProps) {
  const { reciters } = useAudio();
  const [scopeTab, setScopeTab] = useState<'surah' | 'all'>('surah');
  const [showAddForm, setShowAddForm] = useState(initialShowAddForm);
  const [editingClip, setEditingClip] = useState<YouTubeRecitationClipView | null>(null);

  const { audioReciterNames, extraReciterNames } = useMemo(
    () => buildYouTubeReciterOptions(reciters, clips),
    [reciters, clips]
  );

  // Quick Add / Edit Form state
  const [urlInput, setUrlInput] = useState('');
  const [selectedReciter, setSelectedReciter] = useState<string>(
    () => audioReciterNames[0] ?? 'เชค อับดุลลอฮ์ ฮุมัยด์ อัล-ฮัฎรอมีย์'
  );
  const [customReciterInput, setCustomReciterInput] = useState('');
  const [tagInput, setTagInput] = useState('Emotional / Tilawah');
  const [formSurah, setFormSurah] = useState<number>(currentSurah);
  const [surahSearch, setSurahSearch] = useState('');
  const [surahDropdownOpen, setSurahDropdownOpen] = useState(false);
  const surahPickerRef = useRef<HTMLDivElement | null>(null);
  const [ayahStartInput, setAyahStartInput] = useState<string>('');
  const [ayahEndInput, setAyahEndInput] = useState<string>('');
  const [startTimeInput, setStartTimeInput] = useState<string>('');
  const [endTimeInput, setEndTimeInput] = useState<string>('');
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [timelineRows, setTimelineRows] = useState<
    Array<{ timeInput: string; ayah: number }>
  >([]);
  const [formError, setFormError] = useState<string | null>(null);

  // Partial-ayah word slicing & trimmed Thai translation state
  const [formSurahPayload, setFormSurahPayload] = useState<SurahPayload | null>(null);
  const [loadingFormSurah, setLoadingFormSurah] = useState(false);
  const [partialAyahMode, setPartialAyahMode] = useState(false);
  const [startWord, setStartWord] = useState<number>(0);
  const [endWord, setEndWord] = useState<number>(0); // 0 = full end ayah
  const [thaiStartPartial, setThaiStartPartial] = useState(false);
  const [thaiStartFrom, setThaiStartFrom] = useState<number>(0);
  const [thaiStartTo, setThaiStartTo] = useState<number>(8);
  const [customThaiStart, setCustomThaiStart] = useState<string | null>(null);
  const [thaiEndPartial, setThaiEndPartial] = useState(false);
  const [thaiEndFrom, setThaiEndFrom] = useState<number>(0);
  const [thaiEndTo, setThaiEndTo] = useState<number>(8);
  const [customThaiEnd, setCustomThaiEnd] = useState<string | null>(null);

  const resetPartialState = useCallback(() => {
    setPartialAyahMode(false);
    setStartWord(0);
    setEndWord(0);
    setThaiStartPartial(false);
    setThaiStartFrom(0);
    setThaiStartTo(8);
    setCustomThaiStart(null);
    setThaiEndPartial(false);
    setThaiEndFrom(0);
    setThaiEndTo(8);
    setCustomThaiEnd(null);
  }, []);

  const populateFormForEdit = useCallback(
    (clip: YouTubeRecitationClipView) => {
      const canonicalReciter = normalizeReciterName(clip.reciter_name);
      const inKnownList =
        audioReciterNames.includes(canonicalReciter) ||
        extraReciterNames.includes(canonicalReciter);

      setEditingClip(clip);
      setUrlInput(`https://youtu.be/${clip.youtube_id}`);
      if (inKnownList) {
        setSelectedReciter(canonicalReciter);
        setCustomReciterInput('');
      } else {
        setSelectedReciter(CUSTOM_RECITER_OPTION);
        setCustomReciterInput(canonicalReciter);
      }
      setTagInput(clip.tag || 'Emotional / Tilawah');
      setFormSurah(clip.surah);
      setSurahSearch('');
      setSurahDropdownOpen(false);
      setAyahStartInput(String(clip.ayah_start));
      setAyahEndInput(String(clip.ayah_end));
      setStartTimeInput(clip.start_sec !== undefined ? formatSecondsToClipTime(clip.start_sec) : '');
      setEndTimeInput(clip.end_sec !== undefined ? formatSecondsToClipTime(clip.end_sec) : '');

      const sourceTimeline: YouTubeRecitationCue[] =
        clip.recitation_timeline && clip.recitation_timeline.length > 0
          ? clip.recitation_timeline
          : clip.ayah_timestamps
            ? Object.entries(clip.ayah_timestamps)
                .map(([k, v]) => ({ ayah: Number(k), sec: Number(v) }))
                .filter((c) => Number.isInteger(c.ayah) && Number.isFinite(c.sec) && c.sec >= 0)
                .sort((a, b) => a.sec - b.sec)
            : [];
      setTimelineRows(
        sourceTimeline.map((c) => ({
          timeInput: formatSecondsToClipTime(c.sec),
          ayah: c.ayah,
        }))
      );
      setTimelineExpanded(sourceTimeline.length > 0);

      const hasPartial = hasClipPartialAyah(clip);
      setPartialAyahMode(hasPartial);
      setStartWord(clip.start_word ?? 0);
      setEndWord(clip.end_word ?? 0);

      const savedStartTrans = clip.custom_translations?.[String(clip.ayah_start)];
      setThaiStartPartial(Boolean(savedStartTrans));
      setThaiStartFrom(0);
      setThaiStartTo(8);
      setCustomThaiStart(savedStartTrans ?? null);

      const savedEndTrans =
        clip.ayah_start !== clip.ayah_end
          ? clip.custom_translations?.[String(clip.ayah_end)]
          : undefined;
      setThaiEndPartial(Boolean(savedEndTrans));
      setThaiEndFrom(0);
      setThaiEndTo(8);
      setCustomThaiEnd(savedEndTrans ?? null);

      setFormError(null);
      setShowAddForm(true);
    },
    [audioReciterNames, extraReciterNames]
  );

  useEffect(() => {
    if (!open) return;
    if (initialEditingClip) {
      populateFormForEdit(initialEditingClip);
    } else if (initialShowAddForm) {
      setEditingClip(null);
      setUrlInput('');
      setCustomReciterInput('');
      setTagInput('Emotional / Tilawah');
      setFormSurah(currentSurah);
      setSurahSearch('');
      setSurahDropdownOpen(false);
      setAyahStartInput('');
      setAyahEndInput('');
      setStartTimeInput('');
      setEndTimeInput('');
      setTimelineRows([]);
      setTimelineExpanded(false);
      resetPartialState();
      setFormError(null);
      setShowAddForm(true);
    } else {
      setEditingClip(null);
    }
  }, [
    open,
    initialShowAddForm,
    initialEditingClip,
    currentSurah,
    populateFormForEdit,
    resetPartialState,
  ]);

  useEffect(() => {
    if (!open || !showAddForm) return;
    let active = true;
    setLoadingFormSurah(true);
    getSurah(formSurah)
      .then((payload) => {
        if (!active) return;
        setFormSurahPayload(payload);
        setLoadingFormSurah(false);
      })
      .catch(() => {
        if (!active) return;
        setFormSurahPayload(null);
        setLoadingFormSurah(false);
      });
    return () => {
      active = false;
    };
  }, [open, showAddForm, formSurah]);

  useEffect(() => {
    if (!surahDropdownOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (surahPickerRef.current && !surahPickerRef.current.contains(e.target as Node)) {
        setSurahDropdownOpen(false);
        setSurahSearch('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [surahDropdownOpen]);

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

  const extractedVideoId = useMemo(
    () => extractYouTubeVideoId(urlInput),
    [urlInput]
  );

  const selectedFormSurahMeta = surahMetaMap.get(formSurah);
  const selectedSurahLabel = selectedFormSurahMeta
    ? `${selectedFormSurahMeta.number}. ${selectedFormSurahMeta.nameTh} (${selectedFormSurahMeta.nameEn})`
    : `${formSurah}. ซูเราะฮ์ที่ ${formSurah}`;
  const filteredFormSurahs = useMemo(
    () => filterSurahsByQuery(surahsIndex, surahSearch),
    [surahsIndex, surahSearch]
  );
  const maxFormAyah = selectedFormSurahMeta?.ayahCount ?? 286;

  const handleSelectFormSurah = (nextS: number) => {
    const nextMax = surahMetaMap.get(nextS)?.ayahCount ?? 286;
    setFormSurah(nextS);
    setSurahSearch('');
    setSurahDropdownOpen(false);
    setFormError(null);
    if (ayahEndInput.trim() !== '' && Number.parseInt(ayahEndInput, 10) > nextMax) {
      setAyahEndInput('');
    }
  };

  const parsedStartNum = ayahStartInput.trim()
    ? Number.parseInt(ayahStartInput.trim(), 10)
    : 1;
  const validStartSuggestion =
    Number.isFinite(parsedStartNum) && parsedStartNum >= 1
      ? Math.min(maxFormAyah, parsedStartNum)
      : 1;
  const endPlaceholder =
    validStartSuggestion < maxFormAyah
      ? `แนะนำ ${validStartSuggestion}–${maxFormAyah}`
      : String(maxFormAyah);

  const parsedRange = useMemo(
    () => parseAndValidateAyahRange(ayahStartInput, ayahEndInput, maxFormAyah),
    [ayahStartInput, ayahEndInput, maxFormAyah]
  );

  const startAyahData = useMemo(() => {
    if (!parsedRange.ok || !formSurahPayload || formSurahPayload.number !== formSurah) {
      return undefined;
    }
    return formSurahPayload.ayahs.find((a) => a.number === parsedRange.ayahStart);
  }, [parsedRange, formSurahPayload, formSurah]);

  const endAyahData = useMemo(() => {
    if (!parsedRange.ok || !formSurahPayload || formSurahPayload.number !== formSurah) {
      return undefined;
    }
    return formSurahPayload.ayahs.find((a) => a.number === parsedRange.ayahEnd);
  }, [parsedRange, formSurahPayload, formSurah]);

  const startAyahWords = useMemo(() => {
    if (!startAyahData) return [];
    return startAyahData.words && startAyahData.words.length > 0
      ? startAyahData.words
      : startAyahData.arabic.trim().split(/\s+/).filter(Boolean);
  }, [startAyahData]);

  const endAyahWords = useMemo(() => {
    if (!endAyahData) return [];
    return endAyahData.words && endAyahData.words.length > 0
      ? endAyahData.words
      : endAyahData.arabic.trim().split(/\s+/).filter(Boolean);
  }, [endAyahData]);

  const isSingleAyahRange = parsedRange.ok && parsedRange.ayahStart === parsedRange.ayahEnd;
  const effectiveStartWord =
    startAyahWords.length > 0
      ? Math.max(0, Math.min(startAyahWords.length - 1, startWord))
      : 0;
  const effectiveEndWord =
    endAyahWords.length > 0
      ? endWord > 0
        ? Math.max(
            isSingleAyahRange ? effectiveStartWord + 1 : 1,
            Math.min(endAyahWords.length, endWord)
          )
        : endAyahWords.length
      : 0;

  const startThaiText = useMemo(() => {
    if (!startAyahData) return '';
    return startAyahData.translations.th_kfgqpc || startAyahData.translations.th_rowwad || '';
  }, [startAyahData]);
  const startThaiWords = useMemo(() => segmentThaiWords(startThaiText), [startThaiText]);

  const endThaiText = useMemo(() => {
    if (!endAyahData) return '';
    return endAyahData.translations.th_kfgqpc || endAyahData.translations.th_rowwad || '';
  }, [endAyahData]);
  const endThaiWords = useMemo(() => segmentThaiWords(endThaiText), [endThaiText]);

  const effectiveCustomThaiStart = useMemo(() => {
    if (!thaiStartPartial || startThaiWords.length === 0) return '';
    if (customThaiStart !== null) return customThaiStart;
    const clampedFrom = Math.max(0, Math.min(startThaiWords.length - 1, thaiStartFrom));
    const clampedTo = Math.max(clampedFrom + 1, Math.min(startThaiWords.length, thaiStartTo));
    return sliceThaiTranslation(startThaiText, clampedFrom, clampedTo, startThaiWords);
  }, [
    thaiStartPartial,
    startThaiWords,
    customThaiStart,
    thaiStartFrom,
    thaiStartTo,
    startThaiText,
  ]);

  const effectiveCustomThaiEnd = useMemo(() => {
    if (!thaiEndPartial || endThaiWords.length === 0) return '';
    if (customThaiEnd !== null) return customThaiEnd;
    const clampedFrom = Math.max(0, Math.min(endThaiWords.length - 1, thaiEndFrom));
    const clampedTo = Math.max(clampedFrom + 1, Math.min(endThaiWords.length, thaiEndTo));
    return sliceThaiTranslation(endThaiText, clampedFrom, clampedTo, endThaiWords);
  }, [thaiEndPartial, endThaiWords, customThaiEnd, thaiEndFrom, thaiEndTo, endThaiText]);

  const handleOpenAddForm = () => {
    if (editingClip) {
      setEditingClip(null);
      setUrlInput('');
      setCustomReciterInput('');
      setTagInput('Emotional / Tilawah');
      setFormSurah(currentSurah);
      setSurahSearch('');
      setSurahDropdownOpen(false);
      setAyahStartInput('');
      setAyahEndInput('');
      setStartTimeInput('');
      setEndTimeInput('');
      setTimelineRows([]);
      setTimelineExpanded(false);
      resetPartialState();
      setFormError(null);
      setShowAddForm(true);
      return;
    }
    setFormSurah(currentSurah);
    setSurahSearch('');
    setSurahDropdownOpen(false);
    setAyahStartInput('');
    setAyahEndInput('');
    setStartTimeInput('');
    setEndTimeInput('');
    setTimelineRows([]);
    setTimelineExpanded(false);
    resetPartialState();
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

    const reciterName =
      selectedReciter === CUSTOM_RECITER_OPTION
        ? customReciterInput.trim()
        : selectedReciter.trim();
    if (!reciterName) {
      setFormError('กรุณาพิมพ์ชื่อเชค / กอรี');
      return;
    }

    const s = Math.max(1, Math.min(114, Math.floor(formSurah)));
    const aMax = surahMetaMap.get(s)?.ayahCount ?? 286;
    const rangeResult = parseAndValidateAyahRange(ayahStartInput, ayahEndInput, aMax);
    if (!rangeResult.ok) {
      setFormError(rangeResult.error);
      return;
    }
    const { ayahStart: a1, ayahEnd: a2 } = rangeResult;

    const startParsed = parseClipTimeToSeconds(startTimeInput);
    if (!startParsed.ok) {
      setFormError(`เวลาเริ่มต้น: ${startParsed.error}`);
      return;
    }
    const endParsed = parseClipTimeToSeconds(endTimeInput);
    if (!endParsed.ok) {
      setFormError(`เวลาสิ้นสุด: ${endParsed.error}`);
      return;
    }
    const startNum = startParsed.seconds;
    const endNum = endParsed.seconds;
    if (endNum !== undefined && endNum <= (startNum ?? 0)) {
      setFormError('เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น');
      return;
    }

    const rawTimelineCues: YouTubeRecitationCue[] = [];
    for (let idx = 0; idx < timelineRows.length; idx++) {
      const row = timelineRows[idx];
      if (!row.timeInput.trim()) continue;
      const parsedRow = parseClipTimeToSeconds(row.timeInput);
      if (!parsedRow.ok || parsedRow.seconds === undefined) {
        setFormError(
          `จังหวะอายะฮ์แถวที่ ${idx + 1}: ${
            parsedRow.ok ? 'กรุณากรอกเวลา' : parsedRow.error
          }`
        );
        return;
      }
      const clampedAyah = Math.max(a1, Math.min(a2, Math.floor(row.ayah)));
      rawTimelineCues.push({ sec: parsedRow.seconds, ayah: clampedAyah });
    }
    const normalizedTimeline = normalizeRecitationTimeline(rawTimelineCues, a1, a2);

    let partialStartWord: number | undefined;
    let partialEndWord: number | undefined;
    let customTranslations: Record<string, string> | undefined;

    if (partialAyahMode && startAyahWords.length > 0 && endAyahWords.length > 0) {
      const hasStartTrim = effectiveStartWord > 0;
      const hasEndTrim = effectiveEndWord > 0 && effectiveEndWord < endAyahWords.length;

      if (hasStartTrim) {
        partialStartWord = effectiveStartWord;
      }
      if (hasEndTrim) {
        partialEndWord = effectiveEndWord;
      }

      const transMap: Record<string, string> = {};
      if (thaiStartPartial && (hasStartTrim || (isSingleAyahRange && hasEndTrim))) {
        const txt = effectiveCustomThaiStart.trim();
        if (txt) transMap[String(a1)] = txt;
      }
      if (!isSingleAyahRange && thaiEndPartial && hasEndTrim) {
        const txt = effectiveCustomThaiEnd.trim();
        if (txt) transMap[String(a2)] = txt;
      }
      if (Object.keys(transMap).length > 0) {
        customTranslations = transMap;
      }
    }

    const newClip: YouTubeRecitationClip = {
      id: editingClip?.id ?? `yt_${s}_${a1}_${a2}_${ytId}_${Date.now().toString(36)}`,
      reciter_name: reciterName,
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
      ...(partialStartWord !== undefined ? { start_word: partialStartWord } : {}),
      ...(partialEndWord !== undefined ? { end_word: partialEndWord } : {}),
      ...(customTranslations ? { custom_translations: customTranslations } : {}),
      ...(normalizedTimeline ? { recitation_timeline: normalizedTimeline } : {}),
      ...(editingClip?.ayah_timestamps ? { ayah_timestamps: editingClip.ayah_timestamps } : {}),
      ...(editingClip?.createdAt ? { createdAt: editingClip.createdAt } : {}),
    };

    onAddClip(newClip);
    setEditingClip(null);
    setUrlInput('');
    setCustomReciterInput('');
    if (selectedReciter === CUSTOM_RECITER_OPTION) {
      setSelectedReciter(reciterName);
    }
    setAyahStartInput('');
    setAyahEndInput('');
    setStartTimeInput('');
    setEndTimeInput('');
    setTimelineRows([]);
    setTimelineExpanded(false);
    setSurahSearch('');
    setSurahDropdownOpen(false);
    resetPartialState();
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
            <span>
              {showAddForm && !editingClip ? 'ซ่อนฟอร์มเพิ่มคลิป' : 'เพิ่มคลิป YouTube ใหม่'}
            </span>
          </button>
        </div>

        {/* Quick Add / Edit Form */}
        {showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-elevated)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
                {editingClip ? <Pencil className="h-4 w-4" /> : <Youtube className="h-4 w-4" />}
                <span>
                  {editingClip
                    ? 'แก้ไขคลิป YouTube (บันทึกและซิงก์ข้ามอุปกรณ์อัตโนมัติ)'
                    : 'เพิ่มคลิปด่วน (บันทึกและซิงก์ข้ามอุปกรณ์อัตโนมัติ)'}
                </span>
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
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  ชื่อเชค / กอรี
                </label>
                <select
                  value={selectedReciter}
                  onChange={(e) => {
                    setSelectedReciter(e.target.value);
                    setFormError(null);
                  }}
                  className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <optgroup label="เชคที่มีไฟล์เสียงในแอป">
                    {audioReciterNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </optgroup>
                  {extraReciterNames.length > 0 && (
                    <optgroup label="เชคที่เคยบันทึกเพิ่มเติม">
                      {extraReciterNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value={CUSTOM_RECITER_OPTION}>
                    + เชคท่านอื่น (พิมพ์ชื่อใหม่)...
                  </option>
                </select>
                {selectedReciter === CUSTOM_RECITER_OPTION && (
                  <input
                    type="text"
                    value={customReciterInput}
                    onChange={(e) => {
                      setCustomReciterInput(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="พิมพ์ชื่อเชค / กอรี..."
                    autoFocus
                    className="min-h-[38px] w-full rounded-xl border border-[var(--accent)]/60 bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                )}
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
                <div ref={surahPickerRef} className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    role="combobox"
                    aria-expanded={surahDropdownOpen}
                    aria-label="ค้นหาหรือเลือกซูเราะฮ์"
                    value={surahDropdownOpen ? surahSearch : selectedSurahLabel}
                    onFocus={() => {
                      setSurahDropdownOpen(true);
                      setSurahSearch('');
                    }}
                    onChange={(e) => {
                      setSurahSearch(e.target.value);
                      setSurahDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && surahDropdownOpen && filteredFormSurahs.length > 0) {
                        e.preventDefault();
                        handleSelectFormSurah(filteredFormSurahs[0].number);
                      } else if (e.key === 'Escape' && surahDropdownOpen) {
                        e.preventDefault();
                        e.nativeEvent.stopPropagation();
                        setSurahDropdownOpen(false);
                        setSurahSearch('');
                      }
                    }}
                    placeholder={`เลือกอยู่: ${selectedSurahLabel} — พิมพ์ชื่อไทย / EN หรือเลข...`}
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] pl-8 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  {surahDropdownOpen && surahSearch !== '' ? (
                    <button
                      type="button"
                      onClick={() => setSurahSearch('')}
                      aria-label="ล้างคำค้นหาซูเราะฮ์"
                      title="ล้าง"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSurahDropdownOpen((v) => {
                          if (!v) setSurahSearch('');
                          return !v;
                        });
                      }}
                      aria-label="เปิดรายการซูเราะฮ์"
                      title="เลือกซูเราะฮ์"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          surahDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  )}

                  {surahDropdownOpen && (
                    <div className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1 shadow-lg space-y-0.5">
                      {filteredFormSurahs.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-[var(--text-muted)]">
                          ไม่พบซูเราะฮ์ที่ตรงกับ &quot;{surahSearch}&quot;
                        </div>
                      ) : (
                        filteredFormSurahs.map((s) => {
                          const isSelected = s.number === formSurah;
                          return (
                            <button
                              key={s.number}
                              type="button"
                              onClick={() => handleSelectFormSurah(s.number)}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                isSelected
                                  ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]'
                                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                              }`}
                            >
                              <span className="truncate">
                                {s.number}. {s.nameTh}{' '}
                                <span className="text-[11px] text-[var(--text-muted)]">
                                  ({s.nameEn})
                                </span>
                              </span>
                              <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                                {s.ayahCount} อายะฮ์
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  อายะฮ์เริ่ม
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={ayahStartInput}
                    onChange={(e) => {
                      setAyahStartInput(e.target.value.replace(/\D/g, ''));
                      setFormError(null);
                    }}
                    placeholder="1"
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] pl-3 pr-7 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  {ayahStartInput !== '' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAyahStartInput('');
                        setFormError(null);
                      }}
                      aria-label="ล้างอายะฮ์เริ่ม"
                      title="ล้าง"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  อายะฮ์สิ้นสุด
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={ayahEndInput}
                    onChange={(e) => {
                      setAyahEndInput(e.target.value.replace(/\D/g, ''));
                      setFormError(null);
                    }}
                    placeholder={endPlaceholder}
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] pl-3 pr-7 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  {ayahEndInput !== '' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAyahEndInput('');
                        setFormError(null);
                      }}
                      aria-label="ล้างอายะฮ์สิ้นสุด"
                      title="ล้าง"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Partial-Ayah Word Slicing & Trimmed Thai Translation */}
            {parsedRange.ok && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 space-y-2.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={partialAyahMode}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setPartialAyahMode(checked);
                      if (checked) {
                        setStartWord(0);
                        setEndWord(endAyahWords.length);
                      } else {
                        resetPartialState();
                      }
                    }}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>คลิปนี้ไม่เต็มอายะฮ์ (ตัดเฉพาะบางส่วนของอายะฮ์)</span>
                </label>

                {partialAyahMode && (
                  <div className="space-y-3 border-t border-[var(--border-color)]/60 pt-2.5">
                    {loadingFormSurah || startAyahWords.length === 0 ? (
                      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>กำลังโหลดคำในอายะฮ์...</span>
                      </div>
                    ) : isSingleAyahRange ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                              เริ่มจากคำที่ (อาหรับ)
                            </label>
                            <select
                              value={effectiveStartWord}
                              onChange={(e) => {
                                const nextS = Number(e.target.value);
                                setStartWord(nextS);
                                if (effectiveEndWord <= nextS) {
                                  setEndWord(Math.min(startAyahWords.length, nextS + 1));
                                }
                              }}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                            >
                              {startAyahWords.slice(0, -1).map((w, idx) => (
                                <option key={idx} value={idx}>
                                  {idx}: {cleanPlainArabicForSelect(w)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                              ถึงคำที่ (อาหรับ)
                            </label>
                            <select
                              value={effectiveEndWord}
                              onChange={(e) => setEndWord(Number(e.target.value))}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                            >
                              {Array.from(
                                { length: Math.max(1, startAyahWords.length - effectiveStartWord) },
                                (_, i) => effectiveStartWord + i + 1
                              ).map((ew) => (
                                <option key={ew} value={ew}>
                                  {ew}: ถึง “{cleanPlainArabicForSelect(startAyahWords[ew - 1] ?? '')}”
                                  {ew === startAyahWords.length ? ' (จบอายะฮ์)' : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div
                          dir="rtl"
                          lang="ar"
                          className="quran-text rounded-xl border border-[var(--border-color)]/80 bg-[var(--bg-elevated)] px-3 py-2 text-right text-lg leading-loose text-[var(--text-primary)]"
                        >
                          {effectiveStartWord > 0 ? '… ' : ''}
                          {startAyahWords.slice(effectiveStartWord, effectiveEndWord).join(' ')}
                          {effectiveEndWord < startAyahWords.length ? ' …' : ''}
                        </div>

                        {startThaiWords.length > 1 && (
                          <div className="space-y-2 border-t border-[var(--border-color)]/60 pt-2">
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                              <input
                                type="checkbox"
                                checked={thaiStartPartial}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setThaiStartPartial(checked);
                                  setCustomThaiStart(null);
                                  if (checked) {
                                    setThaiStartFrom(0);
                                    setThaiStartTo(Math.min(8, startThaiWords.length));
                                  }
                                }}
                                className="h-4 w-4 accent-[var(--accent)]"
                              />
                              <span>ทอนคำแปลภาษาไทยให้พอดีกับตัวบท</span>
                            </label>

                            {thaiStartPartial && (
                              <div className="space-y-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="space-y-1">
                                    <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                                      เริ่มจากคำที่ (คำแปลไทย)
                                    </label>
                                    <select
                                      value={Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1))}
                                      onChange={(e) => {
                                        const nextF = Number(e.target.value);
                                        setThaiStartFrom(nextF);
                                        setCustomThaiStart(null);
                                        if (thaiStartTo <= nextF) {
                                          setThaiStartTo(Math.min(startThaiWords.length, nextF + 1));
                                        }
                                      }}
                                      className="min-h-[34px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                                    >
                                      {startThaiWords.slice(0, -1).map((seg, idx) => (
                                        <option key={idx} value={idx}>
                                          {idx}: {seg.text}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                                      ถึงคำที่ (คำแปลไทย)
                                    </label>
                                    <select
                                      value={Math.max(
                                        Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1)) + 1,
                                        Math.min(startThaiWords.length, thaiStartTo)
                                      )}
                                      onChange={(e) => {
                                        setThaiStartTo(Number(e.target.value));
                                        setCustomThaiStart(null);
                                      }}
                                      className="min-h-[34px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                                    >
                                      {Array.from(
                                        {
                                          length: Math.max(
                                            1,
                                            startThaiWords.length -
                                              Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1))
                                          ),
                                        },
                                        (_, i) =>
                                          Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1)) +
                                          i +
                                          1
                                      ).map((ew) => (
                                        <option key={ew} value={ew}>
                                          {ew}: ถึง “{startThaiWords[ew - 1]?.text ?? ''}”
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>

                                <textarea
                                  rows={2}
                                  value={effectiveCustomThaiStart}
                                  onChange={(e) => setCustomThaiStart(e.target.value)}
                                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {/* Multi-ayah start boundary */}
                        <div className="space-y-2">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                              อายะฮ์เริ่ม ({parsedRange.ayahStart}) — เริ่มจากคำที่
                            </label>
                            <select
                              value={effectiveStartWord}
                              onChange={(e) => setStartWord(Number(e.target.value))}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                            >
                              {startAyahWords.map((w, idx) => (
                                <option key={idx} value={idx}>
                                  {idx === 0
                                    ? `0: ${cleanPlainArabicForSelect(w)} (ตั้งแต่ต้นอายะฮ์)`
                                    : `${idx}: ${cleanPlainArabicForSelect(w)}`}
                                </option>
                              ))}
                            </select>
                          </div>

                          {effectiveStartWord > 0 && (
                            <div
                              dir="rtl"
                              lang="ar"
                              className="quran-text rounded-lg border border-[var(--border-color)]/80 bg-[var(--bg-elevated)] px-3 py-1.5 text-right text-base leading-loose text-[var(--text-primary)]"
                            >
                              … {startAyahWords.slice(effectiveStartWord).join(' ')}
                            </div>
                          )}

                          {effectiveStartWord > 0 && startThaiWords.length > 1 && (
                            <div className="space-y-1.5">
                              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[var(--text-primary)]">
                                <input
                                  type="checkbox"
                                  checked={thaiStartPartial}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setThaiStartPartial(checked);
                                    setCustomThaiStart(null);
                                    if (checked) {
                                      setThaiStartFrom(0);
                                      setThaiStartTo(startThaiWords.length);
                                    }
                                  }}
                                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                                />
                                <span>ทอนคำแปลอายะฮ์ที่ {parsedRange.ayahStart}</span>
                              </label>
                              {thaiStartPartial && (
                                <div className="space-y-1.5">
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      value={Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1))}
                                      onChange={(e) => {
                                        const nextF = Number(e.target.value);
                                        setThaiStartFrom(nextF);
                                        setCustomThaiStart(null);
                                        if (thaiStartTo <= nextF) {
                                          setThaiStartTo(Math.min(startThaiWords.length, nextF + 1));
                                        }
                                      }}
                                      className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-[11px] text-[var(--text-primary)]"
                                    >
                                      {startThaiWords.slice(0, -1).map((seg, idx) => (
                                        <option key={idx} value={idx}>
                                          {idx}: {seg.text}
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      value={Math.max(
                                        Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1)) + 1,
                                        Math.min(startThaiWords.length, thaiStartTo)
                                      )}
                                      onChange={(e) => {
                                        setThaiStartTo(Number(e.target.value));
                                        setCustomThaiStart(null);
                                      }}
                                      className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-[11px] text-[var(--text-primary)]"
                                    >
                                      {Array.from(
                                        {
                                          length: Math.max(
                                            1,
                                            startThaiWords.length -
                                              Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1))
                                          ),
                                        },
                                        (_, i) =>
                                          Math.min(thaiStartFrom, Math.max(0, startThaiWords.length - 1)) +
                                          i +
                                          1
                                      ).map((ew) => (
                                        <option key={ew} value={ew}>
                                          {ew}: ถึง “{startThaiWords[ew - 1]?.text ?? ''}”
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={effectiveCustomThaiStart}
                                    onChange={(e) => setCustomThaiStart(e.target.value)}
                                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Multi-ayah end boundary */}
                        <div className="space-y-2 border-t border-[var(--border-color)]/60 pt-2">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                              อายะฮ์จบ ({parsedRange.ayahEnd}) — ถึงคำที่
                            </label>
                            <select
                              value={effectiveEndWord}
                              onChange={(e) => setEndWord(Number(e.target.value))}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                            >
                              {Array.from({ length: endAyahWords.length }, (_, i) => i + 1).map(
                                (ew) => (
                                  <option key={ew} value={ew}>
                                    {ew === endAyahWords.length
                                      ? `${ew}: ถึง “${cleanPlainArabicForSelect(endAyahWords[ew - 1] ?? '')}” (จนจบอายะฮ์)`
                                      : `${ew}: ถึง “${cleanPlainArabicForSelect(endAyahWords[ew - 1] ?? '')}”`}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          {effectiveEndWord < endAyahWords.length && (
                            <div
                              dir="rtl"
                              lang="ar"
                              className="quran-text rounded-lg border border-[var(--border-color)]/80 bg-[var(--bg-elevated)] px-3 py-1.5 text-right text-base leading-loose text-[var(--text-primary)]"
                            >
                              {endAyahWords.slice(0, effectiveEndWord).join(' ')} …
                            </div>
                          )}

                          {effectiveEndWord < endAyahWords.length && endThaiWords.length > 1 && (
                            <div className="space-y-1.5">
                              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[var(--text-primary)]">
                                <input
                                  type="checkbox"
                                  checked={thaiEndPartial}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setThaiEndPartial(checked);
                                    setCustomThaiEnd(null);
                                    if (checked) {
                                      setThaiEndFrom(0);
                                      setThaiEndTo(Math.min(8, endThaiWords.length));
                                    }
                                  }}
                                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                                />
                                <span>ทอนคำแปลอายะฮ์ที่ {parsedRange.ayahEnd}</span>
                              </label>
                              {thaiEndPartial && (
                                <div className="space-y-1.5">
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      value={Math.min(thaiEndFrom, Math.max(0, endThaiWords.length - 1))}
                                      onChange={(e) => {
                                        const nextF = Number(e.target.value);
                                        setThaiEndFrom(nextF);
                                        setCustomThaiEnd(null);
                                        if (thaiEndTo <= nextF) {
                                          setThaiEndTo(Math.min(endThaiWords.length, nextF + 1));
                                        }
                                      }}
                                      className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-[11px] text-[var(--text-primary)]"
                                    >
                                      {endThaiWords.slice(0, -1).map((seg, idx) => (
                                        <option key={idx} value={idx}>
                                          {idx}: {seg.text}
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      value={Math.max(
                                        Math.min(thaiEndFrom, Math.max(0, endThaiWords.length - 1)) + 1,
                                        Math.min(endThaiWords.length, thaiEndTo)
                                      )}
                                      onChange={(e) => {
                                        setThaiEndTo(Number(e.target.value));
                                        setCustomThaiEnd(null);
                                      }}
                                      className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-[11px] text-[var(--text-primary)]"
                                    >
                                      {Array.from(
                                        {
                                          length: Math.max(
                                            1,
                                            endThaiWords.length -
                                              Math.min(thaiEndFrom, Math.max(0, endThaiWords.length - 1))
                                          ),
                                        },
                                        (_, i) =>
                                          Math.min(thaiEndFrom, Math.max(0, endThaiWords.length - 1)) +
                                          i +
                                          1
                                      ).map((ew) => (
                                        <option key={ew} value={ew}>
                                          {ew}: ถึง “{endThaiWords[ew - 1]?.text ?? ''}”
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={effectiveCustomThaiEnd}
                                    onChange={(e) => setCustomThaiEnd(e.target.value)}
                                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                    เวลาเริ่มต้น (ไม่บังคับ)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={startTimeInput}
                      onChange={(e) => {
                        setStartTimeInput(e.target.value.replace(/[^\d:]/g, ''));
                        setFormError(null);
                      }}
                      placeholder="00:00:00 หรือ 00:15"
                      className="min-h-[36px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] pl-3 pr-7 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    {startTimeInput !== '' && (
                      <button
                        type="button"
                        onClick={() => {
                          setStartTimeInput('');
                          setFormError(null);
                        }}
                        aria-label="ล้างเวลาเริ่มต้น"
                        title="ล้าง"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                    เวลาสิ้นสุด (ไม่บังคับ)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={endTimeInput}
                      onChange={(e) => {
                        setEndTimeInput(e.target.value.replace(/[^\d:]/g, ''));
                        setFormError(null);
                      }}
                      placeholder="จนจบคลิป (hh:mm:ss)"
                      className="min-h-[36px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] pl-3 pr-7 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    {endTimeInput !== '' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEndTimeInput('');
                          setFormError(null);
                        }}
                        aria-label="ล้างเวลาสิ้นสุด"
                        title="ล้าง"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-[var(--text-muted)]">
                รูปแบบ hh:mm:ss หรือ mm:ss (เช่น 01:30 = 1 นาที 30 วินาที)
              </p>
            </div>

            {parsedRange.ok && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setTimelineExpanded((v) => !v)}
                    className="flex items-center gap-1.5 text-left text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>
                      จังหวะอายะฮ์ (Timeline — รองรับอ่านทวนซ้ำ)
                      {timelineRows.length > 0 ? ` (${timelineRows.length} จุด)` : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const fallbackAyah =
                        timelineRows.length > 0
                          ? Math.min(
                              parsedRange.ayahEnd,
                              timelineRows[timelineRows.length - 1].ayah + 1
                            )
                          : parsedRange.ayahStart;
                      const initialTime =
                        timelineRows.length === 0 && startTimeInput.trim() !== ''
                          ? startTimeInput.trim()
                          : '';
                      setTimelineRows((prev) => [
                        ...prev,
                        { timeInput: initialTime, ayah: fallbackAyah },
                      ]);
                      setTimelineExpanded(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                  >
                    <Plus className="h-3 w-3" />
                    <span>เพิ่มจุดเวลา</span>
                  </button>
                </div>

                {timelineExpanded && (
                  <div className="space-y-2">
                    <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                      ระบุเวลาที่เชคเริ่มอ่านหรือทวนซ้ำแต่ละอายะฮ์ (หรือใช้ปุ่ม{' '}
                      <strong>ตั้งจังหวะ</strong> ขณะฟังคลิปจริงในหน้ามุศฮัฟ)
                    </p>
                    {timelineRows.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[var(--border-color)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
                        ยังไม่มีจุดเวลา (ระบบจะแบ่งสัดส่วนเวลาตามความยาวอายะฮ์ให้อัตโนมัติ)
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {timelineRows.map((row, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <input
                              type="text"
                              autoComplete="off"
                              spellCheck={false}
                              value={row.timeInput}
                              onChange={(e) => {
                                const val = e.target.value.replace(/[^\d:]/g, '');
                                setTimelineRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, timeInput: val } : r))
                                );
                                setFormError(null);
                              }}
                              placeholder="00:01:15 หรือ 01:15"
                              aria-label={`เวลาเริ่มจุดที่ ${idx + 1}`}
                              className="min-h-[34px] w-32 sm:w-36 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                            />
                            <select
                              value={Math.max(
                                parsedRange.ayahStart,
                                Math.min(parsedRange.ayahEnd, row.ayah)
                              )}
                              onChange={(e) => {
                                const nextAyah = Number(e.target.value);
                                setTimelineRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, ayah: nextAyah } : r))
                                );
                              }}
                              aria-label={`อายะฮ์จุดที่ ${idx + 1}`}
                              className="min-h-[34px] flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                            >
                              {Array.from(
                                { length: parsedRange.ayahEnd - parsedRange.ayahStart + 1 },
                                (_, i) => parsedRange.ayahStart + i
                              ).map((num) => (
                                <option key={num} value={num}>
                                  อายะฮ์ที่ {num}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                setTimelineRows((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label={`ลบจุดเวลาที่ ${idx + 1}`}
                              title="ลบจุดนี้"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setEditingClip(null);
                  setSurahSearch('');
                  setSurahDropdownOpen(false);
                  setTimelineRows([]);
                  setTimelineExpanded(false);
                  resetPartialState();
                  setShowAddForm(false);
                }}
                className="min-h-[36px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-secondary)]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="min-h-[36px] rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                {editingClip ? 'บันทึกการแก้ไข' : 'บันทึกคลิป'}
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
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="inline-block max-w-full truncate whitespace-nowrap rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                          {clip.surah}. {sMeta?.nameTh ?? `ซูเราะฮ์ที่ ${clip.surah}`} • {rangeLabel}
                        </span>
                        {hasClipPartialAyah(clip) && (
                          <span className="shrink-0 whitespace-nowrap rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                            บางส่วน
                          </span>
                        )}
                      </div>

                      <div className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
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

                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => populateFormForEdit(clip)}
                        aria-label="แก้ไขคลิปนี้"
                        title="แก้ไขคลิปนี้"
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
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
