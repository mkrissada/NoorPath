# NoorPath — คลังอัลกุรอาน ท่องจำ และฮะดีษ

เว็บแอปส่วนตัวแบบ Static PWA สำหรับอ่าน ศึกษา ท่องจำอัลกุรอาน ฟังเสียงอ่าน ศึกษาหะดีษ อัซการ และบันทึกการเรียนรู้ศาสนา (Awamm+) รองรับการใช้งานบน iPad, มือถือ และคอมพิวเตอร์ พร้อมระบบซิงก์ข้อมูลส่วนตัวข้ามอุปกรณ์ผ่าน Google Sheets

---

## ฟีเจอร์หลัก

- **แดชบอร์ดภาพรวม (Dashboard)**
  - ปฏิทินกิจกรรมรายเดือนแบบรวม 3 เสาหลัก (กุรอาน, อัซการ, Awamm+) พร้อมระดับความเข้มสี
  - กราฟความสม่ำเสมอ 14 วัน (สลับดูคะแนนรวม 0–120, กุรอาน, อัซการ และ Awamm+)
  - ติดตามสถิติการอ่าน ความคืบหน้าคอตัม (Khatm) และค้นหาทั่วทั้งแอป (Global Search)
- **อ่านอัลกุรอาน (Reader & Mushaf)**
  - โหมด **Reader** พร้อมคำแปลภาษาไทย (`th_kfgqpc`, `th_rowwad`), คำแปลภาษาอังกฤษ (`en_saheeh`, `en_rowwad`, `en_hilali_khan`) และตัฟซีร (`th_mokhtasar`, `th_ibn_kathir`)
  - โหมด **Mushaf** แสดงผลแบบต่อเนื่องรายซูเราะฮ์ด้วยฟอนต์ QCF V2 ครบ 604 หน้า หรือแบบ Uthmani
  - เครื่องเล่นเสียงอ่านอัลกุรอาน พร้อมระบบเล่นต่อและรองรับคลิปเสียง/YouTube Recitations
  - บุ๊กมาร์ก (รองรับทั้งอายะฮ์เดี่ยวและหลายอายะฮ์) และบันทึกโน้ตส่วนตัวรายอายะฮ์ (`QuranNote`)
- **คลังบทความ & ตัฟซีร (Articles & Tafsir)**
  - อ่านบทความหลายหัวข้อย่อย พร้อมชอร์ตโค้ดอ้างอิงอัลกุรอาน หะดีษ และข้อความภาษาอาหรับ
  - Article Studio สำหรับสร้างและแก้ไขร่างบทความส่วนตัว
- **ท่องจำ (Hifz)**
  - ติดตามสถานะท่องจำ (`กำลังฝึก`, `ทบทวน`, `จำแม่น`) ครอบคลุมทั้งอัลกุรอาน หะดีษ และอัซการ
  - เครื่องมือฝึกท่องจำแบบซ่อนคำ (Word Masker)
- **หะดีษ (Hadith)**
  - รวมหะดีษนะวะวีย์ 40 (42 บท) และ HadeethEnc (846 บท) พร้อมหะดีษเพิ่มเติม
  - ค้นหาภาษาอาหรับแบบไม่สนสระ, แยกส่วนสะนัด/มัตน์/ตัครีจญ์ และเรียงลำดับบทที่ยังไม่อ่าน
- **อัซการ (Athkar)**
  - หมวดอัซการเช้า–เย็น และดุอาอ์จากอัลกุรอาน พร้อมตัวนับรอบและการทำเครื่องหมายจบบท
  - เชื่อมโยงสถานะท่องจำและยอดการอ่านอายะฮ์กับหมวดอัลกุรอาน และซิงก์ยอดรายวันแบบบวกรวมข้ามอุปกรณ์
- **Awamm+ & การบริจาค (Awamm+ & Donations)**
  - บันทึกการเรียนศาสนา (บรรยายสด, คอร์สออนไลน์แบบรายตอนและรายเซสชัน, อ่านหนังสือ, ทบทวนหลังเรียนจบ)
  - ติดตามการบริจาคและเป้าหมายการออม
- **ซิงก์ข้อมูลส่วนตัวข้ามอุปกรณ์ & สำรองข้อมูล (Sync & Backup)**
  - ซิงก์ข้อมูลฟรีผ่าน Google Sheets (Apps Script) โดยเก็บสถิติรายวันแยกตามอุปกรณ์ (`dailyByDevice`, `athkarDaily`, `athkarRead`) แล้วนำมาบวกรวมกัน พร้อมระบบ LWW และ Tombstones
  - รองรับการ Export / Import ไฟล์สำรองข้อมูล `.json` (ไม่รวม Web App URL และ Token เพื่อความปลอดภัย)
