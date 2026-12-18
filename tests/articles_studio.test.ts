import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  extractQuranSurahsFromBlocks,
  formatHadithShortcode,
  formatQuranShortcode,
  hasHadithRefs,
  parseArticleContent,
  segmentThaiWords,
  sliceThaiTranslation,
} from '../src/lib/articleShortcodes.ts';
import {
  DRAFT_ARTICLES_STORAGE_KEY,
  buildArticlesExportPayload,
  countArticleSubArticles,
  createNewDraftArticle,
  deleteDraftArticle,
  getArticleGroups,
  isSeriesArticle,
  loadDraftArticles,
  mergePublishedAndDraftArticles,
  normalizeArticleGroup,
  normalizeCustomArticle,
  parseImportedArticlesJson,
  saveDraftArticles,
  upsertDraftArticle,
} from '../src/lib/articles.ts';
import {
  applyBlockWrapFormat,
  applyLinePrefixFormat,
  insertSnippetAtSelection,
} from '../src/lib/articleEditorFormat.ts';
import {
  TAFSIR_OVERRIDES_STORAGE_KEY,
  buildTafsirOverridesExportPayload,
  deleteLocalTafsirOverride,
  loadLocalTafsirOverrides,
  mergeTafsirOverrides,
  tafsirBlocksToEditableText,
  upsertLocalTafsirOverride,
} from '../src/lib/tafsirOverrides.ts';
import {
  ISLAMIC_SPECIAL_SYMBOLS,
  cleanPlainArabicForSelect,
  cleanQuranArabicMarks,
  toArabicIndicDigits,
  tokenizeInlineIslamicText,
} from '../src/lib/islamicSymbols.ts';
import {
  buildQcfAyahIndex,
  resolveQuranRefQcfItems,
} from '../src/lib/qcfUtils.ts';
import {
  countTextOccurrences,
  replaceAllOccurrences,
  replaceFirstOccurrence,
} from '../src/lib/textReplace.ts';
import type {
  CustomArticle,
  QcfPageData,
  TafsirContentBlock,
  TafsirItemOverride,
} from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTICLES_JSON_PATH = path.join(ROOT_DIR, 'public', 'data', 'articles.json');
const TAFSIR_OVERRIDES_PATH = path.join(
  ROOT_DIR,
  'public',
  'data',
  'tafsir',
  'ibn-kathir-overrides.json'
);

test('public/data/articles.json exists and has valid CustomArticlesDataset shape', () => {
  assert.equal(fs.existsSync(ARTICLES_JSON_PATH), true, 'articles.json must exist');
  const raw = JSON.parse(fs.readFileSync(ARTICLES_JSON_PATH, 'utf8')) as {
    version: number;
    updatedAt: string;
    articles: unknown[];
  };
  assert.equal(typeof raw.version, 'number');
  assert.equal(typeof raw.updatedAt, 'string');
  assert.equal(Array.isArray(raw.articles), true);
});

test('parseArticleContent parses headings, lists, quotes, images, quran & hadith shortcodes', () => {
  const sample = [
    '## บทเรียนจากซูเราะฮ์ยูซุฟ',
    '### ความอดทนของนบียะอ์กูบ',
    'ข้อความนำก่อนอ้างอิง [[q:12:1]] และช่วงอายะฮ์ [[q:12:5-1]]',
    '[[q:2:255]]',
    '[[h:nawawi40:1]]',
    '[[h:hadeethenc:66304]]',
    '![ภาพประกอบมัสยิด](./images/mosque.jpg)',
    '- ประเด็นแรก',
    '> ข้อความอ้างอิงสำคัญ',
    '[[q:999:1]]',
  ].join('\n\n');

  const blocks = parseArticleContent(sample);

  assert.equal(blocks[0].type, 'heading');
  if (blocks[0].type === 'heading') {
    assert.equal(blocks[0].level, 2);
    assert.equal(blocks[0].text, 'บทเรียนจากซูเราะฮ์ยูซุฟ');
  }

  assert.equal(blocks[1].type, 'heading');
  if (blocks[1].type === 'heading') {
    assert.equal(blocks[1].level, 3);
  }

  // Inline quran shortcodes split cleanly, and reversed range 5-1 normalizes to 1..5
  const qRefs = blocks.filter((b) => b.type === 'quran-ref');
  assert.equal(qRefs.length, 3);
  assert.deepEqual(
    qRefs.map((q) => (q.type === 'quran-ref' ? [q.surah, q.fromAyah, q.toAyah] : [])),
    [
      [12, 1, 1],
      [12, 1, 5],
      [2, 255, 255],
    ]
  );

  // Invalid surah 999 stays plain paragraph instead of invalid quran-ref
  const lastBlock = blocks[blocks.length - 1];
  assert.equal(lastBlock.type, 'paragraph');

  const hRefs = blocks.filter((b) => b.type === 'hadith-ref');
  assert.equal(hRefs.length, 2);
  if (hRefs[0].type === 'hadith-ref' && hRefs[1].type === 'hadith-ref') {
    assert.equal(hRefs[0].collection, 'nawawi40');
    assert.equal(hRefs[0].id, 'nawawi-1');
    assert.equal(hRefs[1].collection, 'hadeethenc');
    assert.equal(hRefs[1].id, '66304');
  }

  const img = blocks.find((b) => b.type === 'image');
  assert.ok(img && img.type === 'image');
  assert.equal(img.src, './images/mosque.jpg');
  assert.equal(img.alt, 'ภาพประกอบมัสยิด');

  assert.deepEqual(extractQuranSurahsFromBlocks(blocks), [2, 12]);
  assert.deepEqual(hasHadithRefs(blocks), { nawawi40: true, hadeethenc: true });
});

