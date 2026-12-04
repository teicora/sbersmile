import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Fingerprint,
  Loader2,
  RefreshCw,
  ScanFace,
  ShieldOff,
  UserRoundCheck,
} from 'lucide-react';
import { adminApi, type AdminUser, type BiometryState } from '../api';
import { PanelHeader } from '../components/ui/PanelHeader';
import { BiometryStatusBadge } from '../components/ui/StatusBadge';

interface Props {
  token: string | null;
  users: AdminUser[];
  selectedUserId: number | null;
  onSelectUser: (userId: number) => void;
  reloadUsers: () => void;
  onUnauthorized: (error: unknown) => void;
}

export function BiometryPanel({
  token,
  users,
  selectedUserId,
  onSelectUser,
  reloadUsers,
  onUnauthorized,
}: Props) {
  const [states, setStates] = useState<Record<number, BiometryState>>({});
  const [busyUser, setBusyUser] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<{ id: string; text: string; at: string }[]>([]);
  const loadSeqRef = useRef(0);

  const addLog = (text: string) => {
    setLog((prev) => [
      { id: `${Date.now()}-${Math.random()}`, text, at: new Date().toLocaleTimeString('ru-RU') },
      ...prev,
    ]);
  };

  const loadStates = useCallback(async () => {
    if (!token) return;
    const seq = ++loadSeqRef.current;
    const next: Record<number, BiometryState> = {};
    for (const user of users) {
      try {
        next[user.id] = await adminApi.biometryState(token, user.id);
      } catch (err) {
        onUnauthorized(err);
        continue;
      }
    }
    if (seq !== loadSeqRef.current) return;
    setStates(next);
  }, [token, users, onUnauthorized]);

  useEffect(() => {
    void loadStates();
  }, [loadStates]);

  const pending = Object.values(states).some((state) => state.status === 'pending_ebs');

  useEffect(() => {
    if (!pending || !token) return;
    const timer = window.setInterval(() => {
      void loadStates();
      reloadUsers();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [pending, token, loadStates, reloadUsers]);

  const run = async (
    userId: number,
    action: 'request' | 'confirm' | 'revoke',
    label: string,
  ) => {
    if (!token || busyUser !== null) return;
    setBusyUser(userId);
    setError(null);
    try {
      const state =
        action === 'request'
          ? await adminApi.biometryRequest(token, userId)
          : action === 'confirm'
            ? await adminApi.biometryConfirm(token, userId)
            : await adminApi.biometryRevoke(token, userId);
      loadSeqRef.current += 1;
      setStates((prev) => ({ ...prev, [userId]: state }));
      addLog(label);
      reloadUsers();
    } catch (runError) {
      onUnauthorized(runError);
      setError(runError instanceof Error ? runError.message : 'Операция не выполнена');
    } finally {
      setBusyUser(null);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <section className="xl:col-span-8 sber-card p-5 space-y-4">
        <PanelHeader
          icon={Fingerprint}
          title="Биометрия"
        />

        <div className="space-y-2.5">
          {users.map((user) => {
            const state = states[user.id];
            const status = state?.status ?? user.biometrics_status;
            const isPending = status === 'pending_ebs';
            const isSelected = user.id === selectedUserId;
            const secondsLeft = state?.seconds_left ?? 0;
            const delay = state?.verification_delay_seconds ?? 5;

            return (
              <div
                key={user.id}
                onClick={() => onSelectUser(user.id)}
                className={`rounded-[18px] p-4 space-y-3 border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#F6FBF8] border-[#159E4C]/50'
                    : 'bg-[#F9FAFB] border-[#E6EAF0] hover:border-[#CBD4DF]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-[#101828]">
                      {user.full_name}{' '}
                      <span className="text-[#526071] font-normal text-[13px]">{user.phone}</span>
                    </p>
                    <p className="text-[12px] text-[#526071] mt-0.5 tabular-nums">
                      {user.city_name}, {user.luchiki_balance} Лучиков, серия {user.streak_count} нед.
                    </p>
                  </div>
                  <BiometryStatusBadge status={status} />
                </div>

                {isPending && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px] font-semibold text-[#1D4ED8]">
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Проверка ЕБС</span>
                      </span>
                      <span className="tabular-nums">{secondsLeft} с</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#DCE6F5] overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all"
                        style={{
                          width: `${Math.max(4, 100 - (secondsLeft / Math.max(1, delay)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div
                  className="flex flex-wrap gap-2"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={busyUser !== null || !token || isPending}
                    onClick={() =>
                      void run(user.id, 'request', `${user.full_name}: подана заявка в ЕБС`)
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-[12px] bg-[#EFF6FF] border border-[#BFDBFE] text-[12px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] inline-flex items-center gap-1.5 disabled:opacity-45 transition"
                  >
                    <ScanFace className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Подать заявку</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyUser !== null || !token || status === 'active'}
                    onClick={() =>
                      void run(user.id, 'confirm', `${user.full_name}: ЕБС подтвердил биометрию`)
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-[12px] bg-[#EAF7EF] border border-[#C6EBD4] text-[12px] font-semibold text-[#0E6E36] hover:bg-[#DCF1E5] inline-flex items-center gap-1.5 disabled:opacity-45 transition"
                  >
                    <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Подтвердить</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyUser !== null || !token || status === 'none'}
                    onClick={() =>
                      void run(user.id, 'revoke', `${user.full_name}: согласие отозвано`)
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-[12px] bg-white border border-[#E2E7EE] text-[12px] font-semibold text-[#526071] hover:text-[#101828] hover:border-[#CBD4DF] inline-flex items-center gap-1.5 disabled:opacity-45 transition"
                  >
                    <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Отозвать</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <p className="text-[12.5px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-[14px] px-3.5 py-2.5">
            {error}
          </p>
        )}
      </section>

      <section className="xl:col-span-4 space-y-4">
        <div className="sber-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14.5px] font-bold text-[#101828]">Журнал</h3>
            <button
              type="button"
              onClick={() => {
                void loadStates();
                reloadUsers();
              }}
              className="text-[12px] font-semibold text-[#526071] hover:text-[#101828] inline-flex items-center gap-1 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Обновить</span>
            </button>
          </div>
          {log.length === 0 ? (
            <p className="text-[12.5px] text-[#526071]">Событий пока нет</p>
          ) : (
            <div className="rounded-[16px] border border-[#E6EAF0] overflow-hidden divide-y divide-[#EFF2F6]">
              {log.map((entry) => (
                <div
                  key={entry.id}
                  className="bg-white px-3.5 py-2.5 text-[12.5px] flex items-start gap-2.5"
                >
                  <UserRoundCheck className="w-4 h-4 text-[#159E4C] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[#101828] font-medium">{entry.text}</p>
                    <p className="text-[#667085] font-mono text-[11px] mt-0.5">{entry.at}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
