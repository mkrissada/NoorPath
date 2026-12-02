import urllib.request
import json
import time
import os

BASE_URL = "https://hadeethenc.com/api/v1"
LANG = "th"
OUTPUT_FILE = os.path.join("data", "hadeethenc_th.json")

def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "NoorPath-DataFetcher/1.0"})
    with urllib.request.urlopen(req, timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))

def load_existing_notes(filepath):
    """ดึงหมายเหตุ (app_notes) เดิมที่เคยใส่ไว้ เพื่อป้องกันการถูกเขียนทับเมื่ออัปเดตข้อมูลใหม่"""
    if not os.path.exists(filepath):
        return {}
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            old_data = json.load(f)
            return {
                item["id"]: item.get("app_notes", [])
                for item in old_data.get("hadeeths", [])
                if item.get("app_notes")
            }
    except Exception:
        return {}

def main():
    os.makedirs("data", exist_ok=True)
    saved_notes = load_existing_notes(OUTPUT_FILE)
    print(f"พบหมายเหตุเดิมที่บันทึกไว้: {len(saved_notes)} รายการ")

    # 1. ดึงหมวดหมู่ทั้งหมด
    print("กำลังดึงรายการหมวดหมู่ภาษาไทย...")
    categories = fetch_json(f"{BASE_URL}/categories/list/?language={LANG}")
    
    # 2. รวบรวม ID หะดีษทั้งหมดจากทุกหมวดหมู่ (ป้องกันหะดีษซ้ำข้ามหมวด)
    hadeeth_map = {}
    for cat in categories:
        cat_id = cat["id"]
        page = 1
        while True:
            list_url = f"{BASE_URL}/hadeeths/list/?language={LANG}&category_id={cat_id}&page={page}&per_page=100"
            res = fetch_json(list_url)
            items = res.get("data", [])
            if not items:
                break
            
            for item in items:
                h_id = str(item["id"])
                if h_id not in hadeeth_map:
                    hadeeth_map[h_id] = {"category_ids": [cat_id]}
                elif cat_id not in hadeeth_map[h_id]["category_ids"]:
                    hadeeth_map[h_id]["category_ids"].append(cat_id)
            
            meta = res.get("meta", {})
            if page >= int(meta.get("last_page", 1)):
                break
            page += 1
            time.sleep(0.2)

    total = len(hadeeth_map)
    print(f"พบหะดีษทั้งหมด {total} บท กำลังดึงรายละเอียดรายบท...")

    # 3. ดึงรายละเอียดหะดีษแต่ละบท
    final_hadeeths = []
    for idx, (h_id, info) in enumerate(hadeeth_map.items(), start=1):
        try:
            detail = fetch_json(f"{BASE_URL}/hadeeths/one/?id={h_id}&language={LANG}")
            
            record = {
                "id": str(detail.get("id", h_id)),
                "category_ids": info["category_ids"],
                "title": detail.get("title", ""),
                "hadeeth": detail.get("hadeeth", ""),           # ต้นฉบับคำแปลไทย (ห้ามแก้)
                "hadeeth_ar": detail.get("hadeeth_ar", ""),     # ต้นฉบับอาหรับ (ห้ามแก้)
                "attribution": detail.get("attribution", ""),
                "grade": detail.get("grade", ""),
                "explanation": detail.get("explanation", ""),
                "hints": detail.get("hints", []),
                "reference": detail.get("reference", ""),
                # คืนค่าหมายเหตุเดิมกลับเข้าไปหากเคยบันทึกไว้ หรือสร้างอาเรย์ว่างรอไว้
                "app_notes": saved_notes.get(str(h_id), [])
            }
            final_hadeeths.append(record)
            
            if idx % 25 == 0 or idx == total:
                print(f"ดำเนินการแล้ว {idx}/{total} บท")
            time.sleep(0.15) # หน่วงเวลาเล็กน้อยเพื่อไม่ให้โหลดเซิร์ฟเวอร์ต้นทางหนักเกินไป
            
        except Exception as e:
            print(f"เกิดข้อผิดพลาดที่หะดีษ ID {h_id}: {e}")

    # 4. บันทึกเป็นไฟล์ JSON
    output_payload = {
        "source": "HadeethEnc.com",
        "language": LANG,
        "updated_at": time.strftime("%Y-%m-%d"),
        "categories": categories,
        "hadeeths": final_hadeeths
    }

    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(output_payload, f, ensure_ascii=False, indent=2)

    print(f"\nเสร็จสมบูรณ์! บันทึกไฟล์ไว้ที่ {OUTPUT_FILE}")

if __name__ == "__main__":
    main()