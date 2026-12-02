"""Scan public/data/hadith/hadeethenc_th.json for Arabic-to-Thai transliteration typos (ห→ฮ / ส→ซ)
and store non-destructive `typo_fixes` annotations without modifying any original text fields.
"""
from __future__ import annotations

import json
import re
from collections import defaultdict
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT_DIR / "public" / "data" / "hadith" / "hadeethenc_th.json"

# (wrong, correct, rule_label)
TYPO_RULES: list[tuple[str, str, str]] = [
    # ห→ฮ and ห→ฮ, ส→ซ
    ("หะดีษ", "ฮะดีษ", "ห→ฮ"),
    ("หะซัน", "ฮะซัน", "ห→ฮ"),
    ("หะสัน", "ฮะซัน", "ห→ฮ, ส→ซ"),
    ("หะร็อม", "ฮะร็อม", "ห→ฮ"),
    ("หะรอม", "ฮะรอม", "ห→ฮ"),
    ("หะลาล", "ฮะลาล", "ห→ฮ"),
    ("หะดัษ", "ฮะดัษ", "ห→ฮ"),
    ("หะญัร", "ฮะญัร", "ห→ฮ"),
    ("หะกีม", "ฮะกีม", "ห→ฮ"),
    ("หะศีบ", "ฮะศีบ", "ห→ฮ"),
    ("หะมิดะฮ์", "ฮะมิดะฮ์", "ห→ฮ"),
    ("หะมิดะฮุ", "ฮะมิดะฮุ", "ห→ฮ"),
    ("หะมิดะฮฺ", "ฮะมิดะฮฺ", "ห→ฮ"),
    ("มุหัมหมัด", "มุฮัมมัด", "ห→ฮ"),
    ("มุหัมมัด", "มุฮัมมัด", "ห→ฮ"),
    ("มูหัมมัด", "มุฮัมมัด", "ห→ฮ"),
    ("มุหัมมะดัน", "มุฮัมมะดัน", "ห→ฮ"),
    ("อัลหัมดุ", "อัลฮัมดุ", "ห→ฮ"),
    ("กัลหัมด์", "กัลฮัมด์", "ห→ฮ"),
    ("ฮุลหัมด์", "ฮุลฮัมด์", "ห→ฮ"),
    ("หัมซะฮ์", "ฮัมซะฮ์", "ห→ฮ"),
    ("หัมรออฺ", "ฮัมรออฺ", "ห→ฮ"),
    ("หัมรออ์", "ฮัมรออ์", "ห→ฮ"),
    ("ซุบหาน", "ซุบฮาน", "ห→ฮ"),
    ("สุบหาน", "ซุบฮาน", "ห→ฮ, ส→ซ"),
    ("เศาะหาบะฮฺ", "เศาะฮาบะฮฺ", "ห→ฮ"),
    ("เศาะหาบะฮ์", "เศาะฮาบะฮ์", "ห→ฮ"),
    ("ศาะหาบะฮฺ", "ศาะฮาบะฮฺ", "ห→ฮ"),
    ("ศาะหาบะฮ์", "ศาะฮาบะฮ์", "ห→ฮ"),
    ("ฟาติหะฮ์", "ฟาติฮะฮ์", "ห→ฮ"),
    ("ฟาติหะฮฺ", "ฟาติฮะฮฺ", "ห→ฮ"),
    ("หัจญ์", "ฮัจญ์", "ห→ฮ"),
    ("ซุลหิจญะฮ์", "ซุลฮิจญะฮ์", "ห→ฮ"),
    ("อัลหิจร์", "อัลฮิจร์", "ห→ฮ"),
    ("อัลหิจรฺ", "อัลฮิจรฺ", "ห→ฮ"),
    ("หิกมะฮ์", "ฮิกมะฮ์", "ห→ฮ"),
    ("หิกมะฮฺ", "ฮิกมะฮฺ", "ห→ฮ"),
    ("หุก่ม", "ฮุก่ม", "ห→ฮ"),
    ("หุกุม", "ฮุกุม", "ห→ฮ"),
    ("หุซัยฟะฮ์", "ฮุซัยฟะฮ์", "ห→ฮ"),
    ("หุซัยฟะห์", "ฮุซัยฟะห์", "ห→ฮ"),
    ("หุศ็อยน์", "ฮุศ็อยน์", "ห→ฮ"),
    ("หุจญะฮฺ", "ฮุจญะฮฺ", "ห→ฮ"),
    ("หุจญะฮ์", "ฮุจญะฮ์", "ห→ฮ"),
    ("หุดัยบียะฮ์", "ฮุดัยบียะฮ์", "ห→ฮ"),
    ("หิญาซ", "ฮิญาซ", "ห→ฮ"),
    ("ยัรหะมุ", "ยัรฮะมุ", "ห→ฮ"),
    ("เราะหิมะ", "เราะฮิมะ", "ห→ฮ"),
    ("เราะหีม", "เราะฮีม", "ห→ฮ"),
    ("มุศหัฟ", "มุศฮัฟ", "ห→ฮ"),
    ("ตะหัลลุล", "ตะฮัลลุล", "ห→ฮ"),
    ("มะหัรฺ", "มะฮัรฺ", "ห→ฮ"),
    ("มุหัรร็อม", "มุฮัรร็อม", "ห→ฮ"),
    ("มุหัรรอม", "มุฮัรรอม", "ห→ฮ"),
    ("อุหุด", "อุฮุด", "ห→ฮ"),
    ("อิสหาก", "อิสฮาก", "ห→ฮ"),
    ("ญะหันนัม", "ญะฮันนัม", "ห→ฮ"),
    ("จญะหันนัม", "ญะฮันนัม", "ห→ฮ"),
    ("อัลญะหีม", "อัลญะฮีม", "ห→ฮ"),
    ("หาริษะฮ์", "ฮาริษะฮ์", "ห→ฮ"),
    ("หาริษ", "ฮาริษ", "ห→ฮ"),
    ("ตะห์มีด", "ตะฮ์มีด", "ห→ฮ"),
    ("นบีนูห์", "นบีนูฮ์", "ห→ฮ"),
    ("นูห์", "นูฮ์", "ห→ฮ"),
    # ส→ซ
    ("วะสัลลัม", "วะซัลลัม", "ส→ซ"),
    ("วัสัลลัม", "วะซัลลัม", "ส→ซ"),
    ("สะสัลลัม", "วะซัลลัม", "ส→ซ"),
    ("วอะสัลลัม", "วะซัลลัม", "ส→ซ"),
    ("เราะสูล", "เราะซูล", "ส→ซ"),
    ("รอสูล", "รอซูล", "ส→ซ"),
    ("ระสูล", "ระซูล", "ส→ซ"),
    ("รอสุล", "รอซูล", "ส→ซ"),
    ("อะลัยฮิสสะลาม", "อะลัยฮิสซะลาม", "ส→ซ"),
    ("อลัยฮิสสะลาม", "อลัยฮิสซะลาม", "ส→ซ"),
    ("อะลัยฮิสสลาม", "อะลัยฮิสซะลาม", "ส→ซ"),
    ("อลัยฮิสสลาม", "อลัยฮิสซะลาม", "ส→ซ"),
    ("อะลัยฮิสลาม", "อะลัยฮิสซะลาม", "ส→ซ"),
    ("อะลัยฮิมัสสะลาม", "อะลัยฮิมัสซะลาม", "ส→ซ"),
    ("อะลัยฮิมัสสลาม", "อะลัยฮิมัสซะลาม", "ส→ซ"),
    ("อะลัยฮิมุสสลาม", "อะลัยฮิมุสซะลาม", "ส→ซ"),
    ("อะลัยฮิสะลาม", "อะลัยฮิซะลาม", "ส→ซ"),
    ("อัสสะลามุ", "อัสซะลามุ", "ส→ซ"),
    ("อัสสลาม", "อัสซะลาม", "ส→ซ"),
    ("วัสสะลาม", "วัสซะลาม", "ส→ซ"),
    ("อัสสามุ", "อัสซามุ", "ส→ซ"),
    ("สุญูด", "ซุญูด", "ส→ซ"),
    ("สุญุด", "ซุญุด", "ส→ซ"),
    ("สุนนะฮ์", "ซุนนะฮ์", "ส→ซ"),
    ("สุนนะฮฺ", "ซุนนะฮฺ", "ส→ซ"),
    ("สุนัต", "ซุนัต", "ส→ซ"),
    ("สุนัน", "ซุนัน", "ส→ซ"),
    ("สูเราะฮ์", "ซูเราะฮ์", "ส→ซ"),
    ("สูเราะฮฺ", "ซูเราะฮฺ", "ส→ซ"),
    ("สูเราะฮ", "ซูเราะฮ์", "ส→ซ"),
    ("สุบฮาน", "ซุบฮาน", "ส→ซ"),
    ("สุลัยมาน", "ซุลัยมาน", "ส→ซ"),
    ("สุไลมาน", "ซุลัยมาน", "ส→ซ"),
    ("อบูสะอีด", "อบูซะอีด", "ส→ซ"),
    ("สะอีด", "ซะอีด", "ส→ซ"),
    ("สะอัด", "ซะอัด", "ส→ซ"),
    ("สะลามะฮ์", "ซะลามะฮ์", "ส→ซ"),
    ("สะลาม", "ซะลาม", "ส→ซ"),
    ("สาลาม", "ซาลาม", "ส→ซ"),
    ("สะบะอ์", "ซะบะอ์", "ส→ซ"),
    ("สะดูม", "ซะดูม", "ส→ซ"),
    ("สะดุม", "ซะดุม", "ส→ซ"),
    ("สะลูล", "ซะลูล", "ส→ซ"),
    ("สะลิมะฮ์", "ซะลิมะฮ์", "ส→ซ"),
    ("อันนิสาอฺ", "อันนิซาอฺ", "ส→ซ"),
    ("อันนิสาอ์", "อันนิซาอ์", "ส→ซ"),
    ("อัมสัยนา", "อัมซัยนา", "ส→ซ"),
    ("นัฟสี", "นัฟซี", "ส→ซ"),
    ("ยะสะอฺ", "ยะซะอฺ", "ส→ซ"),
    ("สุวาอฺ", "ซุวาอฺ", "ส→ซ"),
    ("สิจญีน", "ซิจญีน", "ส→ซ"),
    ("อัลอะสัด", "อัลอะซัด", "ส→ซ"),
]

