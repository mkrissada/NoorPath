import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  normalizeCustomHadithItems,
  type RawCustomHadeethFile,
} from '../src/lib/customHadiths.ts';
import { runGlobalAppSearch } from '../src/lib/globalSearch.ts';
import {
  buildCategoryIndex,
  getHadithCategoryPaths,
  NAWAWI_CATEGORY_ID,
} from '../src/lib/hadithCategories.ts';
import {
  getHadithNotesForItem,
  normalizeHadithNotes,
  sortHadithNotes,
} from '../src/lib/hadithNotes.ts';
import {
  matchesHadithSearchQuery,
  searchAllHadiths,
} from '../src/lib/hadithSearchSuggest.ts';
import type {
  AthkarDataset,
  HadeethCategory,
  HadithItem,
  HadithNote,
  SurahMeta,
  SurahPayload,
} from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadHadithFixtures() {
  const nawawi = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, 'public', 'data', 'hadith', 'nawawi40.json'),
      'utf8'
    )
  ) as HadithItem[];
  const encRaw = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, 'public', 'data', 'hadith', 'hadeethenc_th.json'),
      'utf8'
    )
  ) as {
    categories: Array<{
      id: string;
      title: string;
      hadeeths_count: string | number;
      parent_id: string | null;
    }>;
    hadeeths: Array<{
      id: string;
      category_ids: string[];
      title: string;
      hadeeth: string;
      hadeeth_ar: string;
      attribution: string;
      grade: string;
      explanation: string;
      hints: string[];
      reference?: string;
      app_notes?: string[];
    }>;
  };
  const customRaw = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, 'public', 'data', 'hadith', 'custom_hadeeths.json'),
      'utf8'
    )
  ) as RawCustomHadeethFile;

  const categories: HadeethCategory[] = encRaw.categories.map((c) => ({
    id: String(c.id),
    title: c.title,
    hadeethsCount: Number(c.hadeeths_count) || 0,
    parentId: c.parent_id ? String(c.parent_id) : null,
  }));

  const encItems: HadithItem[] = [
    ...encRaw.hadeeths.map((h) => ({
      id: String(h.id),
      collection: 'hadeethenc' as const,
      number: String(h.id),
      titleTh: h.title ?? '',
      arabic: h.hadeeth_ar ?? '',
      words: [],
      thaiText: h.hadeeth ?? '',
      englishText: '',
      explanationTh: h.explanation ?? '',
      benefitsTh: (h.hints ?? []).join('\n'),
      hints: h.hints ?? [],
      gradeTh: h.grade ?? '',
      takhrijTh: h.attribution ?? '',
      referenceTh: h.reference ?? '',
      appNotes: h.app_notes ?? [],
      categoryIds: (h.category_ids ?? []).map(String),
    })),
    ...normalizeCustomHadithItems(customRaw),
  ];

  return { nawawi, categories, encItems };
}

test('buildCategoryIndex places Nawawi 40 as first root category and builds breadcrumbs', () => {
  const { nawawi, categories, encItems } = loadHadithFixtures();
  const unified = [...nawawi, ...encItems];
  const index = buildCategoryIndex(categories, unified);

  assert.equal(index.roots[0]?.id, NAWAWI_CATEGORY_ID);
  assert.equal(index.roots[0]?.title, '40 ฮะดีษ อิมาม นะวาวีย์');
  assert.equal(index.itemCountById.get(NAWAWI_CATEGORY_ID), nawawi.length);

  const nawawiSample = nawawi[0];
  const nawawiPaths = getHadithCategoryPaths(nawawiSample, index.byId);
  assert.equal(nawawiPaths.length, 1);
  assert.equal(nawawiPaths[0][0].id, NAWAWI_CATEGORY_ID);

  const encSample = encItems.find((i) => i.id === '5907')!;
  const encPaths = getHadithCategoryPaths(encSample, index.byId);
  assert.ok(encPaths.length >= 1);
  assert.ok(encPaths[0].length >= 2);
});

