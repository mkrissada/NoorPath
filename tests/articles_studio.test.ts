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
} from '../src/lib/articleShortcodes.ts';
import {
  DRAFT_ARTICLES_STORAGE_KEY,
  buildArticlesExportPayload,
  createNewDraftArticle,
  deleteDraftArticle,
  loadDraftArticles,
  mergePublishedAndDraftArticles,
  parseImportedArticlesJson,
  saveDraftArticles,
  upsertDraftArticle,
} from '../src/lib/articles.ts';
import type { CustomArticle } from '../src/types/models.ts';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTICLES_JSON_PATH = path.join(ROOT_DIR, 'public', 'data', 'articles.json');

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
