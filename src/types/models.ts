export type AppTab =
  | 'dashboard'
  | 'reader'
  | 'mushaf'
  | 'tafsir'
  | 'hifz'
  | 'hadith'
  | 'athkar'
  | 'awamm'
  | 'settings';

export type QuranViewMode = 'dashboard' | 'ramadan' | 'reader' | 'mushaf';

export type ThemeMode = 'parchment' | 'light' | 'night';

export type MushafRenderMode = 'qcf-v2' | 'uthmani';

export type TranslationKey = 'th_kfgqpc' | 'th_rowwad';

export type TafsirKey = 'th_mokhtasar' | 'th_ibn_kathir';

export type TafsirContentBlockType =
  | 'heading'
  | 'arabic'
  | 'paragraph'
  | 'list-item'
  | 'footnote';

export interface TafsirContentBlock {
  type: TafsirContentBlockType;
  text: string;
}

export interface TafsirIbnKathirCategory {
  id: string;
  titleTh: string;
  descriptionTh: string;
}

export interface TafsirIbnKathirArticle {
  id: string;
  wpId: number;
  categoryId: string;
  order: number;
  titleTh: string;
  subtitleTh?: string;
  relatedSurah?: number;
  publishedAt: string;
  sourceUrl: string;
  blocks: TafsirContentBlock[];
}

export interface TafsirIbnKathirAyahEntry {
  id: string;
  wpId: number;
  surah: number;
  fromAyah: number;
  toAyah: number;
  ayahLabel: string;
  titleTh: string;
  publishedAt: string;
  sourceUrl: string;
  blocks: TafsirContentBlock[];
}

export interface TafsirIbnKathirDataset {
  version: number;
  sourceName: string;
  sourceUrl: string;
  fetchedAt: string;
  unavailableLinks?: Array<{
    titleTh: string;
    url: string;
    reasonTh: string;
  }>;
  coverage: {
    totalArticles: number;
    totalAyahEntries: number;
    totalCoveredAyahs: number;
    coveredSurahs: number[];
  };
  categories: TafsirIbnKathirCategory[];
  articles: TafsirIbnKathirArticle[];
  ayahEntries: TafsirIbnKathirAyahEntry[];
}

export type EnglishTranslationKey = 'en_saheeh' | 'en_rowwad' | 'en_hilali_khan';

export interface EnglishTranslationAyah {
  t: string;
  f?: string;
}

export interface EnglishTranslationPayload {
  id: EnglishTranslationKey;
  name: string;
  surahs: Record<string, EnglishTranslationAyah[]>;
}

export type MaskMode = 'full' | 'first-words' | 'first-letter' | 'cloze-50' | 'hidden';

export type HifzStatus = 'none' | 'learning' | 'memorized' | 'review';

export interface AyahRangeSegment {
  surah: number;
  from: number;
  to: number;
}

export interface SurahMeta {
  number: number;
  nameAr: string;
  nameEn: string;
  nameTh: string;
  defaultNameTh?: string;
  meaningTh: string;
  revelationType: 'Meccan' | 'Medinan' | string;
  ayahCount: number;
  hasSheikhAbdallahAudio: boolean;
  sheikhTrackCount: number;
  startPage?: number;
  endPage?: number;
  juzList?: number[];
}

export interface AyahData {
  number: number;
  globalNumber: number;
  arabic: string;
  words: string[];
  translations: {
    th_kfgqpc: string;
    th_rowwad: string;
  };
  footnotes: string;
  tafsir: string;
  page?: number;
  juz?: number;
  hizb?: number;
  hizbQuarter?: number;
}

export interface MushafPageInfo {
  page: number;
  juz: number;
  hizb: number;
  start: [number, number];
  end: [number, number];
  surahs: number[];
  ayahCount: number;
  segments: AyahRangeSegment[];
}

export interface JuzInfo {
  juz: number;
  startPage: number;
  endPage: number;
  start: [number, number];
  end: [number, number];
  ayahCount: number;
  surahs: number[];
  segments: AyahRangeSegment[];
}

export type QcfWordTuple = [number, number, 0 | 1, string];

export type QcfLineItem =
  | { t: 'surah'; s: number; l: number }
  | { t: 'bismillah'; s: number; l: number }
  | { t: 'words'; l: number; w: QcfWordTuple[] };

export interface QcfPageData {
  p: number;
  lines: QcfLineItem[];
}

export interface SurahPayload {
  number: number;
  metadata: SurahMeta;
  ayahs: AyahData[];
}

