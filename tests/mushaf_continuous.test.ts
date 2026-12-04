import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildSurahMushafSections,
  resolveSurahFromMushafTarget,
} from '../src/lib/mushafSurah.ts';
import type {
  MushafPageInfo,
  QcfPageData,
  SurahPayload,
} from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadSurahJson(num: number): SurahPayload {
  const p = path.join(ROOT_DIR, 'public', 'data', 'quran', `surah-${num}.json`);
  return JSON.parse(fs.readFileSync(p, 'utf8')) as SurahPayload;
}

function loadMushafQcfJson(): QcfPageData[] {
  const p = path.join(ROOT_DIR, 'public', 'data', 'mushaf-qcf-v2.json');
  return JSON.parse(fs.readFileSync(p, 'utf8')) as QcfPageData[];
}

function loadMushafPagesJson(): MushafPageInfo[] {
  const p = path.join(ROOT_DIR, 'public', 'data', 'mushaf-pages.json');
  return JSON.parse(fs.readFileSync(p, 'utf8')) as MushafPageInfo[];
}

test('buildSurahMushafSections isolates strictly the chosen Surah (no trailing ayahs from shared pages)', () => {
  const qcfPages = loadMushafQcfJson();

  // Surah 112 (Al-Ikhlas) shares page 604 with Surahs 113 & 114
  const s112 = loadSurahJson(112);
  const res112 = buildSurahMushafSections(s112, qcfPages);
  assert.deepEqual(res112.pageNumbers, [604]);
  assert.equal(res112.sections.length, 1);
  assert.equal(res112.sections[0].ayahs.length, 4);
  assert.deepEqual(
    res112.sections[0].ayahs.map((a) => a.number),
    [1, 2, 3, 4]
  );
  assert.equal(res112.sections[0].qcfWordsByAyah.size, 4);
  assert.equal(res112.sections[0].qcfWordsByAyah.has(5), false);

  // Surah 114 (An-Nas) also shares page 604 — must contain ONLY Surah 114's 6 ayahs
  const s114 = loadSurahJson(114);
  const res114 = buildSurahMushafSections(s114, qcfPages);
  assert.deepEqual(res114.pageNumbers, [604]);
  assert.equal(res114.sections.length, 1);
  assert.equal(res114.sections[0].ayahs.length, 6);
  assert.deepEqual(
    res114.sections[0].ayahs.map((a) => a.number),
    [1, 2, 3, 4, 5, 6]
  );

  // Surah 36 (Ya-Sin) starts mid-page on page 440 and spans multiple pages
  const s36 = loadSurahJson(36);
  const res36 = buildSurahMushafSections(s36, qcfPages);
  assert.ok(res36.sections.length >= 5);
  assert.equal(res36.sections[0].page, 440);
  const flatAyahNums = res36.sections.flatMap((sec) =>
    sec.ayahs.map((a) => a.number)
  );
  assert.equal(flatAyahNums.length, 83);
  assert.equal(flatAyahNums[0], 1);
  assert.equal(flatAyahNums[flatAyahNums.length - 1], 83);
  assert.ok(res36.sections[0].qcfWordsByAyah.get(1)?.length);
});

test('resolveSurahFromMushafTarget picks Surah starting on page when only page is provided', () => {
  const mushafPages = loadMushafPagesJson();

  // Explicit surah & ayah
  assert.deepEqual(resolveSurahFromMushafTarget({ surah: 36, ayah: 12 }, mushafPages, 1), {
    surah: 36,
    targetAyah: 12,
  });

  // Page 440 has end of Surah 35 (from: 45) and start of Surah 36 (from: 1) -> prefers Surah 36!
  assert.deepEqual(resolveSurahFromMushafTarget({ page: 440 }, mushafPages, 1), {
    surah: 36,
    targetAyah: null,
  });

  // Page 604 starts Surahs 112, 113, 114 -> picks first starting Surah (112) from ayah 1
  assert.deepEqual(resolveSurahFromMushafTarget({ page: 604 }, mushafPages, 1), {
    surah: 112,
    targetAyah: null,
  });

  // Fallback when target is null
  assert.deepEqual(resolveSurahFromMushafTarget(null, mushafPages, 18), {
    surah: 18,
    targetAyah: null,
  });
});

test('MushafView uses continuous Surah layout with QCF V2 on mobile & PC, no side page-turners, and end-of-surah Tafsir/Next actions', () => {
  const src = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'mushaf', 'MushafView.tsx'),
    'utf8'
  );

  assert.equal(src.includes("isMobileViewport ? 'uthmani'"), false);
  assert.equal(src.includes('top-1/2 -translate-y-1/2'), false);
  assert.equal(src.includes('whitespace-nowrap'), false);
  assert.ok(src.includes('แสดงตัฟซีรของซูเราะฮ์นี้'));
  assert.ok(src.includes('ซูเราะฮ์ถัดไป:'));
  assert.ok(src.includes('var(--ayah-marker)'));
  assert.ok(src.includes('<QuranNoteModal'));
  assert.ok(src.includes('จดโน้ตส่วนตัว / Reflection (ไม่ต้องบุ๊กมาร์กก็จดได้)'));
});
