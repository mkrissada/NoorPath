import {
  Bookmark,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  Headphones,
  KeyRound,
  MessageSquarePlus,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  Sun,
  SwatchBook,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useAudio } from '../../context/AudioContext';
import { AWAMM_SEED_VERSION } from '../../lib/awammSeed';
import { getBookmarkAyahs } from '../../lib/bookmarks';
import { formatQuranNoteReference } from '../../lib/quranNotes';
import {
  SHEIKH_FALLBACK_RECITER_NAME_EN,
  SHEIKH_FALLBACK_RECITER_NAME_TH,
} from '../../lib/sheikhFallbackAudio';
import { CURRENT_SYNC_SCHEMA_VERSION } from '../../lib/storage';
import { APPS_SCRIPT_CODE } from '../../lib/syncCodeTemplate';
import type { ThemeMode } from '../../types/models';
import { AudioLibraryView } from '../audio/AudioLibraryView';

export function SettingsView() {
  const {
    settings,
    updateSettings,
    bookmarks,
    removeBookmark,
    quranNotes,
    removeQuranNote,
    jumpToReader,
    jumpToHadith,
    exportBackupJson,
    importBackupJson,
    syncConfig,
    updateSyncConfig,
    syncState,
    syncNow,
    pingSync,
    settingsSubTab: settingsTab,
    setSettingsSubTab: setSettingsTab,
  } = useApp();
  const { reciters, switchReciter, radioEqEnabled, setRadioEqEnabled } = useAudio();

  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  const [showToken, setShowToken] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  const handleGenerateToken = () => {
    const bytes = new Uint8Array(18);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    updateSyncConfig({ token });
    setShowToken(true);
    setSyncMessage('สุ่ม Token ลับใหม่แล้ว — อย่าลืมนำไปตั้งใน Apps Script ด้วย');
  };

  const handlePing = async () => {
    setPinging(true);
    setSyncMessage(null);
    const res = await pingSync(syncConfig.webAppUrl, syncConfig.token);
    setPinging(false);
    if (res.ok) {
      setSyncMessage(
        `เชื่อมต่อ Google Sheets สำเร็จ! (มีข้อมูลบนคลาวด์ ${res.totalRecords ?? 0} รายการ)`
      );
    } else {
      setSyncMessage(`เชื่อมต่อไม่สำเร็จ: ${res.error ?? 'กรุณาตรวจสอบ URL และ Token'}`);
    }
  };

  const handleSyncNowClick = async () => {
    setSyncMessage(null);
    const res = await syncNow({ full: true });
    if (res.ok) {
      const awammCount = res.mergedState.awammEntries?.length ?? 0;
      const donCount = res.mergedState.donationEntries?.length ?? 0;
      setSyncMessage(
        `ซิงก์สำเร็จ — ส่งออก ${res.pushedCount} / รับเข้า ${res.pulledCount} รายการ (Awamm+ ${awammCount} / บริจาค ${donCount})`
      );
    } else {
      setSyncMessage(`ซิงก์ไม่สำเร็จ: ${res.error ?? 'กรุณาลองใหม่'}`);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 3000);
    } catch {
      setSyncMessage('เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ สามารถดูโค้ดได้จากไฟล์ apps-script/Code.gs');
    }
  };

  const handleExport = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `noorpath-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage('ส่งออกไฟล์สำรองข้อมูลเรียบร้อยแล้ว');
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importBackupJson(String(reader.result ?? ''));
        setBackupMessage('กู้คืนข้อมูลจากไฟล์สำรองสำเร็จแล้ว!');
      } catch (err) {
        setBackupMessage(err instanceof Error ? err.message : 'นำเข้าข้อมูลไม่สำเร็จ');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const themes: Array<{
    id: ThemeMode;
    name: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'parchment', name: 'กระดาษถนอมสายตา', desc: 'โทนอบอุ่น อ่านนานไม่ล้าตา', icon: SwatchBook },
    { id: 'light', name: 'สว่างคมชัด', desc: 'พื้นขาว คอนทราสต์สูง', icon: Sun },
    { id: 'night', name: 'กลางคืน (OLED)', desc: 'ถนอมสายตาในที่มืด', icon: Moon },
  ];

  return (
    <div
      className={`mx-auto space-y-6 px-3 sm:px-6 py-5 ${
        settingsTab === 'audio' ? 'max-w-6xl' : 'max-w-4xl'
      }`}
    >
      {/* Top Sub-tabs: General Settings | Bookmarks | Audio Library */}
      <div
        className="inline-flex flex-wrap rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
        role="tablist"
        aria-label="หมวดตั้งค่า"
      >
        <button
          type="button"
          role="tab"
          aria-selected={settingsTab === 'general'}
          onClick={() => setSettingsTab('general')}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold transition-colors ${
            settingsTab === 'general'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          ตั้งค่าทั่วไป
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={settingsTab === 'bookmarks'}
          onClick={() => setSettingsTab('bookmarks')}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold transition-colors ${
            settingsTab === 'bookmarks'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Bookmark className="h-4 w-4" />
          บุ๊กมาร์ก ({bookmarks.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={settingsTab === 'audio'}
          onClick={() => setSettingsTab('audio')}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold transition-colors ${
            settingsTab === 'audio'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Headphones className="h-4 w-4" />
          เสียงอ่าน (คลังเสียง)
        </button>
      </div>

      {settingsTab === 'audio' ? (
        <AudioLibraryView embedded />
      ) : settingsTab === 'bookmarks' ? (
        <>
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-[var(--gold)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              บุ๊กมาร์กที่บันทึกไว้ ({bookmarks.length})
            </h2>
          </div>

          {bookmarks.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              ยังไม่มีบุ๊กมาร์ก — กดไอคอนรูปบุ๊กมาร์กที่อายะฮ์หรือฮะดีษเพื่อบันทึกจุดสำคัญไว้กลับมาทบทวน
            </p>
          ) : (
            <div className="space-y-2">
              {bookmarks.map((b) => {
                const ayahList = b.type === 'quran' ? getBookmarkAyahs(b) : [];
                return (
                  <div
                    key={b.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 hover:border-[var(--accent)]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (b.type === 'quran' && b.surah) {
                          jumpToReader(b.surah, b.ayah ?? 1, ayahList);
                        } else if (b.type === 'hadith' && b.collection && b.hadithId) {
                          jumpToHadith(b.collection, b.hadithId);
                        }
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                          {b.title}
                        </span>
                        {ayahList.length > 1 && (
                          <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                            {ayahList.length} อายะฮ์
                          </span>
                        )}
                      </div>
                      {b.note && (
                        <div className="mt-0.5 text-xs text-[var(--accent-text)]">
                          โน้ต: {b.note}
                        </div>
                      )}
                      <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                        {b.subtitle}
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (b.type === 'quran' && b.surah) {
                            jumpToReader(b.surah, b.ayah ?? 1, ayahList);
                          } else if (b.type === 'hadith' && b.collection && b.hadithId) {
                            jumpToHadith(b.collection, b.hadithId);
                          }
                        }}
                        className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                      >
                        เปิดดู →
                      </button>
                      <button
                        type="button"
                        onClick={() => removeBookmark(b.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        title="ลบบุ๊กมาร์กนี้"
                        aria-label={`ลบบุ๊กมาร์ก ${b.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              โน้ตส่วนตัว / Reflection อัลกุรอาน ({quranNotes.length})
            </h2>
          </div>

          {quranNotes.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              ยังไม่มีโน้ตส่วนตัว — กดไอคอนโน้ตในหน้าอ่านอัลกุรอานหรือมุศฮัฟเพื่อจดข้อคิดของอายะฮ์เดียวหรือหลายอายะฮ์ได้โดยไม่ต้องสร้างบุ๊กมาร์ก
            </p>
          ) : (
            <div className="space-y-2">
              {quranNotes.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 hover:border-[var(--accent)]"
                >
                  <button
                    type="button"
                    onClick={() => jumpToReader(n.surah, n.ayahs[0] ?? 1, n.ayahs)}
                    className="min-w-0 flex-1 text-left space-y-1"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[var(--accent-text)]">
                        {formatQuranNoteReference(n)}
                      </span>
                      {n.ayahs.length > 1 && (
                        <span className="rounded-md bg-[var(--gold-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                          {n.ayahs.length} อายะฮ์
                        </span>
                      )}
                    </div>
                    <p className="font-thai m-0 line-clamp-3 whitespace-pre-line text-xs text-[var(--text-primary)]">
                      {n.content}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => jumpToReader(n.surah, n.ayahs[0] ?? 1, n.ayahs)}
                      className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                    >
                      เปิดดู →
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQuranNote(n.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      title="ลบโน้ตนี้"
                      aria-label={`ลบโน้ต ${formatQuranNoteReference(n)}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        </>
      ) : (
        <>
      {/* Reading Theme & Fonts */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-4">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          ธีมการอ่านและขนาดตัวอักษร (ใช้ร่วมกันทั้งอัลกุรอาน ท่องจำ และฮะดีษ)
        </h2>

        <div className="grid gap-3 sm:grid-cols-3">
          {themes.map((t) => {
            const Icon = t.icon;
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => updateSettings({ theme: t.id })}
                className={`rounded-xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text-primary)]">
                  <Icon className="h-4 w-4 text-[var(--accent)]" />
                  {t.name}
                </div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">{t.desc}</div>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 sm:grid-cols-3 pt-2">
          <div>
            <div className="flex justify-between text-xs font-semibold text-[var(--text-secondary)]">
              <span>ตัวอักษรอาหรับ (หน้าคำแปล)</span>
              <span>{settings.arabicFontSize}px</span>
            </div>
            <input
              type="range"
              min={20}
              max={48}
              value={settings.arabicFontSize}
              onChange={(e) => updateSettings({ arabicFontSize: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold text-[var(--text-secondary)]">
              <span>ตัวอักษรมุศฮัฟ (อาหรับล้วน)</span>
              <span>{settings.mushafFontSize}px</span>
            </div>
            <input
              type="range"
              min={20}
              max={48}
              value={settings.mushafFontSize}
              onChange={(e) => updateSettings({ mushafFontSize: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold text-[var(--text-secondary)]">
              <span>ขนาดตัวอักษรภาษาไทย</span>
              <span>{settings.thaiFontSize}px</span>
            </div>
            <input
              type="range"
              min={13}
              max={24}
              value={settings.thaiFontSize}
              onChange={(e) => updateSettings({ thaiFontSize: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs text-[var(--text-secondary)]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.mushafTwoPageSpread}
              onChange={(e) => updateSettings({ mushafTwoPageSpread: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>แสดงมุศฮัฟแบบ 2 หน้าคู่บนหน้าจอใหญ่ (iPad แนวนอน)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoTrackReading}
              onChange={(e) => updateSettings({ autoTrackReading: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>บันทึกการอ่านอัตโนมัติลง Dashboard (มุศฮัฟ 1.5 นาที/หน้า / อายะฮ์ 3 วิ / ฮะดีษ 8 วิ)</span>
          </label>
        </div>

        {/* Live Preview */}
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-4">
          <div
            dir="rtl"
            className="font-arabic text-right text-[var(--text-primary)]"
            style={{ fontSize: `${settings.arabicFontSize}px` }}
          >
            بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
          </div>
          <div
            className="font-thai mt-2 text-[var(--text-secondary)]"
            style={{ fontSize: `${settings.thaiFontSize}px` }}
          >
            ด้วยพระนามของอัลลอฮฺ ผู้ทรงกรุณาปรานี ผู้ทรงเมตตาเสมอ
          </div>
        </div>
      </section>

      {/* Audio Defaults */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--text-primary)]">การตั้งค่าเสียงอ่าน</h2>
          <button
            type="button"
            onClick={() => setSettingsTab('audio')}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
          >
            <Headphones className="h-3.5 w-3.5" />
            เปิดคลังเสียงอ่าน (114 ซูเราะฮ์) →
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
              นักอ่านหลัก
            </label>
            <select
              value={settings.primaryReciterId}
              onChange={(e) => switchReciter(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm"
            >
              {reciters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nameTh}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
              นักอ่านรายอายะฮ์ (สำหรับฟังทีละอายะฮ์ / วนลูปท่องจำ)
            </label>
            <select
              value={settings.fallbackReciterId}
              onChange={(e) => updateSettings({ fallbackReciterId: e.target.value })}
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm"
            >
              {reciters
                .filter((r) => r.mode === 'ayah')
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nameTh}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 px-3 py-2 text-xs text-[var(--text-secondary)]">
          เสียงสำรองสำหรับซูเราะฮ์ที่เชค อับดุลลอฮ์ ไม่มีบันทึกเสียง (22 ซูเราะฮ์ + ลุกมาน อายะฮ์ 1–11):{' '}
          <span className="font-semibold text-[var(--text-primary)]" title={SHEIKH_FALLBACK_RECITER_NAME_EN}>
            {SHEIKH_FALLBACK_RECITER_NAME_TH}
          </span>{' '}
          <span className="text-[var(--text-muted)]">({SHEIKH_FALLBACK_RECITER_NAME_EN})</span>
        </div>

        <label className="flex items-center gap-2.5 pt-1 text-xs text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={radioEqEnabled}
            onChange={(e) => setRadioEqEnabled(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>
            โหมดเสียงนุ่ม (Radio EQ — Broadcast Warmth) ปรับโทนอุ่น ลดเสียงบาดหู และเพิ่มกังวานมัสยิดด้วย Web Audio API
          </span>
        </label>

        <label className="flex items-center gap-2.5 pt-1 text-xs text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={settings.useLocalSheikhAudio}
            onChange={(e) => updateSettings({ useLocalSheikhAudio: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>
            ลองโหลดไฟล์ MP3 ของเชค อับดุลลอฮ์ จากโฟลเดอร์ในแอปก่อน (กรณีรันสคริปต์{' '}
            <code>scripts/download_sheikh_mp3s.ps1</code> ไว้แล้ว)
          </span>
        </label>
      </section>

      {/* Google Sheets Cross-Device Sync */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              ซิงก์ข้อมูลข้ามอุปกรณ์ (Google Sheets + Apps Script)
            </h2>
          </div>
          <span className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
            {syncState.pendingCount > 0
              ? `รอส่ง ${syncState.pendingCount} รายการ`
              : 'คิวว่าง'}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          เก็บสถิติการอ่าน ท่องจำ ฮะดีษ บุ๊กมาร์ก และข้อมูล Awamm+ (บันทึกการเรียนรู้ การบริจาค
          และเป้าหมายสะสม) ไว้ใน Google Sheet ส่วนตัวของคุณ เพื่อซิงก์ข้าม iPad และมือถือ (URL และ Token
          เก็บเฉพาะในเครื่องนี้ ไม่ฝังในโค้ด)
        </p>

        <div className="flex flex-wrap gap-4 text-xs text-[var(--text-primary)]">
          <label className="flex items-center gap-2 cursor-pointer font-semibold">
            <input
              type="checkbox"
              checked={syncConfig.enabled}
              onChange={(e) => updateSyncConfig({ enabled: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>เปิดใช้งานซิงก์ Google Sheets</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={syncConfig.autoSync}
              onChange={(e) => updateSyncConfig({ autoSync: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>ซิงก์อัตโนมัติเมื่อเปิดแอป / มีการเปลี่ยนแปลง / กลับมาออนไลน์</span>
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
              Apps Script Web App URL
            </label>
            <input
              type="url"
              value={syncConfig.webAppUrl}
              onChange={(e) => updateSyncConfig({ webAppUrl: e.target.value })}
              placeholder="https://script.google.com/macros/s/...../exec"
              className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
              Token ลับ (ตรงกับ NOORPATH_TOKEN)
            </label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  type={showToken ? 'text' : 'password'}
                  value={syncConfig.token}
                  onChange={(e) => updateSyncConfig({ token: e.target.value })}
                  placeholder="กรอกหรือกดสุ่ม Token"
                  className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] pl-3 pr-9 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  title={showToken ? 'ซ่อน Token' : 'แสดง Token'}
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={handleGenerateToken}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                title="สุ่ม Token ใหม่"
              >
                <KeyRound className="h-3.5 w-3.5 text-[var(--gold)]" />
                สุ่ม
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
              ชื่ออุปกรณ์นี้ (แสดงในสรุปชีต)
            </label>
            <input
              type="text"
              value={syncConfig.deviceName}
              onChange={(e) => updateSyncConfig({ deviceName: e.target.value })}
              placeholder="เช่น iPad, iPhone, PC"
              className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={pinging}
            onClick={() => void handlePing()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-60"
          >
            {pinging ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ'}
          </button>

          <button
            type="button"
            disabled={syncState.status === 'syncing' || !syncConfig.enabled}
            onClick={() => void handleSyncNowClick()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                syncState.status === 'syncing' ? 'animate-spin' : ''
              }`}
            />
            {syncState.status === 'syncing' ? 'กำลังซิงก์...' : 'ซิงก์ตอนนี้'}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyScript()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--accent)]" />
            {copiedScript ? 'คัดลอกโค้ด Code.gs แล้ว!' : 'คัดลอกโค้ด Apps Script (Code.gs)'}
          </button>
        </div>

        <div className="text-[11px] text-[var(--text-muted)]">
          ซิงก์ล่าสุด:{' '}
          {syncState.lastSyncedAt > 0
            ? new Date(syncState.lastSyncedAt).toLocaleString('th-TH')
            : 'ยังไม่เคยซิงก์'}{' '}
          • Device ID: <code>{syncConfig.deviceId}</code> • ซิงก์ v
          {CURRENT_SYNC_SCHEMA_VERSION} ({AWAMM_SEED_VERSION})
        </div>

        {(syncMessage || syncState.lastError) && (
          <div
            className={`rounded-xl px-3 py-2 text-xs font-medium ${
              !syncMessage && syncState.lastError
                ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                : 'bg-[var(--bg-subtle)]/70 text-[var(--accent-text)]'
            }`}
          >
            {syncMessage ?? syncState.lastError}
          </div>
        )}

        <details className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/40 p-3 text-xs text-[var(--text-secondary)]">
          <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
            ดูวิธีตั้งค่า Google Sheets + Apps Script ทีละขั้น
          </summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 leading-relaxed">
            <li>
              สร้าง Google Sheet ใหม่ แล้วเปิดเมนู <strong>ส่วนขยาย (Extensions) → Apps Script</strong>
            </li>
            <li>
              กดปุ่ม <strong>คัดลอกโค้ด Apps Script (Code.gs)</strong> ด้านบน แล้ววางแทนโค้ดเดิมทั้งหมดและกดบันทึก
            </li>
            <li>
              ไปที่ <strong>Project Settings → Script Properties</strong> เพิ่ม property ชื่อ{' '}
              <code>NOORPATH_TOKEN</code> และวาง Token ที่สุ่มไว้ (หรือใส่ใน <code>FALLBACK_TOKEN</code> บรรทัดบนของโค้ด)
            </li>
            <li>
              กด <strong>Deploy → New deployment → Web app</strong> เลือก Execute as: <strong>Me</strong>,
              Who has access: <strong>Anyone</strong> แล้วคัดลอก Web app URL มาวางช่องด้านบน
            </li>
            <li>
              ทำช่องทางเดียวกันบน iPad และมือถือ โดยใช้ URL และ Token เดียวกันเพื่อซิงก์ข้อมูลร่วมกัน
            </li>
          </ol>
        </details>
      </section>

      {/* Browser Cache & Backup */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-4">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          สำรองข้อมูลและแคชเบราว์เซอร์
        </h2>

        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          แอปใช้การแคชตามปกติของเบราว์เซอร์ (Browser HTTP Cache) แทนการแคชไฟล์ทั้งหมดลง Service Worker
          เพื่อให้ iPad อัปเดตเวอร์ชันใหม่และซิงก์ข้อมูลได้ทันทีโดยไม่ค้างหน้าเดิม
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Download className="h-4 w-4 text-[var(--accent)]" />
            ส่งออก Bookmark & ความคืบหน้า (.json)
          </button>

          <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]">
            <Upload className="h-4 w-4 text-[var(--gold)]" />
            นำเข้าไฟล์สำรอง (.json)
            <input type="file" accept=".json,application/json" onChange={handleImport} className="hidden" />
          </label>
        </div>

        {backupMessage && (
          <div className="text-xs font-medium text-[var(--accent-text)]">{backupMessage}</div>
        )}
      </section>

      {/* iPad PWA Install Guide */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-2">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
          <Smartphone className="h-4 w-4 text-[var(--accent)]" />
          วิธีติดตั้ง NoorPath เป็นแอปส่วนตัวบน iPad (Zero-Cost)
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <li>
            นำโฟลเดอร์ <code>dist/</code> (จากการรัน <code>npm.cmd run build</code>) อัปโหลดขึ้น
            <strong> Cloudflare Pages</strong> หรือ <strong>GitHub Pages</strong> (แบบ Private/ไม่แชร์ลิงก์สาธารณะ)
          </li>
          <li>
            เปิดลิงก์ด้วย <strong>Safari</strong> บน iPad (แอปจะใช้แคชตามปกติของเบราว์เซอร์และดึงอัปเดตล่าสุดให้อัตโนมัติ)
          </li>
          <li>
            กดไอคอน <strong>Share (สี่เหลี่ยมมีลูกศรชี้ขึ้น)</strong> มุมขวาบนของ Safari → เลือก{' '}
            <strong>Add to Home Screen (เพิ่มไปยังหน้าจอโฮม)</strong> → ตั้งชื่อ <code>NoorPath</code>
          </li>
          <li>
            เปิดใช้งานจากไอคอนบน Home Screen ได้แบบเต็มหน้าจอ ไม่มีแถบเบราว์เซอร์ และไม่มีค่าใช้จ่ายรายเดือน
          </li>
        </ol>
      </section>
        </>
      )}
    </div>
  );
}
