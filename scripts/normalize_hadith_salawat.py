"""Normalize all Thai & Arabic salawat variants (e.g. ศ็อลลัลลอฮุอะลัยฮิวะซัลลัม,
ศ็อลลัลลอฮุอะลัยฮิวะสัลลัม, صلى الله عليه وسلم) to the ﷺ symbol across NoorPath
Hadith datasets.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
HADITH_DIR = ROOT_DIR / "public" / "data" / "hadith"

SALAWAT_CORE = (
    r"ص[\u064b-\u065f\u0670\u0640]*ل[\u064b-\u065f\u0670\u0640]*[ىي][\u064b-\u065f\u0670\u0640]*"
    r"(?:\s+[ٱا]?ل[\u064b-\u065f\u0670\u0640]*ل[\u064b-\u065f\u0670\u0640]*[هة][\u064b-\u065f\u0670\u0640]*)?"
    r"\s+ع[\u064b-\u065f\u0670\u0640]*ل[\u064b-\u065f\u0670\u0640]*ي[\u064b-\u065f\u0670\u0640]*ه[\u064b-\u065f\u0670\u0640]*"
    r"(?:\s+و[\u064b-\u065f\u0670\u0640]*\s*آل[\u064b-\u065f\u0670\u0640]*ه[\u064b-\u065f\u0670\u0640]*)?"
    r"\s+و[\u064b-\u065f\u0670\u0640]*\s*س[\u064b-\u065f\u0670\u0640]*ل[\u064b-\u065f\u0670\u0640]*م[\u064b-\u065f\u0670\u0640]*"
)
SALAWAT_AR_RE = re.compile(
    rf"(?:\(\s*{SALAWAT_CORE}\s*\)|[-–—]\s*{SALAWAT_CORE}\s*[-–—]|{SALAWAT_CORE})"
)

THAI_SALAWAT_CORE = (
    r"(?:ศ็?อล|ซ็?อล|ส็?อล|ศ๊อล|ศ็ล|ศ็ฮล|ษ็อล)"
    r"[\u0E00-\u0E7F \t\-]{5,42}?"
    r"(?:วะ|วั|สะ|วอะ)?[สซ]ัลลัม"
)
THAI_SALAWAT_RE = re.compile(
    rf"(?:\(\s*{THAI_SALAWAT_CORE}\s*\)|\[\s*{THAI_SALAWAT_CORE}\s*\]|{THAI_SALAWAT_CORE})"
)


def _clean_salawat_spacing(text: str, is_arabic: bool = False) -> str:
    out = re.sub(r"[ \t]*ﷺ[ \t]*", " ﷺ ", text)
    out = re.sub(r" {2,}", " ", out)
    if is_arabic:
        out = re.sub(r" ([،.؛:؟!\)»\}])", r"\1", out)
        out = re.sub(r"([\(«\{]) ", r"\1", out)
    else:
        out = re.sub(r" ([)\]}”’\",.:;!?])", r"\1", out)
        out = re.sub(r"([(\[{“‘]) ", r"\1", out)
        # Also clean trailing space before newline
        out = re.sub(r"[ \t]+\n", "\n", out)
        out = re.sub(r"\n[ \t]+", "\n", out)
    return out.strip()


def normalize_arabic_salawat(text: str) -> str:
    if not text:
        return ""
    out = SALAWAT_AR_RE.sub(" ﷺ ", text)
    return _clean_salawat_spacing(out, is_arabic=True)


def normalize_thai_salawat(text: str) -> str:
    if not text:
        return ""
    out = SALAWAT_AR_RE.sub(" ﷺ ", text)
    out = THAI_SALAWAT_RE.sub(" ﷺ ", out)
    return _clean_salawat_spacing(out, is_arabic=False)


def normalize_hadeethenc_th() -> tuple[int, int]:
    path = HADITH_DIR / "hadeethenc_th.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    ar_replaced = 0
    th_replaced = 0

    for cat in data.get("categories", []):
        title = cat.get("title") or ""
        if title:
            new_title = normalize_thai_salawat(title)
            if new_title != title:
                th_replaced += len(THAI_SALAWAT_RE.findall(title))
                cat["title"] = new_title

    for h in data.get("hadeeths", []):
        ar = h.get("hadeeth_ar") or ""
        if ar:
            cnt = len(SALAWAT_AR_RE.findall(ar))
            new_ar = normalize_arabic_salawat(ar)
            if new_ar != ar:
                ar_replaced += cnt
                h["hadeeth_ar"] = new_ar

        for field in ["title", "hadeeth", "grade", "attribution", "explanation", "reference"]:
            val = h.get(field) or ""
            if val:
                cnt = len(THAI_SALAWAT_RE.findall(val)) + len(SALAWAT_AR_RE.findall(val))
                new_val = normalize_thai_salawat(val)
                if new_val != val:
                    th_replaced += max(cnt, 1)
                    h[field] = new_val

        hints = h.get("hints") or []
        if hints:
            new_hints = []
            for hint in hints:
                cnt = len(THAI_SALAWAT_RE.findall(hint)) + len(SALAWAT_AR_RE.findall(hint))
                new_hint = normalize_thai_salawat(hint)
                if new_hint != hint:
                    th_replaced += max(cnt, 1)
                new_hints.append(new_hint)
            h["hints"] = new_hints

    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return ar_replaced, th_replaced


def normalize_list_dataset(filename: str, compact: bool) -> tuple[int, int]:
    path = HADITH_DIR / filename
    if not path.exists():
        return 0, 0
    items = json.loads(path.read_text(encoding="utf-8"))
    ar_replaced = 0
    th_replaced = 0

    for item in items:
        ar = item.get("arabic") or ""
        if ar:
            cnt = len(SALAWAT_AR_RE.findall(ar))
            new_ar = normalize_arabic_salawat(ar)
            if new_ar != ar:
                ar_replaced += cnt
                item["arabic"] = new_ar
                if "words" in item:
                    item["words"] = [w for w in new_ar.split() if w]

        for field in ["titleTh", "thaiText", "explanationTh", "benefitsTh", "gradeTh", "takhrijTh", "previewTh"]:
            val = item.get(field) or ""
            if val:
                cnt = len(THAI_SALAWAT_RE.findall(val)) + len(SALAWAT_AR_RE.findall(val))
                new_val = normalize_thai_salawat(val)
                if new_val != val:
                    th_replaced += max(cnt, 1)
                    item[field] = new_val

    if compact:
        path.write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    else:
        path.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    return ar_replaced, th_replaced


def verify_no_leftovers() -> None:
    leftover_thai_re = re.compile(r"(?:ศ็?อล|ซ็?อล|ส็?อล|ศ็ล|ศ็ฮล|ษ็อล)ล[ัา]ลลอ")
    for fname in ["hadeethenc_th.json", "nawawi40.json", "hadeethenc-full.json", "hadeethenc-index.json"]:
        p = HADITH_DIR / fname
        raw_text = p.read_text(encoding="utf-8")
        thai_left = leftover_thai_re.findall(raw_text)
        data = json.loads(raw_text)
        unexpected = []
        records = data.get("hadeeths", []) if isinstance(data, dict) else data
        for rec in records:
            rid = rec.get("id")
            for k, v in rec.items():
                if k == "typo_fixes":
                    continue
                s = "\n".join(v) if isinstance(v, list) else str(v or "")
                for m in leftover_thai_re.finditer(s):
                    ctx = s[max(0, m.start() - 5):min(len(s), m.end() + 35)]
                    if rid == "5403" and "ศ็อลลัลลอฮุอะลัยฮิ (การสดุดี" in ctx:
                        continue
                    if rid == "3417" and ("อะลัยฮิมัสสะลาม" in ctx or "อะลัยฮิมัสซะลาม" in ctx):
                        continue
                    unexpected.append((rid, k, ctx))
                if k in ("hadeeth_ar", "arabic"):
                    stripped = re.sub(r"[\u064b-\u065f\u0670\u0640]", "", s)
                    if "صلى الله عليه وسلم" in stripped or "صلى عليه وسلم" in stripped:
                        unexpected.append((rid, k, stripped[:120]))
        print(f"[Verify] {fname}: raw thai matches={len(thai_left)}, unexpected leftovers={len(unexpected)}")
        for u in unexpected[:10]:
            print("  UNEXPECTED:", u)


def rebuild_hadeethenc_index_previews() -> int:
    full_path = HADITH_DIR / "hadeethenc-full.json"
    idx_path = HADITH_DIR / "hadeethenc-index.json"
    if not full_path.exists() or not idx_path.exists():
        return 0
    full_items = json.loads(full_path.read_text(encoding="utf-8"))
    by_id = {str(x["id"]): x for x in full_items}
    idx_items = json.loads(idx_path.read_text(encoding="utf-8"))
    updated = 0
    for item in idx_items:
        src = by_id.get(str(item["id"]))
        if not src:
            continue
        thai_preview = str(src.get("thaiText") or "")
        new_preview = (thai_preview[:140] + "…") if len(thai_preview) > 140 else thai_preview
        if item.get("previewTh") != new_preview:
            item["previewTh"] = new_preview
            updated += 1
    idx_path.write_text(
        json.dumps(idx_items, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return updated


def main() -> None:
    ar1, th1 = normalize_hadeethenc_th()
    print(f"[hadeethenc_th.json] Arabic salawat -> ﷺ: {ar1}, Thai salawat -> ﷺ: {th1}")

    ar2, th2 = normalize_list_dataset("nawawi40.json", compact=False)
    print(f"[nawawi40.json] Arabic salawat -> ﷺ: {ar2}, Thai salawat -> ﷺ: {th2}")

    ar3, th3 = normalize_list_dataset("hadeethenc-full.json", compact=True)
    print(f"[hadeethenc-full.json] Arabic salawat -> ﷺ: {ar3}, Thai salawat -> ﷺ: {th3}")

    ar4, th4 = normalize_list_dataset("hadeethenc-index.json", compact=True)
    rebuilt = rebuild_hadeethenc_index_previews()
    print(f"[hadeethenc-index.json] Arabic salawat -> ﷺ: {ar4}, Thai salawat -> ﷺ: {th4}, rebuilt previews: {rebuilt}")

    verify_no_leftovers()


if __name__ == "__main__":
    main()
