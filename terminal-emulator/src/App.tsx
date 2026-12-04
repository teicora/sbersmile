import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BellRing,
  Fingerprint,
  LogOut,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { AdminApiError, adminApi, type AdminUser, type TerminalPoint } from './api';
import {
  clearToken,
  getTokenExpiryMs,
  isManuallyLoggedOut,
  isTokenExpiringSoon,
  OPERATOR_PASSWORD,
  OPERATOR_USERNAME,
  renewOperatorSession,
  signIn,
  storedToken,
  subscribeTokenChange,
} from './auth';
import { AdminButton } from './components/ui/AdminButton';
import { PushPanel } from './panels/PushPanel';
import { TerminalPanel } from './panels/TerminalPanel';
import { BiometryPanel } from './panels/BiometryPanel';

type Tab = 'terminal' | 'push' | 'biometry';

const TABS: { id: Tab; label: string; icon: typeof ScanFace }[] = [
  { id: 'terminal', label: 'Терминал', icon: ScanFace },
  { id: 'push', label: 'Push', icon: BellRing },
  { id: 'biometry', label: 'Биометрия', icon: Fingerprint },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('terminal');
  const [token, setToken] = useState<string | null>(() => {
    const saved = storedToken();
    return saved && !isTokenExpiringSoon(saved, 30_000) ? saved : null;
  });
  const [apiOnline, setApiOnline] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [phone, setPhone] = useState(OPERATOR_USERNAME);
  const [password, setPassword] = useState(OPERATOR_PASSWORD);
  const initialSessionChecked = useRef(false);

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

  useEffect(() => {
    return subscribeTokenChange((nextToken) => {
      setToken(nextToken);
      if (nextToken) {
        setAuthError(null);
      }
    });
  }, []);

  const refreshingRef = useRef<Promise<string | null> | null>(null);

  const handleUnauthorized = useCallback((error: unknown) => {
    const is401 =
      (error instanceof AdminApiError && error.status === 401) ||
      (typeof error === 'number' && error === 401);
    if (!is401) return;
    if (!refreshingRef.current) {
      refreshingRef.current = renewOperatorSession()
        .then((nextToken) => {
          if (nextToken) {
            setToken(nextToken);
            setAuthError(null);
            return nextToken;
          }
          clearToken(false);
          setToken(null);
          setUsers([]);
          setAuthError('Сессия истекла — войдите снова');
          return null;
        })
        .finally(() => {
          refreshingRef.current = null;
        });
    }
  }, []);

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
    await loadUsers(token);
  }, [loadUsers, token]);

  useEffect(() => {
    if (!token) return;
    void refresh();

    const timer = window.setInterval(() => {
      void loadUsers(token);
    }, 15000);

    return () => window.clearInterval(timer);
  }, [token, refresh, loadUsers]);

  useEffect(() => {
    if (!token) return;
    const expMs = getTokenExpiryMs(token);
    const delayMs = expMs ? Math.max(10_000, expMs - Date.now() - 60_000) : 600_000;
    const refreshTimer = window.setTimeout(() => {
      void renewOperatorSession();
    }, delayMs);

    const checkOnResume = () => {
      if (document.visibilityState === 'hidden') return;
      if (isTokenExpiringSoon(token, 90_000)) {
        void renewOperatorSession();
      }
    };
    window.addEventListener('focus', checkOnResume);
    document.addEventListener('visibilitychange', checkOnResume);

    return () => {
      window.clearTimeout(refreshTimer);
      window.removeEventListener('focus', checkOnResume);
      document.removeEventListener('visibilitychange', checkOnResume);
    };
  }, [token]);

  useEffect(() => {
    if (initialSessionChecked.current || token || isManuallyLoggedOut()) return;
    initialSessionChecked.current = true;
    setAuthBusy(true);
    renewOperatorSession()
      .then((issued) => {
        if (issued) {
          setToken(issued);
          setAuthError(null);
        }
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
    clearToken(true);
    setToken(null);
    setUsers([]);
    setAuthError(null);
  };

  return (
    <div className="min-h-screen bg-[#F2F4F7] text-[#101828]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        <header className="sber-card px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#159E4C] flex items-center justify-center text-white shrink-0">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
                <path d="M12 2C7 2 3.4 5.8 3.4 10.6c0 3.2 1.7 5.4 3.9 6.6l-1 4.8 5-3c.6.1 1.2.1 1.7.1 5 0 8.6-3.8 8.6-8.5C21.6 5.8 17 2 12 2zm.1 13.4c-3 0-5.4-2.4-5.4-5.3 0-3 2.4-5.3 5.4-5.3s5.4 2.4 5.4 5.3c0 2.9-2.4 5.3-5.4 5.3z" />
              </svg>
            </div>
            <p className="text-[15px] font-bold text-[#101828] leading-tight truncate">
              Админ-панель
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border ${
                apiOnline
                  ? 'bg-[#EAF7EF] border-[#C6EBD4] text-[#0E6E36]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{apiOnline ? 'API онлайн' : 'API офлайн'}</span>
            </span>
            {token ? (
              <button
                type="button"
                onClick={logout}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F6F8FA] border border-[#E2E7EE] text-[12px] font-semibold text-[#344054] hover:bg-[#ECEFF3] hover:text-[#101828] transition"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Выйти</span>
              </button>
            ) : null}
          </div>
        </header>

        {!token ? (
          <form
            onSubmit={(event) => void submitLogin(event)}
            className="max-w-md mx-auto sber-card p-6 space-y-4 mt-8"
          >
            <h1 className="text-[18px] font-bold text-[#101828]">Вход</h1>

            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#526071]">Логин</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="operator"
                autoComplete="username"
                className="w-full px-3.5 py-3 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[14.5px] text-[#101828] focus:bg-white focus:border-[#159E4C] focus:outline-none transition-colors"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#526071]">Пароль</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full px-3.5 py-3 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[14.5px] text-[#101828] focus:bg-white focus:border-[#159E4C] focus:outline-none transition-colors"
              />
            </label>

            {authError && (
              <p className="text-[13px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-[14px] px-3.5 py-2.5">
                {authError}
              </p>
            )}

            <AdminButton type="submit" loading={authBusy} loadingText="Входим…">
              Войти
            </AdminButton>
          </form>
        ) : (
          <>
            <nav
              aria-label="Разделы"
              className="grid grid-cols-3 bg-[#E5E9EF] rounded-[16px] p-1 gap-1"
            >
              {TABS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-[12px] text-[13.5px] font-semibold transition-all ${
                      active
                        ? 'bg-white text-[#101828] shadow-sm'
                        : 'text-[#526071] hover:text-[#101828]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-[#159E4C]' : 'text-[#667085]'}`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <main>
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
                  onSelectUser={selectUser}
                  onSent={refresh}
                  onUnauthorized={handleUnauthorized}
                />
              )}
              {tab === 'biometry' && (
                <BiometryPanel
                  token={token}
                  users={users}
                  selectedUserId={selectedUserId}
                  onSelectUser={selectUser}
                  reloadUsers={refresh}
                  onUnauthorized={handleUnauthorized}
                />
              )}
            </main>
          </>
        )}
      </div>
    </div>
  );
}
