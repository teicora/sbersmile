import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { usePaymentWebSocket, type WSConnectionStatus } from '../hooks/usePaymentWebSocket';
import { api } from '../services/api';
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
  wsStatus: WSConnectionStatus;
  largeFont: boolean;
  toggleLargeFont: () => Promise<void>;
  activePayment: PaymentProcessedPayload | null;
  dismissPaymentSheet: () => void;
  refreshDashboard: () => Promise<void>;
  rescueUserStreak: (action: 'use_freeze' | 'pay_luchiki' | 'reset') => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const A11Y_STORAGE_KEY = 'sbersmile_a11y_large';

export function AppProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<number>(1);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activePayment, setActivePayment] = useState<PaymentProcessedPayload | null>(null);
  const [largeFont, setLargeFont] = useState<boolean>(() => {
    try {
      return localStorage.getItem(A11Y_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('a11y-large', largeFont);
    try {
      localStorage.setItem(A11Y_STORAGE_KEY, String(largeFont));
    } catch (err) {
      console.warn('Не удалось сохранить настройку шрифта', err);
    }
  }, [largeFont]);

  const refreshDashboard = useCallback(async () => {
    try {
      const [dashData, terminalsData] = await Promise.all([
        api.getDashboard(userId),
        api.getTerminals(),
      ]);
      setDashboard(dashData);
      setTerminals(terminalsData);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить данные');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setLoading(true);
    void refreshDashboard();
  }, [refreshDashboard]);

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

  const { status: wsStatus } = usePaymentWebSocket(userId, {
    onPaymentProcessed: handlePaymentProcessed,
    onStreakUpdated: handleStreakUpdated,
  });

  const toggleLargeFont = useCallback(async () => {
    const next = !largeFont;
    setLargeFont(next);
    try {
      await api.updateUserSettings(userId, { a11y_large_font: next });
    } catch (err) {
      console.warn('Настройка шрифта не синхронизирована с сервером', err);
    }
  }, [largeFont, userId]);

  const dismissPaymentSheet = useCallback(() => {
    setActivePayment(null);
  }, []);

  const rescueUserStreak = useCallback(
    async (action: 'use_freeze' | 'pay_luchiki' | 'reset') => {
      await api.rescueStreak(userId, action);
      setActivePayment(null);
      await refreshDashboard();
    },
    [refreshDashboard, userId],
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
        wsStatus,
        largeFont,
        toggleLargeFont,
        activePayment,
        dismissPaymentSheet,
        refreshDashboard,
        rescueUserStreak,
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
