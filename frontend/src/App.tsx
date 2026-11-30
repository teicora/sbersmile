import { Navigate, Route, Routes } from 'react-router-dom';
import { RewardBottomSheet } from './components/common/RewardBottomSheet';
import { MobileShell } from './components/layout/MobileShell';
import { AppProvider } from './context/AppContext';
import { CharityPage } from './pages/CharityPage';
import { GuidePage } from './pages/GuidePage';
import { HomePage } from './pages/HomePage';
import { MapPage } from './pages/MapPage';
import { ProfilePage } from './pages/ProfilePage';
import { RewardsPage } from './pages/RewardsPage';

export default function App() {
  return (
    <AppProvider>
      <MobileShell>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/rewards" element={<RewardsPage />} />
          <Route path="/charity" element={<CharityPage />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MobileShell>
      <RewardBottomSheet />
    </AppProvider>
  );
}