export interface SheikhTrack {
  id: string;
  partLabel: string;
  filename: string;
  remoteUrl: string;
  localUrl: string;
  startSec?: number;
  endSec?: number;
  isFallback?: boolean;
  fallbackReciterId?: string;
  fallbackReciterNameTh?: string;
  fallbackReciterNameEn?: string;
}

export interface SheikhFallbackReciterMeta {
  id: string;
  nameTh: string;
  nameEn: string;
  baseUrl: string;
}

export interface SheikhManifest {
  reciterId: string;
  nameTh: string;
  nameEn: string;
  mode: 'surah-tracks';
  coveredSurahsCount: number;
  totalTracksCount: number;
  fallbackReciter?: SheikhFallbackReciterMeta;
  missingSurahs?: number[];
  surahs: Record<string, SheikhTrack[]>;
}

export interface ReciterConfig {
  id: string;
  nameTh: string;
  nameEn: string;
  styleTh: string;
  mode: 'ayah' | 'surah' | 'surah-tracks';
  baseUrl?: string;
  manifestUrl?: string;
  isPartial: boolean;
}

export interface HadithTypoFix {
  from: string;
  to: string;
  rule: 'ห→ฮ' | 'ส→ซ' | 'ห→ฮ, ส→ซ';
  fields: string[];
  count: number;
}

export interface HadeethCategory {
  id: string;
  title: string;
  hadeethsCount: number;
  parentId: string | null;
  typoFixes?: HadithTypoFix[];
}

export interface HadithItem {
  id: string;
  collection: 'nawawi40' | 'hadeethenc';
  number: number | string;
  titleTh: string;
  titleAr?: string;
  arabic: string;
  words: string[];
  thaiText: string;
  englishText: string;
  explanationTh: string;
  benefitsTh: string;
  gradeTh: string;
  takhrijTh: string;
  link?: string;
  matchedHadeethEncId?: string | null;
  categoryIds?: string[];
  hints?: string[];
  referenceTh?: string;
  appNotes?: string[];
  typoFixes?: HadithTypoFix[];
  sourceName?: string;
  sourceUrl?: string;
  sourceBook?: string;
  isCustom?: boolean;
}

export interface HadeethEncDataset {
  source: string;
  language: string;
  updatedAt: string;
  categories: HadeethCategory[];
  items: HadithItem[];
  customCount?: number;
}

export type HadithErrataField =
  | 'title'
  | 'hadeeth'
  | 'explanation'
  | 'hints'
  | 'attribution'
  | 'grade'
  | 'reference'
  | 'arabic';

export type HadithErrataStatus = 'pending' | 'submitted' | 'resolved';

export interface HadithErrataEntry {
  id: string;
  collection: 'nawawi40' | 'hadeethenc';
  hadithId: string;
  field: HadithErrataField;
  originalText: string;
  correctedText: string;
  reason?: string;
  status: HadithErrataStatus;
  reportedAt: string; // YYYY-MM-DD
  source: 'builtin' | 'local';
}

export interface HadithErrataFile {
  version: number;
  updatedAt: string;
  entries: HadithErrataEntry[];
}

export interface HadeethEncIndexItem {
  id: string;
  titleTh: string;
  gradeTh: string;
  takhrijTh: string;
  previewTh: string;
}

export interface QcfWordSlice {
  surah: number;
  ayah: number;
  startWord: number;
  endWord: number;
  includeEnd?: boolean;
}

export interface AthkarItem {
  id: number;
  title_th?: string;
  title_ar?: string;
  arabic: string;
  transliteration: string;
  translation_th: string;
  virtue?: string;
  repeat: number;
  reference?: string;
  is_quran?: boolean;
  quran_refs?: AyahRangeSegment[];
  qcf_slices?: QcfWordSlice[];
}

export interface AthkarCategory {
  id: string;
  title_th: string;
  title_ar: string;
  description: string;
  items: AthkarItem[];
}

export interface AthkarDataset {
  version: string;
  source: string;
  categories: AthkarCategory[];
}

export type AthkarMemoryStatus = 'learning' | 'review' | 'memorized';

export interface AthkarDailyLog {
  tapCount: number;
  tapCountByDevice?: Record<string, number>;
  sabah_completed?: boolean;
  masaa_completed?: boolean;
  completedCategories?: string[];
}

export interface AthkarStatsState {
  readCounts: Record<string, number>;
  readCountsByDevice?: Record<string, Record<string, number>>;
  memoryStatus: Record<string, AthkarMemoryStatus>;
  memoryUpdatedAt?: Record<string, number>;
  daily: Record<string, AthkarDailyLog>;
}

