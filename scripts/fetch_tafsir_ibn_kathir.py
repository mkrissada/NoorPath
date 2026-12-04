"""Fetch and structure Thai Tafsir Ibn Kathir from almustofasite.wordpress.com."""
from __future__ import annotations

import html as html_lib
import json
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT_DIR / "scripts" / ".cache" / "ibn_kathir_wp"
OUT_PATH = ROOT_DIR / "public" / "data" / "tafsir" / "ibn-kathir-th.json"

SITE = "almustofasite.wordpress.com"
API_BASE = f"https://public-api.wordpress.com/rest/v1.1/sites/{SITE}"
SOURCE_URL = (
    "https://almustofasite.wordpress.com/"
    "%E0%B8%95%E0%B8%B1%E0%B8%9F%E0%B8%8B%E0%B8%B5%E0%B8%A3%E0%B8%BA-"
    "%E0%B8%AD%E0%B8%B4%E0%B8%9A%E0%B8%99%E0%B8%B8%E0%B8%81%E0%B8%B0%E0%B8%A9%E0%B8%B5%E0%B8%A3%E0%B8%BA/"
)
CATEGORY_NAME = "ตัฟซีรฺอิบนุกะษีรฺ"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NoorPathTafsirFetcher/1.0"
}

ARTICLE_SPECS: list[dict[str, Any]] = [
    {
        "id": "site-overview",
        "wpId": 262,
        "categoryId": "intro",
        "order": 1,
        "titleTh": "รู้จักตัฟซีร และตัฟซีรอิบนุกะษีร",
        "subtitleTh": "บทนำภาพรวมเกี่ยวกับศาสตร์ตัฟซีรและตำราตัฟซีรของอะฮ์ลุสซุนนะฮ์",
        "isOverviewPage": True,
    },
    {
        "id": "ibn-kathir-intro",
        "wpId": 5412,
        "categoryId": "intro",
        "order": 2,
        "titleTh": "บทนำของอิบนุกะษีร",
        "subtitleTh": "คำนำผู้ประพันธ์ อิมามอิบนุกะษีร ว่าด้วยความสำคัญของอัลกุรอาน",
    },
    {
        "id": "tafsir-methodology",
        "wpId": 5418,
        "categoryId": "intro",
        "order": 3,
        "titleTh": "วิธีอรรถาธิบายอัลกุรอาน",
        "subtitleTh": "หลักเกณฑ์และลำดับขั้นการอธิบายอัลกุรอานตามแนวทางสะลัฟ",
    },
    {
        "id": "pre-fatihah-intro",
        "wpId": 5423,
        "categoryId": "intro",
        "order": 4,
        "titleTh": "บทนำก่อนเข้าซูเราะฮ์อัล-ฟาติฮะฮ์",
        "subtitleTh": "จำนวนซูเราะฮ์ อายะฮ์ คำ และอักษรในอัลกุรอาน รวมถึงมักกียะฮ์-มะดะนียะฮ์",
    },
    {
        "id": "fatihah-overview",
        "wpId": 5432,
        "categoryId": "fatihah",
        "order": 5,
        "titleTh": "ซูเราะฮ์อัล-ฟาติฮะฮ์ (ชื่อเรียกและภาพรวม)",
        "subtitleTh": "ชื่อเรียกต่างๆ ของซูเราะฮ์อัล-ฟาติฮะฮ์ และข้อมูลพื้นฐานของซูเราะฮ์",
        "relatedSurah": 1,
    },
    {
        "id": "fatihah-virtues",
        "wpId": 5439,
        "categoryId": "fatihah",
        "order": 6,
        "titleTh": "ความประเสริฐของซูเราะฮ์อัล-ฟาติฮะฮ์",
        "subtitleTh": "รายงานหะดีษต่างๆ ว่าด้วยความประเสริฐของอัล-ฟาติฮะฮ์",
        "relatedSurah": 1,
    },
    {
        "id": "fatihah-hadith-notes",
        "wpId": 5438,
        "categoryId": "fatihah",
        "order": 7,
        "titleTh": "ความเห็นเกี่ยวกับหะดีษซูเราะฮ์อัล-ฟาติฮะฮ์",
        "subtitleTh": "การวินิจฉัยสถานะสายรายงานและรายละเอียดบทบัญญัติที่เกี่ยวข้อง",
        "relatedSurah": 1,
    },
    {
        "id": "istiadhah-tafsir",
        "wpId": 6046,
        "categoryId": "fatihah",
        "order": 8,
        "titleTh": "คำอรรถาธิบายเกี่ยวกับอัล-อิสติอาซะฮ์",
        "subtitleTh": "ความหมาย บทบัญญัติ และความสำคัญของการขอความคุ้มครองต่ออัลลอฮ์ก่อนอ่านอัลกุรอาน",
        "relatedSurah": 1,
    },
    {
        "id": "mulk-intro",
        "wpId": 41,
        "categoryId": "surah-intro",
        "order": 9,
        "titleTh": "บทนำและความประเสริฐ ซูเราะฮ์อัล-มุลก์",
        "subtitleTh": "ภาพรวมและความประเสริฐของซูเราะฮ์ที่ 67 (30 อายะฮ์)",
        "relatedSurah": 67,
    },
]

