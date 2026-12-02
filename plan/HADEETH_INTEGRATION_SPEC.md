# Task Specification: Integrate HadeethEnc Thai Database into NoorPath

## 1. Project Context & Architecture
- **App Name:** NoorPath (Offline-first Islamic Web App optimized for iPad & Mobile).
- **Existing Structure:** `index.html`, `assets/`, `data/`, `fonts/`, `icons/`, `manifest.webmanifest`, `sw.js` (and `dist/` build/deploy folder if applicable).
- **Goal:** Add a complete, fast, offline-first **Hadeeth (หะดีษ)** section using the pre-bundled dataset at `data/hadeethenc_th.json`, matching the existing UI/UX design system and typography of NoorPath.

---

## 2. Data Schema Reference (`public/data/hadith/hadeethenc_th.json`)
The JSON file is already generated and stored at `data/hadeethenc_th.json` with the following structure:
```json
{
  "source": "HadeethEnc.com",
  "language": "th",
  "updated_at": "YYYY-MM-DD",
  "categories": [
    {
      "id": "1",
      "title": "ชื่อหมวดหมู่ภาษาไทย",
      "hadeeths_count": "120",
      "parent_id": null
    }
  ],
  "hadeeths": [
    {
      "id": "2962",
      "category_ids": ["14"],
      "title": "หัวข้อหะดีษ",
      "hadeeth": "คำแปลหะดีษภาษาไทย (ห้ามแก้ไขข้อความต้นฉบับ)",
      "hadeeth_ar": "ตัวบทหะดีษภาษาอาหรับ",
      "attribution": "ผู้บันทึกหะดีษ",
      "grade": "ระดับความน่าเชื่อถือ",
      "explanation": "คำอธิบายหะดีษภาษาไทย",
      "hints": ["ข้อคิด 1", "ข้อคิด 2"],
      "reference": "เลขอ้างอิงในหนังสือต้นฉบับ",
      "app_notes": ["หมายเหตุเพิ่มเติมจากผู้พัฒนา (อาจเป็นอาเรย์ว่าง [] หรือมีข้อความ)"]
    }
  ]
}