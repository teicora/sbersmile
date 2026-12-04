import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  HeartHandshake,
  RefreshCw,
  ScanFace,
  Smile,
  Sparkles,
  Store,
  Terminal as TerminalIcon,
} from 'lucide-react';
import {
  adminApi,
  formatAdminDetail,
  generateIdempotencyKey,
  type AdminUser,
  type BiometryState,
  type SimulateResponse,
  type TerminalPoint,
} from '../api';
import { STATUS_LABEL } from './BiometryPanel';

type ScreenState =
  | 'idle'
  | 'scanning'
  | 'recognized'
  | 'paid_smile'
  | 'card_processing'
  | 'paid_card'
  | 'error';

interface LogEntry {
  id: string;
  timestamp: string;
  httpStatus: number;
  method: 'smile' | 'card';
  merchantName: string;
  amount: number;
  luchikiDelta: string;
  charityDelta: string;
  latencyMs: number;
  note: string;
}

const CHECK_PRESETS = [
  { amount: 243, hint: '+7 ₽ добро' },
  { amount: 386, hint: '+4 ₽ добро' },
  { amount: 1252, hint: '+8 ₽ добро' },
  { amount: 490, hint: 'ровный → +5 ₽' },
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  coffee: '☕ Кофейня',
  grocery: '🛒 Продукты',
  cafe: '🍽 Кафе',
  pharmacy: '💊 Аптека',
};

