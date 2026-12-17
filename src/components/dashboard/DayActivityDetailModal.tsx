import {
  BookOpen,
  BookText,
  ChevronLeft,
  ChevronRight,
  Clock,
  NotebookPen,
  ScrollText,
  Sparkles,
} from 'lucide-react';
import { formatDurationTh } from '../../lib/awammStats';
import type { DayActivityDetail } from '../../lib/dashboardCalendar';
import { shiftDateKey } from '../../lib/stats';
import type { AppTab } from '../../types/models';
import { ModalDialog } from '../shared/ModalDialog';

interface DayActivityDetailModalProps {
  open: boolean;
  detail: DayActivityDetail | null;
  onClose: () => void;
  onSelectDateKey: (dateKey: string) => void;
  onJumpTab: (tab: AppTab) => void;
  onJumpToReader?: (surah: number, ayah?: number) => void;
  onJumpToMushaf?: (target: { surah?: number; ayah?: number; page?: number }) => void;
  onJumpToAthkar?: (categoryId: string) => void;
  onJumpToHadith?: (collection: 'nawawi40' | 'hadeethenc', id: string) => void;
}

export function DayActivityDetailModal({
  open,
  detail,
  onClose,
  onSelectDateKey,
  onJumpTab,
  onJumpToReader,
  onJumpToMushaf,
  onJumpToAthkar,
  onJumpToHadith,
}: DayActivityDetailModalProps) {
  if (!detail) return null;

  const prevDateKey = shiftDateKey(detail.dateKey, -1);
  const nextDateKey = shiftDateKey(detail.dateKey, 1);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={
        detail.isToday
          ? 'รายละเอียดกิจกรรมวันนี้'
          : 'รายละเอียดกิจกรรมประจำวัน'
      }
      subtitle={detail.dateLabelTh}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Top Day Stepper & Summary Badges */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
          <button
            type="button"
            onClick={() => onSelectDateKey(prevDateKey)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>วันก่อนหน้า</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
            <span>{detail.dateLabelTh}</span>
            {detail.isToday && (
              <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                วันนี้
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelectDateKey(nextDateKey)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <span>วันถัดไป</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Quick 4-Pillar Summary Row */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)] tabular-nums">
            <BookOpen className="h-3.5 w-3.5" />
            อัลกุรอาน {detail.quran.totalAyahs} อายะฮ์
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--gold-soft)] px-2.5 py-1 font-semibold text-[var(--text-primary)] tabular-nums">
            <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
            อัซการ {detail.athkar.tapCount} รอบ
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-600 dark:text-sky-300 tabular-nums">
            <NotebookPen className="h-3.5 w-3.5" />
            Awamm+ {detail.awamm.totalCount} รายการ
            {detail.awamm.totalMinutes > 0
              ? ` (${formatDurationTh(detail.awamm.totalMinutes)})`
              : ''}
          </span>
          {detail.hadith.items.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gold)]/45 bg-[var(--bg-elevated)] px-2.5 py-1 font-semibold text-[var(--text-primary)] tabular-nums">
              <ScrollText className="h-3.5 w-3.5 text-[var(--gold)]" />
              หะดีษ {detail.hadith.items.length} บท
            </span>
          )}
        </div>

        {/* 1. Quran Detailed Breakdown */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/65 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <BookOpen className="h-4 w-4 text-[var(--accent)]" />
              <span>อัลกุรอานที่อ่าน ({detail.quran.totalAyahs} อายะฮ์)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onJumpTab('reader');
              }}
              className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
            >
              เปิดอัลกุรอาน →
            </button>
          </div>

          {detail.quran.surahGroups.length > 0 ? (
            <div className="space-y-1.5">
              {detail.quran.surahGroups.map((grp) => (
                <div
                  key={grp.surah}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      {grp.surah}. {grp.nameTh}
                      {grp.nameEn ? (
                        <span className="ml-1 font-normal text-[var(--text-muted)]">
                          ({grp.nameEn})
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      อายะฮ์ {grp.rangesLabel}{' '}
                      <span className="text-[var(--text-muted)]">
                        ({grp.count} อายะฮ์)
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {onJumpToReader && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onJumpToReader(grp.surah, grp.firstAyah);
                        }}
                        className="rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                      >
                        คำแปล
                      </button>
                    )}
                    {onJumpToMushaf && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onJumpToMushaf({ surah: grp.surah, ayah: grp.firstAyah });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        <BookText className="h-3 w-3 text-[var(--accent)]" />
                        มุศฮัฟ
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {detail.quran.unattributedCount > 0 && (
                <p className="m-0 text-[11px] text-[var(--text-muted)]">
                  หมายเหตุ: มีอีก {detail.quran.unattributedCount} อายะฮ์ที่บันทึกนับรวมก่อนอัปเดตหรืออ่านซ้ำภายหลัง
                </p>
              )}
            </div>
          ) : detail.quran.totalAyahs > 0 ? (
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              บันทึกจำนวน {detail.quran.totalAyahs} อายะฮ์
              {detail.quran.deviceCount > 1
                ? ` (รวมจาก ${detail.quran.deviceCount} อุปกรณ์)`
                : ''}{' '}
              — กดเปิดอ่านเพื่อดูตำแหน่งล่าสุด
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)]">
              ยังไม่มีบันทึกการอ่านอัลกุรอานในวันนี้
            </div>
          )}
        </section>

        {/* 2. Athkar Detailed Breakdown */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/65 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <Sparkles className="h-4 w-4 text-[var(--gold)]" />
              <span>อัซการ ({detail.athkar.tapCount} รอบ)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onJumpTab('athkar');
              }}
              className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
            >
              เปิดอัซการ →
            </button>
          </div>

          {detail.athkar.tapCount > 0 || detail.athkar.completedCategories.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    detail.athkar.sabahCompleted
                      ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                >
                  {detail.athkar.sabahCompleted ? '☀️ อัซการเช้า ครบแล้ว' : '○ อัซการเช้า ยังไม่ครบ'}
                </span>
                <span
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    detail.athkar.masaaCompleted
                      ? 'bg-[var(--gold-soft)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                >
                  {detail.athkar.masaaCompleted ? '🌙 อัซการเย็น ครบแล้ว' : '○ อัซการเย็น ยังไม่ครบ'}
                </span>
              </div>

              {detail.athkar.completedCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {detail.athkar.completedCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        if (onJumpToAthkar) onJumpToAthkar(cat.id);
                        else onJumpTab('athkar');
                      }}
                      className="rounded-lg border border-[var(--gold)]/45 bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--gold)]"
                    >
                      ✓ {cat.titleTh}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)]">
              ยังไม่มีบันทึกอัซการในวันนี้
            </div>
          )}
        </section>

        {/* 3. Awamm+ Detailed Breakdown */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/65 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <NotebookPen className="h-4 w-4 text-sky-500" />
              <span>
                Awamm+ ({detail.awamm.totalCount} รายการ
                {detail.awamm.totalMinutes > 0
                  ? ` • ${formatDurationTh(detail.awamm.totalMinutes)}`
                  : ''}
                )
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onJumpTab('awamm');
              }}
              className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
            >
              เปิด Awamm+ →
            </button>
          </div>

          {detail.awamm.items.length > 0 ? (
            <div className="space-y-1.5">
              {detail.awamm.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                        {item.categoryLabel}
                      </span>
                      {item.isReview && (
                        <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                          ทบทวน
                        </span>
                      )}
                      <span className="text-xs font-bold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                    </div>
                    {item.durationMinutes > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                        <Clock className="h-3 w-3 text-sky-500" />
                        {formatDurationTh(item.durationMinutes)}
                      </span>
                    )}
                  </div>
                  {(item.subtitle || item.source || item.pagesRead) && (
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {[
                        item.subtitle,
                        item.source,
                        item.pagesRead
                          ? item.totalPages
                            ? `หน้า ${item.pagesRead}/${item.totalPages}`
                            : `อ่าน ${item.pagesRead} หน้า`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  )}
                  {item.note && (
                    <p className="m-0 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                      {item.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)]">
              ยังไม่มีบันทึก Awamm+ ในวันนี้
            </div>
          )}
        </section>

        {/* 4. Hadith Read Breakdown (only if any) */}
        {detail.hadith.items.length > 0 && (
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/65 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <ScrollText className="h-4 w-4 text-[var(--gold)]" />
              <span>หะดีษที่อ่าน ({detail.hadith.items.length} บท)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {detail.hadith.items.map((h) => (
                <button
                  key={`${h.collection}:${h.hadithId}`}
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onJumpToHadith) onJumpToHadith(h.collection, h.hadithId);
                    else onJumpTab('hadith');
                  }}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--gold)]"
                >
                  {h.title}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </ModalDialog>
  );
}
