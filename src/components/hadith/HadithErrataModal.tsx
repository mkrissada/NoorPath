import {
  AlertTriangle,
  Check,
  ClipboardEdit,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  checkUpstreamStillHasOriginal,
  countMatchesInField,
  ERRATA_FIELD_LABELS,
  ERRATA_STATUS_LABELS,
  exportErrataPayload,
  extractContextSnippet,
  formatErrataReportMarkdown,
  getHadithFieldText,
  parseImportedErrataJson,
} from '../../lib/hadithErrata';
import type {
  HadithErrataEntry,
  HadithErrataField,
  HadithErrataStatus,
  HadithItem,
} from '../../types/models';

interface HadithErrataModalProps {
  open: boolean;
  initialMode: 'form' | 'list';
  currentItem: HadithItem | null;
  editingEntry: HadithErrataEntry | null;
  allEntries: HadithErrataEntry[];
  itemsById: Map<string, HadithItem>;
  onClose: () => void;
  onSaveEntry: (entry: HadithErrataEntry) => void;
  onDeleteEntry: (id: string) => void;
  onUpdateStatus: (id: string, status: HadithErrataStatus) => void;
  onImportEntries: (entries: HadithErrataEntry[]) => void;
  onJumpToHadith: (collection: 'nawawi40' | 'hadeethenc', hadithId: string) => void;
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function HadithErrataModal({
  open,
  initialMode,
  currentItem,
  editingEntry,
  allEntries,
  itemsById,
  onClose,
  onSaveEntry,
  onDeleteEntry,
  onUpdateStatus,
  onImportEntries,
  onJumpToHadith,
}: HadithErrataModalProps) {
  const [tab, setTab] = useState<'form' | 'list'>(initialMode);
  const [activeEditId, setActiveEditId] = useState<string | null>(null);
  const [targetCollection, setTargetCollection] = useState<'nawawi40' | 'hadeethenc'>('hadeethenc');
  const [targetHadithId, setTargetHadithId] = useState<string>('');
  const [field, setField] = useState<HadithErrataField>('hadeeth');
  const [originalText, setOriginalText] = useState('');
  const [correctedText, setCorrectedText] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<HadithErrataStatus>('pending');
  const [formError, setFormError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | HadithErrataStatus>('all');
  const [copiedReport, setCopiedReport] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initFormFromTarget = (
    entry: HadithErrataEntry | null,
    item: HadithItem | null
  ) => {
    setFormError(null);
    if (entry) {
      setActiveEditId(entry.id);
      setTargetCollection(entry.collection);
      setTargetHadithId(entry.hadithId);
      setField(entry.field);
      setOriginalText(entry.originalText);
      setCorrectedText(entry.correctedText);
      setReason(entry.reason ?? '');
      setStatus(entry.status);
    } else if (item) {
      setActiveEditId(null);
      setTargetCollection(item.collection);
      setTargetHadithId(item.id);
      setField('hadeeth');
      setOriginalText('');
      setCorrectedText('');
      setReason('');
      setStatus('pending');
    } else {
      setActiveEditId(null);
      setTargetCollection('hadeethenc');
      setTargetHadithId('');
      setField('hadeeth');
      setOriginalText('');
      setCorrectedText('');
      setReason('');
      setStatus('pending');
    }
  };

  useEffect(() => {
    if (!open) return;
    setTab(initialMode);
    setImportMessage(null);
    setCopiedReport(false);
    initFormFromTarget(editingEntry, currentItem);
  }, [open, initialMode, editingEntry, currentItem]);

  const formTargetItem = useMemo(() => {
    if (targetHadithId) {
      return (
        itemsById.get(`${targetCollection}:${targetHadithId}`) ??
        itemsById.get(targetHadithId) ??
        (currentItem && currentItem.id === targetHadithId ? currentItem : null)
      );
    }
    return currentItem;
  }, [targetCollection, targetHadithId, itemsById, currentItem]);

  const matchCount = useMemo(
    () => countMatchesInField(formTargetItem, field, originalText.trim()),
    [formTargetItem, field, originalText]
  );

  const liveSnippet = useMemo(() => {
    if (!formTargetItem || !originalText.trim()) return '';
    return extractContextSnippet(
      getHadithFieldText(formTargetItem, field),
      originalText.trim(),
      40
    );
  }, [formTargetItem, field, originalText]);

  const filteredEntries = useMemo(() => {
    if (statusFilter === 'all') return allEntries;
    return allEntries.filter((e) => e.status === statusFilter);
  }, [allEntries, statusFilter]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHadithId = targetHadithId.trim();
    const cleanOriginal = originalText.trim();
    const cleanCorrected = correctedText.trim();

    if (!cleanHadithId) {
      setFormError('กรุณาระบุรหัสหะดีษ (Hadith ID)');
      return;
    }
    if (!cleanOriginal) {
      setFormError('กรุณาระบุข้อความเดิมที่ต้องการแก้ไข');
      return;
    }
    if (!cleanCorrected) {
      setFormError('กรุณาระบุข้อความที่ถูกต้อง');
      return;
    }
    if (cleanOriginal === cleanCorrected) {
      setFormError('ข้อความเดิมและข้อความที่แก้ไขต้องแตกต่างกัน');
      return;
    }

    const existing = activeEditId
      ? allEntries.find((x) => x.id === activeEditId)
      : null;

    const entry: HadithErrataEntry = {
      id: activeEditId ?? `errata-${cleanHadithId}-${Date.now()}`,
      collection: targetCollection,
      hadithId: cleanHadithId,
      field,
      originalText: cleanOriginal,
      correctedText: cleanCorrected,
      reason: reason.trim() || undefined,
      status,
      reportedAt: existing?.reportedAt ?? new Date().toISOString().slice(0, 10),
      source: existing?.source === 'builtin' ? 'local' : existing?.source ?? 'local',
    };

    onSaveEntry(entry);
    setTab('list');
  };

  const handleCopyMarkdown = async () => {
    const md = formatErrataReportMarkdown(filteredEntries, itemsById);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      downloadTextFile(
        `hadeethenc-errata-report-${new Date().toISOString().slice(0, 10)}.md`,
        md,
        'text/markdown;charset=utf-8'
      );
    }
  };

  const handleDownloadMarkdown = () => {
    const md = formatErrataReportMarkdown(filteredEntries, itemsById);
    downloadTextFile(
      `hadeethenc-errata-report-${new Date().toISOString().slice(0, 10)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportJson = () => {
    const json = exportErrataPayload(allEntries);
    downloadTextFile('hadeethenc-errata.json', json, 'application/json;charset=utf-8');
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedErrataJson(text);
      if (imported.length === 0) {
        setImportMessage('ไม่พบรายการที่นำเข้าได้ในไฟล์นี้');
        return;
      }
      onImportEntries(imported);
      setImportMessage(`นำเข้าสำเร็จ ${imported.length} รายการ`);
    } catch (err) {
      setImportMessage(
        err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ JSON ได้'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ระบบปรับปรุงแก้ไขคำแปลหะดีษ"
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] px-4 py-3">
          <div className="flex items-center gap-2">
            <ClipboardEdit className="h-5 w-5 text-[var(--accent)]" />
            <div>
              <h3 className="m-0 text-sm sm:text-base font-bold text-[var(--text-primary)]">
                ปรับปรุงแก้ไขคำแปลหะดีษ & รายงาน HadeethEnc
              </h3>
              <p className="m-0 text-[11px] text-[var(--text-muted)]">
                แก้แสดงผลให้อ่านถูกต้องทันทีโดยไม่ทับไฟล์ต้นฉบับ และส่งออกรายงานได้
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]/50 p-2 text-xs">
          <button
            type="button"
            onClick={() => {
              if (tab !== 'form') {
                initFormFromTarget(null, currentItem);
                setTab('form');
              }
            }}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl font-semibold ${
              tab === 'form'
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            {activeEditId ? 'แก้ไขรายการ' : 'เพิ่มรายการแก้ไข'}
          </button>
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl font-semibold ${
              tab === 'list'
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <ClipboardEdit className="h-3.5 w-3.5" />
            รายการทั้งหมด ({allEntries.length})
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === 'form' ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                    คลังหะดีษ
                  </label>
                  <select
                    value={targetCollection}
                    onChange={(e) =>
                      setTargetCollection(
                        e.target.value === 'nawawi40' ? 'nawawi40' : 'hadeethenc'
                      )
                    }
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    <option value="hadeethenc">HadeethEnc</option>
                    <option value="nawawi40">40 ฮะดีษ นะวาวีย์</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                    รหัสหะดีษ (ID)
                  </label>
                  <input
                    type="text"
                    value={targetHadithId}
                    onChange={(e) => setTargetHadithId(e.target.value)}
                    placeholder="เช่น 66304"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                    ตำแหน่ง/ฟิลด์
                  </label>
                  <select
                    value={field}
                    onChange={(e) => setField(e.target.value as HadithErrataField)}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    {(Object.keys(ERRATA_FIELD_LABELS) as HadithErrataField[]).map((fk) => (
                      <option key={fk} value={fk}>
                        {ERRATA_FIELD_LABELS[fk]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formTargetItem && (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/40 px-3 py-2 text-xs text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">บทที่เลือก:</strong>{' '}
                  {formTargetItem.titleTh}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                  ข้อความเดิมที่ผิด (ให้คัดลอกให้ตรงกับต้นฉบับ)
                </label>
                <textarea
                  rows={2}
                  value={originalText}
                  onChange={(e) => setOriginalText(e.target.value)}
                  placeholder="เช่น อัลมุดัดดิษษิร"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                {originalText.trim() && formTargetItem && (
                  <div className="mt-1.5 space-y-1">
                    {matchCount > 0 ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-text)]">
                        <Check className="h-3.5 w-3.5" />
                        พบในฟิลด์นี้ {matchCount} จุด
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--gold)]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        ไม่พบข้อความนี้ในฟิลด์ที่เลือก (ตรวจสอบตัวสะกดหรือเลือกฟิลด์อื่น)
                      </div>
                    )}
                    {liveSnippet && (
                      <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--text-muted)]">
                        บริบท: {liveSnippet}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                  ข้อความที่ถูกต้อง (แสดงในแอป & เสนอแก้)
                </label>
                <textarea
                  rows={2}
                  value={correctedText}
                  onChange={(e) => setCorrectedText(e.target.value)}
                  placeholder="เช่น อัล-มุดดัษษิร"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                    เหตุผล / หมายเหตุสำหรับส่ง HadeethEnc
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="เช่น สะกดชื่อซูเราะฮ์ผิด / แปลคลาดเคลื่อนจากตัวบทอาหรับ"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                    สถานะการส่งแจ้ง
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as HadithErrataStatus)}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    {(Object.keys(ERRATA_STATUS_LABELS) as HadithErrataStatus[]).map((sk) => (
                      <option key={sk} value={sk}>
                        {ERRATA_STATUS_LABELS[sk]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formError && (
                <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
                >
                  <Check className="h-3.5 w-3.5" />
                  {activeEditId ? 'บันทึกการแก้ไข' : 'บันทึกข้อแก้ไข'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {/* Filter & Export Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {(
                    [
                      { id: 'all', label: `ทั้งหมด (${allEntries.length})` },
                      {
                        id: 'pending',
                        label: `รอส่ง (${allEntries.filter((e) => e.status === 'pending').length})`,
                      },
                      {
                        id: 'submitted',
                        label: `ส่งแล้ว (${allEntries.filter((e) => e.status === 'submitted').length})`,
                      },
                      {
                        id: 'resolved',
                        label: `แก้แล้ว (${allEntries.filter((e) => e.status === 'resolved').length})`,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`rounded-lg border px-2.5 py-1 font-semibold ${
                        statusFilter === f.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/45 p-2 text-[11px]">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1.5 font-semibold text-white"
                >
                  {copiedReport ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedReport ? 'คัดลอกรายงานแล้ว' : 'คัดลอกรายงานส่ง HadeethEnc'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  ดาวน์โหลด .md
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  ส่งออก JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  นำเข้า JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportJsonFile}
                  className="hidden"
                />
              </div>

              {importMessage && (
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--accent-text)]">
                  {importMessage}
                </div>
              )}

              {filteredEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-color)] py-8 text-center text-xs text-[var(--text-muted)]">
                  ยังไม่มีรายการแก้ไขในหมวดสถานะนี้
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredEntries.map((entry) => {
                    const targetItem =
                      itemsById.get(`${entry.collection}:${entry.hadithId}`) ??
                      itemsById.get(entry.hadithId);
                    const stillHasOriginal = targetItem
                      ? checkUpstreamStillHasOriginal(targetItem, entry)
                      : null;

                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToHadith(entry.collection, entry.hadithId);
                                onClose();
                              }}
                              className="rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-bold text-[var(--accent-text)] hover:underline"
                            >
                              {entry.collection === 'nawawi40'
                                ? `นะวาวีย์ #${entry.hadithId}`
                                : `HadeethEnc #${entry.hadithId}`}
                            </button>
                            <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                              {ERRATA_FIELD_LABELS[entry.field]}
                            </span>
                            {stillHasOriginal !== null && (
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                  stillHasOriginal
                                    ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                    : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                }`}
                              >
                                {stillHasOriginal
                                  ? 'ต้นทางยังมีคำเดิม'
                                  : 'ไม่พบคำเดิมในต้นทางแล้ว'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              value={entry.status}
                              onChange={(e) =>
                                onUpdateStatus(
                                  entry.id,
                                  e.target.value as HadithErrataStatus
                                )
                              }
                              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                            >
                              {(Object.keys(ERRATA_STATUS_LABELS) as HadithErrataStatus[]).map(
                                (sk) => (
                                  <option key={sk} value={sk}>
                                    {ERRATA_STATUS_LABELS[sk]}
                                  </option>
                                )
                              )}
                            </select>

                            {entry.collection === 'hadeethenc' && (
                              <a
                                href={`https://hadeethenc.com/th/browse/hadith/${entry.hadithId}`}
                                target="_blank"
                                rel="noreferrer"
                                title="เปิดดูบน HadeethEnc.com"
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--accent)]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                initFormFromTarget(entry, targetItem ?? null);
                                setTab('form');
                              }}
                              title="แก้ไขรายการนี้"
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--accent)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>

                            {entry.source === 'local' && (
                              <button
                                type="button"
                                onClick={() => onDeleteEntry(entry.id)}
                                title="ลบรายการนี้"
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded bg-[var(--danger-soft)]/70 px-2 py-0.5 text-[var(--danger)] line-through">
                            {entry.originalText}
                          </span>
                          <span className="text-[var(--text-muted)]">→</span>
                          <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-bold text-[var(--accent-text)]">
                            {entry.correctedText}
                          </span>
                        </div>

                        {entry.reason && (
                          <p className="m-0 text-[11px] text-[var(--text-secondary)]">
                            เหตุผล: {entry.reason}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
