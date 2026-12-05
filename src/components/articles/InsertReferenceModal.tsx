import { BookOpen, Check, Loader2, ScrollText, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { hasArabicChars, matchesArabicQuery } from '../../lib/arabicSearch';
import { formatHadithShortcode, formatQuranShortcode } from '../../lib/articleShortcodes';
import { getHadeethEncFull, getNawawi40, getSurah } from '../../lib/dataLoader';
import { matchesThaiQuery } from '../../lib/hadithSearchSuggest';
import type { HadithItem, SurahPayload } from '../../types/models';
import { ModalDialog } from '../shared/ModalDialog';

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

  const ayahTextHits = useMemo(() => {
    const q = quranQuery.trim();
    if (!q || !surahPayload) return [];
    if (/^\d{1,3}(\s*[:：]\s*\d{1,3}(\s*[-–]\s*\d{1,3})?)?$/.test(q)) return [];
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

  const generatedQuranShortcode = formatQuranShortcode(selectedSurah, fromAyah, toAyah);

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

              {loadingSurah ? (
                <div className="flex items-center py-4 text-xs text-[var(--text-muted)]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  กำลังโหลดข้อความอายะฮ์...
                </div>
              ) : (
                <div className="max-h-56 space-y-3 overflow-y-auto pr-1">
                  {previewAyahs.slice(0, 10).map((a) => (
                    <div key={a.number} className="space-y-1 border-b border-[var(--border-color)] pb-2 last:border-0">
                      <div
                        dir="rtl"
                        className="font-arabic text-right text-xl text-[var(--text-primary)]"
                      >
                        {a.arabic} ({a.number})
                      </div>
                      <div className="font-thai text-xs text-[var(--text-secondary)]">
                        [{selectedSurah}:{a.number}] {a.translations.th_kfgqpc || a.translations.th_rowwad}
                      </div>
                    </div>
                  ))}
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