# Longest-first ordering prevents double-counting overlapping terms
SORTED_RULES = sorted(TYPO_RULES, key=lambda r: len(r[0]), reverse=True)
RULE_BY_WRONG: dict[str, tuple[str, str]] = {w: (c, lbl) for w, c, lbl in SORTED_RULES}
SCAN_RE = re.compile("|".join(re.escape(w) for w, _, _ in SORTED_RULES))

HADITH_TEXT_FIELDS = [
    "title",
    "hadeeth",
    "grade",
    "attribution",
    "explanation",
    "hints",
    "reference",
]

PRESERVED_HADITH_FIELDS = [
    "id",
    "category_ids",
    "title",
    "hadeeth",
    "hadeeth_ar",
    "attribution",
    "grade",
    "explanation",
    "hints",
    "reference",
]


def scan_record_fields(field_texts: list[tuple[str, str]]) -> list[dict[str, object]]:
    counts: dict[str, int] = defaultdict(int)
    fields_map: dict[str, list[str]] = defaultdict(list)

    for field_name, text in field_texts:
        if not text:
            continue
        for match in SCAN_RE.finditer(text):
            wrong = match.group(0)
            counts[wrong] += 1
            if field_name not in fields_map[wrong]:
                fields_map[wrong].append(field_name)

    fixes: list[dict[str, object]] = []
    for wrong, cnt in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        correct, rule_label = RULE_BY_WRONG[wrong]
        fixes.append(
            {
                "from": wrong,
                "to": correct,
                "rule": rule_label,
                "fields": fields_map[wrong],
                "count": cnt,
            }
        )
    return fixes


