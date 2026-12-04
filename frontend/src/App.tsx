import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { RewardBottomSheet } from './components/common/RewardBottomSheet';
import { MobileShell } from './components/layout/MobileShell';
import { AppProvider, useApp } from './context/AppContext';
import { CharityPage } from './pages/CharityPage';
import { GuidePage } from './pages/GuidePage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { MapPage } from './pages/MapPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PathPage } from './pages/PathPage';
import { ProfilePage } from './pages/ProfilePage';
import { RewardsPage } from './pages/RewardsPage';
import { SettingsPage } from './pages/SettingsPage';

const PAGE_NAMES: Record<string, string> = {
  '/': 'home',
  '/map': 'map',
  '/path': 'path',
  '/charity': 'charity',
  '/rewards': 'rewards',
  '/profile': 'profile',
  '/settings': 'settings',
  '/notifications': 'notifications',
  '/guide': 'guide',
  '/onboarding': 'onboarding',
};

function AnalyticsTracker() {
  const { trackPageView } = useApp();
  const location = useLocation();

  useEffect(() => {
    const page = PAGE_NAMES[location.pathname];
    if (page) trackPageView(page);
  }, [location.pathname, trackPageView]);

  return null;
}

function AuthenticatedApp() {
  const { loginRequired, dashboard, offlineDemo } = useApp();
  const location = useLocation();

  if (loginRequired) {
    return <LoginPage />;
  }

  const needsOnboarding =
    !offlineDemo &&
    dashboard !== null &&
    !dashboard.user.onboarding_completed &&
    location.pathname === '/';

  if (needsOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <>
      <AnalyticsTracker />
      <MobileShell>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/path" element={<PathPage />} />
          <Route path="/charity" element={<CharityPage />} />
          <Route path="/rewards" element={<RewardsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MobileShell>
      <RewardBottomSheet />
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AuthenticatedApp />
    </AppProvider>
  );
}
