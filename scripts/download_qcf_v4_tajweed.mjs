import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'fonts', 'qcf-v4');

const URL_TEMPLATES = [
  (p) => `https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/p${p}.woff2`,
  (p) => `https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4-tajweed/woff2/p${p}.woff2`,
];

function isValidWoff2File(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 500) return false;
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(4);
      fs.readSync(fd, buf, 0, 4, 0);
      return buf.toString('ascii') === 'wOF2';
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

async function fetchWithRetry(url, retries = 3) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NoorPathQcfV4Downloader/1.0',
        },
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500 || buf.subarray(0, 4).toString('ascii') !== 'wOF2') {
        throw new Error('Invalid wOF2 payload');
      }
      return buf;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw lastErr;
}

async function downloadPage(page) {
  const target = path.join(OUT_DIR, `p${page}.woff2`);
  if (isValidWoff2File(target)) {
    return { page, size: fs.statSync(target).size, isNew: false };
  }
  let lastErr;
  for (const makeUrl of URL_TEMPLATES) {
    try {
      const buf = await fetchWithRetry(makeUrl(page), 3);
      fs.writeFileSync(target, buf);
      return { page, size: buf.length, isNew: true };
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Failed page ${page}: ${lastErr?.message ?? lastErr}`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const pages = Array.from({ length: 604 }, (_, i) => i + 1);
  const concurrency = 12;
  let index = 0;
  let completed = 0;
  let newlyDownloaded = 0;
  let totalBytes = 0;

  async function worker() {
    while (index < pages.length) {
      const p = pages[index++];
      const res = await downloadPage(p);
      totalBytes += res.size;
      if (res.isNew) newlyDownloaded++;
      completed++;
      if (completed % 100 === 0 || completed === 604) {
        console.log(
          `[QCF-V4] ${completed}/604 pages ready (new: ${newlyDownloaded}, total: ${(totalBytes / 1024 / 1024).toFixed(2)} MB)`
        );
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