function formatRub(value: string | number | null | undefined): string {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return '0';
  return parsed.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

function calcPreviewRounding(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const delta = (10 - (Math.floor(amount) % 10)) % 10;
  return delta === 0 ? 5 : delta;
}

import { ClientSelector } from '../components/ClientSelector';

interface Props {
  token: string | null;
  users: AdminUser[];
  terminals: TerminalPoint[];
  selectedUserId: number | null;
  onSelectUser: (userId: number) => void;
  reloadTerminals: () => void;
  onPaid: () => void;
  onUnauthorized: (error: unknown) => void;
}

export function TerminalPanel({
  token,
  users,
  terminals,
  selectedUserId,
  onSelectUser,
  reloadTerminals,
  onPaid,
  onUnauthorized,
}: Props) {
  const [selectedTerminalId, setSelectedTerminalId] = useState<number>(terminals[0]?.id ?? 1);
  const [amountInput, setAmountInput] = useState<string>('243');
  const [screenState, setScreenState] = useState<ScreenState>('idle');
  const [lastResult, setLastResult] = useState<SimulateResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  useEffect(() => {
    if (terminals.length > 0 && !terminals.some((t) => t.id === selectedTerminalId)) {
      setSelectedTerminalId(terminals[0].id);
    }
  }, [selectedTerminalId, terminals]);

  const [biometry, setBiometry] = useState<BiometryState | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setBiometry(null);
  }, [selectedUserId]);

  useEffect(() => {
    if (!token || !selectedUserId) return;
    let cancelled = false;
    const load = () => {
      adminApi
        .biometryState(token, selectedUserId)
        .then((state) => {
          if (!cancelled) setBiometry(state);
        })
        .catch((err) => {
          if (!cancelled) onUnauthorized(err);
        });
    };
    void load();
    const timer = window.setInterval(load, biometry?.status === 'pending_ebs' ? 2000 : 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [token, selectedUserId, biometry?.status, onUnauthorized]);

  const biometryHint =
    biometry && biometry.user_id === selectedUserId
      ? {
          [selectedUserId ?? 0]: `ЕБС: ${STATUS_LABEL[biometry.status] ?? biometry.status}`,
        }
      : undefined;

  const selectedTerminal = useMemo(
    () => terminals.find((t) => t.id === selectedTerminalId) ?? terminals[0] ?? null,
    [selectedTerminalId, terminals],
  );

  const parsedAmount = Number(amountInput.replace(',', '.'));
  const normalizedAmount = Number.isFinite(parsedAmount)
    ? Math.round(parsedAmount * 100) / 100
    : NaN;
  const isAmountValid =
    Number.isFinite(normalizedAmount) && normalizedAmount >= 0.01 && normalizedAmount <= 1000000;
  const isBusy =
    screenState === 'scanning' ||
    screenState === 'recognized' ||
    screenState === 'card_processing';

  const sendPayment = async (method: 'smile' | 'card') => {
    if (!isAmountValid || isBusy || !token) return;
    setErrorMsg(null);
    setLastResult(null);

    if (method === 'smile') {
      setScreenState('scanning');
      await new Promise((resolve) => window.setTimeout(resolve, 950));
      if (!mountedRef.current) return;
      setScreenState('recognized');
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      if (!mountedRef.current) return;
    } else {
      setScreenState('card_processing');
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      if (!mountedRef.current) return;
    }

    const startedAt = performance.now();
    const timeLabel = new Date().toLocaleTimeString('ru-RU');

    try {
      const { status, data } = await adminApi.simulate(token, {
        user_id: selectedUserId ?? users[0]?.id ?? 1,
        terminal_id: selectedTerminal?.id ?? null,
        merchant_name: selectedTerminal?.name ?? 'Терминал Сбера',
        amount: normalizedAmount,
        method,
        has_smile_terminal: true,
        idempotency_key: generateIdempotencyKey(),
      });
      if (!mountedRef.current) return;
      const latencyMs = Math.round(performance.now() - startedAt);

      if (status !== 200) {
        if (status === 401) {
          onUnauthorized(401);
        }
        const detail = formatAdminDetail(data?.detail, status);
        setErrorMsg(detail);
        setScreenState('error');
        setLogs((prev) => [
          {
            id: `${Date.now()}-${Math.random()}`,
            timestamp: timeLabel,
            httpStatus: status,
            method,
            merchantName: selectedTerminal?.name ?? 'Терминал',
            amount: normalizedAmount,
            luchikiDelta: '0',
            charityDelta: '0 ₽',
            latencyMs,
            note: detail,
          },
          ...prev,
        ]);
        return;
      }

      setLastResult(data);
      setScreenState(method === 'smile' ? 'paid_smile' : 'paid_card');
      onPaid();
      setLogs((prev) => [
        {
          id: `${data.transaction_id}-${Date.now()}`,
          timestamp: timeLabel,
          httpStatus: status,
          method,
          merchantName: data.merchant_name,
          amount: Number(data.amount),
          luchikiDelta:
            method === 'smile'
              ? `+${data.luchiki_earned} Лучиков`
              : `-${data.missed_luchiki} упущено`,
          charityDelta:
            method === 'smile'
              ? `+${formatRub(data.charity_rounding_rub)} ₽`
              : `-${formatRub(data.missed_charity_rub)} ₽ упущено`,
          latencyMs,
          note:
            method === 'smile'
              ? `Стрик ${data.streak_after} · x${data.multiplier_applied}`
              : 'Отправлено уведомление упущенной выгоды',
        },
        ...prev,
      ]);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Нет соединения с backend');
      setScreenState('error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-[#101824] border border-white/10 p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#2CE651] to-[#21A038] flex items-center justify-center text-[#070B12]">
            <ScanFace className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white">Касса и биотерминал</h2>
            <p className="text-[11px] text-slate-400">
              Эмулирует оплату на кассе и отправляет событие в PWA по WebSocket
            </p>
          </div>
        </div>

        <ClientSelector
          users={users}
          value={selectedUserId}
          onChange={onSelectUser}
          biometryHint={biometryHint}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <section className="xl:col-span-7 rounded-3xl bg-[#101824] border border-white/10 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="terminal-select"
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5"
                >
                  <Store className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Торговая точка
                </label>
                <button
                  type="button"
                  onClick={reloadTerminals}
                  className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Обновить
                </button>
              </div>

              <select
                id="terminal-select"
                value={selectedTerminalId}
                onChange={(event) => {
                  setSelectedTerminalId(Number(event.target.value));
                  setScreenState('idle');
                }}
                className="w-full px-3.5 py-3 rounded-2xl bg-[#070B12] border border-white/15 text-sm font-bold text-white focus:border-[#2CE651] focus:outline-none"
              >
                {terminals.map((terminal) => (
                  <option key={terminal.id} value={terminal.id} className="bg-[#101824]">
                    {terminal.name} (+{terminal.bonus_luchiki}) · {terminal.address}
                  </option>
                ))}
              </select>

              {selectedTerminal && (
                <div className="rounded-2xl bg-[#070B12] border border-white/10 px-3.5 py-2 flex items-center justify-between gap-3 text-[11px]">
                  <span className="text-slate-300 font-semibold truncate">
                    {CATEGORY_LABELS[selectedTerminal.category] ?? selectedTerminal.category} ·{' '}
                    {selectedTerminal.promo_text}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#2CE651]/15 border border-[#2CE651]/35 text-[#2CE651] font-extrabold shrink-0">
                    +{selectedTerminal.bonus_luchiki}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Сумма чека
                </span>
                {isAmountValid && (
                  <span className="text-[11px] font-semibold text-[#38BDF8]">
                    Округление: +{calcPreviewRounding(parsedAmount)} ₽
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CHECK_PRESETS.map((preset) => {
                  const active = Number(amountInput) === preset.amount;
                  return (
                    <button
                      key={preset.amount}
                      type="button"
                      onClick={() => {
                        setAmountInput(String(preset.amount));
                        if (screenState !== 'idle' && !isBusy) setScreenState('idle');
                      }}
                      className={`p-2.5 rounded-2xl border text-left transition ${
                        active
                          ? 'bg-[#2CE651]/15 border-[#2CE651] text-white'
                          : 'bg-[#070B12] border-white/10 text-slate-200 hover:border-white/25'
                      }`}
                    >
                      <p className="text-sm font-black">{preset.amount.toLocaleString('ru-RU')} ₽</p>
                      <p className="text-[10px] text-[#38BDF8] font-medium mt-0.5">{preset.hint}</p>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={amountInput}
                  onChange={(event) => setAmountInput(event.target.value)}
                  placeholder="Любая сумма"
                  className="w-full px-3.5 py-3 pr-10 rounded-2xl bg-[#070B12] border border-white/15 text-lg font-black text-white focus:border-[#38BDF8] focus:outline-none"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400">₽</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={!isAmountValid || isBusy || !token}
              onClick={() => void sendPayment('smile')}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] font-black text-sm flex items-center justify-center gap-2 shadow-sber-glow disabled:opacity-45"
            >
              <Smile className="w-4 h-4" />
              Оплатить по биометрии
            </button>
            <button
              type="button"
              disabled={!isAmountValid || isBusy || !token}
              onClick={() => void sendPayment('card')}
              className="w-full py-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Оплатить картой (упущенная выгода)
            </button>
          </div>
        </section>

        <section className="xl:col-span-5 flex flex-col justify-center">
          <div className="rounded-[2rem] bg-gradient-to-b from-[#1A2433] to-[#0B1018] p-3.5 border border-white/15">
            <div className="flex items-center justify-between px-2 pb-2.5">
              <span className="text-[10px] font-black tracking-widest uppercase text-[#2CE651]">
                SBER BIOPAY
              </span>
              <span
                className={`w-2 h-2 rounded-full ${
                  screenState === 'scanning' ? 'bg-[#38BDF8] animate-ping' : 'bg-[#2CE651]'
                }`}
              />
            </div>

            <div
              className={`rounded-[1.5rem] bg-[#070B12] border-2 p-5 min-h-[320px] flex flex-col justify-between transition-colors ${
                screenState === 'paid_smile'
                  ? 'border-[#2CE651]'
                  : screenState === 'paid_card'
                    ? 'border-amber-400/70'
                    : screenState === 'error'
                      ? 'border-rose-500/70'
                      : screenState === 'scanning' || screenState === 'recognized'
                        ? 'border-[#2CE651]'
                        : 'border-[#21A038]/40'
              }`}
            >
              <div className="text-center space-y-0.5">
                <p className="text-[11px] text-slate-400 truncate">
                  {selectedTerminal?.name ?? 'Терминал Сбера'}
                </p>
                <p className="text-2xl font-black text-white">
                  {isAmountValid ? `${parsedAmount.toLocaleString('ru-RU')} ₽` : '0 ₽'}
                </p>
              </div>

              <div className="py-3 flex items-center justify-center text-center">
                <AnimatePresence mode="wait">
                  {screenState === 'idle' && (
                    <motion.div
                      key="idle"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="space-y-2"
                    >
                      <div className="w-20 h-20 mx-auto rounded-3xl border-2 border-dashed border-[#2CE651]/50 flex items-center justify-center text-[#2CE651]">
                        <ScanFace className="w-10 h-10" />
                      </div>
                      <p className="text-xs font-bold text-white">Посмотрите в камеру</p>
                      <p className="text-[11px] text-slate-400">Оплата за 1,5 секунды</p>
                    </motion.div>
                  )}

                  {screenState === 'scanning' && (
                    <motion.div
                      key="scanning"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="space-y-2"
                    >
                      <div className="relative w-24 h-24 mx-auto rounded-3xl border-2 border-[#38BDF8] flex items-center justify-center overflow-hidden">
                        <ScanFace className="w-12 h-12 text-[#38BDF8]" />
                        <motion.div
                          animate={{ y: [-40, 40, -40] }}
                          transition={{ duration: 1, repeat: Infinity }}
                          className="absolute inset-x-2 h-0.5 bg-[#2CE651] shadow-[0_0_12px_#2CE651]"
                        />
                      </div>
                      <p className="text-xs font-bold text-[#38BDF8]">Распознаём лицо…</p>
                    </motion.div>
                  )}

                  {screenState === 'recognized' && (
                    <motion.div key="recognized" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <CheckCircle2 className="w-14 h-14 text-[#2CE651] mx-auto" />
                      <p className="text-xs font-black text-[#2CE651] mt-1">Лицо распознано</p>
                    </motion.div>
                  )}

                  {screenState === 'paid_smile' && lastResult && (
                    <motion.div key="paid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2 w-full">
                      <CheckCircle2 className="w-12 h-12 text-[#2CE651] mx-auto" />
                      <p className="text-sm font-black text-[#2CE651]">Оплачено</p>
                      <div className="rounded-xl bg-[#101824] border border-[#2CE651]/30 p-2 text-[11px] space-y-1">
                        <p className="text-white font-bold inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-amber-300" />+{lastResult.luchiki_earned} Лучиков
                        </p>
                        {Number(lastResult.charity_rounding_rub) > 0 && (
                          <p className="text-[#38BDF8]">
                            <HeartHandshake className="w-3 h-3 inline" /> +{formatRub(lastResult.charity_rounding_rub)} ₽ в фонд
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {screenState === 'card_processing' && (
                    <motion.div key="card" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <CreditCard className="w-12 h-12 text-slate-300 mx-auto animate-pulse" />
                      <p className="text-xs font-bold text-slate-200 mt-1">Обработка карты…</p>
                    </motion.div>
                  )}

                  {screenState === 'paid_card' && lastResult && (
                    <motion.div key="paid_card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2 w-full">
                      <CreditCard className="w-12 h-12 text-amber-300 mx-auto" />
                      <p className="text-xs font-bold text-white">Оплачено картой</p>
                      <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 p-2 text-[10px] text-amber-200">
                        −{lastResult.missed_luchiki} Лучиков · −{formatRub(lastResult.missed_charity_rub)} ₽
                      </div>
                    </motion.div>
                  )}

                  {screenState === 'error' && (
                    <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-1 w-full">
                      <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" />
                      <p className="text-xs font-bold text-rose-300">Оплата отклонена</p>
                      <p className="text-[10px] text-slate-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2">
                        {errorMsg}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-white/10">
                <span>Биотерминал №{selectedTerminal?.id ?? 1}</span>
                {!['idle', 'scanning', 'recognized', 'card_processing'].includes(screenState) && (
                  <button
                    type="button"
                    onClick={() => setScreenState('idle')}
                    className="text-[#38BDF8] font-semibold"
                  >
                    Сбросить
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TerminalIcon className="w-4 h-4 text-[#38BDF8]" />
            <h3 className="text-xs font-bold text-white">Лог транзакций</h3>
          </div>
          <span className="text-[11px] text-slate-400">Записей: {logs.length}</span>
        </div>

        {logs.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            Отправьте оплату — запрос уйдёт в <code>POST /api/v1/transactions/simulate</code>.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl bg-[#070B12] border border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                      entry.httpStatus === 200
                        ? 'bg-[#2CE651]/15 text-[#2CE651]'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {entry.httpStatus}
                  </span>
                  <span className="text-slate-500 font-mono">{entry.timestamp}</span>
                  <span className="font-bold text-white">{entry.merchantName}</span>
                  <span className="text-slate-300">{entry.amount.toLocaleString('ru-RU')} ₽</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      entry.method === 'smile'
                        ? 'bg-[#2CE651]/15 text-[#2CE651]'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {entry.method === 'smile' ? 'Биометрия' : 'Карта'}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className={entry.method === 'smile' ? 'text-[#2CE651]' : 'text-amber-300'}>
                    {entry.luchikiDelta}
                  </span>
                  <span className="text-[#38BDF8]">{entry.charityDelta}</span>
                  <span className="text-slate-500">{entry.latencyMs} мс</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
