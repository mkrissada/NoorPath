"""Download QCF V4 Tajweed COLRv1/CPAL 604-page fonts into public/fonts/qcf-v4."""
from __future__ import annotations

import argparse
import concurrent.futures
import time
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
QCF_V4_FONTS_DIR = ROOT_DIR / "public" / "fonts" / "qcf-v4"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NoorPathQcfV4Downloader/1.0"
}

QCF_V4_PAGE_URL_TEMPLATES = [
    "https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/p{page}.woff2",
    "https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4-tajweed/woff2/p{page}.woff2",
]


def _is_valid_woff2(path: Path) -> bool:
    if not path.exists() or path.stat().st_size < 500:
        return False
    with path.open("rb") as f:
        return f.read(4) == b"wOF2"


def _fetch_bytes(url: str, retries: int = 3) -> bytes:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=45) as resp:
                return resp.read()
        except Exception as exc:
            last_err = exc
            time.sleep(0.6 * (attempt + 1))
    assert last_err is not None
    raise last_err


def _fetch_with_fallbacks(urls: list[str]) -> bytes:
    last_err: Exception | None = None
    for u in urls:
        try:
            return _fetch_bytes(u, retries=3)
        except Exception as exc:
            last_err = exc
    assert last_err is not None
    raise last_err


def _download_single_page(page: int) -> tuple[int, int, bool]:
    target = QCF_V4_FONTS_DIR / f"p{page}.woff2"
    if _is_valid_woff2(target):
        return page, target.stat().st_size, False
    urls = [tpl.format(page=page) for tpl in QCF_V4_PAGE_URL_TEMPLATES]
    data = _fetch_with_fallbacks(urls)
    if data[:4] != b"wOF2":
        raise ValueError(f"Invalid wOFF2 header for page {page}")
    target.write_bytes(data)
    return page, len(data), True


def download_all_qcf_v4_fonts(workers: int = 12) -> None:
    QCF_V4_FONTS_DIR.mkdir(parents=True, exist_ok=True)
    total_bytes = 0
    newly_downloaded = 0
    completed = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(_download_single_page, p) for p in range(1, 605)]
        for fut in concurrent.futures.as_completed(futures):
            _, size, is_new = fut.result()
            total_bytes += size
            if is_new:
                newly_downloaded += 1
            completed += 1
            if completed % 100 == 0 or completed == 604:
                mb = total_bytes / (1024 * 1024)
                print(
                    f"[QCF-V4] {completed}/604 pages ready "
                    f"(new: {newly_downloaded}, total: {mb:.2f} MB)"
                )


def main() -> None:
    parser = argparse.ArgumentParser(description="Download QCF V4 Tajweed COLRv1 fonts.")
    parser.add_argument("--workers", type=int, default=12, help="Concurrent download threads")
    args = parser.parse_args()
    download_all_qcf_v4_fonts(workers=max(1, args.workers))


if __name__ == "__main__":
    main()
