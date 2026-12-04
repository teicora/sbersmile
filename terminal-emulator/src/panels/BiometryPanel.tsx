import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Fingerprint,
  Loader2,
  RefreshCw,
  RotateCcw,
  ScanFace,
  ShieldOff,
  UserRoundCheck,
} from 'lucide-react';
import { adminApi, type AdminUser, type BiometryState } from '../api';

interface Props {
  token: string | null;
  users: AdminUser[];
  reloadUsers: () => void;
  onUnauthorized: (error: unknown) => void;
}

export const STATUS_LABEL: Record<string, string> = {
  none: 'Не зарегистрирована',
  pending_ebs: 'ЕБС проверяет',
  active: 'Подтверждена ЕБС',
  paused: 'На паузе',
};

function statusClass(status: string): string {
  if (status === 'active') return 'bg-[#2CE651]/15 border-[#2CE651]/40 text-[#2CE651]';
  if (status === 'pending_ebs') return 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#38BDF8]';
  if (status === 'paused') return 'bg-amber-400/15 border-amber-400/40 text-amber-300';
  return 'bg-white/5 border-white/15 text-slate-300';
}

export function BiometryPanel({ token, users, reloadUsers, onUnauthorized }: Props) {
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
      <section className="xl:col-span-8 rounded-3xl bg-[#101824] border border-white/10 p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[#2CE651]/15 border border-[#2CE651]/30 flex items-center justify-center text-[#2CE651]">
            <Fingerprint className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white">Эмулятор «Госуслуги Биометрия»</h2>
            <p className="text-[11px] text-slate-400">
              Сторона ЕБС: заявка → проверка → подтверждение. PWA подхватывает статус сам.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#070B12] border border-white/10 px-3.5 py-3 text-[11px] text-slate-300 leading-relaxed">
          <span className="text-white font-bold">Как это выглядит в жизни.</span> Пользователь в
          приложении нажимает «Запросить регистрацию в ЕБС» — заявка уходит в «Госуслуги
          Биометрия». Там он делает селфи и произносит цифры, ЕБС подтверждает запись и отдаёт
          статус. Приложение само опрашивает статус и включает оплату улыбкой — без галочек.
        </div>

        <div className="space-y-2">
          {users.map((user) => {
            const state = states[user.id];
            const status = state?.status ?? user.biometrics_status;
            const isPending = status === 'pending_ebs';
            const secondsLeft = state?.seconds_left ?? 0;
            const delay = state?.verification_delay_seconds ?? 5;

            return (
              <div
                key={user.id}
                className="rounded-2xl bg-[#070B12] border border-white/10 p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">
                      {user.full_name}{' '}
                      <span className="text-slate-500 font-normal">· {user.phone}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {user.city_name} · {user.luchiki_balance} Лучиков · стрик{' '}
                      {user.streak_count}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${statusClass(status)}`}
                  >
                    {STATUS_LABEL[status] ?? status}
                  </span>
                </div>

                {isPending && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#38BDF8]">
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ЕБС обрабатывает селфи и голос
                      </span>
                      <span className="tabular-nums">{secondsLeft} с</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#38BDF8] transition-all"
                        style={{
                          width: `${Math.max(4, 100 - (secondsLeft / Math.max(1, delay)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyUser !== null || !token || isPending}
                    onClick={() =>
                      void run(user.id, 'request', `${user.full_name}: подана заявка в ЕБС`)
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[11px] font-bold text-[#38BDF8] inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <ScanFace className="w-3.5 h-3.5" />
                    Подать заявку
                  </button>
                  <button
                    type="button"
                    disabled={busyUser !== null || !token || status === 'active'}
                    onClick={() =>
                      void run(user.id, 'confirm', `${user.full_name}: ЕБС подтвердил биометрию`)
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#2CE651]/15 border border-[#2CE651]/35 text-[11px] font-bold text-[#2CE651] inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <BadgeCheck className="w-3.5 h-3.5" />
                    Подтвердить в ЕБС
                  </button>
                  <button
                    type="button"
                    disabled={busyUser !== null || !token || status === 'none'}
                    onClick={() =>
                      void run(user.id, 'revoke', `${user.full_name}: согласие отозвано`)
                    }
                    className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/15 text-[11px] font-bold text-slate-300 inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    Отозвать
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
            {error}
          </p>
        )}
      </section>

      <section className="xl:col-span-4 space-y-4">
        <div className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white">Журнал ЕБС</h3>
            <button
              type="button"
              onClick={() => {
                void loadStates();
                reloadUsers();
              }}
              className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Обновить
            </button>
          </div>
          {log.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              Действия оператора появятся здесь — как события в системе ЕБС.
            </p>
          ) : (
            log.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl bg-[#070B12] border border-white/10 px-3 py-2 text-[11px] flex items-start gap-2"
              >
                <UserRoundCheck className="w-3.5 h-3.5 text-[#2CE651] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-slate-200">{entry.text}</p>
                  <p className="text-slate-500 font-mono">{entry.at}</p>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-2 text-[11px] text-slate-300">
          <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5 text-[#38BDF8]" />
            Что происходит на стороне приложения
          </h3>
          <p>
            После заявки PWA опрашивает <code>GET /users/&#123;id&#125;/biometrics</code> каждые 2
            секунды. Как только ЕБС подтвердит запись, статус станет <code>active</code>, а шаг
            подключения закроется автоматически.
          </p>
          <p>
            Задержка проверки задаётся переменной <code>EBS_VERIFICATION_SECONDS</code> (сейчас{' '}
            {states[users[0]?.id ?? 0]?.verification_delay_seconds ?? 5} с).
          </p>
        </div>
      </section>
    </div>
  );
}
