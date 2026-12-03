import type {
  HadithErrataEntry,
  HadithErrataField,
  HadithErrataFile,
  HadithErrataStatus,
  HadithItem,
} from '../types/models.ts';

export const HADITH_ERRATA_STORAGE_KEY = 'noorpath:hadith-errata:v1';

export const ERRATA_FIELD_LABELS: Record<HadithErrataField, string> = {
  title: 'หัวข้อหะดีษ',
  hadeeth: 'คำแปลหะดีษ',
  explanation: 'คำอธิบายหะดีษ',
  hints: 'ข้อคิด/ประโยชน์',
  attribution: 'ผู้บันทึกหะดีษ',
  grade: 'ระดับหะดีษ',
  reference: 'เลขอ้างอิง',
  arabic: 'ตัวบทภาษาอาหรับ',
};

export const ERRATA_STATUS_LABELS: Record<HadithErrataStatus, string> = {
  pending: 'รอส่ง HadeethEnc',
  submitted: 'ส่งแจ้งแล้ว',
  resolved: 'ต้นทางแก้แล้ว',
};

const VALID_FIELDS = new Set<HadithErrataField>([
  'title',
  'hadeeth',
  'explanation',
  'hints',
  'attribution',
  'grade',
  'reference',
  'arabic',
]);

const VALID_STATUSES = new Set<HadithErrataStatus>([
  'pending',
  'submitted',
  'resolved',
]);

function normalizeErrataEntry(
  raw: unknown,
  fallbackSource: 'builtin' | 'local' = 'local'
): HadithErrataEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
  const hadithId =
    typeof r.hadithId === 'string' && r.hadithId.trim()
      ? r.hadithId.trim()
      : typeof r.hadithId === 'number'
        ? String(r.hadithId)
        : '';
  const collection = r.collection === 'nawawi40' ? 'nawawi40' : 'hadeethenc';
  const field = VALID_FIELDS.has(r.field as HadithErrataField)
    ? (r.field as HadithErrataField)
    : 'hadeeth';
  const originalText =
    typeof r.originalText === 'string' ? r.originalText : '';
  const correctedText =
    typeof r.correctedText === 'string' ? r.correctedText : '';
  if (!id || !hadithId || !originalText || !correctedText) return null;

  const status = VALID_STATUSES.has(r.status as HadithErrataStatus)
    ? (r.status as HadithErrataStatus)
    : 'pending';
  const reportedAt =
    typeof r.reportedAt === 'string' && r.reportedAt.trim()
      ? r.reportedAt.trim()
      : new Date().toISOString().slice(0, 10);
  const reason =
    typeof r.reason === 'string' && r.reason.trim()
      ? r.reason.trim()
      : undefined;
  const source =
    r.source === 'builtin' || r.source === 'local'
      ? r.source
      : fallbackSource;

  return {
    id,
    collection,
    hadithId,
    field,
    originalText,
    correctedText,
    reason,
    status,
    reportedAt,
    source,
  };
}