def main() -> None:
    raw = json.loads(DATA_PATH.read_text(encoding="utf-8"))

    # Snapshot original text fields to guarantee zero modification
    cat_snapshot = [
        (str(c.get("id")), c.get("title"), c.get("hadeeths_count"), c.get("parent_id"))
        for c in raw.get("categories", [])
    ]
    hadith_snapshot = [
        tuple(h.get(k) for k in PRESERVED_HADITH_FIELDS)
        for h in raw.get("hadeeths", [])
    ]

    cat_fix_count = 0
    for cat in raw.get("categories", []):
        fixes = scan_record_fields([("title", str(cat.get("title") or ""))])
        cat["typo_fixes"] = fixes
        if fixes:
            cat_fix_count += 1

    hadiths_with_fixes = 0
    total_occurrences = 0
    term_totals: dict[tuple[str, str, str], int] = defaultdict(int)

    for h in raw.get("hadeeths", []):
        field_texts: list[tuple[str, str]] = []
        for field_name in HADITH_TEXT_FIELDS:
            val = h.get(field_name)
            if isinstance(val, list):
                joined = "\n".join(str(x) for x in val if x)
                field_texts.append((field_name, joined))
            elif isinstance(val, str) and val:
                field_texts.append((field_name, val))
        fixes = scan_record_fields(field_texts)
        h["typo_fixes"] = fixes
        if fixes:
            hadiths_with_fixes += 1
            for fx in fixes:
                cnt = int(fx["count"])
                total_occurrences += cnt
                term_totals[(str(fx["from"]), str(fx["to"]), str(fx["rule"]))] += cnt

    # Assert every preserved field is identical
    assert cat_snapshot == [
        (str(c.get("id")), c.get("title"), c.get("hadeeths_count"), c.get("parent_id"))
        for c in raw.get("categories", [])
    ], "Category original fields were altered!"
    assert hadith_snapshot == [
        tuple(h.get(k) for k in PRESERVED_HADITH_FIELDS)
        for h in raw.get("hadeeths", [])
    ], "Hadith original fields were altered!"

    DATA_PATH.write_text(
        json.dumps(raw, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(
        f"Scanned {len(raw.get('categories', []))} categories ({cat_fix_count} with typo_fixes) "
        f"and {len(raw.get('hadeeths', []))} hadiths ({hadiths_with_fixes} with typo_fixes, "
        f"{total_occurrences} total occurrences)."
    )
    print("Top matched terms:")
    for (w, c, rule), cnt in sorted(term_totals.items(), key=lambda kv: -kv[1])[:25]:
        print(f"  {cnt:4d}x  {w} -> {c} [{rule}]")


if __name__ == "__main__":
    main()