test('matchesHadithSearchQuery finds Bukhari and Thai transliteration variants across all hadith collections', () => {
  const { nawawi, categories, encItems } = loadHadithFixtures();
  const index = buildCategoryIndex(categories, [...nawawi, ...encItems]);

  for (const query of ['บุคอรีย์', 'อัลบุคอรีย์', 'อัล-บุคอรีย์', 'บุคอรี']) {
    const res = searchAllHadiths(nawawi, encItems, query, index.byId);
    assert.ok(
      res.nawawiMatches.length >= 10,
      `Expected >=10 Nawawi Bukhari matches for "${query}", got ${res.nawawiMatches.length}`
    );
    assert.ok(
      res.encMatches.length >= 300,
      `Expected >=300 HadeethEnc Bukhari matches for "${query}", got ${res.encMatches.length}`
    );
  }

  // Test transliteration variants & appNotes + personal note search
  const syntheticItem: HadithItem = {
    id: 'test-1',
    collection: 'hadeethenc',
    number: 'test-1',
    titleTh: 'ทดสอบสายรายงาน',
    arabic: 'عَنْ أَنَسٍ',
    words: ['عَنْ', 'أَنَسٍ'],
    thaiText: 'รายงานจากท่านอะนัส',
    englishText: '',
    explanationTh: '',
    benefitsTh: '',
    gradeTh: 'ศอฮีห์',
    takhrijTh: 'บันทึกโดย อะหฺมัด, ติรมีซี, อบีดาวูด และอิบนุ มาญะฮ์',
    appNotes: ['มีสายรายงานอื่นสนับสนุนในอัล-มุอ์ญัม'],
  };
  const emptyCats = new Map<string, HadeethCategory>();

  for (const q of [
    'อะห์มัด',
    'อะหมัด',
    'ติรมิซีย์',
    'อบูดาวูด',
    'อิบนุมาญะฮ์',
    'อัล-มุอ์ญัม',
  ]) {
    assert.equal(
      matchesHadithSearchQuery(syntheticItem, q, emptyCats),
      true,
      `Expected synthetic item to match "${q}"`
    );
  }

  assert.equal(
    matchesHadithSearchQuery(syntheticItem, 'ข้อคิดจากฮะละเกาะฮ์', emptyCats, [
      'ข้อคิดจากฮะละเกาะฮ์วันศุกร์',
    ]),
    true
  );
});

test('hadithNotes helpers normalize, sort newest-first, and filter per hadith', () => {
  const raw: unknown[] = [
    null,
    { id: 'bad', collection: 'nawawi40', hadithId: 'nawawi-1', content: '   ' },
    {
      id: 'n1',
      collection: 'nawawi40',
      hadithId: 'nawawi-1',
      hadithTitleTh: 'เจตนา',
      content: 'ทบทวนเรื่องอิคลาสก่อนเริ่มงานทุกครั้ง',
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: 'n2',
      collection: 'nawawi40',
      hadithId: 'nawawi-1',
      hadithTitleTh: 'เจตนา',
      content: 'บันทึกล่าสุดจากดัรส์',
      createdAt: 1500,
      updatedAt: 2000,
    },
    {
      id: 'n3',
      collection: 'hadeethenc',
      hadithId: '224',
      hadithTitleTh: 'การแสวงหาความรู้',
      content: 'ฟัรฎูอัยน์เรื่องศาสนาพื้นฐาน',
      createdAt: 1800,
      updatedAt: 1800,
    },
  ];

  const normalized = normalizeHadithNotes(raw);
  assert.equal(normalized.length, 3);
  const sorted = sortHadithNotes(normalized);
  assert.deepEqual(
    sorted.map((n) => n.id),
    ['n2', 'n3', 'n1']
  );

  const nawawi1Notes = getHadithNotesForItem(sorted, 'nawawi40', 'nawawi-1');
  assert.deepEqual(
    nawawi1Notes.map((n) => n.id),
    ['n2', 'n1']
  );
});

