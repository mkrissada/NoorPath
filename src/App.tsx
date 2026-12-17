import { ArticlesView } from './components/articles/ArticlesView';
import { AthkarView } from './components/athkar/AthkarView';
import { AwammView } from './components/awamm/AwammView';
import { DashboardView } from './components/dashboard/DashboardView';
import { HadithView } from './components/hadith/HadithView';
import { HifzView } from './components/hifz/HifzView';
import { AppShell } from './components/layout/AppShell';
import { MushafView } from './components/mushaf/MushafView';
import { QuranDashboardView } from './components/quran/QuranDashboardView';
import { RamadanKhatmView } from './components/quran/RamadanKhatmView';
import { ReaderView } from './components/reader/ReaderView';
import { SettingsView } from './components/settings/SettingsView';
import { AppProvider, useApp } from './context/AppContext';
import { AudioProvider } from './context/AudioContext';

function NoorPathRouter() {
  const { activeTab, quranViewMode } = useApp();

  return (
    <AppShell>
      {activeTab === 'dashboard' && <DashboardView />}
      {(activeTab === 'reader' || activeTab === 'mushaf') &&
        (quranViewMode === 'dashboard' ? (
          <QuranDashboardView />
        ) : quranViewMode === 'ramadan' ? (
          <RamadanKhatmView />
        ) : quranViewMode === 'mushaf' ? (
          <MushafView />
        ) : (
          <ReaderView />
        ))}
      {activeTab === 'tafsir' && <ArticlesView />}
      {activeTab === 'hifz' && <HifzView />}
      {activeTab === 'hadith' && <HadithView />}
      {activeTab === 'athkar' && <AthkarView />}
      {activeTab === 'awamm' && <AwammView />}
      {activeTab === 'settings' && <SettingsView />}
    </AppShell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AudioProvider>
        <NoorPathRouter />
      </AudioProvider>
    </AppProvider>
  );
}