CATEGORIES = [
    {
        "id": "intro",
        "titleTh": "บทความ",
        "descriptionTh": "คำนำผู้ประพันธ์ วิธีอรรถาธิบายอัลกุรอาน และความรู้พื้นฐานก่อนเข้าสู่ตัฟซีร",
    },
    {
        "id": "fatihah",
        "titleTh": "ซูเราะฮ์อัล-ฟาติฮะฮ์",
        "descriptionTh": "ชื่อเรียก ความประเสริฐ หะดีษที่เกี่ยวข้อง และคำอธิบายการขอความคุ้มครอง (อัล-อิสติอาซะฮ์)",
    },
    {
        "id": "surah-intro",
        "titleTh": "บทนำและความประเสริฐของซูเราะฮ์",
        "descriptionTh": "บทนำและความประเสริฐเฉพาะซูเราะฮ์จากตัฟซีรอิบนุกะษีร",
    },
]

UNAVAILABLE_LINKS = [
    {
        "titleTh": "ความหมายของคำว่า “ซูเราะฮฺ”",
        "url": (
            "https://almustofasite.wordpress.com/2018/04/26/"
            "%e0%b8%95%e0%b8%b1%e0%b8%9f%e0%b8%8b%E0%B8%B5%E0%B8%A3%E0%B8%BA"
            "%e0%b8%ad%e0%b8%b4%e0%b8%9a%e0%b8%99%e0%b8%b8%e0%b8%81%e0%b8%b0"
            "%e0%b8%a9%e0%b8%b5%e0%b8%a3%e0%b8%ba-%e0%b8%84%e0%b8%a7%e0%b8%b2/"
        ),
        "reasonTh": "ลิงก์บนเว็บต้นทางไม่พบหน้า (HTTP 404 Not Found)",
    }
]


def fetch_json_cached(url: str, cache_path: Path, retries: int = 3) -> Any:
    if cache_path.exists() and cache_path.stat().st_size > 0:
        return json.loads(cache_path.read_text(encoding="utf-8"))
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode("utf-8")
            data = json.loads(raw)
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            return data
        except Exception as exc:
            last_err = exc
            time.sleep(0.8 * (attempt + 1))
    assert last_err is not None
    raise last_err


def clean_text_piece(text: str) -> str:
    if not text:
        return ""
    s = html_lib.unescape(text)
    s = (
        s.replace("\xa0", " ")
        .replace("\u200b", "")
        .replace("\ufeff", "")
        .replace("\x93", "“")
        .replace("\x94", "”")
        .replace("\x91", "‘")
        .replace("\x92", "’")
        .replace("\x96", "–")
        .replace("\x97", "—")
    )
    return s


