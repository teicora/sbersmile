import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DEMO_DASHBOARD,
  DEMO_TERMINALS,
} from '../data/demoFallback';
import { usePaymentWebSocket, type WSConnectionStatus } from '../hooks/usePaymentWebSocket';
import {
  API_BASE,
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
  UserNotificationItem,
} from '../types/api';
import { formatRub } from '../utils/money';
import { generateUuid } from '../utils/uuid';

export type NotificationKind = 'push' | 'payment' | 'reward' | 'achievement' | 'warning' | 'system';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: string;
  route?: string;
  read: boolean;
}

interface StoredNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: string;
  route?: string;
}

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
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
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

function readIdsStorageKey(uid: number): string {
  return `sbersmile_v2_notif_read_${uid}`;
}

function loadReadIds(uid: number): Set<string> {
  try {
    const raw = localStorage.getItem(readIdsStorageKey(uid));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveReadIds(uid: number, ids: Set<string>): void {
  try {
    localStorage.setItem(readIdsStorageKey(uid), JSON.stringify(Array.from(ids).slice(-120)));
  } catch {
    return;
  }
}

function getOrCreateSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const fresh = generateUuid();
    localStorage.setItem(SESSION_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return generateUuid();
  }
}

const sessionId = getOrCreateSessionId();

function accessTokenHeader(): Record<string, string> {
  const token = restoreAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function AppProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [userId, setUserIdState] = useState<number>(1);
  const userIdRef = useRef<number>(1);
  const [userResolved, setUserResolved] = useState<boolean>(!keycloakAuth.enabled());
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineDemo, setOfflineDemo] = useState<boolean>(false);
  const [dataVersion, setDataVersion] = useState<number>(0);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [backendPushNotifications, setBackendPushNotifications] = useState<UserNotificationItem[]>([]);
  const [liveNotifications, setLiveNotifications] = useState<StoredNotification[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => loadReadIds(1));
  const [activePayment, setActivePayment] = useState<PaymentProcessedPayload | null>(null);

  useEffect(() => {
    setReadNotifIds(loadReadIds(userId));
    setLiveNotifications([]);
    setBackendPushNotifications([]);
  }, [userId]);

  const pushNotification = useCallback((item: Omit<StoredNotification, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => {
    const next: StoredNotification = {
      id: item.id ?? `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: item.kind,
      title: item.title,
      body: item.body,
      route: item.route,
      createdAt: item.createdAt ?? new Date().toISOString(),
    };
    setLiveNotifications((prev) => [next, ...prev.filter((n) => n.id !== next.id)].slice(0, 20));
  }, []);
  const [loginRequired, setLoginRequired] = useState<boolean>(
    keycloakAuth.enabled() && !restoreAccessToken(),
  );

  const setUserId = useCallback((nextId: number) => {
    if (!keycloakAuth.enabled() && nextId !== userIdRef.current) {
      setAccessToken(null);
    }
    userIdRef.current = nextId;
    setUserIdState(nextId);
  }, []);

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

  const enterOfflineDemo = useCallback(() => {
    navigate('/', { replace: true });
    setOfflineDemo(true);
    setDashboard(DEMO_DASHBOARD);
    setTerminals(DEMO_TERMINALS);
    setError(null);
    setLoginRequired(false);
    setLoading(false);
  }, [navigate]);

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
        await api.demoLogin(userIdRef.current);
      }
      let currentUserId = userIdRef.current;
      if (keycloakAuth.enabled()) {
        const me = await api.authMe();
        currentUserId = me.user.id;
        if (userIdRef.current !== currentUserId) {
          userIdRef.current = currentUserId;
          setUserIdState(currentUserId);
        }
        setUserResolved(true);
      } else {
        setUserResolved(true);
      }
      const [dashData, terminalsData, pushList] = await Promise.all([
        api.getDashboard(currentUserId),
        api.getTerminals(),
        api.getNotifications(currentUserId).catch(() => [] as UserNotificationItem[]),
      ]);
      setDashboard(dashData);
      setTerminals(terminalsData);
      setBackendPushNotifications(pushList);
      setDataVersion((v) => v + 1);
      setError(null);
      setLoginRequired(false);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        if (err.status === 403 && keycloakAuth.enabled()) {
          setAccessToken(null);
        }
        setUserResolved(false);
        setLoginRequired(keycloakAuth.enabled());
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Нет связи с сервером');
      }
    } finally {
      setLoading(false);
    }
  }, [offlineDemo]);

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
        await api.demoLogin(userIdRef.current);
        return true;
      } catch {
        return false;
      }
    });
    return () => setRefreshHandler(null);
  }, []);

  useEffect(() => {
    if (!offlineDemo) {
      setLoading(true);
      void refreshDashboard();
    }
  }, [refreshDashboard, offlineDemo, userId]);

  useEffect(() => {
    if (offlineDemo || loginRequired || !userResolved || !dashboard) return;
    if (dashboard.user.has_biometry && dashboard.user.biometrics_status !== 'pending_ebs') return;
    let cancelled = false;
    const isPending = dashboard.user.biometrics_status === 'pending_ebs';
    const intervalMs = isPending ? 2500 : 5000;
    const timer = window.setInterval(async () => {
      try {
        const state = await api.getBiometricsState(userIdRef.current);
        if (cancelled) return;
        if (state.status === 'active') {
          window.clearInterval(timer);
          showToast('Биометрия подтверждена в ЕБС! Оплата улыбкой активна');
          pushNotification({
            id: `bio-active-${userIdRef.current}`,
            kind: 'system',
            title: 'Оплата улыбкой активирована',
            body: 'Биометрия подтверждена в ЕБС — можно оплачивать покупки на терминалах Сбера',
            route: '/map',
          });
          await refreshDashboard();
        }
      } catch {
        return;
      }
    }, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [offlineDemo, loginRequired, userResolved, dashboard, refreshDashboard, showToast]);

  const handlePaymentProcessed = useCallback(
    (payload: PaymentProcessedPayload) => {
      setActivePayment(payload);
      const isMissed = payload.method !== 'smile' && payload.has_smile_terminal;
      pushNotification({
        id: `tx-${payload.transaction_id}`,
        kind: isMissed ? 'warning' : 'payment',
        title: isMissed
          ? `Упущено ${payload.missed_luchiki} Лучиков`
          : `Начислено +${payload.luchiki_earned} Лучиков`,
        body: isMissed
          ? `В «${payload.merchant_name}» на кассе была оплата улыбкой`
          : `${payload.merchant_name} — покупка на ${payload.amount} ₽`,
        route: '/',
      });
      void refreshDashboard();
    },
    [pushNotification, refreshDashboard],
  );

  const handleStreakUpdated = useCallback(() => {
    void refreshDashboard();
  }, [refreshDashboard]);

  const handleAchievementUnlocked = useCallback(
    (payload?: Record<string, unknown>) => {
      const code = typeof payload?.code === 'string' ? payload.code : '';
      const title = typeof payload?.title === 'string' ? payload.title : null;
      const luchikiReward =
        typeof payload?.luchiki_reward === 'number' ? payload.luchiki_reward : 0;
      if (title) {
        setActivePayment((prev) => {
          if (!prev || prev.method !== 'smile') return prev;
          const exists = prev.unlocked_achievements.some(
            (item) => (code && item.code === code) || item.title === title,
          );
          if (exists) return prev;
          return {
            ...prev,
            unlocked_achievements: [
              ...prev.unlocked_achievements,
              { code: code || title, title, luchiki_reward: luchikiReward },
            ],
          };
        });
      }
      showToast(title ? `Новый бейдж: «${title}»!` : 'Открыто новое достижение!');
      pushNotification({
        kind: 'achievement',
        title: title ? `Новое достижение: «${title}»` : 'Открыто новое достижение',
        body: 'Посмотрите коллекцию бейджей в вашем профиле',
        route: '/profile',
      });
      void refreshDashboard();
    },
    [pushNotification, refreshDashboard, showToast],
  );

  const handleRaffleWon = useCallback(
    (payload?: Record<string, unknown>) => {
      const promo =
        typeof payload?.promo_code === 'string'
          ? payload.promo_code
          : typeof payload?.prize === 'string'
            ? payload.prize
            : 'приз недели';
      showToast(`Поздравляем! Вы выиграли в розыгрыше: ${promo}`);
      pushNotification({
        kind: 'reward',
        title: 'Вы выиграли в розыгрыше',
        body: `Ваш приз: ${promo}. Подробности в разделе «Лучики»`,
        route: '/rewards',
      });
      void refreshDashboard();
    },
    [pushNotification, refreshDashboard, showToast],
  );

  const handlePushNotification = useCallback(
    (payload?: Record<string, unknown>) => {
      const title = typeof payload?.title === 'string' ? payload.title : 'СберУлыбка';
      const body = typeof payload?.body === 'string' ? payload.body : '';
      const url = typeof payload?.url === 'string' ? payload.url : '/';
      const createdAt =
        typeof payload?.created_at === 'string' ? payload.created_at : new Date().toISOString();
      const rawId = payload?.id;
      const id =
        typeof rawId === 'number' || typeof rawId === 'string'
          ? `push-${rawId}`
          : `push-${Date.now()}`;
      showToast(body ? `${title} — ${body}` : title);
      pushNotification({
        id,
        kind: 'push',
        title,
        body,
        route: url,
        createdAt,
      });
      if (typeof rawId === 'number') {
        setBackendPushNotifications((prev) => {
          if (prev.some((item) => item.id === rawId)) return prev;
          return [
            {
              id: rawId,
              kind: 'push',
              title,
              body,
              url,
              created_at: createdAt,
            },
            ...prev,
          ];
        });
      }
    },
    [pushNotification, showToast],
  );

  useEffect(() => {
    const onLocalPush = (event: Event) => {
      const detail = (event as CustomEvent<{ title?: string; body?: string; url?: string; sent_at?: string }>).detail;
      if (!detail?.title) return;
      pushNotification({
        kind: 'push',
        title: detail.title,
        body: detail.body ?? '',
        route: detail.url ?? '/',
        createdAt: detail.sent_at ?? new Date().toISOString(),
      });
    };
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; payload?: Record<string, unknown> } | null;
      if (data?.type === 'PUSH_RECEIVED' && data.payload) {
        const title = typeof data.payload.title === 'string' ? data.payload.title : 'СберУлыбка';
        const body = typeof data.payload.body === 'string' ? data.payload.body : '';
        const url = typeof data.payload.url === 'string' ? data.payload.url : '/';
        const sentAt =
          typeof data.payload.sent_at === 'string'
            ? data.payload.sent_at
            : new Date().toISOString();
        pushNotification({
          id: `sw-push-${title}-${sentAt}`,
          kind: 'push',
          title,
          body,
          route: url,
          createdAt: sentAt,
        });
      }
    };
    window.addEventListener('sbersmile:local-push', onLocalPush);
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('sbersmile:local-push', onLocalPush);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [pushNotification]);

  const notifications = useMemo<AppNotification[]>(() => {
    const derived: StoredNotification[] = [];

    for (const pushItem of backendPushNotifications) {
      derived.push({
        id: `push-${pushItem.id}`,
        kind: 'push',
        title: pushItem.title,
        body: pushItem.body,
        createdAt: pushItem.created_at,
        route: pushItem.url ?? '/',
      });
    }

    if (dashboard) {
      const { user, recent_transactions } = dashboard;

      if (user.streak_at_risk && user.streak_count > 0) {
        derived.push({
          id: `streak-risk-${user.id}-${user.streak_count}`,
          kind: 'warning',
          title: `Серия ${user.streak_count} нед. под угрозой`,
          body: 'Спасите серию заморозкой или за Лучики, чтобы не потерять множитель',
          createdAt: new Date().toISOString(),
          route: '/',
        });
      }

      if (!user.has_biometry) {
        derived.push({
          id: `onboarding-bio-${user.id}`,
          kind: 'system',
          title: 'Подключите оплату улыбкой',
          body: 'Настройка займёт 2 минуты и принесёт +20 Лучиков на старт',
          createdAt: new Date(Date.now() - 10 * 60000).toISOString(),
          route: user.onboarding_completed ? '/guide' : '/onboarding',
        });
      }

      if ((user.total_smiles_count || user.streak_count) >= 5) {
        derived.push({
          id: `path-season-prize-${user.id}`,
          kind: 'reward',
          title: 'Подарок на Новогоднем пути',
          body: 'Проверьте доступные награды и успейте дойти до главного приза сезона',
          createdAt: new Date(Date.now() - 25 * 60000).toISOString(),
          route: '/path',
        });
      }

      for (const tx of recent_transactions.slice(0, 6)) {
        const isMissed = tx.method !== 'smile' && tx.has_smile_terminal;
        const rounding = formatRub(tx.charity_rounding_rub);
        derived.push({
          id: `tx-${tx.id}`,
          kind: isMissed ? 'warning' : 'payment',
          title: isMissed
            ? `Упущено ${tx.missed_luchiki} Лучиков`
            : `Начислено +${tx.luchiki_earned} Лучиков`,
          body: isMissed
            ? `${tx.merchant_name} — покупка картой на ${tx.amount} ₽, на кассе была улыбка`
            : `${tx.merchant_name} — оплата улыбкой на ${tx.amount} ₽${
                rounding !== '0' ? `, +${rounding} ₽ в фонд` : ''
              }`,
          createdAt: tx.created_at,
          route: '/',
        });
      }
    }

    const byId = new Map<string, StoredNotification>();
    for (const item of derived) byId.set(item.id, item);
    for (const item of liveNotifications) {
      if (item.id.startsWith('sw-push-')) {
        const dup = Array.from(byId.values()).some(
          (existing) =>
            existing.kind === 'push' &&
            existing.title === item.title &&
            existing.body === item.body &&
            Math.abs(new Date(existing.createdAt).getTime() - new Date(item.createdAt).getTime()) <
              60000,
        );
        if (dup) continue;
      }
      if (!byId.has(item.id)) byId.set(item.id, item);
    }

    return Array.from(byId.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((item) => ({
        ...item,
        read: readNotifIds.has(item.id),
      }));
  }, [backendPushNotifications, dashboard, liveNotifications, readNotifIds]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      setReadNotifIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        saveReadIds(userIdRef.current, next);
        return next;
      });
    },
    [],
  );

  const markAllNotificationsRead = useCallback(() => {
    setReadNotifIds((prev) => {
      const next = new Set(prev);
      for (const n of notifications) next.add(n.id);
      saveReadIds(userIdRef.current, next);
      return next;
    });
  }, [notifications]);

  const { status: wsStatus } = usePaymentWebSocket(
    userId,
    {
      onPaymentProcessed: handlePaymentProcessed,
      onStreakUpdated: handleStreakUpdated,
      onAchievementUnlocked: handleAchievementUnlocked,
      onRaffleWon: handleRaffleWon,
      onPushNotification: handlePushNotification,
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
      await keycloakAuth.login(username, password);
      try {
        const me = await api.authMe();
        userIdRef.current = me.user.id;
        setUserIdState(me.user.id);
        setUserResolved(true);
      } catch (err) {
        keycloakAuth.logout();
        throw err;
      }
      navigate('/', { replace: true });
      setOfflineDemo(false);
      setLoginRequired(false);
      setLoading(true);
      await refreshDashboard();
    },
    [navigate, refreshDashboard],
  );

  const register = useCallback(async () => {
    navigate('/onboarding', { replace: true });
    setOfflineDemo(false);
    setLoginRequired(false);
    setLoading(true);
    await refreshDashboard();
  }, [navigate, refreshDashboard]);

  const logout = useCallback(() => {
    keycloakAuth.logout();
    setDashboard(null);
    navigate('/', { replace: true });
    if (keycloakAuth.enabled()) {
      setOfflineDemo(false);
      setUserResolved(false);
      setLoginRequired(true);
    } else {
      enterOfflineDemo();
    }
  }, [enterOfflineDemo, navigate]);

  const trackPageView = useCallback(
    (page: string) => {
      if (offlineDemo || loginRequired || !userResolved) return;
      void fetch(`${API_BASE}/analytics/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...accessTokenHeader(),
        },
        keepalive: true,
        body: JSON.stringify({
          event_id: generateUuid(),
          session_id: sessionId,
          type: 'page_view',
          page,
          user_id: userId,
        }),
      }).catch(() => undefined);
    },
    [userId, offlineDemo, loginRequired, userResolved],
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
      await api.rescueStreak(userIdRef.current, action);
      setActivePayment(null);
      await refreshDashboard();
    },
    [offlineDemo, refreshDashboard],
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
        notifications,
        unreadNotificationsCount,
        markNotificationRead,
        markAllNotificationsRead,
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
