import { BookOpen, Check, Loader2, ScrollText, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { hasArabicChars, matchesArabicQuery } from '../../lib/arabicSearch';
import {
  formatHadithShortcode,
  formatQuranShortcode,
  segmentThaiWords,
  sliceThaiTranslation,
} from '../../lib/articleShortcodes';
import { getHadeethEncFull, getNawawi40, getSurah } from '../../lib/dataLoader';
import { matchesThaiQuery } from '../../lib/hadithSearchSuggest';
import { cleanPlainArabicForSelect } from '../../lib/islamicSymbols';
import type { HadithItem, SurahPayload } from '../../types/models';
import { ModalDialog } from '../shared/ModalDialog';
import { QuranQcfText } from './QuranQcfText';

interface InsertReferenceModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (shortcode: string) => void;
}

type RefTab = 'quran' | 'hadith';
type HadithFilter = 'all' | 'nawawi40' | 'hadeethenc';

export function InsertReferenceModal({
  open,
  onClose,
  onInsert,
}: InsertReferenceModalProps) {
  const { surahsIndex } = useApp();

  const [tab, setTab] = useState<RefTab>('quran');

  // Quran picker state
  const [quranQuery, setQuranQuery] = useState('');
  const [selectedSurah, setSelectedSurah] = useState<number>(1);
  const [fromAyah, setFromAyah] = useState<number>(1);
  const [toAyah, setToAyah] = useState<number>(1);
  const [partialMode, setPartialMode] = useState<boolean>(false);
  const [startWord, setStartWord] = useState<number>(0);
  const [endWord, setEndWord] = useState<number>(5);
  const [thaiPartialMode, setThaiPartialMode] = useState<boolean>(false);
  const [thaiStartWord, setThaiStartWord] = useState<number>(0);
  const [thaiEndWord, setThaiEndWord] = useState<number>(8);
  const [customThaiOverride, setCustomThaiOverride] = useState<string | null>(null);
  const [surahPayload, setSurahPayload] = useState<SurahPayload | null>(null);
  const [loadingSurah, setLoadingSurah] = useState(false);

  // Hadith picker state
  const [hadithFilter, setHadithFilter] = useState<HadithFilter>('all');
  const [hadithQuery, setHadithQuery] = useState('');
  const [nawawiList, setNawawiList] = useState<HadithItem[] | null>(null);
  const [hadeethEncList, setHadeethEncList] = useState<HadithItem[] | null>(null);
  const [loadingHadith, setLoadingHadith] = useState(false);

  const selectedSurahMeta = useMemo(
    () => surahsIndex.find((s) => s.number === selectedSurah),
    [surahsIndex, selectedSurah]
  );

  // Load selected surah payload for preview & ayah search
  useEffect(() => {
    if (!open || tab !== 'quran') return;
    let active = true;
    setLoadingSurah(true);
    getSurah(selectedSurah)
      .then((payload) => {
        if (!active) return;
        setSurahPayload(payload);
        setLoadingSurah(false);
        const max = payload.ayahs.length;
        setFromAyah((prev) => Math.max(1, Math.min(max, prev)));
        setToAyah((prev) => Math.max(1, Math.min(max, prev)));
      })
      .catch(() => {
        if (!active) return;
        setSurahPayload(null);
        setLoadingSurah(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, selectedSurah]);

  // Load hadith datasets lazily when Hadith tab is opened
  useEffect(() => {
    if (!open || tab !== 'hadith') return;
    if (nawawiList !== null && hadeethEncList !== null) return;
    let active = true;
    setLoadingHadith(true);
    Promise.all([
      nawawiList !== null ? Promise.resolve(nawawiList) : getNawawi40().catch(() => []),
      hadeethEncList !== null
        ? Promise.resolve(hadeethEncList)
        : getHadeethEncFull().catch(() => []),
    ]).then(([nawawi, he]) => {
      if (!active) return;
      setNawawiList(nawawi);
      setHadeethEncList(he);
      setLoadingHadith(false);
    });
    return () => {
      active = false;
    };
  }, [open, tab, nawawiList, hadeethEncList]);

  // Smart parse quick Quran jump like "12:1", "12:1-5", or surah number/name
  const handleQuranQueryChange = (val: string) => {
    setQuranQuery(val);
    const trimmed = val.trim();
    if (!trimmed) return;

    const sliceMatch = trimmed.match(/^(\d{1,3})\s*[:：]\s*(\d{1,3})\s*[:：]\s*(\d{1,3})\s*[:：]\s*(\d{1,3})$/);
    if (sliceMatch) {
      const s = Number(sliceMatch[1]);
      const a = Number(sliceMatch[2]);
      const sw = Number(sliceMatch[3]);
      const ew = Number(sliceMatch[4]);
      if (s >= 1 && s <= 114 && ew > sw) {
        const meta = surahsIndex.find((m) => m.number === s);
        const max = meta?.ayahCount ?? 286;
        const clampedA = Math.max(1, Math.min(max, a));
        setSelectedSurah(s);
        setFromAyah(clampedA);
        setToAyah(clampedA);
        setPartialMode(true);
        setStartWord(Math.max(0, sw));
        setEndWord(Math.max(1, ew));
      }
      return;
    }

    const rangeMatch = trimmed.match(/^(\d{1,3})\s*[:：]\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/);
    if (rangeMatch) {
      const s = Number(rangeMatch[1]);
      const a1 = Number(rangeMatch[2]);
      const a2 = rangeMatch[3] ? Number(rangeMatch[3]) : a1;
      if (s >= 1 && s <= 114) {
        const meta = surahsIndex.find((m) => m.number === s);
        const max = meta?.ayahCount ?? 286;
        const clamped1 = Math.max(1, Math.min(max, a1));
        const clamped2 = Math.max(1, Math.min(max, a2));
        setSelectedSurah(s);
        setFromAyah(Math.min(clamped1, clamped2));
        setToAyah(Math.max(clamped1, clamped2));
        setPartialMode(false);
      }
      return;
    }

    if (/^\d{1,3}$/.test(trimmed)) {
      const s = Number(trimmed);
      if (s >= 1 && s <= 114) {
        setSelectedSurah(s);
        setFromAyah(1);
        setToAyah(1);
      }
      return;
    }

    const qLower = trimmed.toLowerCase();
    const surahMatch = surahsIndex.find(
      (s) =>
        s.nameTh.toLowerCase().includes(qLower) ||
        s.nameEn.toLowerCase().includes(qLower) ||
        (hasArabicChars(trimmed) && matchesArabicQuery(s.nameAr, trimmed))
    );
    if (surahMatch) {
      setSelectedSurah(surahMatch.number);
    }
  };

  const previewAyahs = useMemo(() => {
    if (!surahPayload) return [];
    const low = Math.min(fromAyah, toAyah);
    const high = Math.max(fromAyah, toAyah);
    return surahPayload.ayahs.filter((a) => a.number >= low && a.number <= high);
  }, [surahPayload, fromAyah, toAyah]);

  const singleAyahWords = useMemo(() => {
    if (previewAyahs.length !== 1) return [];
    const a = previewAyahs[0];
    return a.words && a.words.length > 0
      ? a.words
      : a.arabic.trim().split(/\s+/).filter(Boolean);
  }, [previewAyahs]);

  const singleAyahThaiText = useMemo(() => {
    if (previewAyahs.length !== 1) return '';
    const a = previewAyahs[0];
    return a.translations.th_kfgqpc || a.translations.th_rowwad || '';
  }, [previewAyahs]);

  const singleAyahThaiWords = useMemo(
    () => segmentThaiWords(singleAyahThaiText),
    [singleAyahThaiText]
  );

  useEffect(() => {
    if (fromAyah !== toAyah) {
      setPartialMode(false);
      setThaiPartialMode(false);
      setCustomThaiOverride(null);
      return;
    }
    if (singleAyahWords.length > 0) {
      const clampedStart = Math.max(0, Math.min(singleAyahWords.length - 1, startWord));
      const clampedEnd = Math.max(clampedStart + 1, Math.min(singleAyahWords.length, endWord));
      if (clampedStart !== startWord) setStartWord(clampedStart);
      if (clampedEnd !== endWord) setEndWord(clampedEnd);
    }
    if (singleAyahThaiWords.length > 0) {
      const clampedTStart = Math.max(0, Math.min(singleAyahThaiWords.length - 1, thaiStartWord));
      const clampedTEnd = Math.max(
        clampedTStart + 1,
        Math.min(singleAyahThaiWords.length, thaiEndWord)
      );
      if (clampedTStart !== thaiStartWord) setThaiStartWord(clampedTStart);
      if (clampedTEnd !== thaiEndWord) setThaiEndWord(clampedTEnd);
    }
  }, [
    fromAyah,
    toAyah,
    singleAyahWords.length,
    startWord,
    endWord,
    singleAyahThaiWords.length,
    thaiStartWord,
    thaiEndWord,
  ]);

  useEffect(() => {
    setCustomThaiOverride(null);
  }, [selectedSurah, fromAyah, toAyah]);

  const effectiveCustomThai = useMemo(() => {
    if (!thaiPartialMode || fromAyah !== toAyah || singleAyahThaiWords.length === 0) {
      return undefined;
    }
    const raw =
      customThaiOverride ??
      sliceThaiTranslation(
        singleAyahThaiText,
        thaiStartWord,
        thaiEndWord,
        singleAyahThaiWords
      );
    const trimmed = raw.trim();
    return trimmed || undefined;
  }, [
    thaiPartialMode,
    fromAyah,
    toAyah,
    singleAyahThaiWords,
    singleAyahThaiText,
    customThaiOverride,
    thaiStartWord,
    thaiEndWord,
  ]);

  const ayahTextHits = useMemo(() => {
    const q = quranQuery.trim();
    if (!q || !surahPayload) return [];
    if (/^\d{1,3}(\s*[:：]\s*\d{1,3}(\s*[:：]\s*\d{1,3}\s*[:：]\s*\d{1,3}|\s*[-–]\s*\d{1,3})?)?$/.test(q)) {
      return [];
    }
    const isAr = hasArabicChars(q);
    return surahPayload.ayahs
      .filter((a) => {
        if (isAr) return matchesArabicQuery(a.arabic, q);
        const th = `${a.translations.th_kfgqpc} ${a.translations.th_rowwad}`;
        return matchesThaiQuery(th, q);
      })
      .slice(0, 20);
  }, [quranQuery, surahPayload]);

  const filteredHadiths = useMemo(() => {
    const all: HadithItem[] = [
      ...(hadithFilter === 'hadeethenc' ? [] : nawawiList ?? []),
      ...(hadithFilter === 'nawawi40' ? [] : hadeethEncList ?? []),
    ];
    const q = hadithQuery.trim();
    if (!q) return all.slice(0, 30);

    const isAr = hasArabicChars(q);
    const qLower = q.toLowerCase();
    return all
      .filter((h) => {
        if (String(h.id).toLowerCase() === qLower || String(h.number) === q) {
          return true;
        }
        if (isAr) {
          return matchesArabicQuery(h.arabic, q);
        }
        return (
          matchesThaiQuery(h.titleTh, q) ||
          matchesThaiQuery(h.thaiText, q) ||
          matchesThaiQuery(h.takhrijTh, q)
        );
      })
      .slice(0, 30);
  }, [hadithFilter, hadithQuery, nawawiList, hadeethEncList]);

  const generatedQuranShortcode = formatQuranShortcode(
    selectedSurah,
    fromAyah,
    toAyah,
    partialMode && fromAyah === toAyah ? startWord : undefined,
    partialMode && fromAyah === toAyah ? endWord : undefined,
    effectiveCustomThai
  );

  const handleInsertShortcode = (code: string) => {
    onInsert(code);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="แทรกอายะฮ์อัลกุรอาน / ฮะดีษ"
      subtitle="ค้นหาหรือเลือกเลขซูเราะฮ์-อายะฮ์ หรือฮะดีษ แล้วระบบจะแทรกแท็กอ้างอิงตรงตำแหน่งเคอร์เซอร์ทันที"
      maxWidthClass="max-w-3xl"
      zIndexClass="z-[60]"
    >
      <div className="space-y-4">
        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1">
          <button
            type="button"
            onClick={() => setTab('quran')}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              tab === 'quran'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>อายะฮ์อัลกุรอาน</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('hadith')}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              tab === 'hadith'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ScrollText className="h-4 w-4" />
            <span>ฮะดีษในคลัง</span>
          </button>
        </div>

        {tab === 'quran' ? (
          <div className="space-y-4">
            {/* Search input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={quranQuery}
                onChange={(e) => handleQuranQueryChange(e.target.value)}
                placeholder="พิมพ์ 12:1, 12:1-5, ชื่อซูเราะฮ์ หรือคำค้นหาในซูเราะฮ์นี้ (ไทย/อาหรับ)..."
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] pl-9 pr-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {/* Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-6 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  ซูเราะฮ์
                </label>
                <select
                  value={selectedSurah}
                  onChange={(e) => {
                    setSelectedSurah(Number(e.target.value));
                    setFromAyah(1);
                    setToAyah(1);
                  }}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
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
                  จากอายะฮ์
                </label>
                <select
                  value={fromAyah}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setFromAyah(next);
                    if (toAyah < next) setToAyah(next);
                  }}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {Array.from(
                    { length: selectedSurahMeta?.ayahCount ?? 7 },
                    (_, i) => i + 1
                  ).map((num) => (
                    <option key={num} value={num}>
                      อายะฮ์ {num}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  ถึงอายะฮ์
                </label>
                <select
                  value={toAyah}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setToAyah(next);
                    if (next < fromAyah) setFromAyah(next);
                  }}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {Array.from(
                    { length: selectedSurahMeta?.ayahCount ?? 7 },
                    (_, i) => i + 1
                  ).map((num) => (
                    <option key={num} value={num}>
                      อายะฮ์ {num}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Ayah text search matches inside current surah */}
            {ayahTextHits.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  อายะฮ์ที่ตรงกับคำค้นหาในซูเราะฮ์{selectedSurahMeta?.nameTh ?? ''}:
                </div>
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2">
                  {ayahTextHits.map((a) => {
                    const code = formatQuranShortcode(selectedSurah, a.number);
                    return (
                      <div
                        key={a.number}
                        className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-bold text-[var(--accent-text)]">
                            {selectedSurah}:{a.number}
                          </div>
                          <div className="line-clamp-2 text-[var(--text-secondary)]">
                            {a.translations.th_kfgqpc || a.translations.th_rowwad}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleInsertShortcode(code)}
                          className="shrink-0 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                        >
                          แทรก {code}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Preview of selected range */}
            <div className="rounded-2xl border border-[var(--gold)]/45 bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  ตัวอย่างที่จะแทรก:
                </span>
                <code className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                  {generatedQuranShortcode}
                </code>
              </div>

              {fromAyah === toAyah && (singleAyahWords.length > 1 || singleAyahThaiWords.length > 1) && (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5 space-y-2.5">
                  {singleAyahWords.length > 1 && (
                    <div className="space-y-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          checked={partialMode}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPartialMode(checked);
                            if (checked) {
                              setStartWord(0);
                              setEndWord(Math.min(5, singleAyahWords.length));
                            }
                          }}
                          className="h-4 w-4 accent-[var(--accent)]"
                        />
                        <span>ตัดเฉพาะบางคำภาษาอาหรับ (บางส่วนของอายะฮ์)</span>
                      </label>

                      {partialMode && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                              เริ่มจากคำที่ (อาหรับ)
                            </label>
                            <select
                              value={startWord}
                              onChange={(e) => {
                                const nextStart = Number(e.target.value);
                                setStartWord(nextStart);
                                if (endWord <= nextStart) {
                                  setEndWord(Math.min(singleAyahWords.length, nextStart + 1));
                                }
                              }}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                            >
                              {singleAyahWords.slice(0, -1).map((w, idx) => (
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
                              value={endWord}
                              onChange={(e) => setEndWord(Number(e.target.value))}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                            >
                              {Array.from(
                                { length: singleAyahWords.length - startWord },
                                (_, i) => startWord + i + 1
                              ).map((ew) => (
                                <option key={ew} value={ew}>
                                  {ew}: ถึง “{cleanPlainArabicForSelect(singleAyahWords[ew - 1])}”
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {singleAyahThaiWords.length > 1 && (
                    <div className="space-y-2 border-t border-[var(--border-color)]/60 pt-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          checked={thaiPartialMode}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setThaiPartialMode(checked);
                            setCustomThaiOverride(null);
                            if (checked) {
                              setThaiStartWord(0);
                              setThaiEndWord(Math.min(8, singleAyahThaiWords.length));
                            }
                          }}
                          className="h-4 w-4 accent-[var(--accent)]"
                        />
                        <span>ตัดคำแปลภาษาไทย (บางส่วนของคำแปล)</span>
                      </label>

                      {thaiPartialMode && (
                        <div className="space-y-2 pt-1">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                                เริ่มจากคำที่ (คำแปลไทย)
                              </label>
                              <select
                                value={thaiStartWord}
                                onChange={(e) => {
                                  const nextStart = Number(e.target.value);
                                  setThaiStartWord(nextStart);
                                  setCustomThaiOverride(null);
                                  if (thaiEndWord <= nextStart) {
                                    setThaiEndWord(
                                      Math.min(singleAyahThaiWords.length, nextStart + 1)
                                    );
                                  }
                                }}
                                className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                              >
                                {singleAyahThaiWords.slice(0, -1).map((seg, idx) => (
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
                                value={thaiEndWord}
                                onChange={(e) => {
                                  setThaiEndWord(Number(e.target.value));
                                  setCustomThaiOverride(null);
                                }}
                                className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                              >
                                {Array.from(
                                  { length: singleAyahThaiWords.length - thaiStartWord },
                                  (_, i) => thaiStartWord + i + 1
                                ).map((ew) => (
                                  <option key={ew} value={ew}>
                                    {ew}: ถึง “{singleAyahThaiWords[ew - 1].text}”
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                              ปรับแต่งข้อความคำแปล (ถ้าต้องการ)
                            </label>
                            <input
                              type="text"
                              value={effectiveCustomThai ?? ''}
                              onChange={(e) => setCustomThaiOverride(e.target.value)}
                              className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {loadingSurah ? (
                <div className="flex items-center py-4 text-xs text-[var(--text-muted)]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  กำลังโหลดข้อความอายะฮ์...
                </div>
              ) : (
                <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                  {previewAyahs.length > 0 && (
                    <>
                      <QuranQcfText
                        surah={selectedSurah}
                        ayahs={previewAyahs.slice(0, 10)}
                        startWord={partialMode && fromAyah === toAyah ? startWord : undefined}
                        endWord={partialMode && fromAyah === toAyah ? endWord : undefined}
                        className="text-right text-xl leading-[2.2] text-[var(--text-primary)] select-text"
                      />
                      <p className="font-thai m-0 border-t border-[var(--border-color)]/70 pt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {effectiveCustomThai ? (
                          <span>
                            <strong className="text-[var(--accent-text)]">
                              ({previewAyahs[0].number})
                            </strong>{' '}
                            {effectiveCustomThai}
                          </span>
                        ) : (
                          previewAyahs.slice(0, 10).map((a, idx) => (
                            <span key={a.number}>
                              {idx > 0 ? ' ' : ''}
                              <strong className="text-[var(--accent-text)]">
                                ({a.number})
                              </strong>{' '}
                              {a.translations.th_kfgqpc || a.translations.th_rowwad}
                            </span>
                          ))
                        )}
                      </p>
                      <div className="font-thai text-right text-[11px] font-semibold text-[var(--text-muted)]">
                        {selectedSurahMeta?.nameTh ?? `ซูเราะฮ์ที่ ${selectedSurah}`} (
                        {fromAyah === toAyah
                          ? partialMode || thaiPartialMode
                            ? `${selectedSurah}:${fromAyah} • บางส่วน`
                            : `${selectedSurah}:${fromAyah}`
                          : `${selectedSurah}:${Math.min(fromAyah, toAyah)}–${Math.max(fromAyah, toAyah)}`}
                        )
                      </div>
                    </>
                  )}
                  {previewAyahs.length > 10 && (
                    <div className="text-center text-xs text-[var(--text-muted)]">
                      ... และอีก {previewAyahs.length - 10} อายะฮ์
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 text-xs sm:text-sm font-semibold text-[var(--text-secondary)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => handleInsertShortcode(generatedQuranShortcode)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                <Check className="h-4 w-4" />
                แทรก {generatedQuranShortcode} ลงในบทความ
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Hadith Filter & Search */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'ทั้งหมด' },
                  { id: 'nawawi40', label: 'นะวะวีย์ 40' },
                  { id: 'hadeethenc', label: 'HadeethEnc' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHadithFilter(opt.id)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    hadithFilter === opt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={hadithQuery}
                onChange={(e) => setHadithQuery(e.target.value)}
                placeholder="ค้นหาฮะดีษด้วยคำภาษาไทย อาหรับ หรือเลข ID (เช่น 1, 66304, เจตนา)..."
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] pl-9 pr-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {loadingHadith ? (
              <div className="flex items-center justify-center py-10 text-xs text-[var(--text-muted)]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                กำลังโหลดคลังฮะดีษ...
              </div>
            ) : filteredHadiths.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-6 text-center text-xs sm:text-sm text-[var(--text-muted)]">
                ไม่พบฮะดีษที่ตรงกับคำค้นหา
              </div>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {filteredHadiths.map((h) => {
                  const code = formatHadithShortcode(
                    h.collection,
                    h.collection === 'nawawi40' ? h.number : h.id
                  );
                  return (
                    <div
                      key={`${h.collection}:${h.id}`}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-text)]">
                            {h.collection === 'nawawi40'
                              ? `นะวะวีย์ #${h.number}`
                              : `HadeethEnc #${h.id}`}
                          </span>
                          <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                            {code}
                          </code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleInsertShortcode(code)}
                          className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                        >
                          แทรกฮะดีษนี้
                        </button>
                      </div>
                      {h.titleTh && (
                        <div className="font-thai text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                          {h.titleTh}
                        </div>
                      )}
                      {h.arabic && (
                        <div
                          dir="rtl"
                          className="font-hadith line-clamp-2 text-right text-base text-[var(--text-secondary)]"
                        >
                          {h.arabic}
                        </div>
                      )}
                      {h.thaiText && (
                        <div className="font-thai line-clamp-2 text-xs text-[var(--text-muted)]">
                          {h.thaiText}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
