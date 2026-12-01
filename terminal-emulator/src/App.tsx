import { useCallback, useEffect, useState } from 'react';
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
  UserCheck,
  Wifi,
} from 'lucide-react';

interface TerminalPoint {
  id: number;
  name: string;
  category: string;
  address: string;
  bonus_luchiki: number;
  promo_text: string;
}

interface DemoUser {
  id: number;
  full_name: string;
  city_name: string;
  streak_count: number;
  luchiki_balance: number;
}

interface SimulateResponse {
  transaction_id: number;
  method: 'smile' | 'card';
  status: string;
  merchant_name: string;
  amount: number;
  luchiki_earned: number;
  base_luchiki: number;
  bonus_luchiki: number;
  luchiki_balance: number;
  multiplier_applied: number;
  streak_after: number;
  charity_rounding_rub: number;
  fund_name: string | null;
  missed_luchiki: number;
  missed_charity_rub: number;
}

interface TxLogEntry {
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

type TerminalScreenState =
  | 'idle'
  | 'scanning'
  | 'recognized'
  | 'paid_smile'
  | 'card_processing'
  | 'paid_card'
  | 'error';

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

function calcPreviewRounding(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const delta = (10 - (Math.floor(amount) % 10)) % 10;
  return delta === 0 ? 5 : delta;
}

export default function App() {
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [selectedTerminalId, setSelectedTerminalId] = useState<number>(1);
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [userId, setUserId] = useState<number>(1);
  const [amountInput, setAmountInput] = useState<string>('243');
  const [apiOnline, setApiOnline] = useState<boolean>(false);

  const [screenState, setScreenState] = useState<TerminalScreenState>('idle');
  const [lastResult, setLastResult] = useState<SimulateResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logs, setLogs] = useState<TxLogEntry[]>([]);