test('shortcode format helpers format Quran and Hadith tags consistently', () => {
  assert.equal(formatQuranShortcode(12, 1), '[[q:12:1]]');
  assert.equal(formatQuranShortcode(12, 1, 5), '[[q:12:1-5]]');
  assert.equal(formatQuranShortcode(12, 5, 1), '[[q:12:1-5]]');
  assert.equal(formatHadithShortcode('nawawi40', 'nawawi-3'), '[[h:nawawi40:3]]');
  assert.equal(formatHadithShortcode('nawawi40', 1), '[[h:nawawi40:1]]');
  assert.equal(formatHadithShortcode('hadeethenc', '66304'), '[[h:hadeethenc:66304]]');
});

test('draft storage (noorpath_draft_articles), merge, and JSON export/import round-trip', () => {
  assert.equal(DRAFT_ARTICLES_STORAGE_KEY, 'noorpath_draft_articles');

  const store = new Map<string, string>();
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    assert.deepEqual(loadDraftArticles(), []);

    const draft1: CustomArticle = {
      ...createNewDraftArticle(),
      id: 'draft-1',
      title: 'บทความทดสอบ 1',
      content: 'เนื้อหา [[q:12:1]]',
      createdAt: 1000,
      updatedAt: 2000,
    };

    upsertDraftArticle(draft1);
    assert.equal(store.has('noorpath_draft_articles'), true);
    assert.equal(loadDraftArticles().length, 1);
    assert.equal(loadDraftArticles()[0].title, 'บทความทดสอบ 1');

    const published: CustomArticle[] = [
      {
        id: 'pub-1',
        title: 'บทความเผยแพร่แล้ว',
        content: '[[h:nawawi40:1]]',
        createdAt: 500,
        updatedAt: 500,
      },
      {
        id: 'draft-1',
        title: 'บทความเดิมก่อนแก้ไข',
        content: 'เก่า',
        createdAt: 400,
        updatedAt: 400,
      },
    ];

    const merged = mergePublishedAndDraftArticles(published, loadDraftArticles());
    assert.equal(merged.length, 2);
    const edited = merged.find((m) => m.id === 'draft-1');
    const pub = merged.find((m) => m.id === 'pub-1');
    assert.equal(edited?.source, 'edited-draft');
    assert.equal(edited?.title, 'บทความทดสอบ 1');
    assert.equal(pub?.source, 'published');

    const exportPayload = buildArticlesExportPayload(published, loadDraftArticles());
    assert.equal(exportPayload.version, 1);
    assert.equal(exportPayload.articles.length, 2);
    assert.equal('source' in exportPayload.articles[0], false);

    const parsedBack = parseImportedArticlesJson(JSON.stringify(exportPayload));
    assert.equal(parsedBack.length, 2);

    const afterDelete = deleteDraftArticle('draft-1');
    assert.equal(afterDelete.length, 0);

    saveDraftArticles([draft1]);
    assert.equal(loadDraftArticles().length, 1);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('parseArticleContent parses [[ar]]...[[/ar]] single-line and multi-line Arabic blocks', () => {
  const sample = [
    'คำอธิบายภาษาไทย',
    '[[ar]]بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ[[/ar]]',
    '[[ar]]\nالْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ\nالرَّحْمَنِ الرَّحِيمِ\n[[/ar]]',
  ].join('\n\n');

  const blocks = parseArticleContent(sample);
  const arBlocks = blocks.filter((b) => b.type === 'arabic');
  assert.equal(arBlocks.length, 2);
  if (arBlocks[0].type === 'arabic' && arBlocks[1].type === 'arabic') {
    assert.equal(arBlocks[0].text, 'بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ');
    assert.match(arBlocks[1].text, /الْحَمْدُ لِلَّهِ/);
    assert.match(arBlocks[1].text, /الرَّحْمَنِ الرَّحِيمِ/);
  }
});

test('CustomArticle preserves original source attribution fields through draft storage and export/import', () => {
  const store = new Map<string, string>();
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    const art: CustomArticle = {
      ...createNewDraftArticle(),
      id: 'src-art-1',
      title: 'บทความเปรียบเทียบต้นฉบับ',
      content: 'เนื้อหาที่แก้คำผิดแล้ว [[q:12:1]]',
      sourceName: 'เว็บต้นทางตัวอย่าง',
      sourceUrl: 'https://example.com/article',
      editedNote: 'แก้คำสะกดและแทรกอายะฮ์',
      originalContent: 'เนื้อหาต้นฉบับเดิมก่อนแก้ไข',
    };
    upsertDraftArticle(art);
    const loaded = loadDraftArticles()[0];
    assert.equal(loaded.sourceName, 'เว็บต้นทางตัวอย่าง');
    assert.equal(loaded.sourceUrl, 'https://example.com/article');
    assert.equal(loaded.editedNote, 'แก้คำสะกดและแทรกอายะฮ์');
    assert.equal(loaded.originalContent, 'เนื้อหาต้นฉบับเดิมก่อนแก้ไข');

    const exported = buildArticlesExportPayload([], loadDraftArticles());
    const reimported = parseImportedArticlesJson(JSON.stringify(exported))[0];
    assert.equal(reimported.sourceName, 'เว็บต้นทางตัวอย่าง');
    assert.equal(reimported.originalContent, 'เนื้อหาต้นฉบับเดิมก่อนแก้ไข');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('ibn-kathir-overrides.json and tafsirOverrides helpers work cleanly', () => {
  assert.equal(fs.existsSync(TAFSIR_OVERRIDES_PATH), true, 'ibn-kathir-overrides.json must exist');
  const rawFile = JSON.parse(fs.readFileSync(TAFSIR_OVERRIDES_PATH, 'utf8')) as {
    version: number;
    updatedAt: string;
    overrides: Record<string, unknown>;
  };
  assert.equal(typeof rawFile.version, 'number');
  assert.equal(typeof rawFile.overrides, 'object');

  const blocks: TafsirContentBlock[] = [
    { type: 'heading', text: 'หัวข้อบทนำ' },
    { type: 'arabic', text: 'بِسْمِ اللَّهِ' },
    { type: 'paragraph', text: 'ข้อความอธิบาย' },
    { type: 'list-item', text: 'ข้อย่อย' },
    { type: 'footnote', text: 'เชิงอรรถ' },
  ];
  const editable = tafsirBlocksToEditableText(blocks);
  assert.match(editable, /## หัวข้อบทนำ/);
  assert.match(editable, /\[\[ar\]\]\nبِسْمِ اللَّهِ\n\[\[\/ar\]\]/);
  assert.match(editable, /- ข้อย่อย/);
  assert.match(editable, /> เชิงอรรถ/);

  assert.equal(TAFSIR_OVERRIDES_STORAGE_KEY, 'noorpath_tafsir_overrides');

  const store = new Map<string, string>();
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    const published: Record<string, TafsirItemOverride> = {
      'article:ibn-kathir-intro': {
        itemKey: 'article:ibn-kathir-intro',
        content: 'เวอร์ชันเผยแพร่',
        sourceName: 'almustofasite',
        updatedAt: 100,
      },
    };

    upsertLocalTafsirOverride({
      itemKey: 'ayah:yusuf-1',
      content: 'แก้ไขคำผิด [[q:12:1]]',
      sourceName: 'almustofasite',
      sourceUrl: 'https://almustofasite.example/yusuf-1',
      editedNote: 'แทรกอายะฮ์และแก้คำสะกด',
      updatedAt: 200,
    });

    const local = loadLocalTafsirOverrides();
    assert.ok(local['ayah:yusuf-1']);

    const merged = mergeTafsirOverrides(published, local);
    assert.equal(merged['article:ibn-kathir-intro'].isLocal, false);
    assert.equal(merged['ayah:yusuf-1'].isLocal, true);

    const exported = buildTafsirOverridesExportPayload(published, local);
    assert.equal(Object.keys(exported.overrides).length, 2);
    assert.equal('isLocal' in exported.overrides['ayah:yusuf-1'], false);

    const afterDelete = deleteLocalTafsirOverride('ayah:yusuf-1');
    assert.equal(afterDelete['ayah:yusuf-1'], undefined);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('textReplace helpers replace เราะซูล -> รอซูล cleanly and preserve embedded data:image URLs', () => {
  const sample =
    'ท่านเราะซูล ﷺ สอนว่า...\n![ภาพ](data:image/jpeg;base64,ABCเราะซูลXYZ)\nเราะซูลของอัลลอฮ์และเราะซูลทุกท่าน';

  assert.equal(countTextOccurrences(sample, ''), 0);
  assert.equal(countTextOccurrences(sample, 'เราะซูล'), 3);

  const first = replaceFirstOccurrence(sample, 'เราะซูล', 'รอซูล');
  assert.equal(first.replaced, true);
  assert.equal(countTextOccurrences(first.result, 'เราะซูล'), 2);
  assert.equal(countTextOccurrences(first.result, 'รอซูล'), 1);

  const all = replaceAllOccurrences(sample, 'เราะซูล', 'รอซูล');
  assert.equal(all.count, 3);
  assert.equal(countTextOccurrences(all.result, 'เราะซูล'), 0);
  assert.equal(countTextOccurrences(all.result, 'รอซูล'), 3);
  assert.match(all.result, /data:image\/jpeg;base64,ABCเราะซูลXYZ/);

  const emptySafe = replaceAllOccurrences(sample, '', 'รอซูล');
  assert.equal(emptySafe.count, 0);
  assert.equal(emptySafe.result, sample);
});

test('islamicSymbols catalog uses single-character Unicode ligatures and tokenizeInlineIslamicText isolates them cleanly for iPad', () => {
  for (const sym of ISLAMIC_SPECIAL_SYMBOLS) {
    assert.equal(/[()]/.test(sym.display), false, `${sym.id} display still contains parentheses`);
    assert.equal(/[()]/.test(sym.insertText), false, `${sym.id} insertText still contains parentheses`);
  }

  const byId = new Map(ISLAMIC_SPECIAL_SYMBOLS.map((s) => [s.id, s]));
  assert.equal(byId.get('subhanahu-wa-taala')?.insertText, '\uFDFE');
  assert.equal(byId.get('tabaraka-wa-taala')?.insertText, '\uFD4E');
  assert.equal(byId.get('azza-wa-jall')?.insertText, '\uFDFF');
  assert.equal(byId.get('taala')?.insertText, 'تَعَالَىٰ');
  assert.equal(Boolean(byId.get('taala')?.isSymbolGlyph), false);
  assert.equal(byId.get('ra-m')?.insertText, '\uFD41');
  assert.equal(byId.get('ra-f')?.insertText, '\uFD42');
  assert.equal(byId.get('ra-dual')?.insertText, '\uFD44');
  assert.equal(byId.get('ra-pl')?.insertText, '\uFD43');
  assert.equal(byId.get('ra-fpl')?.insertText, '\uFD45');
  assert.equal(byId.get('rahimahu-allah')?.insertText, '\uFD40');
  assert.equal(byId.get('rahimahum-allah')?.insertText, '\uFD4F');
  assert.equal(byId.get('alayhi-salam')?.insertText, '\uFD47');
  assert.equal(byId.get('alayha-salam')?.insertText, '\uFD4D');
  assert.equal(byId.get('alayhima-salam')?.insertText, '\uFD49');
  assert.equal(byId.get('alayhim-salam')?.insertText, '\uFD48');
  assert.equal(byId.get('pbuh-glyph')?.insertText, '\uFDFA');

  const line =
    'อัลลอฮ์ \uFDFE และ \uFD4E และ \uFDFF ตรัสว่า ท่านนบี \uFDFA ท่านอบูบักร \uFD41 ท่านหญิงอาอิชะฮ์ \uFD42 อิบนุอับบาส \uFD44 อัลลอฮ์ تَعَالَىٰ ทรงเมตตา';
  const tokens = tokenizeInlineIslamicText(line);

  const symbols = tokens.filter((t) => t.kind === 'symbol').map((t) => t.text);
  const arabicRuns = tokens.filter((t) => t.kind === 'arabic-inline').map((t) => t.text);
  assert.deepEqual(symbols, ['\uFDFE', '\uFD4E', '\uFDFF', '\uFDFA', '\uFD41', '\uFD42', '\uFD44']);
  assert.deepEqual(arabicRuns, ['تَعَالَىٰ']);

  const legacyLine = 'อัลลอฮ์ (تَعَالَى) ตรัสว่า';
  const legacyTokens = tokenizeInlineIslamicText(legacyLine).filter((t) => t.kind === 'arabic-inline');
  assert.equal(legacyTokens.length, 1);
  assert.equal(legacyTokens[0].text, '(تَعَالَى)');

  // Verify iPad Safari font fallback setup in index.html & src/index.css
  const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  const indexCss = fs.readFileSync(path.join(ROOT_DIR, 'src', 'index.css'), 'utf8');
  assert.ok(indexHtml.includes('font-family: "IslamicHonorifics"'));
  assert.ok(indexHtml.includes('unicode-range: U+FD40-FD4F, U+FDF2, U+FDFA-FDFF'));
  assert.ok(indexCss.includes('font-weight: 400;'));
  assert.match(indexCss, /textarea,\s*input\s*\{/);
});

test('all 114 local surah JSONs have zero space-preceded Quranic waqf marks and helper works', () => {
  assert.equal(cleanQuranArabicMarks('عِوَجَا ۜ'), 'عِوَجَاۜ');
  assert.equal(cleanQuranArabicMarks('أَفْوَٰهِهِمْ ۚ إِن'), 'أَفْوَٰهِهِمْۚ إِن');
  assert.equal(toArabicIndicDigits(18), '١٨');
  assert.equal(toArabicIndicDigits(105), '١٠٥');

  const strayWaqfRe = /\s+[\u06D6-\u06DC]/;
  for (let s = 1; s <= 114; s += 1) {
    const surahPath = path.join(ROOT_DIR, 'public', 'data', 'quran', `surah-${s}.json`);
    const payload = JSON.parse(fs.readFileSync(surahPath, 'utf8')) as {
      ayahs: Array<{ number: number; arabic: string; words?: string[] }>;
    };
    for (const a of payload.ayahs) {
      assert.equal(
        strayWaqfRe.test(a.arabic),
        false,
        `surah-${s}.json ayah ${a.number} still has space before waqf mark`
      );
      if (Array.isArray(a.words)) {
        for (const w of a.words) {
          assert.equal(
            strayWaqfRe.test(w),
            false,
            `surah-${s}.json ayah ${a.number} word still has space before waqf mark`
          );
        }
      }
    }
  }
});

test('parseArticleContent supports [[align:left|center|right]] blocks and nested shortcodes', () => {
  const sample = [
    '[[align:center]]\nหัวข้อกลาง\n[[q:18:1-5]]\n[[/align]]',
    '[[align:right]]ชิดขวา [[h:nawawi40:1]][[/align]]',
    '[[align:left]]ชิดซ้าย[[/align]]',
  ].join('\n\n');

  const blocks = parseArticleContent(sample);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'aligned');
  assert.equal(blocks[1].type, 'aligned');
  assert.equal(blocks[2].type, 'aligned');

  if (blocks[0].type === 'aligned' && blocks[1].type === 'aligned' && blocks[2].type === 'aligned') {
    assert.equal(blocks[0].align, 'center');
    assert.equal(blocks[0].blocks.length, 2);
    assert.equal(blocks[1].align, 'right');
    assert.equal(blocks[2].align, 'left');
  }

  assert.deepEqual(extractQuranSurahsFromBlocks(blocks), [18]);
  assert.deepEqual(hasHadithRefs(blocks), { nawawi40: true, hadeethenc: false });
});

test('parseArticleContent and formatQuranShortcode support partial-ayah word slices [[q:15:87:0:5]]', () => {
  assert.equal(formatQuranShortcode(15, 87, 87, 0, 5), '[[q:15:87:0:5]]');
  assert.equal(formatQuranShortcode(15, 87, 87), '[[q:15:87]]');

  const sample = 'ข้อความนำ [[q:15:87:0:5]]\n\n[[q:2:255:0:9]]\n\n[[q:15:87:5:5]]';
  const blocks = parseArticleContent(sample);

  const qRefs = blocks.filter((b) => b.type === 'quran-ref');
  assert.equal(qRefs.length, 2);
  if (qRefs[0].type === 'quran-ref' && qRefs[1].type === 'quran-ref') {
    assert.equal(qRefs[0].surah, 15);
    assert.equal(qRefs[0].fromAyah, 87);
    assert.equal(qRefs[0].toAyah, 87);
    assert.equal(qRefs[0].startWord, 0);
    assert.equal(qRefs[0].endWord, 5);

    assert.equal(qRefs[1].surah, 2);
    assert.equal(qRefs[1].fromAyah, 255);
    assert.equal(qRefs[1].startWord, 0);
    assert.equal(qRefs[1].endWord, 9);
  }

  // Invalid slice endWord <= startWord stays plain paragraph
  assert.equal(blocks[blocks.length - 1].type, 'paragraph');
  assert.deepEqual(extractQuranSurahsFromBlocks(blocks), [2, 15]);
});

test('cleanPlainArabicForSelect strips Quranic annotation marks from Surah 8 Ayah 24', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const surah8Path = path.resolve(__dirname, '../public/data/quran/surah-8.json');
  const surah8 = JSON.parse(fs.readFileSync(surah8Path, 'utf8')) as {
    ayahs: Array<{ number: number; arabic: string; words: string[] }>;
  };
  const ayah24 = surah8.ayahs.find((a) => a.number === 24);
  assert.ok(ayah24);

  const cleaned = cleanPlainArabicForSelect(ayah24.arabic);
  assert.equal(/[\u06D6-\u06ED]/.test(cleaned), false);
  assert.match(cleaned, /ءَامَنُوا/);
  assert.match(cleaned, /يُحْيِيكُمْ/);

  for (const w of ayah24.words) {
    const cleanedWord = cleanPlainArabicForSelect(w);
    assert.equal(/[\u06D6-\u06ED]/.test(cleanedWord), false);
  }
});

test('resolveQuranRefQcfItems resolves full, multi-ayah, and partial QCF V2 glyphs', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const qcfPath = path.resolve(__dirname, '../public/data/mushaf-qcf-v2.json');
  const qcfPages = JSON.parse(fs.readFileSync(qcfPath, 'utf8')) as QcfPageData[];
  const ayahIndex = buildQcfAyahIndex(qcfPages);

  // Full single ayah: 8:24 -> 20 non-end words + 1 end glyph = 21 glyphs on page 179
  const res824 = resolveQuranRefQcfItems(8, [{ number: 24 }], ayahIndex);
  assert.equal(res824.items.length, 1);
  assert.equal(res824.items[0].words.length, 21);
  assert.equal(res824.items[0].words[20].isEnd, 1);
  assert.equal(res824.items[0].showLeadingEllipsis, false);
  assert.equal(res824.items[0].showTrailingEllipsis, false);
  assert.deepEqual(res824.neededPages, [179]);

  // Multi-ayah range: 18:1-5
  const res18 = resolveQuranRefQcfItems(
    18,
    [{ number: 1 }, { number: 2 }, { number: 3 }, { number: 4 }, { number: 5 }],
    ayahIndex
  );
  assert.equal(res18.items.length, 5);
  assert.equal(res18.items[0].words.at(-1)?.isEnd, 1);
  assert.equal(res18.items[4].words.at(-1)?.isEnd, 1);
  assert.ok(res18.neededPages.length >= 1);

  // Partial word slice: 15:87:0:5 -> 5 non-end words, trailing ellipsis, no end glyph
  const res1587 = resolveQuranRefQcfItems(15, [{ number: 87 }], ayahIndex, 0, 5);
  assert.equal(res1587.items.length, 1);
  assert.equal(res1587.items[0].words.length, 5);
  assert.equal(res1587.items[0].words.some((w) => w.isEnd === 1), false);
  assert.equal(res1587.items[0].showLeadingEllipsis, false);
  assert.equal(res1587.items[0].showTrailingEllipsis, true);
});

test('segmentThaiWords and sliceThaiTranslation cut Thai text with accurate ellipses', () => {
  const sample = 'โอ้บรรดาผู้ศรัทธาทั้งหลาย จงตอบรับอัลลอฮ์และเราะซูลเถิด';
  const segs = segmentThaiWords(sample);
  assert.ok(segs.length >= 6);

  // Start at 0, end before length -> trailing ellipsis only
  const head = sliceThaiTranslation(sample, 0, 3, segs);
  assert.equal(head.startsWith('... '), false);
  assert.equal(head.endsWith(' ...'), true);
  assert.match(head, /^โอ้/);

  // Start > 0, end < length -> both ellipses
  const mid = sliceThaiTranslation(sample, 1, 4, segs);
  assert.equal(mid.startsWith('... '), true);
  assert.equal(mid.endsWith(' ...'), true);

  // Start > 0, end === length -> leading ellipsis only
  const tail = sliceThaiTranslation(sample, 2, segs.length, segs);
  assert.equal(tail.startsWith('... '), true);
  assert.equal(tail.endsWith(' ...'), false);

  // Full range -> no ellipses
  const full = sliceThaiTranslation(sample, 0, segs.length, segs);
  assert.equal(full, sample);
});

test('formatQuranShortcode and parseArticleContent support customThai payload with brackets', () => {
  const code1 = formatQuranShortcode(
    15,
    87,
    87,
    0,
    5,
    'และโดยแน่นอน เราได้ประทาน [อายะฮ์] เจ็ดประการแก่เจ้า ...'
  );
  assert.equal(
    code1,
    '[[q:15:87:0:5|และโดยแน่นอน เราได้ประทาน [อายะฮ์] เจ็ดประการแก่เจ้า ...]]'
  );

  const code2 = formatQuranShortcode(8, 24, 24, undefined, undefined, 'โอ้บรรดาผู้ศรัทธา ...');
  assert.equal(code2, '[[q:8:24|โอ้บรรดาผู้ศรัทธา ...]]');

  // Standalone lines + inline multiple shortcodes on one line
  const doc = [
    code1,
    `นำหน้า ${code2} ต่อด้วย [[q:1:1|ด้วยพระนามของอัลลอฮ์ ...]] จบ`,
  ].join('\n\n');

  const blocks = parseArticleContent(doc);
  const qRefs = blocks.filter((b) => b.type === 'quran-ref');
  assert.equal(qRefs.length, 3);
  if (
    qRefs[0].type === 'quran-ref' &&
    qRefs[1].type === 'quran-ref' &&
    qRefs[2].type === 'quran-ref'
  ) {
    assert.equal(qRefs[0].surah, 15);
    assert.equal(qRefs[0].startWord, 0);
    assert.equal(qRefs[0].endWord, 5);
    assert.equal(qRefs[0].customThai, 'และโดยแน่นอน เราได้ประทาน [อายะฮ์] เจ็ดประการแก่เจ้า ...');

    assert.equal(qRefs[1].surah, 8);
    assert.equal(qRefs[1].fromAyah, 24);
    assert.equal(qRefs[1].customThai, 'โอ้บรรดาผู้ศรัทธา ...');

    assert.equal(qRefs[2].surah, 1);
    assert.equal(qRefs[2].customThai, 'ด้วยพระนามของอัลลอฮ์ ...');
  }
});

test('normalizeCustomArticle preserves groups/sections and public/data/articles.json has merged Isnad series', () => {
  const sample = normalizeCustomArticle({
    id: 'multi-1',
    title: 'บทความหลัก',
    content: 'เนื้อหารวม',
    sections: [
      { id: 's1', title: 'ตอนที่ 1', subtitle: 'บทนำ', content: '## หัวข้อ\n\nข้อความตอน 1' },
      { id: '', title: 'invalid', content: 'skip' },
      { id: 's2', title: 'ตอนที่ 2', content: 'ข้อความตอน 2' },
    ],
  });
  assert.ok(sample);
  assert.equal(isSeriesArticle(sample), true);
  assert.equal(countArticleSubArticles(sample), 2);
  assert.equal(sample.sections?.length, 2);
  assert.equal(sample.sections?.[0].id, 's1');
  assert.equal(sample.sections?.[0].subtitle, 'บทนำ');
  assert.equal(sample.sections?.[1].id, 's2');
  assert.equal(getArticleGroups(sample).length, 1);

  const grouped = normalizeCustomArticle({
    id: 'series-1',
    title: 'ซีรีย์ตัวอย่าง',
    content: '',
    groups: [
      {
        id: 'g1',
        title: 'บทนำ',
        description: 'คำอธิบายหมวด',
        sourceName: 'แหล่งอ้างอิง',
        sourceUrl: 'https://example.com/g1',
        sections: [{ id: 'sec-1', title: 'ตอน 1', content: 'เนื้อหาตอน 1' }],
      },
      { id: '', title: 'invalid group', sections: [] },
    ],
  });
  assert.ok(grouped);
  assert.equal(isSeriesArticle(grouped), true);
  assert.equal(grouped.groups?.length, 1);
  assert.equal(countArticleSubArticles(grouped), 1);
  assert.equal(normalizeArticleGroup({ id: 'empty', title: '', sections: [] }), null);

  const raw = JSON.parse(fs.readFileSync(ARTICLES_JSON_PATH, 'utf8')) as {
    articles: unknown[];
  };
  assert.equal(raw.articles.length, 1);
  const normalizedList = raw.articles
    .map(normalizeCustomArticle)
    .filter((a): a is NonNullable<typeof a> => a !== null);
  assert.equal(normalizedList.length, 1);

  const mergedSeries = normalizedList[0];
  assert.equal(mergedSeries.id, 'isnad-series');
  assert.equal(mergedSeries.title, 'สายรายงานในอิสลาม: ระบบอิสนาด (الإسناد)');
  assert.equal(mergedSeries.groups?.length, 2);
  assert.equal(countArticleSubArticles(mergedSeries), 12);

  const g1 = mergedSeries.groups![0];
  const g2 = mergedSeries.groups![1];
  assert.equal(g1.id, 'isnad-and-hadith-methodology');
  assert.equal(g1.sections.length, 7);
  assert.equal(g2.id, 'isnad-system-historical-methodology');
  assert.equal(g2.sections.length, 5);
  assert.equal(g2.sourceUrl, 'https://onlyonetruthislam.vercel.app/methodology');

  for (const grp of mergedSeries.groups!) {
    for (const sec of grp.sections) {
      assert.ok(sec.id.length > 0);
      assert.ok(sec.title.length > 0);
      assert.equal(sec.content.includes('****'), false);
      assert.equal(sec.content.includes('** **'), false);
      assert.equal(sec.content.includes('|'), false);
      for (const line of sec.content.split('\n')) {
        assert.equal(line.replace(/\*\*/g, '').includes('*'), false);
        assert.equal((line.match(/\*\*/g) ?? []).length % 2, 0);
      }
      const blocks = parseArticleContent(sec.content);
      assert.ok(blocks.length > 0, `section ${sec.id} should produce blocks`);
    }
  }
});

test('upsertDraftArticle and JSON export/import round-trip series articles with groups', () => {
  const store = new Map<string, string>();
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    const seriesArt: CustomArticle = {
      ...createNewDraftArticle(),
      id: 'series-draft-1',
      title: 'ชุดบทความตัฟซีร',
      content: '',
      groups: [
        {
          id: 'grp-intro',
          title: 'บทนำ',
          description: 'ภาพรวมของเรื่อง',
          sourceName: 'เว็บต้นทาง',
          sourceUrl: 'https://example.com/intro',
          sections: [
            { id: 's1', title: 'ตอนที่ 1', subtitle: 'ปฐมบท', content: '## เกริ่นนำ\n\nเนื้อหา 1' },
          ],
        },
        {
          id: 'grp-surah',
          title: 'ซูเราะฮ์อัล-ฟาติฮะฮ์',
          sections: [
            { id: 's2', title: 'อายะฮ์ที่ 1', content: '[[q:1:1]]' },
          ],
        },
      ],
    };

    upsertDraftArticle(seriesArt);
    const loaded = loadDraftArticles();
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].groups?.length, 2);
    assert.equal(loaded[0].sections, undefined);
    assert.equal(loaded[0].groups?.[0].sourceUrl, 'https://example.com/intro');
    assert.equal(countArticleSubArticles(loaded[0]), 2);

    const exported = buildArticlesExportPayload([], loaded);
    const parsed = parseImportedArticlesJson(JSON.stringify(exported));
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].groups?.length, 2);
    assert.equal(parsed[0].groups?.[1].sections[0].content, '[[q:1:1]]');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('articleEditorFormat helpers apply headings/lists/quotes/blocks without placeholders', () => {
  const placeholders = ['หัวข้อใหญ่', 'หัวข้อย่อย', 'ข้อความอ้างอิง', '- รายการ', 'النص العربي'];

  // Empty document: H2 inserts only "## " and places cursor after it
  const h2Empty = applyLinePrefixFormat('', 0, 0, '## ');
  assert.equal(h2Empty.content, '## ');
  assert.equal(h2Empty.selectionStart, 3);
  assert.equal(h2Empty.selectionEnd, 3);

  // Mid-line cursor: prefixes current line cleanly and preserves relative cursor offset
  const doc = 'บรรทัดแรก\nบรรทัดที่สอง\nบรรทัดที่สาม';
  const cursorInLine2 = doc.indexOf('ที่สอง');
  const h3Mid = applyLinePrefixFormat(doc, cursorInLine2, cursorInLine2, '### ');
  assert.equal(h3Mid.content, 'บรรทัดแรก\n### บรรทัดที่สอง\nบรรทัดที่สาม');
  assert.equal(h3Mid.selectionStart, cursorInLine2 + 4);

  // Switch ### -> ## on same line without duplicating hashes
  const switchToH2 = applyLinePrefixFormat(
    h3Mid.content,
    h3Mid.selectionStart,
    h3Mid.selectionEnd,
    '## '
  );
  assert.equal(switchToH2.content, 'บรรทัดแรก\n## บรรทัดที่สอง\nบรรทัดที่สาม');

  // Toggle ## off
  const toggleOff = applyLinePrefixFormat(
    switchToH2.content,
    switchToH2.selectionStart,
    switchToH2.selectionEnd,
    '## '
  );
  assert.equal(toggleOff.content, doc);

  // Multi-line selection with list and blockquote
  const selStart = doc.indexOf('บรรทัดที่สอง');
  const selEnd = doc.length;
  const listRes = applyLinePrefixFormat(doc, selStart, selEnd, '- ');
  assert.equal(listRes.content, 'บรรทัดแรก\n- บรรทัดที่สอง\n- บรรทัดที่สาม');

  const quoteRes = applyLinePrefixFormat(doc, selStart, selEnd, '> ');
  assert.equal(quoteRes.content, 'บรรทัดแรก\n> บรรทัดที่สอง\n> บรรทัดที่สาม');

  // Block wrap with empty selection puts cursor between tags with zero placeholder text
  const arEmpty = applyBlockWrapFormat('ข้อความก่อนหน้า', 7, 7, '[[ar]]', '[[/ar]]');
  assert.equal(arEmpty.content, 'ข้อความ\n[[ar]]\n\n[[/ar]]\nก่อนหน้า');
  assert.equal(arEmpty.selectionStart, arEmpty.selectionEnd);
  assert.equal(arEmpty.content.slice(0, arEmpty.selectionStart).endsWith('[[ar]]\n'), true);
  assert.equal(arEmpty.content.slice(arEmpty.selectionEnd).startsWith('\n[[/ar]]'), true);

  // Block wrap with selection wraps selected text
  const alignSel = applyBlockWrapFormat('หนึ่ง\nกลาง\nสาม', 6, 10, '[[align:center]]', '[[/align]]');
  assert.equal(alignSel.content, 'หนึ่ง\n[[align:center]]\nกลาง\n[[/align]]\nสาม');
  assert.equal(alignSel.content.slice(alignSel.selectionStart, alignSel.selectionEnd), 'กลาง');

  // Snippet insertion
  const snip = insertSnippetAtSelection('ก่อนหลัง', 4, 4, ' [[q:1:1]] ');
  assert.equal(snip.content, 'ก่อน [[q:1:1]] หลัง');
  assert.equal(snip.selectionStart, 15);

  for (const res of [h2Empty, h3Mid, switchToH2, listRes, quoteRes, arEmpty, alignSel]) {
    for (const bad of placeholders) {
      assert.equal(res.content.includes(bad), false, `unexpected placeholder "${bad}" found`);
    }
  }
});

test('ArticleStudioView and TafsirView remove placeholder strings and preserve editor scroll/selection', () => {
  const studioSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'articles', 'ArticleStudioView.tsx'),
    'utf8'
  );
  const tafsirSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'tafsir', 'TafsirView.tsx'),
    'utf8'
  );

  for (const [name, src] of [
    ['ArticleStudioView.tsx', studioSrc],
    ['TafsirView.tsx', tafsirSrc],
  ] as const) {
    assert.equal(src.includes('หัวข้อใหญ่'), false, `${name} must not insert หัวข้อใหญ่`);
    assert.equal(src.includes('หัวข้อย่อย'), false, `${name} must not insert หัวข้อย่อย`);
    assert.equal(src.includes('ข้อความอ้างอิง'), false, `${name} must not insert ข้อความอ้างอิง`);
    assert.equal(src.includes("'- รายการ'"), false, `${name} must not insert - รายการ`);
    assert.equal(src.includes('النص العربي'), false, `${name} must not insert النص العربي`);

    assert.ok(src.includes('applyLinePrefixFormat'), `${name} should use applyLinePrefixFormat`);
    assert.ok(src.includes('applyBlockWrapFormat'), `${name} should use applyBlockWrapFormat`);
    assert.ok(src.includes('preventScroll: true'), `${name} should focus with preventScroll: true`);
    assert.ok(src.includes('scrollTop'), `${name} should preserve textarea scrollTop`);
    assert.ok(src.includes('onMouseDown='), `${name} toolbar buttons should prevent blur onMouseDown`);
  }
});
