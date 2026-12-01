import {
  BookOpen,
  Calendar,
  Clock,
  Flame,
  HandHeart,
  Landmark,
  Mic,
  MonitorPlay,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Utensils,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  AWAMM_CATEGORY_META,
  computeAwammStats,
  formatDurationTh,
} from '../../lib/awammStats';
import { computeDonationSummary, formatBaht } from '../../lib/donationStats';
import { getLocalDateKey } from '../../lib/storage';
import type { AwammCategory, AwammEntry, DonationEntry } from '../../types/models';
import { AwammDonationsSection } from './AwammDonationsSection';

const CATEGORY_ICONS: Record<AwammCategory, React.ComponentType<{ className?: string }>> = {
  live_lecture: Mic,
  mosque_event: Landmark,
  book_reading: BookOpen,
  online_study: MonitorPlay,
  other: Sparkles,
};

const QUICK_DURATIONS = [15, 30, 45, 60, 90, 120];
const QUICK_DONATION_DIRECT = [100, 200, 500, 1000];
const QUICK_DONATION_FOOD = [100, 200, 300, 500];

function formatThaiDate(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('th-TH', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function AwammView() {
  const {
    awammEntries,
    saveAwammEntry,
    removeAwammEntry,
    donationEntries,
    savingsGoals,
    saveDonationEntry,
    removeDonationEntry,
  } = useApp();

  const [subTab, setSubTab] = useState<'learning' | 'donations'>('learning');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<AwammCategory>('live_lecture');
  const [date, setDate] = useState<string>(() => getLocalDateKey());
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [durationInput, setDurationInput] = useState<string>('45');
  const [keyTakeaways, setKeyTakeaways] = useState('');
  const [tagsInput, setTagsInput] = useState('');

  // Inline mosque charity donation fields (for category === 'mosque_event')
  const [includeMosqueDonation, setIncludeMosqueDonation] = useState(false);
  const [useMosqueDirect, setUseMosqueDirect] = useState(true);
  const [mosqueDirectInput, setMosqueDirectInput] = useState('200');
  const [useMosqueFood, setUseMosqueFood] = useState(false);
  const [mosqueFoodInput, setMosqueFoodInput] = useState('150');
  const [editingLinkedDonationId, setEditingLinkedDonationId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | AwammCategory>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const donationById = useMemo(() => {
    const map = new Map<string, DonationEntry>();
    for (const d of donationEntries) {
      map.set(d.id, d);
    }
    return map;
  }, [donationEntries]);

  const inlineMosqueDonationTotal = useMemo(() => {
    if (category !== 'mosque_event' || !includeMosqueDonation) return 0;
    const d = useMosqueDirect ? Math.max(0, Number(mosqueDirectInput) || 0) : 0;
    const f = useMosqueFood ? Math.max(0, Number(mosqueFoodInput) || 0) : 0;
    return Math.round(d + f);
  }, [
    category,
    includeMosqueDonation,
    useMosqueDirect,
    mosqueDirectInput,
    useMosqueFood,
    mosqueFoodInput,
  ]);

  const stats = useMemo(() => computeAwammStats(awammEntries), [awammEntries]);
  const donationSummary = useMemo(
    () => computeDonationSummary(donationEntries, savingsGoals),
    [donationEntries, savingsGoals]
  );

  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of awammEntries) {
      if (e.date && e.date.length >= 7) set.add(e.date.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [awammEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return awammEntries.filter((e) => {
      if (filterCategory !== 'all' && e.category !== filterCategory) return false;
      if (filterMonth !== 'all' && !e.date.startsWith(filterMonth)) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.source?.toLowerCase().includes(q) ?? false) ||
        e.keyTakeaways.toLowerCase().includes(q) ||
        (e.tags?.some((t) => t.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [awammEntries, filterCategory, filterMonth, searchQuery]);

  const maxMonthlyCount = useMemo(
    () => Math.max(1, ...stats.monthlySeries.map((m) => m.count)),
    [stats.monthlySeries]
  );

  const openNewForm = () => {
    setEditingId(null);
    setCategory('live_lecture');
    setDate(getLocalDateKey());
    setTitle('');
    setSource('');
    setDurationInput('45');
    setKeyTakeaways('');
    setTagsInput('');
    setIncludeMosqueDonation(false);
    setUseMosqueDirect(true);
    setMosqueDirectInput('200');
    setUseMosqueFood(false);
    setMosqueFoodInput('150');
    setEditingLinkedDonationId(null);
    setFormOpen(true);
  };

  const openEditForm = (entry: AwammEntry) => {
    setEditingId(entry.id);
    setCategory(entry.category);
    setDate(entry.date);
    setTitle(entry.title);
    setSource(entry.source ?? '');
    setDurationInput(entry.durationMinutes ? String(entry.durationMinutes) : '');
    setKeyTakeaways(entry.keyTakeaways);
    setTagsInput(entry.tags?.join(', ') ?? '');

    const linked = entry.linkedDonationId ? donationById.get(entry.linkedDonationId) : undefined;
    if (linked) {
      const hasDirect = (linked.directAmount ?? 0) > 0;
      const hasFood = (linked.foodAmount ?? 0) > 0;
      setIncludeMosqueDonation(true);
      setEditingLinkedDonationId(linked.id);
      setUseMosqueDirect(hasDirect || !hasFood);
      setMosqueDirectInput(String(linked.directAmount ?? (hasFood ? 0 : linked.amount)));
      setUseMosqueFood(hasFood);
      setMosqueFoodInput(String(linked.foodAmount ?? 0));
    } else {
      setIncludeMosqueDonation(false);
      setEditingLinkedDonationId(null);
      setUseMosqueDirect(true);
      setMosqueDirectInput('200');
      setUseMosqueFood(false);
      setMosqueFoodInput('150');
    }

    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !keyTakeaways.trim()) return;
    const mins = Number(durationInput);
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const entryDate = date || getLocalDateKey();
    const entryTitle = title.trim() || 'บันทึกการเรียนรู้';
    const awammId =
      editingId ??
      `awamm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

    const directAmt =
      category === 'mosque_event' && includeMosqueDonation && useMosqueDirect
        ? Math.max(0, Math.round(Number(mosqueDirectInput) || 0))
        : 0;
    const foodAmt =
      category === 'mosque_event' && includeMosqueDonation && useMosqueFood
        ? Math.max(0, Math.round(Number(mosqueFoodInput) || 0))
        : 0;

    let linkedDonationId: string | undefined;
    if (directAmt + foodAmt > 0) {
      const donRes = saveDonationEntry({
        id: editingLinkedDonationId ?? undefined,
        date: entryDate,
        type: 'mosque_charity',
        title: title.trim() || source.trim() || 'ร่วมงานมัสยิด / งานการกุศล',
        directAmount: directAmt > 0 ? directAmt : undefined,
        foodAmount: foodAmt > 0 ? foodAmt : undefined,
        amount: directAmt + foodAmt,
        note: source.trim() ? `สถานที่: ${source.trim()}` : undefined,
        linkedAwammId: awammId,
      });
      if (donRes.ok && donRes.entry) {
        linkedDonationId = donRes.entry.id;
      }
    } else if (editingLinkedDonationId) {
      removeDonationEntry(editingLinkedDonationId);
    }

    saveAwammEntry({
      id: awammId,
      date: entryDate,
      category,
      title: entryTitle,
      source: source.trim() || undefined,
      durationMinutes: Number.isFinite(mins) && mins > 0 ? Math.round(mins) : undefined,
      keyTakeaways: keyTakeaways.trim(),
      tags: tags.length > 0 ? tags : undefined,
      linkedDonationId,
    });

    setFormOpen(false);
    setEditingId(null);
    setEditingLinkedDonationId(null);
  };

  const activeCategoryMeta =
    AWAMM_CATEGORY_META.find((c) => c.id === category) ?? AWAMM_CATEGORY_META[0];
  const topCategoryMeta = stats.topCategory
    ? AWAMM_CATEGORY_META.find((c) => c.id === stats.topCategory)
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 sm:px-6 py-5">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <NotebookPen className="h-5 w-5 text-[var(--accent)]" />
            <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
              Awamm+ — บันทึกการเรียนรู้และพัฒนาตนเองภายนอก
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            จดบันทึกประจำวันจากการฟังบรรยายสด งานมัสยิด การอ่านหนังสือ/ตำรา เพื่อติดตามพัฒนาการของตัวเองอย่างต่อเนื่อง
          </p>
        </div>

        {subTab === 'learning' ? (
          <button
            type="button"
            onClick={() => (formOpen ? setFormOpen(false) : openNewForm())}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
          >
            {formOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{formOpen ? 'ปิดแบบฟอร์ม' : 'เพิ่มบันทึกใหม่'}</span>
          </button>
        ) : (
          <div className="rounded-xl bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-bold tabular-nums text-[var(--accent-text)]">
            รวมบริจาค+สะสม {formatBaht(donationSummary.grandTotalCombined)}
          </div>
        )}
      </div>

      {/* Sub-tabs Switcher */}
      <div
        className="inline-flex w-full sm:w-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
        role="tablist"
        aria-label="หมวดหมู่ย่อย Awamm+"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'learning'}
          onClick={() => setSubTab('learning')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl px-4 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
            subTab === 'learning'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <NotebookPen className="h-3.5 w-3.5" />
          <span>บันทึกการเรียนรู้ ({awammEntries.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'donations'}
          onClick={() => setSubTab('donations')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl px-4 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
            subTab === 'donations'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <HandHeart className="h-3.5 w-3.5" />
          <span>การบริจาค & เงินสะสม ({donationEntries.length})</span>
        </button>
      </div>

      {subTab === 'donations' ? (
        <AwammDonationsSection />
      ) : (
      <>

      {/* Add / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[var(--accent)]/50 bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              {editingId ? 'แก้ไขบันทึกการเรียนรู้' : 'บันทึกสิ่งที่ได้เรียนรู้วันนี้'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              ยกเลิก
            </button>
          </div>

          {/* Category Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--text-muted)]">
              หมวดหมู่กิจกรรม
            </label>
            <div className="flex flex-wrap gap-1.5">
              {AWAMM_CATEGORY_META.map((cat) => {
                const Icon = CATEGORY_ICONS[cat.id];
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                หัวข้อ / ชื่อบรรยาย / ชื่อหนังสือ *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น คุฏบะฮ์เรื่องความบริสุทธิ์ใจ / ริยาฎุศศอลิฮีน บทที่ 1..."
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                วันที่เรียนรู้
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                ระยะเวลา (นาที)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={durationInput}
                onChange={(e) => setDurationInput(e.target.value)}
                placeholder="เช่น 45"
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[var(--text-muted)]">เวลาด่วน:</span>
            {QUICK_DURATIONS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setDurationInput(String(mins))}
                className={`rounded-lg border px-2.5 py-1 font-medium ${
                  Number(durationInput) === mins
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {mins} นาที
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                ผู้บรรยาย / มัสยิด / ผู้แต่ง (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder={activeCategoryMeta.sourcePlaceholder}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                แท็ก (คั่นด้วย , ไม่บังคับ)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="เช่น อะกีดะฮ์, ฟิกฮ์, ตัซกียะฮ์"
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          {category === 'mosque_event' && (
            <div className="rounded-xl border border-[var(--gold)]/50 bg-[var(--gold-soft)]/25 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={includeMosqueDonation}
                    onChange={(e) => setIncludeMosqueDonation(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <HandHeart className="h-4 w-4 text-[var(--accent)]" />
                  <span>บันทึกยอดบริจาค / ซื้ออาหารในงานนี้พร้อมกัน (ไม่ต้องกรอกซ้ำ)</span>
                </label>
                {includeMosqueDonation && (
                  <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--accent-text)]">
                    รวม {formatBaht(inlineMosqueDonationTotal)}
                  </span>
                )}
              </div>

              {includeMosqueDonation && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div
                    className={`rounded-xl border p-3 space-y-2 transition-colors ${
                      useMosqueDirect
                        ? 'border-[var(--accent)] bg-[var(--bg-surface)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] opacity-75'
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={useMosqueDirect}
                        onChange={(e) => setUseMosqueDirect(e.target.checked)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <HandHeart className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>บริจาคโดยตรง (บาท)</span>
                    </label>
                    {useMosqueDirect && (
                      <>
                        <input
                          type="number"
                          min={0}
                          value={mosqueDirectInput}
                          onChange={(e) => setMosqueDirectInput(e.target.value)}
                          placeholder="ยอดบริจาคโดยตรง"
                          className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-1">
                          {QUICK_DONATION_DIRECT.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setMosqueDirectInput(String(amt))}
                              className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                            >
                              {amt.toLocaleString()}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <div
                    className={`rounded-xl border p-3 space-y-2 transition-colors ${
                      useMosqueFood
                        ? 'border-[var(--gold)] bg-[var(--bg-surface)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] opacity-75'
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={useMosqueFood}
                        onChange={(e) => setUseMosqueFood(e.target.checked)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <Utensils className="h-3.5 w-3.5 text-[var(--gold)]" />
                      <span>ซื้ออาหารสนับสนุนงาน (บาท)</span>
                    </label>
                    {useMosqueFood && (
                      <>
                        <input
                          type="number"
                          min={0}
                          value={mosqueFoodInput}
                          onChange={(e) => setMosqueFoodInput(e.target.value)}
                          placeholder="ยอดซื้ออาหาร"
                          className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-1">
                          {QUICK_DONATION_FOOD.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setMosqueFoodInput(String(amt))}
                              className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--gold)]"
                            >
                              {amt.toLocaleString()}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
              สรุปสิ่งที่ได้เรียนรู้ / ข้อคิดเพื่อนำไปปรับใช้
            </label>
            <textarea
              rows={4}
              value={keyTakeaways}
              onChange={(e) => setKeyTakeaways(e.target.value)}
              placeholder="จดประเด็นสำคัญ ดะลีล หรือเป้าหมายที่ตั้งใจจะนำไปปฏิบัติ..."
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[40px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-secondary)]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-[var(--accent)] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              {editingId ? 'อัปเดตบันทึก' : 'บันทึกเข้า Awamm+'}
            </button>
          </div>
        </form>
      )}

      {/* KPI Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>บันทึกสะสมทั้งหมด</span>
            <NotebookPen className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {stats.totalEntries} <span className="text-sm font-medium">ครั้ง</span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            เดือนนี้ {stats.thisMonthCount} ครั้ง{' '}
            {stats.monthDelta > 0
              ? `(เพิ่มขึ้น +${stats.monthDelta} จากเดือนก่อน)`
              : stats.monthDelta < 0
                ? `(เดือนก่อน ${stats.lastMonthCount} ครั้ง)`
                : stats.lastMonthCount > 0
                  ? '(เท่ากับเดือนก่อน)'
                  : ''}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>เวลาเรียนรู้สะสม</span>
            <Clock className="h-4 w-4 text-[var(--gold)]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {formatDurationTh(stats.totalMinutes)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            รวมจากทุกบันทึกที่ระบุเวลา
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>ความสม่ำเสมอ</span>
            <Flame className="h-4 w-4 text-[var(--gold)]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {stats.activeDaysCount} <span className="text-sm font-medium">วัน</span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            สัปดาห์นี้ {stats.thisWeekCount} ครั้ง • ต่อเนื่อง {stats.currentStreak} วัน (สูงสุด{' '}
            {stats.longestStreak})
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>หมวดที่เรียนรู้บ่อยที่สุด</span>
            <TrendingUp className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <div className="mt-1.5 truncate text-base font-bold text-[var(--text-primary)]">
            {topCategoryMeta ? topCategoryMeta.label : 'ยังไม่มีข้อมูล'}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {topCategoryMeta
              ? `${
                  stats.byCategory.find((c) => c.id === topCategoryMeta.id)?.count ?? 0
                } ครั้ง (${
                  stats.byCategory.find((c) => c.id === topCategoryMeta.id)?.percent ?? 0
                }%)`
              : 'เริ่มบันทึกครั้งแรกด้านบน'}
          </div>
        </div>
      </div>

      {/* Growth & Category Breakdown Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* 6-Month Growth Bar Chart */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <TrendingUp className="h-4 w-4 text-[var(--accent)]" />
              แนวโน้มพัฒนาตนเองรายเดือน (6 เดือนล่าสุด)
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">จำนวนครั้ง / เดือน</span>
          </div>

          <div className="grid grid-cols-6 items-end gap-2 rounded-xl bg-[var(--bg-subtle)]/50 px-3 pt-4 pb-2.5 h-36">
            {stats.monthlySeries.map((pt) => {
              const pct =
                pt.count > 0 ? Math.max(14, Math.round((pt.count / maxMonthlyCount) * 100)) : 5;
              return (
                <div
                  key={pt.monthKey}
                  className="flex h-full flex-col items-center justify-end gap-1"
                  title={`${pt.label}: ${pt.count} ครั้ง (${formatDurationTh(pt.minutes)})`}
                >
                  <span className="text-[10px] font-bold tabular-nums text-[var(--text-secondary)]">
                    {pt.count > 0 ? pt.count : ''}
                  </span>
                  <div
                    className={`w-full max-w-[36px] rounded-t-lg transition-all ${
                      pt.count > 0 ? 'bg-[var(--accent)]' : 'bg-[var(--border-color)]/70'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="text-[10px] text-[var(--text-muted)]">{pt.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Category Breakdown */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            สัดส่วนการเรียนรู้แยกตามประเภทกิจกรรม
          </h3>

          <div className="space-y-2.5">
            {stats.byCategory.map((c) => {
              const Icon = CATEGORY_ICONS[c.id];
              return (
                <div key={c.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {c.label}
                    </span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {c.count} ครั้ง{c.minutes > 0 ? ` • ${formatDurationTh(c.minutes)}` : ''} (
                      {c.percent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all"
                      style={{ width: `${c.percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Filters & Search */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาบันทึก (หัวข้อ / ผู้บรรยาย / ข้อคิด / แท็ก)..."
              className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <select
            aria-label="กรองตามเดือน"
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="all">ทุกเดือน</option>
            {monthOptions.map((mk) => (
              <option key={mk} value={mk}>
                เดือน {mk}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setFilterCategory('all')}
            className={`min-h-[34px] rounded-xl border px-3 font-semibold ${
              filterCategory === 'all'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            ทั้งหมด ({awammEntries.length})
          </button>
          {AWAMM_CATEGORY_META.map((cat) => {
            const count = stats.byCategory.find((c) => c.id === cat.id)?.count ?? 0;
            const active = filterCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFilterCategory(cat.id)}
                className={`min-h-[34px] rounded-xl border px-3 font-semibold ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {cat.shortLabel} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Journal Entries List */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center space-y-2">
          <NotebookPen className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <div className="text-sm font-bold text-[var(--text-primary)]">
            {awammEntries.length === 0
              ? 'ยังไม่มีบันทึกการเรียนรู้ภายนอกใน Awamm+'
              : 'ไม่พบบันทึกที่ตรงกับตัวกรอง'}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            ลองบันทึกบรรยายสด งานมัสยิด หรือหนังสือที่อ่านเพิ่มเติม เพื่อติดตามพัฒนาการของตัวเอง
          </p>
          {awammEntries.length === 0 && (
            <button
              type="button"
              onClick={openNewForm}
              className="mt-2 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              เริ่มบันทึกแรก
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3 pb-6">
          {filteredEntries.map((entry) => {
            const catMeta =
              AWAMM_CATEGORY_META.find((c) => c.id === entry.category) ??
              AWAMM_CATEGORY_META[4];
            const Icon = CATEGORY_ICONS[entry.category] ?? Sparkles;
            const linkedDonation = entry.linkedDonationId
              ? donationById.get(entry.linkedDonationId)
              : undefined;

            return (
              <article
                key={entry.id}
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-text)]">
                        <Icon className="h-3.5 w-3.5" />
                        {catMeta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                        <Calendar className="h-3 w-3" />
                        {formatThaiDate(entry.date)}
                      </span>
                      {entry.durationMinutes && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                          <Clock className="h-3 w-3 text-[var(--gold)]" />
                          {formatDurationTh(entry.durationMinutes)}
                        </span>
                      )}
                      {linkedDonation && (linkedDonation.directAmount ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setSubTab('donations')}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)] hover:opacity-85 tabular-nums"
                          title="ดูรายละเอียดในแท็บการบริจาค"
                        >
                          <HandHeart className="h-3 w-3" />
                          บริจาคตรง {formatBaht(linkedDonation.directAmount!)}
                        </button>
                      )}
                      {linkedDonation && (linkedDonation.foodAmount ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setSubTab('donations')}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 font-semibold text-[var(--text-primary)] hover:opacity-85 tabular-nums"
                          title="ดูรายละเอียดในแท็บการบริจาค"
                        >
                          <Utensils className="h-3 w-3 text-[var(--gold)]" />
                          ซื้ออาหาร {formatBaht(linkedDonation.foodAmount!)}
                        </button>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      {entry.title}
                    </h3>
                    {entry.source && (
                      <div className="text-xs font-medium text-[var(--text-secondary)]">
                        แหล่งที่มา / ผู้บรรยาย: {entry.source}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)]"
                      title="แก้ไขบันทึก"
                      aria-label="แก้ไขบันทึก"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    {confirmDeleteId === entry.id ? (
                      <div className="flex items-center gap-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            removeAwammEntry(entry.id);
                            if (linkedDonation) {
                              removeDonationEntry(linkedDonation.id);
                            }
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-[var(--danger)] px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          {linkedDonation ? 'ลบ (รวมยอดบริจาค)' : 'ลบ'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(entry.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        title="ลบบันทึก"
                        aria-label="ลบบันทึก"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {entry.keyTakeaways && (
                  <p className="font-thai m-0 whitespace-pre-line rounded-xl bg-[var(--bg-subtle)]/55 p-3 text-sm text-[var(--text-primary)]">
                    {entry.keyTakeaways}
                  </p>
                )}

                {entry.tags && entry.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {entry.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                      >
                        <Tag className="h-2.5 w-2.5 text-[var(--accent)]" />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      </>
      )}
    </div>
  );
}
