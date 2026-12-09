import {
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Flame,
  HandHeart,
  Landmark,
  ListChecks,
  Mic,
  MonitorPlay,
  NotebookPen,
  Pencil,
  PenLine,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Utensils,
  X,
} from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { upsertDraftArticle } from '../../lib/articles';
import { splitMinutesAcrossDates } from '../../lib/awammSeed';
import {
  AWAMM_CATEGORY_META,
  applyCompleteToSessionDrafts,
  buildArticleDraftFromAwamm,
  completeEpisodeWithRemaining,
  computeAwammStats,
  computeBookProgressPercent,
  computeCourseProgressPercent,
  formatDurationTh,
  formatEpisodeRanges,
  formatMinutesToHms,
  formatSecondsToHms,
  getEffectiveAwammMinutes,
  getEffectiveEntryReviewMinutes,
  getEffectiveEpisodeMinutes,
  getEffectiveEpisodeReviewMinutes,
  getEffectiveEpisodeSeconds,
  getEffectiveEpisodeStudyMinutes,
  getNextUnstudiedEpisode,
  hasAwammNotesForArticle,
  isEpisodeEligibleForReview,
  isStandaloneEntryEligibleForReview,
  normalizeDurationHms,
  parseDurationToMinutes,
  parseDurationToSeconds,
  parseEpisodeSelection,
  resolveSessionDraftDurations,
  type SessionDraftInput,
} from '../../lib/awammStats';
import { computeDonationSummary, formatBaht } from '../../lib/donationStats';
import { getLocalDateKey, normalizeAwammEpisodes, normalizeAwammReviews } from '../../lib/storage';
import type {
  AwammCategory,
  AwammEntry,
  AwammEpisodeItem,
  AwammReviewLog,
  DonationEntry,
} from '../../types/models';
import { ArticleContentRenderer } from '../articles/ArticleContentRenderer';
import { InsertReferenceModal } from '../articles/InsertReferenceModal';
import { SpecialSymbolsBar } from '../articles/SpecialSymbolsBar';
import { ModalDialog } from '../shared/ModalDialog';
import { AwammDonationsSection } from './AwammDonationsSection';

type AwammNoteTarget = 'keyTakeaways' | 'epNote' | 'quickEpNote' | 'reviewNote';

type ReviewModalTarget =
  | { kind: 'episode'; entryId: string; episodeNumber: number; reviewId?: string }
  | { kind: 'entry'; entryId: string; reviewId?: string };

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

type SessionDraft = SessionDraftInput;