export function loadLocalHadithErrata(): HadithErrataEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(HADITH_ERRATA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as Record<string, unknown>).entries)
        ? ((parsed as Record<string, unknown>).entries as unknown[])
        : [];
    const out: HadithErrataEntry[] = [];
    for (const item of arr) {
      const norm = normalizeErrataEntry(item, 'local');
      if (norm) out.push(norm);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveLocalHadithErrata(entries: HadithErrataEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(HADITH_ERRATA_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Merges bundled builtin errata with user-saved local errata.
 * Local entries with the same `id` override builtin entries so users can update
 * status/wording on builtin corrections without losing them on data updates.
 */
export function mergeHadithErrata(
  builtin: HadithErrataEntry[],
  local: HadithErrataEntry[]
): HadithErrataEntry[] {
  const byId = new Map<string, HadithErrataEntry>();
  const orderedIds: string[] = [];

  for (const entry of builtin) {
    if (!byId.has(entry.id)) orderedIds.push(entry.id);
    byId.set(entry.id, entry);
  }
  for (const entry of local) {
    if (!byId.has(entry.id)) orderedIds.push(entry.id);
    byId.set(entry.id, entry);
  }

  return orderedIds
    .map((id) => byId.get(id))
    .filter((e): e is HadithErrataEntry => Boolean(e));
}

export function getHadithFieldText(
  item: HadithItem,
  field: HadithErrataField
): string {
  switch (field) {
    case 'title':
      return item.titleTh ?? '';
    case 'hadeeth':
      return item.thaiText ?? '';
    case 'explanation':
      return item.explanationTh ?? '';
    case 'hints':
      return item.hints && item.hints.length > 0
        ? item.hints.join('\n')
        : item.benefitsTh ?? '';
    case 'attribution':
      return item.takhrijTh ?? '';
    case 'grade':
      return item.gradeTh ?? '';
    case 'reference':
      return item.referenceTh ?? '';
    case 'arabic':
      return item.arabic ?? '';
  }
}

export function countMatchesInField(
  item: HadithItem | null | undefined,
  field: HadithErrataField,
  needle: string
): number {
  if (!item || !needle) return 0;
  const text = getHadithFieldText(item, field);
  if (!text) return 0;
  return text.split(needle).length - 1;
}

export function extractContextSnippet(
  fullText: string,
  needle: string,
  radius = 45
): string {
  if (!fullText || !needle) return '';
  const idx = fullText.indexOf(needle);
  if (idx < 0) return '';
  const start = Math.max(0, idx - radius);
  const end = Math.min(fullText.length, idx + needle.length + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < fullText.length ? '…' : '';
  return `${prefix}${fullText.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
}

export function checkUpstreamStillHasOriginal(
  item: HadithItem | undefined,
  entry: HadithErrataEntry
): boolean {
  if (!item || !entry.originalText) return false;
  return getHadithFieldText(item, entry.field).includes(entry.originalText);
}

export function applyHadithErrataToField(
  text: string,
  field: HadithErrataField,
  entries: HadithErrataEntry[]
): { text: string; applied: HadithErrataEntry[] } {
  if (!text || !entries || entries.length === 0) {
    return { text, applied: [] };
  }
  const active = entries
    .filter(
      (e) =>
        e.field === field &&
        e.status !== 'resolved' &&
        Boolean(e.originalText)
    )
    .sort((a, b) => b.originalText.length - a.originalText.length);

  let out = text;
  const applied: HadithErrataEntry[] = [];
  for (const entry of active) {
    if (out.includes(entry.originalText)) {
      out = out.split(entry.originalText).join(entry.correctedText);
      applied.push(entry);
    }
  }
  return { text: out, applied };
}

export function formatErrataReportMarkdown(
  entries: HadithErrataEntry[],
  itemsById: Map<string, HadithItem>
): string {
  const today = new Date().toISOString().slice(0, 10);
  const pendingCount = entries.filter((e) => e.status === 'pending').length;
  const submittedCount = entries.filter((e) => e.status === 'submitted').length;
  const resolvedCount = entries.filter((e) => e.status === 'resolved').length;

  const lines: string[] = [
    '# รายงานข้อเสนอแนะแก้ไขคำแปลหะดีษ (NoorPath → HadeethEnc.com)',
    '',
    `- วันที่สร้างรายงาน: ${today}`,
    `- จำนวนรายการทั้งหมด: ${entries.length} รายการ (รอส่ง: ${pendingCount}, ส่งแจ้งแล้ว: ${submittedCount}, ต้นทางแก้แล้ว: ${resolvedCount})`,
    '',
  ];

  if (entries.length === 0) {
    lines.push('_ยังไม่มีรายการแก้ไขคำแปล_');
    return lines.join('\n');
  }

  const grouped = new Map<string, HadithErrataEntry[]>();
  for (const entry of entries) {
    const key = `${entry.collection}:${entry.hadithId}`;
    const list = grouped.get(key) ?? [];
    list.push(entry);
    grouped.set(key, list);
  }

  for (const [key, group] of grouped.entries()) {
    const first = group[0];
    const item = itemsById.get(key) ?? itemsById.get(first.hadithId);
    const label =
      first.collection === 'nawawi40'
        ? `40 ฮะดีษ นะวาวีย์ #${first.hadithId}`
        : `HadeethEnc #${first.hadithId}`;

    lines.push(`## ${label}${item?.titleTh ? ` — ${item.titleTh}` : ''}`);
    if (first.collection === 'hadeethenc') {
      lines.push(
        `- ลิงก์ต้นฉบับ: https://hadeethenc.com/th/browse/hadith/${first.hadithId}`
      );
    }
    lines.push('');

    group.forEach((entry, idx) => {
      const fieldText = item ? getHadithFieldText(item, entry.field) : '';
      const matchCount = fieldText
        ? fieldText.split(entry.originalText).length - 1
        : 0;
      const snippet = extractContextSnippet(fieldText, entry.originalText);

      lines.push(
        `### ${idx + 1}. ฟิลด์: ${ERRATA_FIELD_LABELS[entry.field]} (${entry.field})`
      );
      lines.push(`- **สถานะ:** ${ERRATA_STATUS_LABELS[entry.status]} (บันทึกเมื่อ ${entry.reportedAt})`);
      lines.push(`- **ข้อความเดิม:** \`${entry.originalText}\``);
      lines.push(`- **ข้อเสนอแก้ไข:** \`${entry.correctedText}\``);
      if (item) {
        lines.push(
          matchCount > 0
            ? `- **จำนวนที่พบในต้นฉบับ:** ${matchCount} จุด`
            : '- **สถานะในต้นฉบับ:** ไม่พบคำเดิมแล้ว (อาจได้รับการแก้ไขแล้ว)'
        );
      }
      if (snippet) {
        lines.push(`- **บริบท:** > ${snippet}`);
      }
      if (entry.reason) {
        lines.push(`- **เหตุผล:** ${entry.reason}`);
      }
      lines.push('');
    });
  }

  return lines.join('\n').trimEnd() + '\n';
}

export function exportErrataPayload(entries: HadithErrataEntry[]): string {
  const payload: HadithErrataFile = {
    version: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    entries,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedErrataJson(raw: string): HadithErrataEntry[] {
  const parsed = JSON.parse(raw) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as Record<string, unknown>).entries)
      ? ((parsed as Record<string, unknown>).entries as unknown[])
      : null;
  if (!arr) {
    throw new Error('รูปแบบไฟล์ JSON ไม่ถูกต้อง (ไม่พบ entries)');
  }
  const result: HadithErrataEntry[] = [];
  for (const item of arr) {
    const norm = normalizeErrataEntry(item, 'local');
    if (norm) {
      result.push({ ...norm, source: 'local' });
    }
  }
  return result;
}
