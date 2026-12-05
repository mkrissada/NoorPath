<<<<<<< HEAD
import { ArticlesView } from './components/articles/ArticlesView';
=======
>>>>>>> f2072b9acdf672eef8a4bc208aab178c48430b61
import { AthkarView } from './components/athkar/AthkarView';
import { AwammView } from './components/awamm/AwammView';
import { DashboardView } from './components/dashboard/DashboardView';
import { HadithView } from './components/hadith/HadithView';
import { HifzView } from './components/hifz/HifzView';
import { AppShell } from './components/layout/AppShell';
import { MushafView } from './components/mushaf/MushafView';
import { ReaderView } from './components/reader/ReaderView';
import { SettingsView } from './components/settings/SettingsView';
<<<<<<< HEAD
=======
import { TafsirView } from './components/tafsir/TafsirView';
>>>>>>> f2072b9acdf672eef8a4bc208aab178c48430b61
import { AppProvider, useApp } from './context/AppContext';
import { AudioProvider } from './context/AudioContext';

function NoorPathRouter() {
  const { activeTab, quranViewMode } = useApp();

  return (
    <AppShell>
      {activeTab === 'dashboard' && <DashboardView />}
      {(activeTab === 'reader' || activeTab === 'mushaf') &&
        (quranViewMode === 'mushaf' ? <MushafView /> : <ReaderView />)}
<<<<<<< HEAD
      {activeTab === 'tafsir' && <ArticlesView />}
=======
      {activeTab === 'tafsir' && <TafsirView />}
>>>>>>> f2072b9acdf672eef8a4bc208aab178c48430b61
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
