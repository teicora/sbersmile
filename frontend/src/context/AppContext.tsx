import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  DEMO_DASHBOARD,
  DEMO_TERMINALS,
} from '../data/demoFallback';
import { usePaymentWebSocket, type WSConnectionStatus } from '../hooks/usePaymentWebSocket';
import {
  ApiError,
  api,
  keycloakAuth,
  restoreAccessToken,
  setAccessToken,
  setRefreshHandler,
} from '../services/api';
import type {
  DashboardResponse,
  PaymentProcessedPayload,
  TerminalPoint,
} from '../types/api';

interface AppContextValue {
  userId: number;
  setUserId: (id: number) => void;
  dashboard: DashboardResponse | null;
  terminals: TerminalPoint[];
  loading: boolean;
  error: string | null;
  offlineDemo: boolean;
  enterOfflineDemo: () => void;
  wsStatus: WSConnectionStatus;
  dataVersion: number;
  liveToast: string | null;
  dismissToast: () => void;
  activePayment: PaymentProcessedPayload | null;
  openPaymentPreview: (payload: PaymentProcessedPayload) => void;
  dismissPaymentSheet: () => void;
  refreshDashboard: () => Promise<void>;
  rescueUserStreak: (action: 'use_freeze' | 'pay_luchiki' | 'reset') => Promise<void>;
  loginRequired: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: () => Promise<void>;
  logout: () => void;
  trackPageView: (page: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);
const SESSION_STORAGE_KEY = 'sbersmile_v2_session_id';

function getOrCreateSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    localStorage.setItem(SESSION_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return `anon-${Math.random().toString(36).slice(2)}`;
  }
}

const sessionId = getOrCreateSessionId();