def normalize_multiline(text: str) -> str:
    lines = []
    for raw_line in text.splitlines():
        line = re.sub(r"[ \t\r]+", " ", raw_line).strip()
        if line:
            lines.append(line)
    return "\n".join(lines).strip()


def arabic_ratio(text: str) -> float:
    arabic_chars = len(re.findall(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]", text))
    thai_chars = len(re.findall(r"[\u0E00-\u0E7F]", text))
    latin_chars = len(re.findall(r"[A-Za-z]", text))
    total = arabic_chars + thai_chars + latin_chars
    if total == 0:
        return 0.0
    return arabic_chars / total


def is_decorative_divider(text: str) -> bool:
    stripped = re.sub(r"[\s#*_\-–—•·]+", "", text)
    return len(stripped) == 0


class BlockHTMLParser(HTMLParser):
    """Convert WordPress HTML content into structured semantic blocks."""

    BLOCK_TAGS = ("p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "div")

    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.blocks: list[dict[str, str]] = []
        self._skip_depth = 0
        self._cur_tag: str | None = None
        self._cur_rtl = False
        self._strong_depth = 0
        self._buf: list[str] = []
        self._has_non_strong_text = False

    def _flush(self) -> None:
        raw = "".join(self._buf)
        self._buf.clear()
        tag = self._cur_tag
        rtl = self._cur_rtl
        only_strong = not self._has_non_strong_text
        self._cur_tag = None
        self._cur_rtl = False
        self._has_non_strong_text = False

        text = normalize_multiline(clean_text_piece(raw))
        if not text or is_decorative_divider(text):
            return

        # Skip WordPress share/footer boilerplate if ever present
        if text in {"แบ่งปันสิ่งนี้:", "ถูกใจ กำลังโหลด..."}:
            return

        if tag == "li":
            self.blocks.append({"type": "list-item", "text": text})
            return

        if re.match(r"^\[\d+\]\s*", text):
            self.blocks.append({"type": "footnote", "text": text})
            return

        if rtl or arabic_ratio(text) > 0.55:
            self.blocks.append({"type": "arabic", "text": text})
            return

        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.blocks.append({"type": "heading", "text": text})
            return

        if only_strong and len(text) < 110 and not text.startswith("["):
            self.blocks.append({"type": "heading", "text": text})
            return

        self.blocks.append({"type": "paragraph", "text": text})

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if tag in ("script", "style", "noscript", "svg"):
            self._skip_depth += 1
            return
        if self._skip_depth > 0:
            return

        if tag == "img":
            return

        if tag == "br":
            if self._cur_tag is not None:
                self._buf.append("\n")
            return

        if tag in ("strong", "b"):
            self._strong_depth += 1
            return

        if tag in self.BLOCK_TAGS:
            # Flush any pending outer text before opening a nested block
            if self._buf:
                self._flush()
            self._cur_tag = tag
            attr_dict = {k.lower(): (v or "") for k, v in attrs}
            self._cur_rtl = attr_dict.get("dir", "").lower() == "rtl" or (
                "text-align:right" in attr_dict.get("style", "").replace(" ", "").lower()
                and attr_dict.get("align", "").lower() == "right"
            )
            self._has_non_strong_text = False

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in ("script", "style", "noscript", "svg"):
            if self._skip_depth > 0:
                self._skip_depth -= 1
            return
        if self._skip_depth > 0:
            return

        if tag in ("strong", "b"):
            if self._strong_depth > 0:
                self._strong_depth -= 1
            return

        if tag in self.BLOCK_TAGS:
            self._flush()

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        cleaned = clean_text_piece(data)
        if not cleaned:
            return
        if self._cur_tag is None:
            self._cur_tag = "p"
            self._cur_rtl = False
            self._has_non_strong_text = False
        if cleaned.strip() and self._strong_depth == 0:
            self._has_non_strong_text = True
        self._buf.append(cleaned)

    def handle_entityref(self, name: str) -> None:
        self.handle_data(f"&{name};")

    def handle_charref(self, name: str) -> None:
        self.handle_data(f"&#{name};")

    def close(self) -> None:
        super().close()
        if self._buf:
            self._flush()


def parse_html_to_blocks(html_content: str, stop_before_index: bool = False) -> list[dict[str, str]]:
    working = html_content
    if stop_before_index:
        # Page 262 has a `# # #` separator before the index listing
        m = re.search(r"#\s*(?:&nbsp;|\xa0|\s)+#\s*(?:&nbsp;|\xa0|\s)+#", working)
        if m:
            working = working[: m.start()]
    parser = BlockHTMLParser()
    parser.feed(working)
    parser.close()

    blocks = parser.blocks
    if stop_before_index:
        trimmed: list[dict[str, str]] = []
        for b in blocks:
            if b["text"].strip() in {"ตัฟซีรฺ อิบนุกะษีรฺ", "ตัฟซีร อิบนุกะษีร"}:
                break
            trimmed.append(b)
        blocks = trimmed
    return blocks


def load_all_posts_in_category() -> list[dict[str, Any]]:
    encoded_cat = urllib.parse.quote(CATEGORY_NAME)
    list_cache = CACHE_DIR / "posts-category-list.json"
    if list_cache.exists() and list_cache.stat().st_size > 0:
        cached = json.loads(list_cache.read_text(encoding="utf-8"))
        if isinstance(cached, list) and len(cached) >= 59:
            return cached

    posts: list[dict[str, Any]] = []
    page = 1
    while True:
        url = (
            f"{API_BASE}/posts?category={encoded_cat}"
            f"&number=100&page={page}&fields=ID,title,URL,date,categories,content"
        )
        data = fetch_json_cached(url, CACHE_DIR / f"cat-page-{page}.json")
        batch = data.get("posts", [])
        if not batch:
            break
        posts.extend(batch)
        if len(posts) >= int(data.get("found", 0)):
            break
        page += 1

    # Fallback: paginate all posts and filter by category name if slug lookup returned fewer
    if len(posts) < 59:
        posts = []
        page = 1
        while True:
            url = (
                f"{API_BASE}/posts?number=100&page={page}"
                f"&fields=ID,title,URL,date,categories,content"
            )
            data = fetch_json_cached(url, CACHE_DIR / f"all-page-{page}.json")
            batch = data.get("posts", [])
            if not batch:
                break
            for p in batch:
                cats = p.get("categories") or {}
                if CATEGORY_NAME in cats:
                    posts.append(p)
            if page * 100 >= int(data.get("found", 0)):
                break
            page += 1

    list_cache.parent.mkdir(parents=True, exist_ok=True)
    list_cache.write_text(json.dumps(posts, ensure_ascii=False, indent=2), encoding="utf-8")
    return posts


def parse_ayah_post_meta(title: str) -> tuple[int, int, int] | None:
    clean_title = clean_text_piece(title)
    m_yusuf = re.search(r"12\.ยูซุฟ\s*\((\d+)(?:-(\d+))?\)", clean_title)
    if m_yusuf:
        a = int(m_yusuf.group(1))
        b = int(m_yusuf.group(2) or a)
        return (12, a, b)

    m_mulk = re.search(r"อัล-มุลกฺ\s*\((\d+)(?:-(\d+))?\)", clean_title)
    if m_mulk:
        a = int(m_mulk.group(1))
        b = int(m_mulk.group(2) or a)
        return (67, a, b)

    return None


def main() -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    page_262 = fetch_json_cached(
        f"{API_BASE}/posts/262?fields=ID,title,URL,date,content",
        CACHE_DIR / "page-262.json",
    )
    posts = load_all_posts_in_category()
    posts_by_id: dict[int, dict[str, Any]] = {int(p["ID"]): p for p in posts}

    articles: list[dict[str, Any]] = []
    article_wp_ids: set[int] = set()

    for spec in ARTICLE_SPECS:
        wp_id = int(spec["wpId"])
        article_wp_ids.add(wp_id)
        if spec.get("isOverviewPage"):
            src = page_262
            blocks = parse_html_to_blocks(src.get("content", ""), stop_before_index=True)
        else:
            src = posts_by_id.get(wp_id)
            if src is None:
                src = fetch_json_cached(
                    f"{API_BASE}/posts/{wp_id}?fields=ID,title,URL,date,content",
                    CACHE_DIR / f"post-{wp_id}.json",
                )
            blocks = parse_html_to_blocks(src.get("content", ""), stop_before_index=False)

        if not blocks:
            raise RuntimeError(f"Article wpId={wp_id} produced 0 blocks")

        article_obj: dict[str, Any] = {
            "id": spec["id"],
            "wpId": wp_id,
            "categoryId": spec["categoryId"],
            "order": spec["order"],
            "titleTh": spec["titleTh"],
            "subtitleTh": spec.get("subtitleTh", ""),
            "publishedAt": str(src.get("date", ""))[:10],
            "sourceUrl": str(src.get("URL", SOURCE_URL)),
            "blocks": blocks,
        }
        if "relatedSurah" in spec:
            article_obj["relatedSurah"] = int(spec["relatedSurah"])
        articles.append(article_obj)

    ayah_entries: list[dict[str, Any]] = []
    for p in posts:
        wp_id = int(p["ID"])
        if wp_id in article_wp_ids:
            continue
        parsed = parse_ayah_post_meta(str(p.get("title", "")))
        if not parsed:
            raise RuntimeError(f"Unclassified post in category: {wp_id} | {p.get('title')}")
        surah, from_ayah, to_ayah = parsed
        blocks = parse_html_to_blocks(str(p.get("content", "")), stop_before_index=False)
        if not blocks:
            raise RuntimeError(f"Ayah post wpId={wp_id} produced 0 blocks")

        ayah_label = f"{from_ayah}" if from_ayah == to_ayah else f"{from_ayah}–{to_ayah}"
        entry_id = f"s{surah}-a{from_ayah}" if from_ayah == to_ayah else f"s{surah}-a{from_ayah}-{to_ayah}"
        ayah_entries.append(
            {
                "id": entry_id,
                "wpId": wp_id,
                "surah": surah,
                "fromAyah": from_ayah,
                "toAyah": to_ayah,
                "ayahLabel": ayah_label,
                "titleTh": clean_text_piece(str(p.get("title", ""))).strip(),
                "publishedAt": str(p.get("date", ""))[:10],
                "sourceUrl": str(p.get("URL", SOURCE_URL)),
                "blocks": blocks,
            }
        )

    ayah_entries.sort(key=lambda e: (e["surah"], e["fromAyah"], e["toAyah"]))

    covered_pairs: set[tuple[int, int]] = set()
    covered_surahs_set: set[int] = set()
    for e in ayah_entries:
        covered_surahs_set.add(e["surah"])
        for a in range(e["fromAyah"], e["toAyah"] + 1):
            covered_pairs.add((e["surah"], a))

    dataset = {
        "version": 1,
        "sourceName": "คลังความรู้มุสลิม (Al-Mustofa Site)",
        "sourceUrl": SOURCE_URL,
        "fetchedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "unavailableLinks": UNAVAILABLE_LINKS,
        "coverage": {
            "totalArticles": len(articles),
            "totalAyahEntries": len(ayah_entries),
            "totalCoveredAyahs": len(covered_pairs),
            "coveredSurahs": sorted(covered_surahs_set),
        },
        "categories": CATEGORIES,
        "articles": articles,
        "ayahEntries": ayah_entries,
    }

    OUT_PATH.write_text(json.dumps(dataset, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size:,} bytes)")
    print(
        f"Articles={len(articles)}, AyahEntries={len(ayah_entries)}, "
        f"CoveredAyahs={len(covered_pairs)}, Surahs={sorted(covered_surahs_set)}"
    )


if __name__ == "__main__":
    main()
