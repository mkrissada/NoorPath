import type { HadithTypoFix } from '../types/models.ts';

export const TYPO_FIELD_LABELS: Record<string, string> = {
  title: 'หัวข้อ',
  hadeeth: 'คำแปลหะดีษ',
  grade: 'ระดับหะดีษ',
  attribution: 'ผู้บันทึก',
  explanation: 'คำอธิบาย',
  hints: 'ข้อคิด/ประโยชน์',
  reference: 'อ้างอิง',
};

export function formatTypoFixFields(fields: string[]): string {
  return fields.map((f) => TYPO_FIELD_LABELS[f] ?? f).join(', ');
}

/**
 * Non-destructive display preview: applies typoFixes in-memory without mutating
 * the original dataset strings.
 */
export function applyTypoFixesPreview(
  text: string,
  fixes?: HadithTypoFix[]
): string {
  if (!text || !fixes || fixes.length === 0) return text;
  const sorted = [...fixes].sort((a, b) => b.from.length - a.from.length);
  let out = text;
  for (const fix of sorted) {
    if (fix.from && out.includes(fix.from)) {
      out = out.split(fix.from).join(fix.to);
    }
  }
  return out;
}
