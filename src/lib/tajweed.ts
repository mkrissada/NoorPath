export const TAJWEED_STORAGE_KEY = 'np_tajweed_mode';
export const TAJWEED_LEGEND_OPEN_KEY = 'np_tajweed_legend_open';

export interface TajweedLegendGroup {
  id: 'madd' | 'ghunnah' | 'qalqalah' | 'silent';
  title: string;
  description: string;
  swatchLight: string;
  swatchDark: string;
}

export const TAJWEED_LEGEND_GROUPS: TajweedLegendGroup[] = [
  {
    id: 'madd',
    title: 'แดง / ส้ม',
    description: 'มัดยาว (ลากเสียง 4–6 ฮะเราะกะฮ์)',
    swatchLight: '#c62828',
    swatchDark: '#ff7043',
  },
  {
    id: 'ghunnah',
    title: 'เขียว',
    description: 'ฆุนนะฮ์ / อิคฟาอ์ / อิดฆอม บิฆุนนะฮ์ (หน่วงเสียงขึ้นจมูก 2 ฮะเราะกะฮ์)',
    swatchLight: '#169200',
    swatchDark: '#4ade80',
  },
  {
    id: 'qalqalah',
    title: 'ฟ้า / น้ำเงิน',
    description: 'กอลกอละฮ์ (เสียงสะท้อน) และเสียงหนา (Tafkheem)',
    swatchLight: '#0369a1',
    swatchDark: '#38bdf8',
  },
  {
    id: 'silent',
    title: 'เทาอ่อน',
    description: 'อักษรไม่ออกเสียง (ฮัมซะฮ์ ว็อศล์, สุกูนกลม, ลามชัมซียะฮ์)',
    swatchLight: '#9ca3af',
    swatchDark: '#94a3b8',
  },
];

export function loadTajweedMode(): boolean {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis) || !globalThis.localStorage) {
      return false;
    }
    return globalThis.localStorage.getItem(TAJWEED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveTajweedMode(enabled: boolean): void {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis) || !globalThis.localStorage) {
      return;
    }
    globalThis.localStorage.setItem(TAJWEED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTajweedLegendOpen(): boolean {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis) || !globalThis.localStorage) {
      return false;
    }
    return globalThis.localStorage.getItem(TAJWEED_LEGEND_OPEN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveTajweedLegendOpen(open: boolean): void {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis) || !globalThis.localStorage) {
      return;
    }
    globalThis.localStorage.setItem(TAJWEED_LEGEND_OPEN_KEY, open ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}
