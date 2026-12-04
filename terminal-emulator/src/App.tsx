import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BellRing,
  Fingerprint,
  LayoutDashboard,
  Loader2,
  LogOut,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { AdminApiError, adminApi, type AdminUser, type Overview, type PushStat, type TerminalPoint } from './api';
import {
  clearToken,
  DEFAULT_OPERATOR,
  OPERATOR_PASSWORD,
  OPERATOR_USERNAME,
  refreshOperatorToken,
  signIn,
  storedToken,
} from './auth';
import { OverviewPanel } from './panels/OverviewPanel';
import { PushPanel } from './panels/PushPanel';
import { TerminalPanel } from './panels/TerminalPanel';
import { BiometryPanel } from './panels/BiometryPanel';

type Tab = 'overview' | 'terminal' | 'push' | 'biometry';

const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Обзор', icon: LayoutDashboard },
  { id: 'terminal', label: 'Терминал', icon: ScanFace },
  { id: 'push', label: 'Push', icon: BellRing },
  { id: 'biometry', label: 'Биометрия', icon: Fingerprint },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('overview');
  const [token, setToken] = useState<string | null>(() => storedToken());
  const [apiOnline, setApiOnline] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [pushStats, setPushStats] = useState<PushStat[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [phone, setPhone] = useState(OPERATOR_USERNAME);
  const [password, setPassword] = useState(OPERATOR_PASSWORD);
  const autoLoginAttempted = useRef(false);

  const SELECTED_KEY = 'sbersmile_admin_client';
  const [selectedUserId, setSelectedUserId] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(SELECTED_KEY);
      return raw ? Number(raw) : null;
    } catch {
      return null;
    }
  });

  const selectUser = useCallback((userId: number) => {
    setSelectedUserId(userId);
    try {
      localStorage.setItem(SELECTED_KEY, String(userId));
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    if (users.length === 0) return;
    if (selectedUserId !== null && users.some((user) => user.id === selectedUserId)) return;
    selectUser(users[0].id);
  }, [users, selectedUserId, selectUser]);

  const refreshingRef = useRef<Promise<string | null> | null>(null);

  const handleUnauthorized = useCallback((error: unknown) => {
    const is401 =
      (error instanceof AdminApiError && error.status === 401) ||
      (typeof error === 'number' && error === 401);
    if (!is401) return;
    if (!refreshingRef.current) {
      refreshingRef.current = refreshOperatorToken()
        .then((nextToken) => {
          if (nextToken) {
            setToken(nextToken);
            setAuthError(null);
            return nextToken;
          }
          clearToken();
          setToken(null);
          setUsers([]);
          setOverview(null);
          setPushStats([]);
          setAuthError('Сессия истекла — войдите снова');
          return null;
        })
        .finally(() => {
          refreshingRef.current = null;
        });
    }
  }, []);

  const loadOverview = useCallback(
    async (activeToken: string | null) => {
      if (!activeToken) return;
      try {
        setOverview(await adminApi.overview(activeToken));
      } catch (error) {
        setOverview(null);
        handleUnauthorized(error);
      }
      try {
        setPushStats(await adminApi.pushStats(activeToken));
      } catch (error) {
        setPushStats([]);
        handleUnauthorized(error);
      }
    },
    [handleUnauthorized],
  );

  const loadUsers = useCallback(
    async (activeToken: string | null) => {
      if (!activeToken) return;
      try {
        setUsers(await adminApi.users(activeToken));
      } catch (error) {
        setUsers([]);
        handleUnauthorized(error);
      }
    },
    [handleUnauthorized],
  );

  const loadTerminals = useCallback(async () => {
    try {
      setTerminals(await adminApi.terminals());
    } catch {
      setTerminals([]);
    }
  }, []);

  useEffect(() => {
    adminApi
      .health()
      .then(() => setApiOnline(true))
      .catch(() => setApiOnline(false));
    void loadTerminals();
  }, [loadTerminals]);

  const refresh = useCallback(async () => {
    await Promise.all([loadUsers(token), loadOverview(token)]);
  }, [loadOverview, loadUsers, token]);

  useEffect(() => {
    if (!token) return;
    void refresh();

    const timer = window.setInterval(() => {
      void loadOverview(token);
      void loadUsers(token);
    }, 15000);

    return () => window.clearInterval(timer);
  }, [token, refresh, loadOverview, loadUsers]);

  useEffect(() => {
    if (autoLoginAttempted.current || token || !OPERATOR_PASSWORD) return;
    autoLoginAttempted.current = true;
    setAuthBusy(true);
    signIn(OPERATOR_USERNAME, OPERATOR_PASSWORD)
      .then((issued) => {
        setToken(issued);
        setAuthError(null);
      })
      .catch((error) => {
        setAuthError(error instanceof Error ? error.message : 'Не удалось войти');
      })
      .finally(() => {
        setAuthBusy(false);
      });
  }, [token]);

  const submitLogin = async (event?: FormEvent) => {
    event?.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const issued = await signIn(phone.trim(), password);
      setToken(issued);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Не удалось войти');
    } finally {
      setAuthBusy(false);
    }
  };

  const logout = () => {
    clearToken();
    setToken(null);
    setUsers([]);
    setOverview(null);
    setPushStats([]);
  };

  const operatorName = useMemo(
    () => users.find((user) => user.id === 1)?.full_name ?? DEFAULT_OPERATOR,
    [users],
  );

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-32 w-[520px] h-[520px] rounded-full bg-[#2CE651]/10 blur-[120px]" />
        <div className="absolute bottom-0 -left-40 w-[460px] h-[460px] rounded-full bg-[#38BDF8]/10 blur-[120px]" />
      </div>

      <div className="relative max-w-[1440px] mx-auto px-4 py-4 space-y-4">
        <header className="rounded-3xl bg-[#101824]/85 backdrop-blur-xl border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#2CE651] to-[#21A038] flex items-center justify-center text-[#070B12] font-black text-lg">
              ✓
            </div>
            <div>
              <p className="text-sm font-black text-white leading-tight">
                СберУлыбка · Админка стенда
              </p>
              <p className="text-[11px] text-slate-400">
                HACK the ICE · оператор {operatorName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold border ${
                apiOnline
                  ? 'bg-[#2CE651]/15 border-[#2CE651]/35 text-[#2CE651]'
                  : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              API {apiOnline ? 'онлайн' : 'офлайн'}
            </span>
            {token ? (
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-[11px] font-bold text-slate-300 hover:text-white"
              >
                <LogOut className="w-3.5 h-3.5" />
                Выйти
              </button>
            ) : null}
          </div>
        </header>

        {!token ? (
          <form
            onSubmit={(event) => void submitLogin(event)}
            className="max-w-md mx-auto rounded-3xl bg-[#101824] border border-white/10 p-5 space-y-3"
          >
            <h2 className="text-sm font-extrabold text-white">Вход оператора</h2>
            <p className="text-[11px] text-slate-400">
              Токен выдаёт Keycloak стенда. Без входа админ-эндпоинты отвечают 401.
            </p>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="operator"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#070B12] border border-white/15 text-sm text-white focus:border-[#2CE651] focus:outline-none"
            />
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Пароль"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#070B12] border border-white/15 text-sm text-white focus:border-[#2CE651] focus:outline-none"
            />
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] font-black text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Войти
            </button>
            {authError && (
              <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {authError}
              </p>
            )}
          </form>
        ) : (
          <>
            <nav className="rounded-3xl bg-[#101824]/85 backdrop-blur-xl border border-white/10 p-1.5 flex gap-1.5 overflow-x-auto no-scrollbar">
              {TABS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-bold transition ${
                      active
                        ? 'bg-[#2CE651] text-[#070B12] shadow-sber-glow'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <main>
              {tab === 'overview' && (
                <OverviewPanel
                  overview={overview}
                  users={users}
                  terminals={terminals}
                  pushStats={pushStats}
                  apiOnline={apiOnline}
                />
              )}
              {tab === 'terminal' && (
                <TerminalPanel
                  token={token}
                  users={users}
                  terminals={terminals}
                  selectedUserId={selectedUserId}
                  onSelectUser={selectUser}
                  reloadTerminals={loadTerminals}
                  onPaid={refresh}
                  onUnauthorized={handleUnauthorized}
                />
              )}
              {tab === 'push' && (
                <PushPanel
                  token={token}
                  users={users}
                  selectedUserId={selectedUserId}
                  onSent={refresh}
                  onUnauthorized={handleUnauthorized}
                />
              )}
              {tab === 'biometry' && (
                <BiometryPanel
                  token={token}
                  users={users}
                  reloadUsers={refresh}
                  onUnauthorized={handleUnauthorized}
                />
              )}
            </main>
          </>
        )}

        <footer className="text-center text-[10px] text-slate-600 pb-2">
          Демо-стенд «Оплата улыбкой» · данные тестовые
        </footer>
      </div>
    </div>
  );
}