function accessTokenHeader(): Record<string, string> {
  const token = restoreAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<number>(1);
  const [userResolved, setUserResolved] = useState<boolean>(!keycloakAuth.enabled());
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineDemo, setOfflineDemo] = useState<boolean>(false);
  const [dataVersion, setDataVersion] = useState<number>(0);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [activePayment, setActivePayment] = useState<PaymentProcessedPayload | null>(null);
  const [loginRequired, setLoginRequired] = useState<boolean>(
    keycloakAuth.enabled() && !restoreAccessToken(),
  );

  const showToast = useCallback((message: string) => {
    setLiveToast(message);
  }, []);

  const dismissToast = useCallback(() => {
    setLiveToast(null);
  }, []);

  useEffect(() => {
    if (!liveToast) return;
    const timer = window.setTimeout(() => setLiveToast(null), 4800);
    return () => window.clearTimeout(timer);
  }, [liveToast]);

  const loadMe = useCallback(async (): Promise<number | null> => {
    try {
      const me = await api.authMe();
      setUserId(me.user.id);
      setUserResolved(true);
      return me.user.id;
    } catch {
      return null;
    }
  }, []);

  const enterOfflineDemo = useCallback(() => {
    setOfflineDemo(true);
    setDashboard(DEMO_DASHBOARD);
    setTerminals(DEMO_TERMINALS);
    setError(null);
    setLoginRequired(false);
    setLoading(false);
  }, []);

  const refreshDashboard = useCallback(async () => {
    if (offlineDemo) return;
    try {
      if (!restoreAccessToken()) {
        if (keycloakAuth.enabled()) {
          setUserResolved(false);
          setLoginRequired(true);
          setLoading(false);
          return;
        }
        await api.demoLogin(userId);
      }
      let currentUserId = userId;
      if (keycloakAuth.enabled()) {
        const resolved = await loadMe();
        if (resolved === null) {
          setUserResolved(false);
          setLoginRequired(true);
          setLoading(false);
          return;
        }
        currentUserId = resolved;
      } else {
        setUserResolved(true);
      }
      const [dashData, terminalsData] = await Promise.all([
        api.getDashboard(currentUserId),
        api.getTerminals(),
      ]);
      setDashboard(dashData);
      setTerminals(terminalsData);
      setDataVersion((v) => v + 1);
      setError(null);
      setLoginRequired(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUserResolved(false);
        setLoginRequired(true);
      } else {
        setError(err instanceof Error ? err.message : 'Нет связи с сервером');
      }
    } finally {
      setLoading(false);
    }
  }, [userId, loadMe, offlineDemo]);

  useEffect(() => {
    setRefreshHandler(async () => {
      if (keycloakAuth.enabled()) {
        const renewed = await keycloakAuth.refresh();
        if (!renewed) {
          setAccessToken(null);
          setLoginRequired(true);
        }
        return renewed;
      }
      try {
        await api.demoLogin(userId);
        return true;
      } catch {
        return false;
      }
    });
    return () => setRefreshHandler(null);
  }, [userId]);

  useEffect(() => {
    if (!offlineDemo) {
      setLoading(true);
      void refreshDashboard();
    }
  }, [refreshDashboard, offlineDemo]);

  useEffect(() => {
    if (offlineDemo || loginRequired || !userResolved || !dashboard) return;
    if (dashboard.user.has_biometry && dashboard.user.biometrics_status !== 'pending_ebs') return;
    const isPending = dashboard.user.biometrics_status === 'pending_ebs';
    const intervalMs = isPending ? 2500 : 5000;
    const timer = window.setInterval(async () => {
      try {
        const state = await api.getBiometricsState(userId);
        if (state.status === 'active') {
          window.clearInterval(timer);
          showToast('Биометрия подтверждена в ЕБС! Оплата улыбкой активна');
          await refreshDashboard();
        }
      } catch {
        return;
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [offlineDemo, loginRequired, userResolved, dashboard, userId, refreshDashboard, showToast]);

  const handlePaymentProcessed = useCallback(
    (payload: PaymentProcessedPayload) => {
      setActivePayment(payload);
      void refreshDashboard();
    },
    [refreshDashboard],
  );

  const handleStreakUpdated = useCallback(() => {
    void refreshDashboard();
  }, [refreshDashboard]);

  const handleAchievementUnlocked = useCallback(
    (payload?: Record<string, unknown>) => {
      const title = typeof payload?.title === 'string' ? payload.title : null;
      showToast(title ? `Новый бейдж: «${title}»!` : 'Открыто новое достижение!');
      void refreshDashboard();
    },
    [refreshDashboard, showToast],
  );

  const handleRaffleWon = useCallback(
    (payload?: Record<string, unknown>) => {
      const prize = typeof payload?.prize === 'string' ? payload.prize : 'приз недели';
      showToast(`Поздравляем! Вы выиграли в розыгрыше: ${prize}`);
      void refreshDashboard();
    },
    [refreshDashboard, showToast],
  );

  const { status: wsStatus } = usePaymentWebSocket(
    userId,
    {
      onPaymentProcessed: handlePaymentProcessed,
      onStreakUpdated: handleStreakUpdated,
      onAchievementUnlocked: handleAchievementUnlocked,
      onRaffleWon: handleRaffleWon,
    },
    !loginRequired && !offlineDemo && userResolved,
  );

  const openPaymentPreview = useCallback((payload: PaymentProcessedPayload) => {
    setActivePayment(payload);
  }, []);

  const dismissPaymentSheet = useCallback(() => {
    setActivePayment(null);
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      setOfflineDemo(false);
      await keycloakAuth.login(username, password);
      setLoginRequired(false);
      setLoading(true);
      await refreshDashboard();
    },
    [refreshDashboard],
  );

  const register = useCallback(async () => {
    setOfflineDemo(false);
    setLoginRequired(false);
    setLoading(true);
    await refreshDashboard();
  }, [refreshDashboard]);

  const logout = useCallback(() => {
    keycloakAuth.logout();
    setOfflineDemo(false);
    setUserResolved(!keycloakAuth.enabled());
    setLoginRequired(true);
    setDashboard(null);
  }, []);

  const trackPageView = useCallback(
    (page: string) => {
      if (offlineDemo) return;
      void fetch('/api/v1/analytics/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...accessTokenHeader(),
        },
        keepalive: true,
        body: JSON.stringify({
          event_id: crypto.randomUUID(),
          session_id: sessionId,
          type: 'page_view',
          page,
          user_id: userId,
        }),
      }).catch(() => undefined);
    },
    [userId, offlineDemo],
  );

  const rescueUserStreak = useCallback(
    async (action: 'use_freeze' | 'pay_luchiki' | 'reset') => {
      if (offlineDemo) {
        setDashboard((prev) => {
          if (!prev) return prev;
          const u = { ...prev.user };
          if (action === 'use_freeze' && u.streak_freezes > 0) {
            u.streak_freezes -= 1;
            u.streak_at_risk = false;
          } else if (action === 'pay_luchiki' && u.luchiki_balance >= 30) {
            u.luchiki_balance -= 30;
            u.streak_at_risk = false;
          } else if (action === 'reset') {
            u.streak_count = 0;
            u.streak_multiplier = 1.0;
            u.streak_at_risk = false;
          }
          return { ...prev, user: u };
        });
        setActivePayment(null);
        return;
      }
      await api.rescueStreak(userId, action);
      setActivePayment(null);
      await refreshDashboard();
    },
    [offlineDemo, refreshDashboard, userId],
  );

  return (
    <AppContext.Provider
      value={{
        userId,
        setUserId,
        dashboard,
        terminals,
        loading,
        error,
        offlineDemo,
        enterOfflineDemo,
        wsStatus,
        dataVersion,
        liveToast,
        dismissToast,
        activePayment,
        openPaymentPreview,
        dismissPaymentSheet,
        refreshDashboard,
        rescueUserStreak,
        loginRequired,
        login,
        register,
        logout,
        trackPageView,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