test('runGlobalAppSearch returns multi-section hits with accurate counts across Quran, Hadith, Athkar, and Notes', () => {
  const { nawawi, categories, encItems } = loadHadithFixtures();
  const athkarDataset = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, 'public', 'data', 'athkar.json'),
      'utf8'
    )
  ) as AthkarDataset;
  const surahsIndex = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, 'public', 'data', 'surahs-index.json'),
      'utf8'
    )
  ) as SurahMeta[];
  const surah1 = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, 'public', 'data', 'quran', 'surah-1.json'),
      'utf8'
    )
  ) as SurahPayload;

  const hadithNotes: HadithNote[] = [
    {
      id: 'hn-1',
      collection: 'nawawi40',
      hadithId: 'nawawi-1',
      hadithTitleTh: 'ฮะดีษที่ 1',
      content: 'คำสำคัญพิเศษ: ความบริสุทธิ์ใจในการขออภัยโทษ',
      createdAt: 100,
      updatedAt: 100,
    },
  ];

  // Query "อภัยโทษ" should hit Quran (surah/ayah or translation), Hadith, Athkar, and Notes!
  const result = runGlobalAppSearch('อภัยโทษ', {
    surahsIndex,
    loadedSurahs: [surah1],
    nawawiItems: nawawi,
    hadeethEncItems: encItems,
    hadeethCategories: categories,
    athkarDataset,
    quranNotes: [
      {
        id: 'qn-1',
        surah: 1,
        surahNameTh: 'อัล-ฟาติฮะฮ์',
        ayahs: [2],
        content: 'บทเรียนเรื่องความเมตตาและการขออภัยโทษ',
        createdAt: 100,
        updatedAt: 100,
      },
    ],
    hadithNotes,
    bookmarks: [],
    awammEntries: [],
  });

  assert.ok(result.counts.hadith > 0, 'Expected hadith hits for อภัยโทษ');
  assert.ok(result.counts.athkar > 0, 'Expected athkar hits for อภัยโทษ');
  assert.equal(result.counts.notes, 2, 'Expected 2 note hits (1 quranNote + 1 hadithNote)');
  assert.equal(
    result.totalCount,
    result.counts.quran + result.counts.hadith + result.counts.athkar + result.counts.notes
  );

  // Also test ayah reference 1:2 finds Quran hit + bookmark/surah navigation
  const refResult = runGlobalAppSearch('1:2', {
    surahsIndex,
    loadedSurahs: [surah1],
    nawawiItems: [],
    hadeethEncItems: [],
    athkarDataset: null,
    quranNotes: [],
    hadithNotes: [],
    bookmarks: [],
    awammEntries: [],
  });
  assert.ok(refResult.counts.quran >= 1);
  assert.deepEqual(refResult.sections.quran[0].target, {
    kind: 'quran',
    surah: 1,
    ayah: 2,
  });
});

test('UI components expose Dashboard Settings gear popover, unified Hadith Breadcrumbs + editable notes, and DashboardGlobalSearch', () => {
  const appShellSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'layout', 'AppShell.tsx'),
    'utf8'
  );
  const hadithViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'hadith', 'HadithView.tsx'),
    'utf8'
  );
  const dashboardViewSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'dashboard', 'DashboardView.tsx'),
    'utf8'
  );

  assert.ok(appShellSrc.includes("activeTab === 'dashboard'"));
  assert.ok(appShellSrc.includes('dashboardSettingsOpen'));
  assert.ok(appShellSrc.includes('เปิดหน้าตั้งค่าทั้งหมด'));

  assert.ok(hadithViewSrc.includes('NAWAWI_CATEGORY_ID'));
  assert.ok(hadithViewSrc.includes('aria-label="เส้นทางหมวดหมู่ฮะดีษ"'));
  assert.ok(hadithViewSrc.includes('บันทึกเพิ่มเติม'));
  assert.ok(hadithViewSrc.includes('handleSaveHadithNote'));
  assert.ok(hadithViewSrc.includes('handleDeleteHadithNote'));

  assert.ok(dashboardViewSrc.includes('<DashboardGlobalSearch'));
});