  const loadInitialData = useCallback(async () => {
    try {
      const [healthRes, termsRes, usersRes] = await Promise.all([
        fetch('/api/v1/health'),
        fetch('/api/v1/terminals'),
        fetch('/api/v1/users/demo'),
      ]);
      setApiOnline(healthRes.ok);
      if (termsRes.ok) {
        const terms = (await termsRes.json()) as TerminalPoint[];
        setTerminals(terms);
        if (terms.length > 0) {
          setSelectedTerminalId((prev) =>
            terms.some((t) => t.id === prev) ? prev : terms[0].id,
          );
        }
      }
      if (usersRes.ok) {
        const demoUsers = (await usersRes.json()) as DemoUser[];
        setUsers(demoUsers);
      }
    } catch {
      setApiOnline(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const selectedTerminal =
    terminals.find((t) => t.id === selectedTerminalId) ?? terminals[0] ?? null;
  const parsedAmount = Number(amountInput.replace(',', '.'));
  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const isBusy =
    screenState === 'scanning' ||
    screenState === 'recognized' ||
    screenState === 'card_processing';

  const sendPayment = async (method: 'smile' | 'card') => {
    if (!isAmountValid || isBusy) return;
    setErrorMsg(null);
    setLastResult(null);

    if (method === 'smile') {
      setScreenState('scanning');
      await new Promise((r) => window.setTimeout(r, 1050));
      setScreenState('recognized');
      await new Promise((r) => window.setTimeout(r, 450));
    } else {
      setScreenState('card_processing');
      await new Promise((r) => window.setTimeout(r, 450));
    }

    const startedAt = performance.now();
    try {
      const res = await fetch('/api/v1/transactions/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          terminal_id: selectedTerminal?.id ?? null,
          merchant_name: selectedTerminal?.name ?? 'Терминал Сбера',
          amount: parsedAmount,
          method,
          has_smile_terminal: true,
          idempotency_key: crypto.randomUUID(),
        }),
      });
      const latencyMs = Math.round(performance.now() - startedAt);
      const timeLabel = new Date().toLocaleTimeString('ru-RU');

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        const errBody = (await res.json().catch(() => null)) as { detail?: string } | null;
        if (errBody?.detail) detail = errBody.detail;
        setErrorMsg(detail);
        setScreenState('error');
        setLogs((prev) => [
          {
            id: `${Date.now()}-${Math.random()}`,
            timestamp: timeLabel,
            httpStatus: res.status,
            method,
            merchantName: selectedTerminal?.name ?? 'Терминал',
            amount: parsedAmount,
            luchikiDelta: '0',
            charityDelta: '0 ₽',
            latencyMs,
            note: detail,
          },
          ...prev,
        ]);
        return;
      }

      const data = (await res.json()) as SimulateResponse;
      setLastResult(data);
      setScreenState(method === 'smile' ? 'paid_smile' : 'paid_card');

      setLogs((prev) => [
        {
          id: `${data.transaction_id}-${Date.now()}`,
          timestamp: timeLabel,
          httpStatus: res.status,
          method,
          merchantName: data.merchant_name,
          amount: data.amount,
          luchikiDelta:
            method === 'smile'
              ? `+${data.luchiki_earned} Лучиков`
              : `-${data.missed_luchiki} упущено`,
          charityDelta:
            method === 'smile'
              ? `+${data.charity_rounding_rub} ₽`
              : `-${data.missed_charity_rub} ₽ упущено`,
          latencyMs,
          note:
            method === 'smile'
              ? `Стрик ${data.streak_after} · x${data.multiplier_applied}`
              : 'Отправлено уведомление упущенной выгоды',
        },
        ...prev,
      ]);
    } catch {
      setErrorMsg('Нет соединения с FastAPI backend (:8000)');
      setScreenState('error');
    }
  };

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <header className="rounded-3xl bg-[#101824] border border-white/10 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#2CE651] to-[#21A038] flex items-center justify-center text-[#070B12] shadow-sber-glow">
              <ScanFace className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-white tracking-tight">
                Сбер · Эмулятор кассы и биотерминала
              </h1>
              <p className="text-xs text-[#38BDF8]">
                HACK the ICE · Live WebSocket Demo (:5174 → :8000 → PWA :5173)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {users.length > 0 && (
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#070B12] border border-white/10 text-xs">
                <UserCheck className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span className="text-slate-400">Клиент:</span>
                <select
                  value={userId}
                  onChange={(e) => setUserId(Number(e.target.value))}
                  className="bg-transparent font-bold text-white focus:outline-none cursor-pointer"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id} className="bg-[#101824]">
                      {u.full_name} (ID {u.id}, {u.city_name})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => void loadInitialData()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
                apiOnline
                  ? 'bg-[#2CE651]/15 border-[#2CE651]/40 text-[#2CE651]'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              {apiOnline ? 'Backend Online' : 'Reconnect API'}
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <section className="lg:col-span-7 rounded-3xl bg-[#101824] border border-white/10 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="terminal-select"
                    className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5"
                  >
                    <Store className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Торговая точка (из БД)
                  </label>
                  <button
                    type="button"
                    onClick={() => void loadInitialData()}
                    className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Обновить список
                  </button>
                </div>

                <select
                  id="terminal-select"
                  value={selectedTerminalId}
                  onChange={(e) => {
                    setSelectedTerminalId(Number(e.target.value));
                    setScreenState('idle');
                  }}
                  className="w-full px-4 py-3 rounded-2xl bg-[#070B12] border border-white/15 text-sm font-bold text-white focus:border-[#2CE651] focus:outline-none"
                >
                  {terminals.map((t) => (
                    <option key={t.id} value={t.id} className="bg-[#101824]">
                      {t.name} (+{t.bonus_luchiki} Лучиков) · {t.address}
                    </option>
                  ))}
                </select>

                {selectedTerminal && (
                  <div className="rounded-2xl bg-[#070B12] border border-white/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-300 font-semibold">
                        {CATEGORY_LABELS[selectedTerminal.category] ?? selectedTerminal.category}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400 truncate">{selectedTerminal.promo_text}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#2CE651]/15 border border-[#2CE651]/35 text-[#2CE651] font-extrabold shrink-0">
                      +{selectedTerminal.bonus_luchiki} Лучиков
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Сумма чека
                  </span>
                  {isAmountValid && (
                    <span className="text-xs font-semibold text-[#38BDF8]">
                      Доброе округление Сбера: +{calcPreviewRounding(parsedAmount)} ₽
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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
                        className={`p-3 rounded-2xl border text-left transition ${
                          active
                            ? 'bg-[#2CE651]/15 border-[#2CE651] text-white'
                            : 'bg-[#070B12] border-white/10 text-slate-200 hover:border-white/25'
                        }`}
                      >
                        <p className="text-base font-black">
                          {preset.amount.toLocaleString('ru-RU')} ₽
                        </p>
                        <p className="text-[11px] text-[#38BDF8] font-medium mt-0.5">
                          {preset.hint}
                        </p>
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
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="Введите любую сумму..."
                    className="w-full px-4 py-3.5 pr-12 rounded-2xl bg-[#070B12] border border-white/15 text-xl font-black text-white focus:border-[#38BDF8] focus:outline-none"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-lg font-bold text-slate-400">
                    ₽
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={!isAmountValid || isBusy}
                onClick={() => void sendPayment('smile')}
                className="w-full py-4 px-5 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] font-black text-base flex items-center justify-center gap-2.5 shadow-sber-glow hover:opacity-95 active:scale-[0.99] transition disabled:opacity-45"
              >
                <Smile className="w-5 h-5" />
                Оплатить по биометрии (Улыбкой)
              </button>

              <button
                type="button"
                disabled={!isAmountValid || isBusy}
                onClick={() => void sendPayment('card')}
                className="w-full py-3.5 px-5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-45"
              >
                <CreditCard className="w-4 h-4 text-slate-300" />
                Оплатить картой (тест упущенной выгоды)
              </button>
            </div>
          </section>

          <section className="lg:col-span-5 flex flex-col justify-center">
            <div className="rounded-[2.25rem] bg-gradient-to-b from-[#1A2433] to-[#0B1018] p-4 border border-white/15 shadow-2xl">
              <div className="flex items-center justify-between px-3 pb-3">
                <span className="text-[11px] font-black tracking-widest uppercase text-[#2CE651]">
                  SBER BIOPAY
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      screenState === 'scanning'
                        ? 'bg-[#38BDF8] animate-ping'
                        : 'bg-[#2CE651]'
                    }`}
                  />
                  <div className="w-5 h-5 rounded-full bg-[#070B12] border border-white/20 flex items-center justify-center">
                    <div className="w-2 h-2 rounded-full bg-[#38BDF8]/70" />
                  </div>
                </div>
              </div>

              <div
                className={`rounded-[1.75rem] bg-[#070B12] border-2 p-6 min-h-[360px] flex flex-col justify-between transition-colors duration-300 ${
                  screenState === 'scanning' || screenState === 'recognized'
                    ? 'border-[#2CE651] shadow-sber-glow'
                    : screenState === 'paid_smile'
                      ? 'border-[#2CE651] shadow-sber-glow'
                      : screenState === 'paid_card'
                        ? 'border-amber-400/70'
                        : screenState === 'error'
                          ? 'border-rose-500/70'
                          : 'border-[#21A038]/40'
                }`}
              >
                <div className="text-center space-y-1">
                  <p className="text-xs text-slate-400 truncate">
                    {selectedTerminal?.name ?? 'Терминал Сбера'}
                  </p>
                  <p className="text-3xl font-black text-white">
                    {isAmountValid ? `${parsedAmount.toLocaleString('ru-RU')} ₽` : '0 ₽'}
                  </p>
                </div>

                <div className="my-auto py-4 flex flex-col items-center justify-center text-center">
                  <AnimatePresence mode="wait">
                    {screenState === 'idle' && (
                      <motion.div
                        key="idle"
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-3"
                      >
                        <div className="w-24 h-24 mx-auto rounded-3xl border-2 border-dashed border-[#2CE651]/50 flex items-center justify-center text-[#2CE651] bg-[#2CE651]/5">
                          <ScanFace className="w-12 h-12" />
                        </div>
                        <p className="text-sm font-bold text-white">
                          Посмотрите в камеру для оплаты
                        </p>
                        <p className="text-xs text-slate-400">
                          Улыбаться не обязательно · займёт 1,5 сек
                        </p>
                      </motion.div>
                    )}

                    {screenState === 'scanning' && (
                      <motion.div
                        key="scanning"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-3"
                      >
                        <div className="relative w-28 h-28 mx-auto rounded-3xl border-2 border-[#38BDF8] bg-[#38BDF8]/10 flex items-center justify-center overflow-hidden">
                          <ScanFace className="w-14 h-14 text-[#38BDF8]" />
                          <motion.div
                            animate={{ y: [-45, 45, -45] }}
                            transition={{ duration: 1.0, repeat: Infinity, ease: 'easeInOut' }}
                            className="absolute inset-x-2 h-0.5 bg-[#2CE651] shadow-[0_0_12px_#2CE651]"
                          />
                        </div>
                        <p className="text-sm font-extrabold text-[#38BDF8]">
                          Посмотрите в камеру...
                        </p>
                        <p className="text-xs text-slate-400">3D-Liveness проверка вектора ЕБС</p>
                      </motion.div>
                    )}

                    {screenState === 'recognized' && (
                      <motion.div
                        key="recognized"
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-3"
                      >
                        <div className="w-24 h-24 mx-auto rounded-full bg-[#2CE651]/20 border-2 border-[#2CE651] flex items-center justify-center text-[#2CE651]">
                          <CheckCircle2 className="w-12 h-12" />
                        </div>
                        <p className="text-base font-black text-[#2CE651]">
                          Лицо распознано!
                        </p>
                      </motion.div>
                    )}

                    {screenState === 'paid_smile' && lastResult && (
                      <motion.div
                        key="paid_smile"
                        initial={{ scale: 0.92, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-3 w-full"
                      >
                        <div className="w-16 h-16 mx-auto rounded-full bg-[#2CE651] text-[#070B12] flex items-center justify-center shadow-sber-glow">
                          <CheckCircle2 className="w-9 h-9" />
                        </div>
                        <p className="text-lg font-black text-[#2CE651]">Оплачено ✓</p>
                        <div className="rounded-2xl bg-[#101824] border border-[#2CE651]/30 p-3 space-y-1 text-xs">
                          <p className="font-bold text-white inline-flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5 text-amber-300" />+
                            {lastResult.luchiki_earned} Лучиков отправлено в приложение
                          </p>
                          {lastResult.charity_rounding_rub > 0 && (
                            <p className="text-[#38BDF8] font-semibold flex items-center justify-center gap-1">
                              <HeartHandshake className="w-3.5 h-3.5" />
                              Доброе округление: +{lastResult.charity_rounding_rub} ₽
                            </p>
                          )}
                        </div>
                      </motion.div>
                    )}

                    {screenState === 'card_processing' && (
                      <motion.div
                        key="card_processing"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-3"
                      >
                        <div className="w-24 h-24 mx-auto rounded-3xl border-2 border-white/25 flex items-center justify-center text-slate-200 animate-pulse">
                          <CreditCard className="w-11 h-11" />
                        </div>
                        <p className="text-sm font-bold text-slate-200">Обработка карты...</p>
                      </motion.div>
                    )}

                    {screenState === 'paid_card' && lastResult && (
                      <motion.div
                        key="paid_card"
                        initial={{ scale: 0.94, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-3 w-full"
                      >
                        <div className="w-16 h-16 mx-auto rounded-full bg-amber-400/20 border border-amber-400 text-amber-300 flex items-center justify-center">
                          <CreditCard className="w-8 h-8" />
                        </div>
                        <p className="text-base font-extrabold text-white">Оплата картой ✓</p>
                        <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 p-3 text-xs text-amber-200 space-y-1">
                          <p className="font-bold">Упущено на биотерминале:</p>
                          <p>
                            -{lastResult.missed_luchiki} Лучиков · -
                            {lastResult.missed_charity_rub} ₽ в фонд
                          </p>
                        </div>
                      </motion.div>
                    )}

                    {screenState === 'error' && (
                      <motion.div
                        key="error"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-2.5 w-full"
                      >
                        <AlertTriangle className="w-12 h-12 text-rose-400 mx-auto" />
                        <p className="text-sm font-bold text-rose-300">Оплата отклонена</p>
                        <p className="text-xs text-slate-300 bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3">
                          {errorMsg}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-white/10">
                  <span>Биотерминал №{selectedTerminal?.id ?? 1}</span>
                  {(screenState === 'paid_smile' ||
                    screenState === 'paid_card' ||
                    screenState === 'error') && (
                    <button
                      type="button"
                      onClick={() => setScreenState('idle')}
                      className="text-[#38BDF8] font-semibold hover:underline"
                    >
                      Сбросить экран
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="rounded-3xl bg-[#101824] border border-white/10 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TerminalIcon className="w-4 h-4 text-[#38BDF8]" />
              <h2 className="text-sm font-bold text-white">Лог отправленных транзакций</h2>
            </div>
            <span className="text-xs text-slate-400">Записей: {logs.length}</span>
          </div>

          {logs.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              Нажмите «Оплатить по биометрии» или «Оплатить картой», чтобы отправить запрос на{' '}
              <code>POST /api/v1/transactions/simulate</code> и увидеть реакцию телефона.
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-2xl bg-[#070B12] border border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-lg font-mono font-bold ${
                        entry.httpStatus === 200
                          ? 'bg-[#2CE651]/15 text-[#2CE651]'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {entry.httpStatus === 200 ? '200 OK' : `ERR ${entry.httpStatus}`}
                    </span>
                    <span className="text-slate-400 font-mono">{entry.timestamp}</span>
                    <span className="font-bold text-white">{entry.merchantName}</span>
                    <span className="text-slate-300">
                      {entry.amount.toLocaleString('ru-RU')} ₽
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        entry.method === 'smile'
                          ? 'bg-[#2CE651]/15 text-[#2CE651]'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {entry.method === 'smile' ? 'Биометрия' : 'Карта'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`font-bold ${
                        entry.method === 'smile' ? 'text-[#2CE651]' : 'text-amber-300'
                      }`}
                    >
                      {entry.luchikiDelta}
                    </span>
                    <span className="text-[#38BDF8] font-semibold">{entry.charityDelta}</span>
                    <span className="text-slate-500">{entry.note}</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {entry.latencyMs}ms
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