export interface BookmarkItem {
  id: string;
  type: 'quran' | 'hadith';
  title: string;
  subtitle: string;
  surah?: number;
  ayah?: number;
  ayahEnd?: number;
  ayahs?: number[];
  hadithId?: string;
  collection?: 'nawawi40' | 'hadeethenc';
  note: string;
  createdAt: number;
  updatedAt?: number;
}

export interface QuranNote {
  id: string;
  surah: number;
  surahNameTh: string;
  ayahs: number[];
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface HadithNote {
  id: string;
  collection: 'nawawi40' | 'hadeethenc';
  hadithId: string;
  hadithTitleTh: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface HifzProgressEntry {
  status: HifzStatus;
  reviewCount: number;
  lastReviewedAt: number;
  updatedAt?: number;
  deleted?: boolean;
}

export interface LastReadState {
  surah: number;
  ayah: number;
  timestamp: number;
}

export interface MushafPageState {
  page: number;
  updatedAt: number;
}

export interface KhatmHistory {
  count: number;
  completedAt: number[];
  resetAt: number;
  updatedAt: number;
}

export interface ReadingLog {
  readAyahs: Record<string, number>;
  readHadith: Record<string, number>;
  dailyByDevice: Record<string, Record<string, number>>;
  khatm: KhatmHistory;
}

export interface AppSettings {
  theme: ThemeMode;
  arabicFontSize: number;
  thaiFontSize: number;
  mushafFontSize: number;
  mushafRenderMode: MushafRenderMode;
  mushafTwoPageSpread: boolean;
  autoTrackReading: boolean;
  activeTranslations: TranslationKey[];
  activeTafsir: TafsirKey;
  compareTranslations: boolean;
  englishTranslation: EnglishTranslationKey;
  showFootnotes: boolean;
  primaryReciterId: string;
  fallbackReciterId: string;
  useLocalSheikhAudio: boolean;
}

export interface SyncConfig {
  enabled: boolean;
  autoSync: boolean;
  webAppUrl: string;
  token: string;
  deviceId: string;
  deviceName: string;
  lastSyncedAt: number;
  lastPulledAt: number;
  syncSchemaVersion?: number;
}

export type AwammCategory =
  | 'live_lecture'
  | 'mosque_event'
  | 'book_reading'
  | 'online_study'
  | 'other';

export interface AwammEpisodeSession {
  date: string; // YYYY-MM-DD
  durationMinutes: number;
  durationHms?: string;
}

export interface AwammReviewLog {
  id: string;
  date: string; // YYYY-MM-DD
  durationMinutes: number;
  durationHms?: string;
  note?: string;
}

export interface AwammEpisodeItem {
  episodeNumber: number;
  title?: string;
  clipDurationHms?: string;
  clipDurationMinutes?: number;
  durationMinutes?: number;
  durationHms?: string;
  studiedDate?: string; // YYYY-MM-DD
  sessions?: AwammEpisodeSession[];
  reviews?: AwammReviewLog[];
  note?: string;
}

export interface AwammEntry {
  id: string;
  date: string; // YYYY-MM-DD
  category: AwammCategory;
  title: string;
  source?: string;
  clipDurationHms?: string;
  clipDurationMinutes?: number;
  durationMinutes?: number;
  durationHms?: string;
  pagesRead?: number;
  totalPages?: number;
  totalEpisodes?: number;
  studiedEpisodes?: AwammEpisodeItem[];
  reviews?: AwammReviewLog[];
  keyTakeaways: string;
  tags?: string[];
  linkedDonationId?: string;
  createdAt: number;
  updatedAt: number;
}

export type DonationType =
  | 'mosque_charity'
  | 'other_donation'
  | 'goal_saving'
  | 'goal_withdraw';

export type DonationFrequency = 'one_time' | 'monthly';

export interface DonationEntry {
  id: string;
  date: string; // YYYY-MM-DD
  type: DonationType;
  title: string;
  directAmount?: number;
  foodAmount?: number;
  amount: number;
  frequency?: DonationFrequency;
  goalId?: string;
  note?: string;
  linkedAwammId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SavingsGoalMilestone {
  label: string;
  amount: number;
  perPerson?: number;
  peopleCount?: number;
}

export interface SavingsGoal {
  id: string;
  name: string;
  description?: string;
  targetAmount: number;
  isAnnual?: boolean;
  stopWhenReached?: boolean;
  perPerson?: number;
  peopleCount?: number;
  milestone?: SavingsGoalMilestone;
  isPreset?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface YouTubeRecitationCue {
  sec: number;
  ayah: number;
}

export interface YouTubeRecitationClip {
  id: string;
  reciter_name: string;
  tag: string;
  surah: number;
  ayah_start: number;
  ayah_end: number;
  youtube_id: string;
  start_sec?: number;
  end_sec?: number;
  ayah_timestamps?: Record<string, number>;
  recitation_timeline?: YouTubeRecitationCue[];
  start_word?: number;
  end_word?: number;
  custom_translations?: Record<string, string>;
  createdAt?: number;
  updatedAt?: number;
}

export type SyncRecordType =
  | 'hifz'
  | 'bookmark'
  | 'quranNote'
  | 'ytClip'
  | 'read'
  | 'readHadith'
  | 'daily'
  | 'athkarDaily'
  | 'athkarRead'
  | 'athkarMemory'
  | 'awamm'
  | 'donation'
  | 'savingsGoal'
  | 'singleton';

export interface SyncRecord {
  key: string;
  type: SyncRecordType;
  value: unknown;
  updatedAt: number;
  deviceId: string;
  deleted: boolean;
}

export interface SyncStateSnapshot {
  status: 'idle' | 'syncing' | 'error' | 'offline';
  pendingCount: number;
  lastSyncedAt: number;
  lastError: string | null;
}

export interface UserBackupPayload {
  version: 1 | 2;
  exportedAt: number;
  settings: AppSettings;
  lastRead: LastReadState;
  bookmarks: BookmarkItem[];
  quranNotes?: QuranNote[];
  customYtClips?: YouTubeRecitationClip[];
  hifzProgress: Record<string, HifzProgressEntry>;
  mushafPage?: MushafPageState;
  readingLog?: ReadingLog;
  athkarStats?: AthkarStatsState;
  awammLogs?: AwammEntry[];
  donationLogs?: DonationEntry[];
  savingsGoals?: SavingsGoal[];
  customSurahNamesTh?: Record<string, string>;
  ramadanKhatm?: RamadanKhatmState;
}

export type RamadanDayType = 'workday' | 'holiday' | 'special_holiday';

export type RamadanStretchGoal = null | 1.5 | 2.0;

export interface RamadanSessionTemplate {
  id: string;
  label: string;
  shortLabel: string;
  pages: number;
  time: string;
  durationMinutes: number;
}

export interface RamadanDaySession extends RamadanSessionTemplate {
  startPage: number;
  targetEndPage: number;
}

export interface RamadanScheduleDay {
  day: number;
  dateStr: string; // YYYY-MM-DD
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  type: RamadanDayType;
  holidayLabel?: string;
  longWeekend?: {
    index: number;
    total: number;
  };
  target: number;
  start: number;
  end: number;
  completedJuzNumbers: number[];
  milestone: string;
  sessions: RamadanDaySession[];
}

export interface RamadanKhatmState {
  yearHijri: 1448;
  totalPagesRead: number;
  offsetDays: 0 | 1;
  ramadanDays: 29 | 30;
  stretchGoalRounds: RamadanStretchGoal;
  customHolidays: string[]; // YYYY-MM-DD
  dailyLogs: Record<string, number>; // YYYY-MM-DD -> net pages logged (>= 0)
  forecastActive: boolean;
  khatmSyncedRounds: number;
  updatedAt: number;
}

export interface ArticleSection {
  id: string;
  title: string;
  subtitle?: string;
  content: string;
  sourceName?: string;
  sourceUrl?: string;
  editedNote?: string;
  originalContent?: string;
}

export interface ArticleCategoryGroup {
  id: string;
  title: string;
  description?: string;
  sourceName?: string;
  sourceUrl?: string;
  sections: ArticleSection[];
}

export interface CustomArticle {
  id: string;
  title: string;
  subtitle?: string;
  category?: string;
  author?: string;
  coverImage?: string;
  content: string;
  sections?: ArticleSection[];
  groups?: ArticleCategoryGroup[];
  sourceName?: string;
  sourceUrl?: string;
  editedNote?: string;
  originalContent?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CustomArticlesDataset {
  version: number;
  updatedAt: string;
  articles: CustomArticle[];
}

export interface TafsirItemOverride {
  itemKey: string;
  content: string;
  sourceName?: string;
  sourceUrl?: string;
  editedNote?: string;
  updatedAt: number;
}

export interface TafsirOverridesFile {
  version: number;
  updatedAt: string;
  overrides: Record<string, TafsirItemOverride>;
}