function rebalanceSessionDrafts(rows: SessionDraft[]): SessionDraft[] {
  const validDates = rows.map((r) => r.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const total = resolveSessionDraftDurations(rows).totalMinutes;
  if (validDates.length === 0 || total <= 0) return rows;
  const split = splitMinutesAcrossDates(total, validDates);
  return split.map((s) => ({
    date: s.date,
    minutes: formatMinutesToHms(s.durationMinutes),
    mode: 'duration' as const,
  }));
}

function EpisodeLengthBadges({
  clipDurationHms,
  clipDurationMinutes,
  studiedMinutes,
  studiedSeconds,
}: {
  clipDurationHms?: string;
  clipDurationMinutes?: number;
  studiedMinutes: number;
  studiedSeconds?: number;
}) {
  const clipMins =
    (typeof clipDurationMinutes === 'number' && clipDurationMinutes > 0
      ? clipDurationMinutes
      : 0) || (parseDurationToMinutes(clipDurationHms) ?? 0);
  const clipHmsLabel =
    normalizeDurationHms(clipDurationHms) || (clipMins > 0 ? formatMinutesToHms(clipMins) : '');
  const clipSecs = parseDurationToSeconds(clipDurationHms) ?? (clipMins > 0 ? clipMins * 60 : 0);

  if (!clipHmsLabel && studiedMinutes <= 0) return null;

  let studiedLabel = '';
  if (studiedMinutes > 0) {
    if (clipSecs > 0 && typeof studiedSeconds === 'number' && studiedSeconds > 0) {
      if (studiedSeconds > clipSecs + 59) {
        studiedLabel = `ศึกษา/ทบทวน ${formatDurationTh(studiedMinutes)}`;
      } else if (studiedSeconds < clipSecs) {
        const pct = Math.min(99, Math.round((studiedSeconds / clipSecs) * 100));
        studiedLabel = `ศึกษาแล้ว ${formatDurationTh(studiedMinutes)} (${pct}%)`;
      } else {
        studiedLabel = `ศึกษาแล้ว ${formatDurationTh(studiedMinutes)} (ครบแล้ว)`;
      }
    } else if (clipMins > 0) {
      if (studiedMinutes > clipMins) {
        studiedLabel = `ศึกษา/ทบทวน ${formatDurationTh(studiedMinutes)}`;
      } else if (studiedMinutes < clipMins) {
        const pct = Math.round((studiedMinutes / clipMins) * 100);
        studiedLabel = `ศึกษาแล้ว ${formatDurationTh(studiedMinutes)} (${pct}%)`;
      } else {
        studiedLabel = `ศึกษาแล้ว ${formatDurationTh(studiedMinutes)} (ครบแล้ว)`;
      }
    } else {
      studiedLabel = formatDurationTh(studiedMinutes);
    }
  }

  return (
    <>
      {clipHmsLabel && (
        <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
          ความยาวเต็ม {clipHmsLabel}
        </span>
      )}
      {studiedLabel && (
        <span className="rounded bg-[var(--gold-soft)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
          {studiedLabel}
        </span>
      )}
    </>
  );
}

function SessionDraftsEditor({
  drafts,
  onChange,
  clipDurationHms,
  clipDurationMinutes,
  compact = false,
}: {
  drafts: SessionDraft[];
  onChange: (next: SessionDraft[]) => void;
  clipDurationHms?: string;
  clipDurationMinutes?: number;
  compact?: boolean;
}) {
  const inputHeight = compact ? 'min-h-[32px]' : 'min-h-[36px]';
  const validClipMins =
    typeof clipDurationMinutes === 'number' &&
    Number.isFinite(clipDurationMinutes) &&
    clipDurationMinutes > 0
      ? Math.round(clipDurationMinutes)
      : 0;
  const clipSecs =
    parseDurationToSeconds(clipDurationHms) ?? (validClipMins > 0 ? validClipMins * 60 : 0);
  const resolved = resolveSessionDraftDurations(drafts);
  const totalDraftMinutes = resolved.totalMinutes;
  const remainingSecs = clipSecs > 0 ? Math.max(0, clipSecs - resolved.totalSecs) : 0;
  const isClipComplete = clipSecs > 0 && remainingSecs === 0 && resolved.totalSecs > 0;

  return (
    <div className="space-y-1.5 rounded-lg border border-[var(--border-color)]/70 bg-[var(--bg-elevated)]/60 p-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-[var(--text-secondary)]">
            วันที่ศึกษา &amp; เวลา hh:mm:ss (แยกหลายวันได้
            {totalDraftMinutes > 0 ? ` • รวม ${formatDurationTh(totalDraftMinutes)}` : ''})
          </span>
          {clipSecs > 0 &&
            (isClipComplete ? (
              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                <Check className="h-2.5 w-2.5" />
                ครบตามเวลาเต็ม ({formatSecondsToHms(clipSecs)})
              </span>
            ) : (
              <span className="text-[10px] font-medium tabular-nums text-[var(--text-muted)]">
                เรียนไปแล้ว {formatSecondsToHms(resolved.totalSecs)} / {formatSecondsToHms(clipSecs)}{' '}
                • เหลือ {formatSecondsToHms(remainingSecs)}
              </span>
            ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {clipSecs > 0 && remainingSecs > 0 && (
            <button
              type="button"
              onClick={() =>
                onChange(applyCompleteToSessionDrafts(drafts, clipSecs, getLocalDateKey()))
              }
              className="inline-flex items-center gap-1 rounded-md border border-emerald-600/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
            >
              <Check className="h-2.5 w-2.5" />
              เรียนจบแล้ว
            </button>
          )}
          {resolved.totalSecs > 0 && (clipSecs === 0 || remainingSecs > 0) && (
            <button
              type="button"
              onClick={() =>
                onChange([...drafts, { date: getLocalDateKey(), minutes: '', mode: 'reached' }])
              }
              className="inline-flex items-center gap-0.5 rounded-md border border-[var(--gold)]/60 bg-[var(--gold-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] hover:opacity-90"
            >
              <Clock className="h-2.5 w-2.5" />+ เรียนถึงเวลา
            </button>
          )}
          {clipSecs > 0 && drafts.length >= 1 && (
            <button
              type="button"
              onClick={() => {
                if (drafts.length === 1) {
                  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(drafts[0].date)
                    ? drafts[0].date
                    : getLocalDateKey();
                  onChange([
                    { date: targetDate, minutes: formatSecondsToHms(clipSecs), mode: 'duration' },
                  ]);
                  return;
                }
                const validDates = drafts
                  .map((d) => d.date)
                  .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
                const targetDates = validDates.length > 0 ? validDates : [getLocalDateKey()];
                const split = splitMinutesAcrossDates(
                  validClipMins || Math.max(1, Math.round(clipSecs / 60)),
                  targetDates
                );
                onChange(
                  split.map((s) => ({
                    date: s.date,
                    minutes: formatMinutesToHms(s.durationMinutes),
                    mode: 'duration' as const,
                  }))
                );
              }}
              className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
            >
              เฉลี่ยจากความยาวเต็ม
            </button>
          )}
          {drafts.length >= 2 && totalDraftMinutes > 0 && (
            <button
              type="button"
              onClick={() => onChange(rebalanceSessionDrafts(drafts))}
              className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
            >
              เฉลี่ยเวลาเท่ากัน
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onChange([...drafts, { date: getLocalDateKey(), minutes: '', mode: 'duration' }])
            }
            className="inline-flex items-center gap-0.5 rounded-md border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] hover:opacity-90"
          >
            <Plus className="h-2.5 w-2.5" />
            เพิ่มวัน
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        {drafts.map((row, idx) => {
          const rowRes = resolved.rows[idx];
          const isReached = row.mode === 'reached';
          const canUseReached = rowRes.priorSecs > 0;
          return (
            <div key={idx} className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                value={row.date}
                onChange={(e) => {
                  const next = drafts.map((d, i) =>
                    i === idx ? { ...d, date: e.target.value } : d
                  );
                  onChange(next);
                }}
                className={`${inputHeight} flex-1 min-w-[120px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none`}
              />
              {canUseReached && (
                <div className="inline-flex overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isReached) return;
                      const converted =
                        rowRes.deltaSecs > 0 ? formatSecondsToHms(rowRes.deltaSecs) : '';
                      onChange(
                        drafts.map((d, i) =>
                          i === idx ? { ...d, mode: 'duration', minutes: converted } : d
                        )
                      );
                    }}
                    className={`px-2 py-1 transition-colors ${
                      !isReached
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    ระยะเวลา
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isReached) return;
                      const converted =
                        rowRes.deltaSecs > 0
                          ? formatSecondsToHms(rowRes.priorSecs + rowRes.deltaSecs)
                          : '';
                      onChange(
                        drafts.map((d, i) =>
                          i === idx ? { ...d, mode: 'reached', minutes: converted } : d
                        )
                      );
                    }}
                    className={`px-2 py-1 transition-colors ${
                      isReached
                        ? 'bg-[var(--gold)] text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    ถึงเวลา
                  </button>
                </div>
              )}
              {isReached ? (
                <input
                  type="text"
                  inputMode="numeric"
                  value={row.minutes}
                  onChange={(e) => {
                    const next = drafts.map((d, i) =>
                      i === idx ? { ...d, minutes: e.target.value } : d
                    );
                    onChange(next);
                  }}
                  placeholder="ถึงเวลา เช่น 01:23:45"
                  className={`${inputHeight} w-36 sm:w-40 rounded-lg border border-[var(--gold)] bg-[var(--bg-surface)] px-2 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none`}
                />
              ) : (
                <input
                  type="text"
                  inputMode="numeric"
                  value={row.minutes}
                  onChange={(e) => {
                    const next = drafts.map((d, i) =>
                      i === idx ? { ...d, minutes: e.target.value } : d
                    );
                    onChange(next);
                  }}
                  placeholder="hh:mm:ss เช่น 01:10:00"
                  className={`${inputHeight} w-36 sm:w-40 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none`}
                />
              )}
              {isReached ? (
                rowRes.error ? (
                  <span className="text-[10px] font-semibold tabular-nums text-[var(--danger)]">
                    {rowRes.error}
                  </span>
                ) : rowRes.deltaSecs > 0 ? (
                  <span className="text-[10px] font-semibold tabular-nums text-[var(--accent-text)]">
                    เรียนเพิ่ม +{rowRes.deltaHms} (= {rowRes.deltaMinutes} นาที)
                  </span>
                ) : (
                  <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                    เดิมสะสม {formatSecondsToHms(rowRes.priorSecs)}
                  </span>
                )
              ) : (
                rowRes.deltaMinutes > 0 && (
                  <span className="text-[10px] font-semibold tabular-nums text-[var(--accent-text)]">
                    = {rowRes.deltaMinutes} นาที
                  </span>
                )
              )}
              {drafts.length > 1 && (
                <button
                  type="button"
                  onClick={() => onChange(drafts.filter((_, i) => i !== idx))}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                  title="ลบวันนี้ออก"
                  aria-label="ลบวันนี้ออก"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ReviewLogList({
  reviews,
  thaiFontSize,
  arabicFontSize,
  compact = false,
  onEdit,
  onDelete,
}: {
  reviews: AwammReviewLog[];
  thaiFontSize: number;
  arabicFontSize: number;
  compact?: boolean;
  onEdit: (review: AwammReviewLog) => void;
  onDelete: (reviewId: string) => void;
}) {
  if (reviews.length === 0) return null;
  return (
    <div className={compact ? 'mt-1.5 space-y-1.5' : 'space-y-2'}>
      {reviews.map((rev, idx) => (
        <div
          key={rev.id}
          className="rounded-lg border border-violet-500/25 bg-violet-500/5 p-2.5 text-xs space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                <RotateCcw className="h-2.5 w-2.5" />
                ทบทวนรอบที่ {idx + 1}
              </span>
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                {formatThaiDate(rev.date)}
              </span>
              {rev.durationMinutes > 0 && (
                <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--text-primary)] border border-[var(--border-color)]/70">
                  {rev.durationHms
                    ? `${formatDurationTh(rev.durationMinutes)} (${rev.durationHms})`
                    : formatDurationTh(rev.durationMinutes)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onEdit(rev)}
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                title="แก้ไขบันทึกทบทวน"
              >
                แก้ไข
              </button>
              <button
                type="button"
                onClick={() => onDelete(rev.id)}
                className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                title="ลบบันทึกทบทวน"
                aria-label="ลบบันทึกทบทวน"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
          {rev.note && (
            <ArticleContentRenderer
              content={rev.note}
              thaiFontSize={thaiFontSize}
              arabicFontSize={arabicFontSize}
              compact
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function AwammView() {
  const {
    settings,
    awammEntries,
    awammSubTab: subTab,
    setAwammSubTab: setSubTab,
    saveAwammEntry,
    removeAwammEntry,
    donationEntries,
    savingsGoals,
    saveDonationEntry,
    removeDonationEntry,
    jumpToArticleStudio,
  } = useApp();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<AwammCategory>('live_lecture');
  const [date, setDate] = useState<string>(() => getLocalDateKey());
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [durationInput, setDurationInput] = useState<string>('00:45:00');
  const [keyTakeaways, setKeyTakeaways] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [refInsertTarget, setRefInsertTarget] = useState<AwammNoteTarget | null>(null);
  const [symbolsTarget, setSymbolsTarget] = useState<AwammNoteTarget | null>(null);
  const [previewTakeaways, setPreviewTakeaways] = useState(false);

  const keyTakeawaysRef = useRef<HTMLTextAreaElement | null>(null);
  const epNoteRef = useRef<HTMLTextAreaElement | null>(null);
  const quickEpNoteRef = useRef<HTMLTextAreaElement | null>(null);
  const reviewNoteRef = useRef<HTMLTextAreaElement | null>(null);

  // Book reading page progress fields (for category === 'book_reading')
  const [pagesReadInput, setPagesReadInput] = useState<string>('');
  const [totalPagesInput, setTotalPagesInput] = useState<string>('');

  // Online course / series episode tracking fields (for category === 'online_study')
  const [clipDurationInput, setClipDurationInput] = useState<string>('');
  const [standaloneBaselineSecs, setStandaloneBaselineSecs] = useState<number>(0);
  const [standaloneReachedInput, setStandaloneReachedInput] = useState<string>('');
  const [totalEpisodesInput, setTotalEpisodesInput] = useState<string>('');
  const [studiedEpisodes, setStudiedEpisodes] = useState<AwammEpisodeItem[]>([]);
  const [epNumberInput, setEpNumberInput] = useState<string>('1');
  const [epTitleInput, setEpTitleInput] = useState<string>('');
  const [epClipDurationInput, setEpClipDurationInput] = useState<string>('');
  const [epSessions, setEpSessions] = useState<SessionDraft[]>(() => [
    { date: getLocalDateKey(), minutes: '' },
  ]);
  const [epNoteInput, setEpNoteInput] = useState<string>('');
  const [epBulkInput, setEpBulkInput] = useState<string>('');
  const [showFormEpisodeGrid, setShowFormEpisodeGrid] = useState(false);

  // Inline card progress editors
  const [editingBookPagesId, setEditingBookPagesId] = useState<string | null>(null);
  const [quickPagesInput, setQuickPagesInput] = useState<string>('');
  const [quickTotalPagesInput, setQuickTotalPagesInput] = useState<string>('');
  const [quickEpisodeEntryId, setQuickEpisodeEntryId] = useState<string | null>(null);
  const [quickEpNum, setQuickEpNum] = useState<string>('1');
  const [quickEpTitle, setQuickEpTitle] = useState<string>('');
  const [quickEpClipMinutes, setQuickEpClipMinutes] = useState<string>('');
  const [quickEpSessions, setQuickEpSessions] = useState<SessionDraft[]>(() => [
    { date: getLocalDateKey(), minutes: '' },
  ]);
  const [quickEpNote, setQuickEpNote] = useState<string>('');
  const [expandedEpisodeEntryIds, setExpandedEpisodeEntryIds] = useState<Record<string, boolean>>({});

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

  // Review modal states (for post-completion review duration & incremental notes)
  const [reviewTarget, setReviewTarget] = useState<ReviewModalTarget | null>(null);
  const [reviewDate, setReviewDate] = useState<string>(() => getLocalDateKey());
  const [reviewDurationInput, setReviewDurationInput] = useState<string>('');
  const [reviewNoteInput, setReviewNoteInput] = useState<string>('');
  const [previewReviewNote, setPreviewReviewNote] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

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
        (e.tags?.some((t) => t.toLowerCase().includes(q)) ?? false) ||
        (e.reviews?.some((r) => r.note?.toLowerCase().includes(q)) ?? false) ||
        (e.studiedEpisodes?.some(
          (ep) =>
            (ep.title?.toLowerCase().includes(q) ?? false) ||
            (ep.note?.toLowerCase().includes(q)) ||
            (ep.reviews?.some((r) => r.note?.toLowerCase().includes(q)) ?? false)
        ) ??
          false)
      );
    });
  }, [awammEntries, filterCategory, filterMonth, searchQuery]);

  const maxMonthlyCount = useMemo(
    () => Math.max(1, ...stats.monthlySeries.map((m) => m.count)),
    [stats.monthlySeries]
  );

  const formEpisodeDurationSum = useMemo(
    () => studiedEpisodes.reduce((sum, ep) => sum + getEffectiveEpisodeMinutes(ep), 0),
    [studiedEpisodes]
  );

  const activeReviewContext = useMemo(() => {
    if (!reviewTarget) return null;
    const entry = awammEntries.find((e) => e.id === reviewTarget.entryId);
    if (!entry) return null;
    if (reviewTarget.kind === 'episode') {
      const episode = (entry.studiedEpisodes ?? []).find(
        (ep) => ep.episodeNumber === reviewTarget.episodeNumber
      );
      if (!episode) return null;
      const existingReviews = episode.reviews ?? [];
      const editingReview = reviewTarget.reviewId
        ? existingReviews.find((r) => r.id === reviewTarget.reviewId)
        : undefined;
      const clipSecs =
        parseDurationToSeconds(episode.clipDurationHms) ??
        (typeof episode.clipDurationMinutes === 'number' && episode.clipDurationMinutes > 0
          ? Math.round(episode.clipDurationMinutes * 60)
          : 0);
      const roundNumber = editingReview
        ? existingReviews.findIndex((r) => r.id === editingReview.id) + 1
        : existingReviews.length + 1;
      return {
        entry,
        episode,
        clipSecs,
        roundNumber: Math.max(1, roundNumber),
        isEditing: Boolean(editingReview),
      };
    }
    const existingReviews = entry.reviews ?? [];
    const editingReview = reviewTarget.reviewId
      ? existingReviews.find((r) => r.id === reviewTarget.reviewId)
      : undefined;
    const clipSecs =
      parseDurationToSeconds(entry.clipDurationHms) ??
      (typeof entry.clipDurationMinutes === 'number' && entry.clipDurationMinutes > 0
        ? Math.round(entry.clipDurationMinutes * 60)
        : 0);
    const roundNumber = editingReview
      ? existingReviews.findIndex((r) => r.id === editingReview.id) + 1
      : existingReviews.length + 1;
    return {
      entry,
      episode: undefined,
      clipSecs,
      roundNumber: Math.max(1, roundNumber),
      isEditing: Boolean(editingReview),
    };
  }, [reviewTarget, awammEntries]);

  const insertSnippetIntoTarget = (target: AwammNoteTarget, snippet: string) => {
    const refMap: Record<AwammNoteTarget, React.RefObject<HTMLTextAreaElement | null>> = {
      keyTakeaways: keyTakeawaysRef,
      epNote: epNoteRef,
      quickEpNote: quickEpNoteRef,
      reviewNote: reviewNoteRef,
    };
    const valueMap: Record<AwammNoteTarget, string> = {
      keyTakeaways,
      epNote: epNoteInput,
      quickEpNote,
      reviewNote: reviewNoteInput,
    };
    const setterMap: Record<AwammNoteTarget, (val: string) => void> = {
      keyTakeaways: setKeyTakeaways,
      epNote: setEpNoteInput,
      quickEpNote: setQuickEpNote,
      reviewNote: setReviewNoteInput,
    };

    const ta = refMap[target].current;
    const current = valueMap[target];
    const setValue = setterMap[target];

    if (!ta) {
      setValue(current ? `${current}\n${snippet}` : snippet);
      return;
    }

    const start = ta.selectionStart ?? current.length;
    const end = ta.selectionEnd ?? current.length;
    const next = current.slice(0, start) + snippet + current.slice(end);
    setValue(next);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + snippet.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  const openNewForm = () => {
    setEditingId(null);
    setCategory('live_lecture');
    setDate(getLocalDateKey());
    setTitle('');
    setSource('');
    setDurationInput('00:45:00');
    setKeyTakeaways('');
    setTagsInput('');
    setPagesReadInput('');
    setTotalPagesInput('');
    setClipDurationInput('');
    setStandaloneBaselineSecs(0);
    setStandaloneReachedInput('');
    setTotalEpisodesInput('');
    setStudiedEpisodes([]);
    setEpNumberInput('1');
    setEpTitleInput('');
    setEpClipDurationInput('');
    setEpSessions([{ date: getLocalDateKey(), minutes: '' }]);
    setEpNoteInput('');
    setEpBulkInput('');
    setShowFormEpisodeGrid(false);
    setSymbolsTarget(null);
    setRefInsertTarget(null);
    setPreviewTakeaways(false);
    setIncludeMosqueDonation(false);
    setUseMosqueDirect(true);
    setMosqueDirectInput('200');
    setUseMosqueFood(false);
    setMosqueFoodInput('150');
    setEditingLinkedDonationId(null);
    setSymbolsTarget(null);
    setRefInsertTarget(null);
    setPreviewTakeaways(false);
    setFormOpen(true);
  };

  const openEditForm = (entry: AwammEntry) => {
    setEditingId(entry.id);
    setCategory(entry.category);
    setDate(entry.date);
    setTitle(entry.title);
    setSource(entry.source ?? '');
    setDurationInput(
      entry.category !== 'book_reading'
        ? entry.durationHms || formatMinutesToHms(entry.durationMinutes)
        : ''
    );
    setKeyTakeaways(entry.keyTakeaways);
    setTagsInput(entry.tags?.join(', ') ?? '');
    setPagesReadInput(entry.pagesRead ? String(entry.pagesRead) : '');
    setTotalPagesInput(entry.totalPages ? String(entry.totalPages) : '');
    setClipDurationInput(entry.clipDurationHms || formatMinutesToHms(entry.clipDurationMinutes));
    setStandaloneBaselineSecs(
      entry.category === 'online_study' && (!entry.studiedEpisodes || entry.studiedEpisodes.length === 0)
        ? parseDurationToSeconds(entry.durationHms) ??
            (entry.durationMinutes ? Math.round(entry.durationMinutes * 60) : 0)
        : 0
    );
    setStandaloneReachedInput('');
    setTotalEpisodesInput(entry.totalEpisodes ? String(entry.totalEpisodes) : '');
    const eps = entry.studiedEpisodes ? [...entry.studiedEpisodes] : [];
    setStudiedEpisodes(eps);
    setEpNumberInput(String(getNextUnstudiedEpisode(eps, entry.totalEpisodes)));
    setEpTitleInput('');
    setEpClipDurationInput('');
    setEpSessions([{ date: getLocalDateKey(), minutes: '' }]);
    setEpNoteInput('');
    setEpBulkInput('');
    setShowFormEpisodeGrid(false);
    setSymbolsTarget(null);
    setRefInsertTarget(null);
    setPreviewTakeaways(false);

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

  const buildEpisodeFromDrafts = (
    epNum: number,
    epTitle: string,
    drafts: SessionDraft[],
    epNote: string,
    epClipInput?: string
  ): AwammEpisodeItem => {
    const resolved = resolveSessionDraftDurations(drafts);
    const secsByDate = new Map<string, number>();
    for (const row of resolved.rows) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || row.deltaSecs <= 0) continue;
      secsByDate.set(row.date, (secsByDate.get(row.date) ?? 0) + row.deltaSecs);
    }
    const validSessions = Array.from(secsByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, secs]) => ({
        date: dateKey,
        durationMinutes: Math.max(1, Math.round(secs / 60)),
        durationHms: formatSecondsToHms(secs),
      }));

    const fallbackDate =
      drafts.find((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.date))?.date ?? getLocalDateKey();
    const totalMins = validSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const cleanClipHms = normalizeDurationHms(epClipInput);
    const clipMinsNum = parseDurationToMinutes(cleanClipHms ?? epClipInput) ?? 0;
    const latestDate =
      validSessions.length > 0
        ? validSessions.reduce((max, s) => (s.date > max ? s.date : max), validSessions[0].date)
        : fallbackDate;

    return {
      episodeNumber: epNum,
      ...(epTitle.trim() ? { title: epTitle.trim() } : {}),
      ...(cleanClipHms ? { clipDurationHms: cleanClipHms } : {}),
      ...(clipMinsNum > 0 ? { clipDurationMinutes: clipMinsNum } : {}),
      ...(totalMins > 0 ? { durationMinutes: totalMins } : {}),
      studiedDate: latestDate,
      ...(validSessions.length > 0 ? { sessions: validSessions } : {}),
      ...(epNote.trim() ? { note: epNote.trim() } : {}),
    };
  };

  const handleUpsertFormEpisode = () => {
    const epNum = Math.floor(Number(epNumberInput));
    if (!Number.isFinite(epNum) || epNum < 1) return;
    const totalEps = Math.floor(Number(totalEpisodesInput)) || undefined;
    const item = buildEpisodeFromDrafts(
      epNum,
      epTitleInput,
      epSessions,
      epNoteInput,
      epClipDurationInput
    );
    const next = normalizeAwammEpisodes([
      ...studiedEpisodes.filter((ep) => ep.episodeNumber !== epNum),
      item,
    ]);
    setStudiedEpisodes(next);
    setEpNumberInput(String(getNextUnstudiedEpisode(next, totalEps)));
    setEpTitleInput('');
    setEpClipDurationInput('');
    setEpSessions([{ date: getLocalDateKey(), minutes: '' }]);
    setEpNoteInput('');
  };

  const handleBulkAddFormEpisodes = () => {
    const totalEps = Math.floor(Number(totalEpisodesInput));
    const maxEp = Number.isFinite(totalEps) && totalEps > 0 ? Math.max(totalEps, 2000) : 2000;
    const parsed = parseEpisodeSelection(epBulkInput, maxEp);
    if (parsed.length === 0) return;

    const defaultDate =
      epSessions.find((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.date))?.date ?? getLocalDateKey();
    const existingNums = new Set(studiedEpisodes.map((ep) => ep.episodeNumber));
    const additions: AwammEpisodeItem[] = parsed
      .filter((num) => !existingNums.has(num))
      .map((num) => ({
        episodeNumber: num,
        studiedDate: defaultDate,
      }));
    const next = normalizeAwammEpisodes([...studiedEpisodes, ...additions]);
    setStudiedEpisodes(next);
    setEpBulkInput('');
    setEpNumberInput(
      String(getNextUnstudiedEpisode(next, totalEps > 0 ? totalEps : undefined))
    );
  };

  const handleToggleFormEpisode = (epNum: number) => {
    const totalEps = Math.floor(Number(totalEpisodesInput)) || undefined;
    const exists = studiedEpisodes.some((ep) => ep.episodeNumber === epNum);
    const defaultDate =
      epSessions.find((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.date))?.date ?? getLocalDateKey();
    const next = exists
      ? studiedEpisodes.filter((ep) => ep.episodeNumber !== epNum)
      : normalizeAwammEpisodes([
          ...studiedEpisodes,
          {
            episodeNumber: epNum,
            studiedDate: defaultDate,
          },
        ]);
    setStudiedEpisodes(next);
    setEpNumberInput(String(getNextUnstudiedEpisode(next, totalEps)));
  };

  const handleEditFormEpisode = (ep: AwammEpisodeItem) => {
    setEpNumberInput(String(ep.episodeNumber));
    setEpTitleInput(ep.title ?? '');
    setEpClipDurationInput(ep.clipDurationHms || formatMinutesToHms(ep.clipDurationMinutes));
    if (ep.sessions && ep.sessions.length > 0) {
      setEpSessions(
        ep.sessions.map((s) => ({
          date: s.date,
          minutes: s.durationHms || formatMinutesToHms(s.durationMinutes),
          mode: 'duration',
        }))
      );
    } else {
      setEpSessions([
        {
          date: ep.studiedDate ?? getLocalDateKey(),
          minutes: formatMinutesToHms(ep.durationMinutes),
          mode: 'duration',
        },
      ]);
    }
    setEpNoteInput(ep.note ?? '');
  };

  const handleRemoveFormEpisode = (epNum: number) => {
    const totalEps = Math.floor(Number(totalEpisodesInput)) || undefined;
    const next = studiedEpisodes.filter((ep) => ep.episodeNumber !== epNum);
    setStudiedEpisodes(next);
    setEpNumberInput(String(getNextUnstudiedEpisode(next, totalEps)));
  };

  const updateEntryBookPages = (entry: AwammEntry, nextPages: number, nextTotal?: number) => {
    const cleanPages = Math.max(0, Math.round(nextPages));
    const cleanTotal =
      typeof nextTotal === 'number' && Number.isFinite(nextTotal) && nextTotal > 0
        ? Math.round(nextTotal)
        : entry.totalPages;
    saveAwammEntry({
      ...entry,
      date: getLocalDateKey() > entry.date ? getLocalDateKey() : entry.date,
      durationMinutes: undefined,
      pagesRead: cleanPages > 0 ? cleanPages : undefined,
      totalPages: cleanTotal,
    });
    setEditingBookPagesId(null);
  };

  const handleToggleCardEpisode = (entry: AwammEntry, epNum: number) => {
    const current = entry.studiedEpisodes ?? [];
    const exists = current.some((ep) => ep.episodeNumber === epNum);
    const today = getLocalDateKey();
    const nextEpisodes = exists
      ? current.filter((ep) => ep.episodeNumber !== epNum)
      : normalizeAwammEpisodes([...current, { episodeNumber: epNum, studiedDate: today }]);
    const epMinsSum = nextEpisodes.reduce((sum, ep) => sum + getEffectiveEpisodeMinutes(ep), 0);
    saveAwammEntry({
      ...entry,
      date: !exists && today > entry.date ? today : entry.date,
      studiedEpisodes: nextEpisodes.length > 0 ? nextEpisodes : undefined,
      durationMinutes: epMinsSum > 0 ? epMinsSum : entry.durationMinutes,
    });
  };

  const openCardEpisodeEditor = (entry: AwammEntry, ep?: AwammEpisodeItem) => {
    setQuickEpisodeEntryId(entry.id);
    if (ep) {
      setQuickEpNum(String(ep.episodeNumber));
      setQuickEpTitle(ep.title ?? '');
      setQuickEpClipMinutes(ep.clipDurationHms || formatMinutesToHms(ep.clipDurationMinutes));
      if (ep.sessions && ep.sessions.length > 0) {
        setQuickEpSessions(
          ep.sessions.map((s) => ({
            date: s.date,
            minutes: s.durationHms || formatMinutesToHms(s.durationMinutes),
            mode: 'duration',
          }))
        );
      } else {
        setQuickEpSessions([
          {
            date: ep.studiedDate ?? getLocalDateKey(),
            minutes: formatMinutesToHms(ep.durationMinutes),
            mode: 'duration',
          },
        ]);
      }
      setQuickEpNote(ep.note ?? '');
    } else {
      const nextNum = getNextUnstudiedEpisode(entry.studiedEpisodes, entry.totalEpisodes);
      setQuickEpNum(String(nextNum));
      setQuickEpTitle('');
      setQuickEpClipMinutes('');
      setQuickEpSessions([{ date: getLocalDateKey(), minutes: '' }]);
      setQuickEpNote('');
    }
  };

  const handleSaveCardQuickEpisode = (entry: AwammEntry) => {
    const epNum = Math.floor(Number(quickEpNum));
    if (!Number.isFinite(epNum) || epNum < 1) return;
    const item = buildEpisodeFromDrafts(
      epNum,
      quickEpTitle,
      quickEpSessions,
      quickEpNote,
      quickEpClipMinutes
    );
    const nextEpisodes = normalizeAwammEpisodes([
      ...(entry.studiedEpisodes ?? []).filter((ep) => ep.episodeNumber !== epNum),
      item,
    ]);
    const epMinsSum = nextEpisodes.reduce((sum, ep) => sum + getEffectiveEpisodeMinutes(ep), 0);
    const studiedDate = item.studiedDate ?? entry.date;
    saveAwammEntry({
      ...entry,
      date: studiedDate > entry.date ? studiedDate : entry.date,
      studiedEpisodes: nextEpisodes,
      durationMinutes: epMinsSum > 0 ? epMinsSum : entry.durationMinutes,
    });
    setQuickEpisodeEntryId(null);
    setExpandedEpisodeEntryIds((prev) => ({ ...prev, [entry.id]: true }));
  };

  const handleCompleteCardEpisode = (entry: AwammEntry, ep: AwammEpisodeItem) => {
    const today = getLocalDateKey();
    const updatedEp = completeEpisodeWithRemaining(ep, today);
    const nextEpisodes = normalizeAwammEpisodes([
      ...(entry.studiedEpisodes ?? []).filter((item) => item.episodeNumber !== ep.episodeNumber),
      updatedEp,
    ]);
    const epMinsSum = nextEpisodes.reduce(
      (sum, item) => sum + getEffectiveEpisodeMinutes(item),
      0
    );
    const studiedDate = updatedEp.studiedDate ?? entry.date;
    saveAwammEntry({
      ...entry,
      date: studiedDate > entry.date ? studiedDate : entry.date,
      studiedEpisodes: nextEpisodes,
      durationMinutes: epMinsSum > 0 ? epMinsSum : entry.durationMinutes,
    });
  };

  const openEpisodeReviewModal = (
    entry: AwammEntry,
    ep: AwammEpisodeItem,
    existingReview?: AwammReviewLog
  ) => {
    setReviewTarget({
      kind: 'episode',
      entryId: entry.id,
      episodeNumber: ep.episodeNumber,
      reviewId: existingReview?.id,
    });
    setReviewDate(existingReview?.date ?? getLocalDateKey());
    setReviewDurationInput(
      existingReview?.durationHms || formatMinutesToHms(existingReview?.durationMinutes)
    );
    setReviewNoteInput(existingReview?.note ?? '');
    setPreviewReviewNote(false);
    setReviewError(null);
    setSymbolsTarget(null);
  };

  const openEntryReviewModal = (entry: AwammEntry, existingReview?: AwammReviewLog) => {
    setReviewTarget({
      kind: 'entry',
      entryId: entry.id,
      reviewId: existingReview?.id,
    });
    setReviewDate(existingReview?.date ?? getLocalDateKey());
    setReviewDurationInput(
      existingReview?.durationHms || formatMinutesToHms(existingReview?.durationMinutes)
    );
    setReviewNoteInput(existingReview?.note ?? '');
    setPreviewReviewNote(false);
    setReviewError(null);
    setSymbolsTarget(null);
  };

  const handleSaveReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const entry = awammEntries.find((item) => item.id === reviewTarget.entryId);
    if (!entry) return;

    const cleanHms = normalizeDurationHms(reviewDurationInput);
    const parsedMins = parseDurationToMinutes(cleanHms ?? reviewDurationInput) ?? 0;
    const trimmedNote = reviewNoteInput.trim();
    if (parsedMins <= 0 && !trimmedNote) {
      setReviewError('กรุณาระบุเวลาที่ทบทวน หรือโน้ตความเข้าใจเพิ่มเติมอย่างน้อย 1 อย่าง');
      return;
    }

    const revDate = /^\d{4}-\d{2}-\d{2}$/.test(reviewDate) ? reviewDate : getLocalDateKey();
    const revId =
      reviewTarget.reviewId ??
      `rev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const nextReview: AwammReviewLog = {
      id: revId,
      date: revDate,
      durationMinutes: parsedMins,
      ...(cleanHms && parsedMins > 0 ? { durationHms: cleanHms } : {}),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    };

    if (reviewTarget.kind === 'episode') {
      const targetEp = (entry.studiedEpisodes ?? []).find(
        (ep) => ep.episodeNumber === reviewTarget.episodeNumber
      );
      if (!targetEp) return;
      const mergedReviews = normalizeAwammReviews([
        ...(targetEp.reviews ?? []).filter((r) => r.id !== revId),
        nextReview,
      ]);
      const updatedEp: AwammEpisodeItem = {
        ...targetEp,
        reviews: mergedReviews,
        studiedDate:
          !targetEp.studiedDate || revDate > targetEp.studiedDate
            ? revDate
            : targetEp.studiedDate,
      };
      const nextEpisodes = normalizeAwammEpisodes([
        ...(entry.studiedEpisodes ?? []).filter(
          (ep) => ep.episodeNumber !== reviewTarget.episodeNumber
        ),
        updatedEp,
      ]);
      const epMinsSum = nextEpisodes.reduce(
        (sum, item) => sum + getEffectiveEpisodeMinutes(item),
        0
      );
      saveAwammEntry({
        ...entry,
        date: revDate > entry.date ? revDate : entry.date,
        studiedEpisodes: nextEpisodes,
        durationMinutes: epMinsSum > 0 ? epMinsSum : entry.durationMinutes,
      });
    } else {
      const mergedReviews = normalizeAwammReviews([
        ...(entry.reviews ?? []).filter((r) => r.id !== revId),
        nextReview,
      ]);
      saveAwammEntry({
        ...entry,
        date: revDate > entry.date ? revDate : entry.date,
        reviews: mergedReviews,
      });
    }

    setReviewTarget(null);
    setReviewError(null);
    setSymbolsTarget(null);
  };

  const handleDeleteReview = (
    entry: AwammEntry,
    reviewId: string,
    episodeNumber?: number
  ) => {
    if (typeof episodeNumber === 'number') {
      const nextEpisodes = normalizeAwammEpisodes(
        (entry.studiedEpisodes ?? []).map((ep) => {
          if (ep.episodeNumber !== episodeNumber) return ep;
          const nextReviews = (ep.reviews ?? []).filter((r) => r.id !== reviewId);
          return {
            ...ep,
            reviews: nextReviews.length > 0 ? nextReviews : undefined,
          };
        })
      );
      const epMinsSum = nextEpisodes.reduce(
        (sum, item) => sum + getEffectiveEpisodeMinutes(item),
        0
      );
      saveAwammEntry({
        ...entry,
        studiedEpisodes: nextEpisodes,
        durationMinutes: epMinsSum > 0 ? epMinsSum : entry.durationMinutes,
      });
      return;
    }

    const nextReviews = (entry.reviews ?? []).filter((r) => r.id !== reviewId);
    saveAwammEntry({
      ...entry,
      reviews: nextReviews.length > 0 ? nextReviews : undefined,
    });
  };

  const handlePromoteToArticle = (entry: AwammEntry, ep?: AwammEpisodeItem) => {
    const draft = buildArticleDraftFromAwamm(entry, ep);
    upsertDraftArticle(draft);
    jumpToArticleStudio(draft.id);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const pagesReadNum = Math.round(Number(pagesReadInput) || 0);
    const totalPagesNum = Math.round(Number(totalPagesInput) || 0);
    const totalEpisodesNum = Math.round(Number(totalEpisodesInput) || 0);
    if (
      !title.trim() &&
      !keyTakeaways.trim() &&
      !(category === 'online_study' && studiedEpisodes.length > 0) &&
      !(category === 'book_reading' && pagesReadNum > 0)
    ) {
      return;
    }
    const parsedDurationMins = parseDurationToMinutes(durationInput);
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

    const cleanEpisodes =
      category === 'online_study' && studiedEpisodes.length > 0
        ? normalizeAwammEpisodes(studiedEpisodes)
        : undefined;
    const cleanClipDurationHms =
      category === 'online_study' ? normalizeDurationHms(clipDurationInput) : undefined;
    const clipDurationNum =
      category === 'online_study'
        ? parseDurationToMinutes(cleanClipDurationHms ?? clipDurationInput)
        : undefined;
    const resolvedDuration =
      category === 'book_reading'
        ? undefined
        : category === 'online_study' && formEpisodeDurationSum > 0
          ? formEpisodeDurationSum
          : parsedDurationMins;
    const cleanDurationHms =
      category === 'online_study' && !cleanEpisodes
        ? normalizeDurationHms(durationInput)
        : undefined;

    saveAwammEntry({
      id: awammId,
      date: entryDate,
      category,
      title: entryTitle,
      source: source.trim() || undefined,
      clipDurationHms: cleanClipDurationHms,
      clipDurationMinutes: clipDurationNum,
      durationMinutes: resolvedDuration,
      durationHms: cleanDurationHms,
      pagesRead: category === 'book_reading' && pagesReadNum > 0 ? pagesReadNum : undefined,
      totalPages: category === 'book_reading' && totalPagesNum > 0 ? totalPagesNum : undefined,
      totalEpisodes:
        category === 'online_study' && totalEpisodesNum > 0 ? totalEpisodesNum : undefined,
      studiedEpisodes: cleanEpisodes,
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
            onClick={openNewForm}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-4 w-4" />
            <span>เพิ่มบันทึกใหม่</span>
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

      {/* Add / Edit Form Modal */}
      <ModalDialog
        open={formOpen}
        onClose={() => {
          if (!refInsertTarget) setFormOpen(false);
        }}
        title={editingId ? 'แก้ไขบันทึกการเรียนรู้' : 'บันทึกสิ่งที่ได้เรียนรู้วันนี้'}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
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
            <div
              className={
                category === 'book_reading'
                  ? 'sm:col-span-8'
                  : category === 'online_study'
                    ? 'sm:col-span-7'
                    : 'sm:col-span-6'
              }
            >
              <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                {category === 'book_reading'
                  ? 'ชื่อหนังสือ / ตำรา *'
                  : category === 'online_study'
                    ? 'ชื่อหลักสูตร / ซีรีส์ / บทเรียน *'
                    : 'หัวข้อ / ชื่อบรรยาย / ชื่อหนังสือ *'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  category === 'book_reading'
                    ? 'เช่น ริยาฎุศศอลิฮีน / อะกีดะฮ์วาสิฏียะฮ์...'
                    : category === 'online_study'
                      ? 'เช่น ซีรีส์ หะดีษนบีว่าด้วยหลักศรัทธา'
                      : 'เช่น คุฏบะฮ์เรื่องความบริสุทธิ์ใจ / ริยาฎุศศอลิฮีน บทที่ 1...'
                }
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div
              className={
                category === 'book_reading'
                  ? 'sm:col-span-4'
                  : category === 'online_study'
                    ? 'sm:col-span-5'
                    : 'sm:col-span-3'
              }
            >
              <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                {category === 'book_reading' || category === 'online_study'
                  ? 'วันที่บันทึกล่าสุด'
                  : 'วันที่เรียนรู้'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {category !== 'book_reading' && category !== 'online_study' && (() => {
              const durMinsPreview = parseDurationToMinutes(durationInput);
              return (
                <div className="sm:col-span-3">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-semibold text-[var(--text-muted)]">
                      ระยะเวลา (hh:mm:ss)
                    </label>
                    {durMinsPreview && (
                      <span className="text-[11px] font-semibold tabular-nums text-[var(--accent-text)]">
                        = {durMinsPreview} นาที
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={durationInput}
                    onChange={(e) => setDurationInput(e.target.value)}
                    placeholder="hh:mm:ss เช่น 00:45:00"
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              );
            })()}
          </div>

          {category === 'online_study' && (() => {
            const clipMinsPreview = parseDurationToMinutes(clipDurationInput) ?? 0;
            const totalDurPreview = parseDurationToMinutes(durationInput);
            const clipSecs =
              parseDurationToSeconds(clipDurationInput) ?? clipMinsPreview * 60;
            const curDurSecs = parseDurationToSeconds(durationInput) ?? 0;
            const reachedSecs = parseDurationToSeconds(standaloneReachedInput) ?? 0;
            const reachedValid =
              standaloneBaselineSecs > 0 && reachedSecs > standaloneBaselineSecs;
            const reachedInvalid =
              Boolean(standaloneReachedInput.trim()) &&
              (reachedSecs === 0 || reachedSecs <= standaloneBaselineSecs);
            return (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-[var(--text-muted)]">
                        ความยาวเต็มคลิป (hh:mm:ss, ไม่บังคับ)
                      </label>
                      {clipMinsPreview > 0 && (
                        <span className="text-[11px] font-semibold text-[var(--accent-text)] tabular-nums">
                          = {clipMinsPreview} นาที ({formatDurationTh(clipMinsPreview)})
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={clipDurationInput}
                      onChange={(e) => setClipDurationInput(e.target.value)}
                      placeholder="hh:mm:ss เช่น 02:21:48"
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                      <label className="block text-xs font-semibold text-[var(--text-muted)]">
                        เวลาที่ศึกษา/ทบทวนรวม (hh:mm:ss, ไม่บังคับ)
                      </label>
                      <div className="flex items-center gap-1.5">
                        {totalDurPreview && (
                          <span className="text-[11px] font-semibold text-[var(--accent-text)] tabular-nums">
                            = {totalDurPreview} นาที ({formatDurationTh(totalDurPreview)})
                          </span>
                        )}
                        {studiedEpisodes.length === 0 && clipSecs > 0 && curDurSecs < clipSecs && (
                          <button
                            type="button"
                            onClick={() => {
                              setDurationInput(
                                normalizeDurationHms(clipDurationInput) ||
                                  formatSecondsToHms(clipSecs)
                              );
                              setStandaloneReachedInput('');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-600/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
                          >
                            <Check className="h-3 w-3" />
                            เรียนจบแล้ว
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={durationInput}
                      onChange={(e) => {
                        setDurationInput(e.target.value);
                        if (standaloneReachedInput) setStandaloneReachedInput('');
                      }}
                      placeholder={
                        formEpisodeDurationSum > 0
                          ? formatMinutesToHms(formEpisodeDurationSum)
                          : 'hh:mm:ss เช่น 01:00:00'
                      }
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    {formEpisodeDurationSum > 0 && (
                      <div className="mt-1 text-[11px] font-medium text-[var(--accent-text)]">
                        รวมอัตโนมัติจากรายตอน: {formatDurationTh(formEpisodeDurationSum)} (
                        {formatMinutesToHms(formEpisodeDurationSum)})
                      </div>
                    )}
                  </div>
                </div>

                {editingId &&
                  studiedEpisodes.length === 0 &&
                  standaloneBaselineSecs > 0 &&
                  (clipSecs === 0 || standaloneBaselineSecs < clipSecs) && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)]/50 px-3 py-2 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">
                        เรียนต่อถึงเวลา (เดิมสะสม {formatSecondsToHms(standaloneBaselineSecs)}):
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={standaloneReachedInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStandaloneReachedInput(val);
                          const nextSecs = parseDurationToSeconds(val) ?? 0;
                          if (nextSecs > standaloneBaselineSecs) {
                            setDurationInput(formatSecondsToHms(nextSecs));
                          } else if (!val.trim()) {
                            setDurationInput(formatSecondsToHms(standaloneBaselineSecs));
                          }
                        }}
                        placeholder="ถึงเวลา เช่น 01:23:45"
                        className="min-h-[34px] w-40 rounded-lg border border-[var(--gold)] bg-[var(--bg-surface)] px-2.5 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      {reachedValid && (
                        <span className="font-semibold tabular-nums text-[var(--accent-text)]">
                          เรียนเพิ่มครั้งนี้ +{formatSecondsToHms(reachedSecs - standaloneBaselineSecs)} (
                          {Math.max(1, Math.round((reachedSecs - standaloneBaselineSecs) / 60))} นาที)
                        </span>
                      )}
                      {reachedInvalid && (
                        <span className="font-semibold tabular-nums text-[var(--danger)]">
                          ต้องมากกว่าเวลาเดิม ({formatSecondsToHms(standaloneBaselineSecs)})
                        </span>
                      )}
                    </div>
                  )}
              </div>
            );
          })()}

          {category !== 'book_reading' && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[var(--text-muted)]">เวลาด่วน:</span>
              {QUICK_DURATIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDurationInput(formatMinutesToHms(mins))}
                  className={`rounded-lg border px-2.5 py-1 font-medium ${
                    parseDurationToMinutes(durationInput) === mins
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {mins} นาที
                </button>
              ))}
            </div>
          )}

          {category === 'book_reading' && (() => {
            const pagesReadVal = Math.max(0, Math.round(Number(pagesReadInput) || 0));
            const totalPagesVal = Math.max(0, Math.round(Number(totalPagesInput) || 0));
            const pct = computeBookProgressPercent(pagesReadVal, totalPagesVal);
            return (
              <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/25 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                    <BookOpen className="h-4 w-4 text-[var(--accent)]" />
                    <span>ความคืบหน้าการอ่านหนังสือ (หน้า)</span>
                  </div>
                  {(pagesReadVal > 0 || totalPagesVal > 0) && (
                    <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--accent-text)]">
                      {totalPagesVal > 0
                        ? `${pagesReadVal} / ${totalPagesVal} หน้า${pct !== null ? ` (${pct}%)` : ''}`
                        : `อ่านแล้ว ${pagesReadVal} หน้า`}
                    </span>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                      อ่านได้แล้ว (หน้า)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      value={pagesReadInput}
                      onChange={(e) => setPagesReadInput(e.target.value)}
                      placeholder="เช่น 10"
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                      จำนวนหน้าทั้งหมด (หน้า)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      value={totalPagesInput}
                      onChange={(e) => setTotalPagesInput(e.target.value)}
                      placeholder="เช่น 100"
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[var(--text-muted)]">เพิ่มเร็ว:</span>
                  {[5, 10, 20].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        const next =
                          totalPagesVal > 0
                            ? Math.min(totalPagesVal, pagesReadVal + delta)
                            : pagesReadVal + delta;
                        setPagesReadInput(String(next));
                      }}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                    >
                      +{delta} หน้า
                    </button>
                  ))}
                  {totalPagesVal > 0 && (
                    <button
                      type="button"
                      onClick={() => setPagesReadInput(String(totalPagesVal))}
                      className="rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)] hover:opacity-90"
                    >
                      จบเล่ม ({totalPagesVal} หน้า)
                    </button>
                  )}
                </div>

                {totalPagesVal > 0 && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all"
                      style={{ width: `${pct ?? 0}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {category === 'online_study' && (() => {
            const totalEpsVal = Math.max(0, Math.round(Number(totalEpisodesInput) || 0));
            const coursePct = computeCourseProgressPercent(
              studiedEpisodes.length,
              totalEpsVal > 0 ? totalEpsVal : undefined
            );
            const currentEpNum = Math.floor(Number(epNumberInput));
            const isEditingExistingEp =
              Number.isFinite(currentEpNum) &&
              studiedEpisodes.some((ep) => ep.episodeNumber === currentEpNum);
            const studiedSet = new Set(studiedEpisodes.map((ep) => ep.episodeNumber));

            return (
              <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/20 p-3.5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                    <ListChecks className="h-4 w-4 text-[var(--accent)]" />
                    <span>ความคืบหน้าหลักสูตร / ซีรีส์รายตอน</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--accent-text)]">
                      ศึกษาแล้ว {studiedEpisodes.length}
                      {totalEpsVal > 0 ? ` / ${totalEpsVal}` : ''} ตอน
                      {coursePct !== null ? ` (${coursePct}%)` : ''}
                    </span>
                    {formEpisodeDurationSum > 0 && (
                      <span className="rounded-lg bg-[var(--gold-soft)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--text-primary)]">
                        รวม {formatDurationTh(formEpisodeDurationSum)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-12 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                      จำนวนตอนทั้งหมด (ไม่บังคับ)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={totalEpisodesInput}
                      onChange={(e) => setTotalEpisodesInput(e.target.value)}
                      placeholder="เช่น 74"
                      className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-8">
                    {totalEpsVal > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                          <span>ความคืบหน้าหลักสูตร</span>
                          <span className="tabular-nums font-semibold">
                            {studiedEpisodes.length} / {totalEpsVal} ตอน
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                            style={{ width: `${coursePct ?? 0}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Single-episode composer */}
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 space-y-2.5">
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    บันทึกทีละตอน (ระบุเวลาและความยาวเฉพาะแต่ละตอน หรือแยกหลายวันได้)
                  </div>
                  <div className="grid gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        ตอนที่ *
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={epNumberInput}
                        onChange={(e) => setEpNumberInput(e.target.value)}
                        className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                          ความยาวเต็มของตอน (hh:mm:ss)
                        </label>
                        {parseDurationToMinutes(epClipDurationInput) && (
                          <span className="text-[10px] font-semibold text-[var(--accent-text)] tabular-nums">
                            = {parseDurationToMinutes(epClipDurationInput)} นาที
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={epClipDurationInput}
                        onChange={(e) => setEpClipDurationInput(e.target.value)}
                        placeholder="hh:mm:ss เช่น 02:21:48"
                        className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        ชื่อตอน / หัวข้อ (ไม่บังคับ)
                      </label>
                      <input
                        type="text"
                        value={epTitleInput}
                        onChange={(e) => setEpTitleInput(e.target.value)}
                        placeholder="เช่น ตอนที่ 15 อีมานต่อมลาอิกะฮ์"
                        className="min-h-[36px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                          โน้ตเฉพาะตอน (ไม่บังคับ)
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setRefInsertTarget('epNote')}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                          >
                            <BookOpen className="h-3 w-3" />
                            <span>+ อายะฮ์ / ฮะดีษ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSymbolsTarget((prev) => (prev === 'epNote' ? null : 'epNote'))
                            }
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                              symbolsTarget === 'epNote'
                                ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--gold)]'
                            }`}
                          >
                            <Sparkles className="h-3 w-3 text-[var(--gold)]" />
                            <span>อักขระพิเศษ</span>
                          </button>
                        </div>
                      </div>
                      {symbolsTarget === 'epNote' && (
                        <SpecialSymbolsBar
                          onInsert={(snippet) => insertSnippetIntoTarget('epNote', snippet)}
                          onClose={() => setSymbolsTarget(null)}
                        />
                      )}
                      <textarea
                        ref={epNoteRef}
                        rows={2}
                        value={epNoteInput}
                        onChange={(e) => setEpNoteInput(e.target.value)}
                        placeholder="สรุป / หมายเหตุสั้นๆ (แทรกอายะฮ์ ฮะดีษ หรืออักขระพิเศษได้)"
                        className="font-thai w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <SessionDraftsEditor
                    drafts={epSessions}
                    onChange={setEpSessions}
                    clipDurationHms={normalizeDurationHms(epClipDurationInput)}
                    clipDurationMinutes={parseDurationToMinutes(epClipDurationInput)}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleUpsertFormEpisode}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{isEditingExistingEp ? `อัปเดตตอนที่ ${currentEpNum}` : '+ เพิ่มตอน'}</span>
                    </button>

                    <div className="flex flex-1 min-w-[200px] items-center gap-1.5">
                      <input
                        type="text"
                        value={epBulkInput}
                        onChange={(e) => setEpBulkInput(e.target.value)}
                        placeholder="เพิ่มหลายตอน เช่น 1-10, 12, 15"
                        className="min-h-[36px] flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleBulkAddFormEpisodes}
                        className="min-h-[36px] shrink-0 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
                      >
                        เพิ่มหลายตอน
                      </button>
                    </div>
                  </div>
                </div>

                {/* Interactive Episode Grid (1..N when <= 200) */}
                {totalEpsVal >= 1 && totalEpsVal <= 200 && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowFormEpisodeGrid((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                    >
                      {showFormEpisodeGrid ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {showFormEpisodeGrid
                          ? `ซ่อนตารางเช็กตอน (1–${totalEpsVal})`
                          : `เปิดตารางเช็กตอนทั้งหมด (1–${totalEpsVal})`}
                      </span>
                    </button>

                    {showFormEpisodeGrid && (
                      <div className="grid grid-cols-6 sm:grid-cols-10 md:grid-cols-12 gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5">
                        {Array.from({ length: totalEpsVal }, (_, idx) => idx + 1).map((num) => {
                          const done = studiedSet.has(num);
                          return (
                            <button
                              key={num}
                              type="button"
                              onClick={() => handleToggleFormEpisode(num)}
                              className={`min-h-[32px] rounded-lg border text-xs font-bold tabular-nums transition-colors ${
                                done
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                  : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                              }`}
                              title={done ? `ตอนที่ ${num}: ศึกษาแล้ว (แตะเพื่อยกเลิก)` : `ตอนที่ ${num}: แตะเพื่อทำเครื่องหมายว่าศึกษาแล้ว`}
                            >
                              {num}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Studied Episodes List */}
                {studiedEpisodes.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--text-secondary)]">
                        ตอนที่ศึกษาแล้ว ({studiedEpisodes.length}):{' '}
                        <span className="text-[var(--text-primary)]">
                          {formatEpisodeRanges(studiedEpisodes.map((ep) => ep.episodeNumber))}
                        </span>
                      </span>
                    </div>
                    <div className="max-h-52 overflow-y-auto space-y-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-2">
                      {studiedEpisodes.map((ep) => {
                        const epMins = getEffectiveEpisodeMinutes(ep);
                        return (
                          <div
                            key={ep.episodeNumber}
                            className="flex items-start justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-bold tabular-nums text-[var(--accent-text)]">
                                  <Check className="h-3 w-3" />
                                  ตอนที่ {ep.episodeNumber}
                                </span>
                                {ep.title && (
                                  <span className="font-semibold text-[var(--text-primary)]">
                                    {ep.title}
                                  </span>
                                )}
                                <EpisodeLengthBadges
                                  clipDurationHms={ep.clipDurationHms}
                                  clipDurationMinutes={ep.clipDurationMinutes}
                                  studiedMinutes={epMins}
                                />
                                {(!ep.sessions || ep.sessions.length === 0) && ep.studiedDate && (
                                  <span className="text-[11px] text-[var(--text-muted)]">
                                    {formatThaiDate(ep.studiedDate)}
                                  </span>
                                )}
                              </div>
                              {ep.sessions && ep.sessions.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                                  {ep.sessions.map((s) => (
                                    <span
                                      key={s.date}
                                      className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 py-0.5 tabular-nums"
                                    >
                                      {formatThaiDate(s.date)}: {formatDurationTh(s.durationMinutes)}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {ep.note && (
                                <div className="mt-1 rounded-lg bg-[var(--bg-surface)]/80 p-2 text-xs text-[var(--text-secondary)] space-y-1">
                                  <div className="text-[10px] font-semibold text-[var(--text-muted)]">
                                    โน้ต:
                                  </div>
                                  <ArticleContentRenderer
                                    content={ep.note}
                                    thaiFontSize={settings.thaiFontSize}
                                    arabicFontSize={settings.arabicFontSize}
                                    compact
                                  />
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleEditFormEpisode(ep)}
                                className="rounded px-1.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                                title="แก้ไขตอนนี้"
                              >
                                แก้ไข
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveFormEpisode(ep.episodeNumber)}
                                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                title="ลบตอนนี้"
                                aria-label={`ลบตอนที่ ${ep.episodeNumber}`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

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

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[var(--text-muted)]">
                สรุปสิ่งที่ได้เรียนรู้ / ข้อคิดเพื่อนำไปปรับใช้
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRefInsertTarget('keyTakeaways')}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-[var(--accent)]/45 bg-[var(--accent-soft)]/70 px-2.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>แทรกอายะฮ์ / ฮะดีษ</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSymbolsTarget((prev) =>
                      prev === 'keyTakeaways' ? null : 'keyTakeaways'
                    )
                  }
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                    symbolsTarget === 'keyTakeaways'
                      ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--gold)]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
                  <span>อักขระพิเศษ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTakeaways((v) => !v)}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                    previewTakeaways
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{previewTakeaways ? 'ซ่อนตัวอย่าง' : 'ดูตัวอย่าง'}</span>
                </button>
              </div>
            </div>

            {symbolsTarget === 'keyTakeaways' && (
              <SpecialSymbolsBar
                onInsert={(snippet) => insertSnippetIntoTarget('keyTakeaways', snippet)}
                onClose={() => setSymbolsTarget(null)}
              />
            )}

            <textarea
              ref={keyTakeawaysRef}
              rows={4}
              value={keyTakeaways}
              onChange={(e) => setKeyTakeaways(e.target.value)}
              placeholder="จดประเด็นสำคัญ ดะลีล อายะฮ์ [[q:2:255]] ฮะดีษ [[h:nawawi40:1]] หรืออักขระพิเศษ..."
              className="font-thai w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />

            {previewTakeaways && keyTakeaways.trim() && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/45 p-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  ตัวอย่างการแสดงผลโน้ต
                </div>
                <ArticleContentRenderer
                  content={keyTakeaways}
                  thaiFontSize={settings.thaiFontSize}
                  arabicFontSize={settings.arabicFontSize}
                  compact
                  interactive={false}
                />
              </div>
            )}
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
      </ModalDialog>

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
            <span>เวลาเรียนรู้ & ความคืบหน้า</span>
            <Clock className="h-4 w-4 text-[var(--gold)]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {formatDurationTh(stats.totalMinutes)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {stats.totalPagesRead > 0 || stats.totalEpisodesStudied > 0
              ? `หนังสือ ${stats.totalPagesRead.toLocaleString()} หน้า • หลักสูตร ${stats.totalEpisodesStudied.toLocaleString()} ตอน`
              : 'รวมจากทุกบันทึกที่ระบุเวลา'}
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
              const bookPagesForCat =
                c.id === 'book_reading' ? stats.totalPagesRead : 0;
              const courseEpsForCat =
                c.id === 'online_study' ? stats.totalEpisodesStudied : 0;
              return (
                <div key={c.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {c.label}
                    </span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {c.count} ครั้ง
                      {bookPagesForCat > 0 ? ` • ${bookPagesForCat.toLocaleString()} หน้า` : ''}
                      {courseEpsForCat > 0 ? ` • ${courseEpsForCat.toLocaleString()} ตอน` : ''}
                      {c.minutes > 0 ? ` • ${formatDurationTh(c.minutes)}` : ''} ({c.percent}%)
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
            const effectiveMinutes = getEffectiveAwammMinutes(entry);
            const bookPct =
              entry.category === 'book_reading'
                ? computeBookProgressPercent(entry.pagesRead, entry.totalPages)
                : null;
            const hasBookPages =
              entry.category === 'book_reading' &&
              ((entry.pagesRead ?? 0) > 0 || (entry.totalPages ?? 0) > 0);
            const studiedEps = entry.studiedEpisodes ?? [];
            const hasCourseProgress =
              entry.category === 'online_study' &&
              (studiedEps.length > 0 || (entry.totalEpisodes ?? 0) > 0);
            const coursePct = hasCourseProgress
              ? computeCourseProgressPercent(studiedEps.length, entry.totalEpisodes)
              : null;
            const nextEpNum = hasCourseProgress
              ? getNextUnstudiedEpisode(studiedEps, entry.totalEpisodes)
              : 1;
            const isBookEditing = editingBookPagesId === entry.id;
            const isQuickEpOpen = quickEpisodeEntryId === entry.id;
            const isEpsExpanded = Boolean(expandedEpisodeEntryIds[entry.id]);
            const entryReviews = entry.reviews ?? [];
            const entryReviewMins = getEffectiveEntryReviewMinutes(entry);
            const canReviewEntry = isStandaloneEntryEligibleForReview(entry);
            const canPromoteEntry =
              entry.category === 'online_study' && hasAwammNotesForArticle(entry);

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
                      {hasBookPages && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-semibold tabular-nums text-[var(--accent-text)]">
                          <BookOpen className="h-3 w-3" />
                          {entry.totalPages && entry.totalPages > 0
                            ? `${entry.pagesRead ?? 0} / ${entry.totalPages} หน้า${
                                bookPct !== null ? ` (${bookPct}%)` : ''
                              }`
                            : `อ่านแล้ว ${entry.pagesRead} หน้า`}
                        </span>
                      )}
                      {hasCourseProgress && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 font-semibold tabular-nums text-[var(--accent-text)]">
                          <ListChecks className="h-3 w-3" />
                          ศึกษาแล้ว {studiedEps.length}
                          {entry.totalEpisodes && entry.totalEpisodes > 0
                            ? ` / ${entry.totalEpisodes}`
                            : ''}{' '}
                          ตอน{coursePct !== null ? ` (${coursePct}%)` : ''}
                        </span>
                      )}
                      {entry.category === 'online_study' &&
                        !hasCourseProgress &&
                        (entry.clipDurationHms ||
                          (entry.clipDurationMinutes && entry.clipDurationMinutes > 0)) && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold tabular-nums text-[var(--text-secondary)]">
                            <Clock className="h-3 w-3" />
                            ความยาวเต็ม{' '}
                            {entry.clipDurationHms || formatMinutesToHms(entry.clipDurationMinutes)}
                          </span>
                        )}
                      {entry.category !== 'book_reading' && effectiveMinutes > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                          <Clock className="h-3 w-3 text-[var(--gold)]" />
                          {formatDurationTh(effectiveMinutes)}
                        </span>
                      )}
                      {!hasCourseProgress && entryReviews.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-violet-500/15 px-2 py-0.5 font-semibold tabular-nums text-violet-700 dark:text-violet-300">
                          <RotateCcw className="h-3 w-3" />
                          ทบทวน {entryReviews.length} รอบ
                          {entryReviewMins > 0 ? ` (${formatDurationTh(entryReviewMins)})` : ''}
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

                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                    {canReviewEntry && (
                      <button
                        type="button"
                        onClick={() => openEntryReviewModal(entry)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-500/20"
                        title="บันทึกเวลาและโน้ตการทบทวนเพิ่มเติม"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>+ ทบทวน</span>
                      </button>
                    )}
                    {canPromoteEntry && (
                      <button
                        type="button"
                        onClick={() => handlePromoteToArticle(entry)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                        title="ต่อยอดโน้ตและบันทึกการทบทวนเป็นร่างบทความ"
                      >
                        <PenLine className="h-3 w-3" />
                        <span className="hidden sm:inline">ต่อยอดเป็นบทความ</span>
                      </button>
                    )}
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

                {entry.category === 'book_reading' && (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-3 space-y-2">
                    {entry.totalPages && entry.totalPages > 0 && (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all"
                          style={{ width: `${bookPct ?? 0}%` }}
                        />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--text-secondary)] tabular-nums">
                        {entry.totalPages && entry.totalPages > 0
                          ? `ความคืบหน้า: ${entry.pagesRead ?? 0} / ${entry.totalPages} หน้า`
                          : entry.pagesRead
                            ? `อ่านถึงหน้า ${entry.pagesRead}`
                            : 'ยังไม่ได้ระบุจำนวนหน้า'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (isBookEditing) {
                            setEditingBookPagesId(null);
                          } else {
                            setEditingBookPagesId(entry.id);
                            setQuickPagesInput(entry.pagesRead ? String(entry.pagesRead) : '0');
                            setQuickTotalPagesInput(
                              entry.totalPages ? String(entry.totalPages) : ''
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                      >
                        <BookOpen className="h-3 w-3" />
                        <span>{isBookEditing ? 'ปิด' : 'อัปเดตหน้า'}</span>
                      </button>
                    </div>

                    {isBookEditing && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border-color)]/60">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-[var(--text-muted)]">หน้า:</span>
                          <input
                            type="number"
                            min={0}
                            max={50000}
                            value={quickPagesInput}
                            onChange={(e) => setQuickPagesInput(e.target.value)}
                            className="min-h-[32px] w-20 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-xs font-bold tabular-nums text-[var(--text-primary)]"
                          />
                          <span className="text-[var(--text-muted)]">/</span>
                          <input
                            type="number"
                            min={0}
                            max={50000}
                            value={quickTotalPagesInput}
                            onChange={(e) => setQuickTotalPagesInput(e.target.value)}
                            placeholder="ทั้งหมด"
                            className="min-h-[32px] w-20 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 text-xs font-bold tabular-nums text-[var(--text-primary)]"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {[5, 10].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => {
                                const cur = Math.max(0, Math.round(Number(quickPagesInput) || 0));
                                const tot = Math.max(
                                  0,
                                  Math.round(Number(quickTotalPagesInput) || 0)
                                );
                                const next = tot > 0 ? Math.min(tot, cur + d) : cur + d;
                                setQuickPagesInput(String(next));
                              }}
                              className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                            >
                              +{d}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              updateEntryBookPages(
                                entry,
                                Number(quickPagesInput) || 0,
                                Number(quickTotalPagesInput) || undefined
                              )
                            }
                            className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                          >
                            บันทึก
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBookPagesId(null)}
                            className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                          >
                            ยกเลิก
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {hasCourseProgress && (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-3 space-y-2">
                    {entry.totalEpisodes && entry.totalEpisodes > 0 && (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all"
                          style={{ width: `${coursePct ?? 0}%` }}
                        />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="text-[var(--text-secondary)]">
                        <span className="font-semibold">ตอนที่ศึกษาแล้ว:</span>{' '}
                        <span className="font-medium text-[var(--text-primary)] tabular-nums">
                          {studiedEps.length > 0
                            ? formatEpisodeRanges(studiedEps.map((ep) => ep.episodeNumber))
                            : 'ยังไม่ได้บันทึกตอน'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (isQuickEpOpen) {
                              setQuickEpisodeEntryId(null);
                            } else {
                              openCardEpisodeEditor(entry);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>บันทึกตอนที่ {nextEpNum}</span>
                        </button>
                        {(studiedEps.length > 0 ||
                          (entry.totalEpisodes && entry.totalEpisodes <= 200)) && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedEpisodeEntryIds((prev) => ({
                                ...prev,
                                [entry.id]: !prev[entry.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)]"
                          >
                            {isEpsExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                            <span>ดูรายละเอียดตอน ({studiedEps.length})</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isQuickEpOpen && (
                      <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] p-2.5 space-y-2">
                        <div className="grid gap-2 sm:grid-cols-12">
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-[var(--text-muted)] mb-0.5">
                              ตอนที่
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={5000}
                              value={quickEpNum}
                              onChange={(e) => setQuickEpNum(e.target.value)}
                              className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-xs font-bold tabular-nums text-[var(--text-primary)]"
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <label className="block text-[10px] font-semibold text-[var(--text-muted)]">
                                ความยาวเต็มตอน (hh:mm:ss)
                              </label>
                              {parseDurationToMinutes(quickEpClipMinutes) && (
                                <span className="text-[10px] font-semibold text-[var(--accent-text)] tabular-nums">
                                  = {parseDurationToMinutes(quickEpClipMinutes)} นาที
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={quickEpClipMinutes}
                              onChange={(e) => setQuickEpClipMinutes(e.target.value)}
                              placeholder="hh:mm:ss เช่น 02:21:48"
                              className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-xs tabular-nums text-[var(--text-primary)]"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[10px] font-semibold text-[var(--text-muted)] mb-0.5">
                              ชื่อตอน (ไม่บังคับ)
                            </label>
                            <input
                              type="text"
                              value={quickEpTitle}
                              onChange={(e) => setQuickEpTitle(e.target.value)}
                              placeholder="ชื่อตอน / หัวข้อ"
                              className="min-h-[32px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                            />
                          </div>
                          <div className="sm:col-span-3 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <label className="block text-[10px] font-semibold text-[var(--text-muted)]">
                                โน้ตเฉพาะตอน (ไม่บังคับ)
                              </label>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setRefInsertTarget('quickEpNote')}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                                >
                                  <BookOpen className="h-3 w-3" />
                                  <span>+ อายะฮ์ / ฮะดีษ</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSymbolsTarget((prev) =>
                                      prev === 'quickEpNote' ? null : 'quickEpNote'
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                    symbolsTarget === 'quickEpNote'
                                      ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--gold)]'
                                  }`}
                                >
                                  <Sparkles className="h-3 w-3 text-[var(--gold)]" />
                                  <span>อักขระพิเศษ</span>
                                </button>
                              </div>
                            </div>
                            {symbolsTarget === 'quickEpNote' && (
                              <SpecialSymbolsBar
                                onInsert={(snippet) =>
                                  insertSnippetIntoTarget('quickEpNote', snippet)
                                }
                                onClose={() => setSymbolsTarget(null)}
                              />
                            )}
                            <textarea
                              ref={quickEpNoteRef}
                              rows={2}
                              value={quickEpNote}
                              onChange={(e) => setQuickEpNote(e.target.value)}
                              placeholder="หมายเหตุสั้นๆ (แทรกอายะฮ์ ฮะดีษ หรืออักขระพิเศษได้)"
                              className="font-thai w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                            />
                          </div>
                        </div>

                        <SessionDraftsEditor
                          drafts={quickEpSessions}
                          onChange={setQuickEpSessions}
                          clipDurationHms={normalizeDurationHms(quickEpClipMinutes)}
                          clipDurationMinutes={parseDurationToMinutes(quickEpClipMinutes)}
                          compact
                        />

                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setQuickEpisodeEntryId(null)}
                            className="rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveCardQuickEpisode(entry)}
                            className="rounded-lg bg-[var(--accent)] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                          >
                            บันทึกตอน
                          </button>
                        </div>
                      </div>
                    )}

                    {isEpsExpanded && (
                      <div className="space-y-2 pt-1 border-t border-[var(--border-color)]/60">
                        {entry.totalEpisodes &&
                          entry.totalEpisodes >= 1 &&
                          entry.totalEpisodes <= 200 && (() => {
                            const doneSet = new Set(studiedEps.map((ep) => ep.episodeNumber));
                            return (
                              <div className="grid grid-cols-6 sm:grid-cols-10 md:grid-cols-12 gap-1 rounded-lg bg-[var(--bg-surface)] p-2">
                                {Array.from(
                                  { length: entry.totalEpisodes },
                                  (_, idx) => idx + 1
                                ).map((num) => {
                                  const done = doneSet.has(num);
                                  return (
                                    <button
                                      key={num}
                                      type="button"
                                      onClick={() => handleToggleCardEpisode(entry, num)}
                                      className={`min-h-[28px] rounded border text-[11px] font-bold tabular-nums transition-colors ${
                                        done
                                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                                      }`}
                                      title={
                                        done
                                          ? `ตอนที่ ${num}: ศึกษาแล้ว (แตะเพื่อยกเลิก)`
                                          : `ตอนที่ ${num}: แตะเพื่อบันทึกว่าศึกษาแล้ว`
                                      }
                                    >
                                      {num}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}

                        {studiedEps.length > 0 && (
                          <div className="max-h-80 overflow-y-auto space-y-1.5">
                            {studiedEps.map((ep) => {
                              const epStudyMins = getEffectiveEpisodeStudyMinutes(ep);
                              const epReviewMins = getEffectiveEpisodeReviewMinutes(ep);
                              const epReviews = ep.reviews ?? [];
                              const epStudiedSecs = getEffectiveEpisodeSeconds(ep);
                              const epClipSecs =
                                parseDurationToSeconds(ep.clipDurationHms) ??
                                (typeof ep.clipDurationMinutes === 'number' &&
                                ep.clipDurationMinutes > 0
                                  ? Math.round(ep.clipDurationMinutes * 60)
                                  : 0);
                              const canQuickComplete =
                                epClipSecs > 0 && epStudiedSecs < epClipSecs;
                              const canReviewEp = isEpisodeEligibleForReview(ep);
                              const canPromoteEp = hasAwammNotesForArticle(entry, ep);
                              return (
                                <div
                                  key={ep.episodeNumber}
                                  className="flex items-start justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-bold tabular-nums text-[var(--accent-text)]">
                                        <Check className="h-3 w-3" />
                                        ตอนที่ {ep.episodeNumber}
                                      </span>
                                      {ep.title && (
                                        <span className="font-semibold text-[var(--text-primary)]">
                                          {ep.title}
                                        </span>
                                      )}
                                      <EpisodeLengthBadges
                                        clipDurationHms={ep.clipDurationHms}
                                        clipDurationMinutes={ep.clipDurationMinutes}
                                        studiedMinutes={epStudyMins}
                                        studiedSeconds={epStudiedSecs}
                                      />
                                      {epReviews.length > 0 && (
                                        <span className="inline-flex items-center gap-0.5 rounded bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-violet-700 dark:text-violet-300">
                                          <RotateCcw className="h-2.5 w-2.5" />
                                          ทบทวน {epReviews.length} รอบ
                                          {epReviewMins > 0
                                            ? ` (${formatDurationTh(epReviewMins)})`
                                            : ''}
                                        </span>
                                      )}
                                      {(!ep.sessions || ep.sessions.length === 0) &&
                                        ep.studiedDate && (
                                          <span className="text-[11px] text-[var(--text-muted)]">
                                            {formatThaiDate(ep.studiedDate)}
                                          </span>
                                        )}
                                    </div>
                                    {ep.sessions && ep.sessions.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                                        {ep.sessions.map((s) => (
                                          <span
                                            key={s.date}
                                            className="rounded border border-[var(--border-color)] bg-[var(--bg-elevated)] px-1.5 py-0.5 tabular-nums"
                                          >
                                            {formatThaiDate(s.date)}:{' '}
                                            {s.durationHms
                                              ? `${formatDurationTh(s.durationMinutes)} (${s.durationHms})`
                                              : formatDurationTh(s.durationMinutes)}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    {ep.note && (
                                      <div className="mt-1 rounded-lg bg-[var(--bg-elevated)]/70 p-2 text-xs text-[var(--text-secondary)] space-y-1">
                                        <div className="text-[10px] font-semibold text-[var(--text-muted)]">
                                          โน้ต:
                                        </div>
                                        <ArticleContentRenderer
                                          content={ep.note}
                                          thaiFontSize={settings.thaiFontSize}
                                          arabicFontSize={settings.arabicFontSize}
                                          compact
                                        />
                                      </div>
                                    )}
                                    <ReviewLogList
                                      reviews={epReviews}
                                      thaiFontSize={settings.thaiFontSize}
                                      arabicFontSize={settings.arabicFontSize}
                                      compact
                                      onEdit={(rev) => openEpisodeReviewModal(entry, ep, rev)}
                                      onDelete={(revId) =>
                                        handleDeleteReview(entry, revId, ep.episodeNumber)
                                      }
                                    />
                                  </div>
                                  <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                                    {canQuickComplete && (
                                      <button
                                        type="button"
                                        onClick={() => handleCompleteCardEpisode(entry, ep)}
                                        className="inline-flex items-center gap-0.5 rounded border border-emerald-600/40 bg-emerald-500/15 px-1.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
                                        title={`บันทึกเรียนจบตอนที่ ${ep.episodeNumber}`}
                                      >
                                        <Check className="h-3 w-3" />
                                        เรียนจบแล้ว
                                      </button>
                                    )}
                                    {canReviewEp && (
                                      <button
                                        type="button"
                                        onClick={() => openEpisodeReviewModal(entry, ep)}
                                        className="inline-flex items-center gap-0.5 rounded border border-violet-500/40 bg-violet-500/10 px-1.5 py-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-500/20"
                                        title={`บันทึกการทบทวนตอนที่ ${ep.episodeNumber}`}
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                        ทบทวน
                                      </button>
                                    )}
                                    {canPromoteEp && (
                                      <button
                                        type="button"
                                        onClick={() => handlePromoteToArticle(entry, ep)}
                                        className="inline-flex items-center gap-0.5 rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-1.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                                        title={`นำโน้ตตอนที่ ${ep.episodeNumber} ไปต่อยอดเป็นบทความ`}
                                      >
                                        <PenLine className="h-3 w-3" />
                                        เป็นบทความ
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openCardEpisodeEditor(entry, ep)}
                                      className="rounded px-1.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                                      title={`แก้ไขตอนที่ ${ep.episodeNumber}`}
                                    >
                                      แก้ไข
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleCardEpisode(entry, ep.episodeNumber)
                                      }
                                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                      title={`ลบตอนที่ ${ep.episodeNumber}`}
                                      aria-label={`ลบตอนที่ ${ep.episodeNumber}`}
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {entry.keyTakeaways && (
                  <div className="rounded-xl bg-[var(--bg-subtle)]/55 p-3">
                    <ArticleContentRenderer
                      content={entry.keyTakeaways}
                      thaiFontSize={settings.thaiFontSize}
                      arabicFontSize={settings.arabicFontSize}
                      compact
                    />
                  </div>
                )}

                {!hasCourseProgress && entryReviews.length > 0 && (
                  <ReviewLogList
                    reviews={entryReviews}
                    thaiFontSize={settings.thaiFontSize}
                    arabicFontSize={settings.arabicFontSize}
                    onEdit={(rev) => openEntryReviewModal(entry, rev)}
                    onDelete={(revId) => handleDeleteReview(entry, revId)}
                  />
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

      <ModalDialog
        open={reviewTarget !== null && activeReviewContext !== null}
        onClose={() => {
          setReviewTarget(null);
          setReviewError(null);
          setSymbolsTarget(null);
        }}
        title={
          activeReviewContext?.isEditing
            ? 'แก้ไขบันทึกการทบทวน'
            : 'บันทึกการทบทวน'
        }
        subtitle={
          activeReviewContext
            ? `${activeReviewContext.entry.title}${
                activeReviewContext.episode
                  ? ` — ตอนที่ ${activeReviewContext.episode.episodeNumber}${
                      activeReviewContext.episode.title
                        ? `: ${activeReviewContext.episode.title}`
                        : ''
                    }`
                  : ''
              } (รอบที่ ${activeReviewContext.roundNumber})`
            : undefined
        }
      >
        {activeReviewContext && (
          <form onSubmit={handleSaveReview} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  วันที่ทบทวน
                </label>
                <input
                  type="date"
                  value={reviewDate}
                  onChange={(e) => setReviewDate(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-[var(--text-muted)]">
                    เวลาที่ทบทวน (hh:mm:ss)
                  </label>
                  {parseDurationToMinutes(reviewDurationInput) && (
                    <span className="text-[11px] font-semibold tabular-nums text-[var(--accent-text)]">
                      = {parseDurationToMinutes(reviewDurationInput)} นาที
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={reviewDurationInput}
                  onChange={(e) => {
                    setReviewDurationInput(e.target.value);
                    if (reviewError) setReviewError(null);
                  }}
                  placeholder="hh:mm:ss เช่น 00:30:00"
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[var(--text-muted)]">เวลาด่วน:</span>
              {[15, 30, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    setReviewDurationInput(formatMinutesToHms(mins));
                    if (reviewError) setReviewError(null);
                  }}
                  className={`rounded-lg border px-2.5 py-1 font-medium ${
                    parseDurationToMinutes(reviewDurationInput) === mins
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {mins} นาที
                </button>
              ))}
              {activeReviewContext.clipSecs > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setReviewDurationInput(
                      formatSecondsToHms(activeReviewContext.clipSecs)
                    );
                    if (reviewError) setReviewError(null);
                  }}
                  className="rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-500/20"
                >
                  เท่าความยาวเต็ม ({formatSecondsToHms(activeReviewContext.clipSecs)})
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-[var(--text-muted)]">
                  ความเข้าใจที่เพิ่มขึ้นในการทบทวนรอบนี้
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRefInsertTarget('reviewNote')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
                  >
                    <BookOpen className="h-3 w-3" />
                    <span>+ อายะฮ์ / ฮะดีษ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSymbolsTarget((prev) =>
                        prev === 'reviewNote' ? null : 'reviewNote'
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      symbolsTarget === 'reviewNote'
                        ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--gold)]'
                    }`}
                  >
                    <Sparkles className="h-3 w-3 text-[var(--gold)]" />
                    <span>อักขระพิเศษ</span>
                  </button>
                  <div className="inline-flex overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setPreviewReviewNote(false)}
                      className={`px-2 py-1 ${
                        !previewReviewNote
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      แก้ไข
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewReviewNote(true)}
                      className={`inline-flex items-center gap-1 px-2 py-1 ${
                        previewReviewNote
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      ตัวอย่าง
                    </button>
                  </div>
                </div>
              </div>
              {symbolsTarget === 'reviewNote' && !previewReviewNote && (
                <SpecialSymbolsBar
                  onInsert={(snippet) => insertSnippetIntoTarget('reviewNote', snippet)}
                  onClose={() => setSymbolsTarget(null)}
                />
              )}
              {previewReviewNote ? (
                <div className="min-h-[120px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
                  {reviewNoteInput.trim() ? (
                    <ArticleContentRenderer
                      content={reviewNoteInput}
                      thaiFontSize={settings.thaiFontSize}
                      arabicFontSize={settings.arabicFontSize}
                      compact
                    />
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">
                      ยังไม่มีข้อความโน้ตสำหรับแสดงตัวอย่าง
                    </span>
                  )}
                </div>
              ) : (
                <textarea
                  ref={reviewNoteRef}
                  rows={4}
                  value={reviewNoteInput}
                  onChange={(e) => {
                    setReviewNoteInput(e.target.value);
                    if (reviewError) setReviewError(null);
                  }}
                  placeholder="บันทึกประเด็นที่เข้าใจลึกซึ้งขึ้น คำอธิบายเพิ่มเติม หรือข้อคิดใหม่ที่ได้จากการทบทวนรอบนี้..."
                  className="font-thai w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              )}
            </div>

            {reviewError && (
              <div className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                {reviewError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setReviewTarget(null);
                  setReviewError(null);
                  setSymbolsTarget(null);
                }}
                className="min-h-[40px] rounded-xl border border-[var(--border-color)] px-4 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-violet-600 px-5 text-xs font-semibold text-white hover:bg-violet-700"
              >
                <Check className="h-3.5 w-3.5" />
                <span>บันทึกการทบทวน</span>
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      <InsertReferenceModal
        open={refInsertTarget !== null}
        onClose={() => setRefInsertTarget(null)}
        onInsert={(code) => {
          if (refInsertTarget) {
            insertSnippetIntoTarget(refInsertTarget, code);
          }
        }}
      />
    </div>
  );
}