- **ธีมและการแสดงผล**
  - รองรับ 3 ธีม (`parchment`, `light`, `night`), โหมดเต็มจอ และปรับขนาดฟอนต์อาหรับ/ไทย/มุศหัฟได้

---

## เทคโนโลยีที่ใช้

- **Frontend:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, Lucide React
- **PWA:** `vite-plugin-pwa` (self-destroying service worker สำหรับแคชเบราว์เซอร์ปกติ)
- **Testing:** Node.js built-in test runner (`node --test`)
- **Cloud Sync (ทางเลือก):** Google Sheets + Google Apps Script ([`apps-script/Code.gs`](apps-script/Code.gs))

---

## การติดตั้งและรันพัฒนา

### สิ่งที่ต้องมี
- Node.js 22 ขึ้นไป (แนะนำให้ตรงกับ workflow CI)

### คำสั่งใช้งาน
```bash
# ติดตั้ง dependencies
npm install

# รันเซิร์ฟเวอร์พัฒนา (Vite)
npm run dev

# รันชุดทดสอบทั้งหมด
npm test

# ตรวจสอบ TypeScript และ build สำหรับ production (dist/)
npm run build

# พรีวิวไฟล์ที่ build แล้ว (127.0.0.1:4173)
npm run preview

# เตรียม/สร้างชุดข้อมูล (ต้องใช้ Python)
npm run prepare-data
```

---

## โครงสร้างโปรเจกต์

```text
NoorPath/
├── apps-script/
│   └── Code.gs                  # สคริปต์ Google Apps Script สำหรับซิงก์ข้ามอุปกรณ์
├── docs/
│   └── SYNC_SETUP.md            # คู่มือตั้งค่าซิงก์ด้วย Google Sheets
├── public/
│   ├── data/                    # ข้อมูลอัลกุรอาน, ตัฟซีร, หะดีษ, อัซการ, บทความ, เสียง
│   ├── fonts/                   # ฟอนต์อาหรับ และ qcf-v2 (604 หน้า)
│   └── icons/                   # ไอคอน PWA และ Apple Touch Icon
├── scripts/                     # สคริปต์ Python สำหรับเตรียมและตรวจสอบชุดข้อมูล
├── src/
│   ├── components/              # UI ของแต่ละแท็บ (dashboard, reader, mushaf, hifz, hadith, athkar, awamm, settings ฯลฯ)
│   ├── context/                 # AppContext และ AudioContext
│   ├── lib/                     # ตรรกะสถิติ, คะแนนรายวัน, ซิงก์, storage, ค้นหา, ตัวจัดการเสียง
│   └── types/                   # TypeScript types & models
├── tests/                       # ชุดทดสอบหน่วยย่อย (*.test.ts)
├── .github/workflows/
│   └── deploy-dist.yml          # GitHub Actions สำหรับเทสต์, build และ deploy ขึ้น GitHub Pages
├── index.html
├── package.json
└── vite.config.ts
```

---

## การตั้งค่าซิงก์ข้ามอุปกรณ์ (Google Sheets Sync)

NoorPath ใช้ Google Sheet ส่วนตัวของคุณเป็นฐานข้อมูลกลางสำหรับซิงก์ข้อมูลระหว่าง iPad, มือถือ และคอมพิวเตอร์ สามารถดูขั้นตอนการตั้งค่าอย่างละเอียดได้ที่ [`docs/SYNC_SETUP.md`](docs/SYNC_SETUP.md) และโค้ดฝั่งเซิร์ฟเวอร์ที่ [`apps-script/Code.gs`](apps-script/Code.gs)

---

## การ Deploy (GitHub Pages)

โปรเจกต์ตั้งค่า GitHub Actions ไว้ที่ [`.github/workflows/deploy-dist.yml`](.github/workflows/deploy-dist.yml):
- ทำงานอัตโนมัติเมื่อ push ขึ้น branch `main` หรือสั่งรันเองผ่านแท็บ Actions (`workflow_dispatch`)
- ขั้นตอนจะรัน `npm ci` → `npm test` → `npm run build` แล้วอัปโหลดโฟลเดอร์ `./dist` ขึ้น GitHub Pages
