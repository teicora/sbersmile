import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Coffee,
  CreditCard,
  HeartHandshake,
  Lock,
  Pill,
  RefreshCw,
  ScanFace,
  ShoppingBag,
  Smile,
  Sparkles,
  Store,
  Terminal as TerminalIcon,
  UtensilsCrossed,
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
import { ClientSelector } from '../components/ClientSelector';
import { AdminButton } from '../components/ui/AdminButton';
import { PanelHeader } from '../components/ui/PanelHeader';

type ScreenState =
  | 'idle'
  | 'scanning'
  | 'recognized'
  | 'pin_required'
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

const CHECK_PRESETS = [243, 386, 1252, 490] as const;

const CATEGORY_LABELS: Record<string, string> = {
  coffee: 'Кофейня',
  grocery: 'Продукты',
  cafe: 'Кафе',
  pharmacy: 'Аптека',
};

function CategoryIcon({ category }: { category: string }) {
  if (category === 'coffee') return <Coffee className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />;
  if (category === 'grocery') return <ShoppingBag className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />;
  if (category === 'pharmacy') return <Pill className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />;
  return <UtensilsCrossed className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />;
}

function formatRub(value: string | number | null | undefined): string {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return '0';
  return parsed.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

function calcPreviewCharity(amount: number, charityPct: number): number {
  if (!Number.isFinite(amount) || amount <= 0 || charityPct <= 0) return 0;
  const cashback = Math.round(amount * 5) / 100;
  return Math.round(cashback * charityPct) / 100;
}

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
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState<boolean>(false);
  const [pinRequiredLimit, setPinRequiredLimit] = useState<number>(1000);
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
    setPinInput('');
    setPinError(null);
    setScreenState('idle');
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

  const statusByUser =
    biometry && biometry.user_id === selectedUserId
      ? { [selectedUserId]: biometry.status }
      : undefined;

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) ?? users[0] ?? null,
    [selectedUserId, users],
  );
  const currentPinlessLimit =
    biometry?.pinless_limit_rub ?? selectedUser?.pinless_limit_rub ?? 1000;
  const currentCharityPct =
    biometry?.charity_cashback_percent ?? selectedUser?.charity_cashback_percent ?? 0;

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
    screenState === 'card_processing' ||
    pinBusy;

  const executeSimulateRequest = async (method: 'smile' | 'card', pinCode?: string) => {
    if (!token) return;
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
        ...(pinCode ? { pin_code: pinCode } : {}),
      });
      if (!mountedRef.current) return;
      const latencyMs = Math.round(performance.now() - startedAt);

      if (status === 403 && data?.detailCode === 'PIN_REQUIRED') {
        setPinRequiredLimit(data.pinlessLimitRub ?? currentPinlessLimit);
        setPinInput('');
        setPinError(null);
        setScreenState('pin_required');
        return;
      }

      if (status === 403 && data?.detailCode === 'INVALID_PIN') {
        setPinRequiredLimit(data.pinlessLimitRub ?? currentPinlessLimit);
        setPinInput('');
        setPinError('Неверный ПИН-код');
        setScreenState('pin_required');
        return;
      }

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

      setPinInput('');
      setPinError(null);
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
              : `−${data.missed_luchiki} упущено`,
          charityDelta:
            method === 'smile'
              ? `+${formatRub(data.charity_rounding_rub)} ₽`
              : `−${formatRub(data.missed_charity_rub)} ₽ упущено`,
          latencyMs,
          note:
            method === 'smile'
              ? `${pinCode ? 'Подтверждено ПИН-кодом · ' : ''}Серия ${data.streak_after}, множитель ×${data.multiplier_applied}`
              : 'Отправлено уведомление об упущенной выгоде',
        },
        ...prev,
      ]);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Нет соединения с сервером');
      setScreenState('error');
    }
  };

  const sendPayment = async (method: 'smile' | 'card') => {
    if (!isAmountValid || isBusy || !token) return;
    setErrorMsg(null);
    setPinError(null);
    setPinInput('');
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

    await executeSimulateRequest(method);
  };

  const submitPin = async (code: string) => {
    if (pinBusy || code.length !== 4) return;
    setPinBusy(true);
    setPinError(null);
    try {
      await executeSimulateRequest('smile', code);
    } finally {
      if (mountedRef.current) setPinBusy(false);
    }
  };

  const handlePinChange = (raw: string) => {
    if (pinBusy) return;
    const digits = raw.replace(/\D+/g, '').slice(0, 4);
    setPinError(null);
    setPinInput(digits);
    if (digits.length === 4) {
      void submitPin(digits);
    }
  };

  const handlePinCancel = () => {
    if (pinBusy) return;
    setPinInput('');
    setPinError(null);
    setScreenState('idle');
  };

  return (
    <div className="space-y-4">
      <div className="sber-card p-4 sm:p-5">
        <PanelHeader
          icon={ScanFace}
          title="Терминал"
          actions={
            <ClientSelector
              users={users}
              value={selectedUserId}
              onChange={onSelectUser}
              statusByUser={statusByUser}
            />
          }
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <section className="xl:col-span-7 sber-card p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="terminal-select"
                  className="text-[13px] font-semibold text-[#101828] flex items-center gap-1.5"
                >
                  <Store className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />
                  <span>Торговая точка</span>
                </label>
                <button
                  type="button"
                  onClick={reloadTerminals}
                  className="text-[12px] font-semibold text-[#526071] hover:text-[#101828] inline-flex items-center gap-1 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Обновить</span>
                </button>
              </div>

              <select
                id="terminal-select"
                value={selectedTerminalId}
                onChange={(event) => {
                  setSelectedTerminalId(Number(event.target.value));
                  setScreenState('idle');
                }}
                className="w-full px-3.5 py-3 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[14px] font-semibold text-[#101828] focus:bg-white focus:border-[#159E4C] focus:outline-none transition-colors"
              >
                {terminals.map((terminal) => (
                  <option key={terminal.id} value={terminal.id}>
                    {terminal.name} — {terminal.address}
                  </option>
                ))}
              </select>

              {selectedTerminal && (
                <div className="rounded-[14px] bg-[#F6F8FA] border border-[#E6EAF0] px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="text-[#344054] font-medium flex items-center gap-2 min-w-0 truncate">
                    <CategoryIcon category={selectedTerminal.category} />
                    <span className="truncate">
                      {CATEGORY_LABELS[selectedTerminal.category] ?? selectedTerminal.category}:{' '}
                      {selectedTerminal.promo_text}
                    </span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EAF7EF] text-[#0E6E36] font-bold shrink-0 tabular-nums">
                    +{selectedTerminal.bonus_luchiki}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#101828]">Сумма чека</span>
                {isAmountValid && currentCharityPct > 0 && (
                  <span className="text-[12px] font-semibold text-[#0E6E36] tabular-nums">
                    В фонд: +{formatRub(calcPreviewCharity(parsedAmount, currentCharityPct))} ₽
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CHECK_PRESETS.map((amount) => {
                  const active = Number(amountInput) === amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => {
                        setAmountInput(String(amount));
                        if (screenState !== 'idle' && !isBusy) setScreenState('idle');
                      }}
                      className={`p-3 rounded-[14px] border text-center transition ${
                        active
                          ? 'bg-[#EAF7EF] border-[#159E4C] text-[#101828]'
                          : 'bg-[#F6F8FA] border-[#E2E7EE] text-[#101828] hover:border-[#CBD4DF]'
                      }`}
                    >
                      <p className="text-[14px] font-bold tabular-nums">
                        {amount.toLocaleString('ru-RU')} ₽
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
                  onChange={(event) => {
                    setAmountInput(event.target.value);
                    if (screenState === 'pin_required') {
                      setPinInput('');
                      setPinError(null);
                      setScreenState('idle');
                    }
                  }}
                  placeholder="Сумма"
                  className="w-full px-3.5 py-3 pr-10 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[18px] font-bold text-[#101828] tabular-nums focus:bg-white focus:border-[#159E4C] focus:outline-none transition-colors"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#526071] font-semibold">
                  ₽
                </span>
              </div>

              <div className="flex items-center gap-2 text-[12px]">
                <span className="text-[#526071] inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#667085]" aria-hidden="true" />
                  <span>
                    Лимит без ПИН:{' '}
                    <strong className="text-[#101828] tabular-nums">
                      {currentPinlessLimit.toLocaleString('ru-RU')} ₽
                    </strong>
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <AdminButton
              disabled={!isAmountValid || isBusy || !token}
              onClick={() => void sendPayment('smile')}
            >
              <Smile className="w-4 h-4" aria-hidden="true" />
              <span>Оплатить по биометрии</span>
            </AdminButton>
            <AdminButton
              variant="outline"
              disabled={!isAmountValid || isBusy || !token}
              onClick={() => void sendPayment('card')}
            >
              <CreditCard className="w-4 h-4 text-[#526071]" aria-hidden="true" />
              <span>Оплатить картой</span>
            </AdminButton>
          </div>
        </section>

        <section className="xl:col-span-5 sber-card p-4 flex flex-col justify-center">
          <div className="rounded-[24px] bg-[#161F2C] p-3.5 border border-[#243244] shadow-floating">
            <div className="flex items-center justify-between px-2 pb-2.5">
              <span className="text-[11px] font-bold tracking-wider uppercase text-[#4ADE80]">
                СберБио
              </span>
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  screenState === 'scanning' ? 'bg-[#38BDF8] animate-ping' : 'bg-[#22C55E]'
                }`}
              />
            </div>

            <div
              className={`rounded-[18px] bg-[#0B121B] border p-5 min-h-[310px] flex flex-col justify-between transition-colors ${
                screenState === 'paid_smile'
                  ? 'border-[#22C55E]'
                  : screenState === 'paid_card' || screenState === 'pin_required'
                    ? 'border-[#F59E0B]/75'
                    : screenState === 'error'
                      ? 'border-[#EF4444]/75'
                      : screenState === 'scanning' || screenState === 'recognized'
                        ? 'border-[#38BDF8]'
                        : 'border-white/10'
              }`}
            >
              <div className="text-center space-y-0.5">
                <p className="text-[12px] text-slate-400 truncate">
                  {selectedTerminal?.name ?? 'Терминал Сбера'}
                </p>
                <p className="text-[26px] font-bold text-white tabular-nums">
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
                      <div className="w-20 h-20 mx-auto rounded-3xl border-2 border-dashed border-[#22C55E]/50 flex items-center justify-center text-[#22C55E]">
                        <ScanFace className="w-10 h-10" aria-hidden="true" />
                      </div>
                      <p className="text-[13px] font-semibold text-white">Посмотрите в камеру</p>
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
                        <ScanFace className="w-12 h-12 text-[#38BDF8]" aria-hidden="true" />
                        <motion.div
                          animate={{ y: [-40, 40, -40] }}
                          transition={{ duration: 1, repeat: Infinity }}
                          className="absolute inset-x-2 h-0.5 bg-[#22C55E]"
                        />
                      </div>
                      <p className="text-[13px] font-semibold text-[#38BDF8]">Распознаём лицо…</p>
                    </motion.div>
                  )}

                  {screenState === 'recognized' && (
                    <motion.div key="recognized" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <CheckCircle2 className="w-14 h-14 text-[#22C55E] mx-auto" aria-hidden="true" />
                      <p className="text-[13px] font-bold text-[#22C55E] mt-1.5">Лицо распознано</p>
                    </motion.div>
                  )}

                  {screenState === 'pin_required' && (
                    <motion.form
                      key="pin_required"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitPin(pinInput);
                      }}
                      className="w-full max-w-[220px] mx-auto space-y-3"
                    >
                      <div className="space-y-1">
                        <p className="text-[13px] font-bold text-[#FBBF24] inline-flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Введите ПИН-код</span>
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Сумма выше лимита {pinRequiredLimit.toLocaleString('ru-RU')} ₽
                        </p>
                      </div>

                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="off"
                        autoFocus
                        maxLength={4}
                        disabled={pinBusy}
                        value={pinInput}
                        onChange={(event) => handlePinChange(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            handlePinCancel();
                          }
                        }}
                        placeholder="••••"
                        aria-label="ПИН-код"
                        className={`w-full px-4 py-2.5 rounded-xl bg-white/10 border text-center text-[22px] font-bold tracking-[0.55em] text-white placeholder:text-slate-500 focus:outline-none transition ${
                          pinError
                            ? 'border-rose-400'
                            : 'border-white/20 focus:border-[#22C55E]'
                        }`}
                      />

                      {pinError && (
                        <p className="text-[11px] font-medium text-rose-300">{pinError}</p>
                      )}

                      <button
                        type="button"
                        disabled={pinBusy}
                        onClick={handlePinCancel}
                        className="text-[11.5px] font-semibold text-slate-400 hover:text-white transition"
                      >
                        Отмена
                      </button>
                    </motion.form>
                  )}

                  {screenState === 'paid_smile' && lastResult && (
                    <motion.div key="paid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2.5 w-full">
                      <CheckCircle2 className="w-12 h-12 text-[#22C55E] mx-auto" aria-hidden="true" />
                      <p className="text-[15px] font-bold text-[#22C55E]">Оплачено</p>
                      <div className="rounded-xl bg-[#111C2A] border border-[#22C55E]/30 px-3 py-2 text-[12px] space-y-1">
                        <p className="text-white font-semibold inline-flex items-center gap-1.5 tabular-nums">
                          <Sparkles className="w-3.5 h-3.5 text-[#FDE047]" aria-hidden="true" />
                          <span>+{lastResult.luchiki_earned} Лучиков</span>
                        </p>
                        {Number(lastResult.charity_rounding_rub) > 0 && (
                          <p className="text-[#7DD3FC] flex items-center justify-center gap-1 tabular-nums">
                            <HeartHandshake className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>+{formatRub(lastResult.charity_rounding_rub)} ₽ в фонд</span>
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {screenState === 'card_processing' && (
                    <motion.div key="card" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <CreditCard className="w-12 h-12 text-slate-300 mx-auto animate-pulse" aria-hidden="true" />
                      <p className="text-[13px] font-semibold text-slate-200 mt-1.5">Обработка карты…</p>
                    </motion.div>
                  )}

                  {screenState === 'paid_card' && lastResult && (
                    <motion.div key="paid_card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2.5 w-full">
                      <CreditCard className="w-12 h-12 text-[#FBBF24] mx-auto" aria-hidden="true" />
                      <p className="text-[14px] font-bold text-white">Оплачено картой</p>
                      <div className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/35 px-3 py-2 text-[11.5px] text-[#FDE68A] tabular-nums">
                        Упущено {lastResult.missed_luchiki} Лучиков и {formatRub(lastResult.missed_charity_rub)} ₽
                      </div>
                    </motion.div>
                  )}

                  {screenState === 'error' && (
                    <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-1.5 w-full">
                      <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" aria-hidden="true" />
                      <p className="text-[13px] font-bold text-rose-300">Оплата отклонена</p>
                      <p className="text-[11.5px] text-slate-200 bg-rose-500/15 border border-rose-500/30 rounded-xl p-2">
                        {errorMsg}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-white/10">
                <span>Терминал №{selectedTerminal?.id ?? 1}</span>
                {!['idle', 'scanning', 'recognized', 'card_processing', 'pin_required'].includes(screenState) && (
                  <button
                    type="button"
                    onClick={() => setScreenState('idle')}
                    className="text-[#4ADE80] font-semibold hover:underline"
                  >
                    Новый чек
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="sber-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TerminalIcon className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />
            <h3 className="text-[15px] font-bold text-[#101828]">Журнал операций</h3>
          </div>
          {logs.length > 0 && (
            <span className="text-[12px] text-[#526071] tabular-nums">{logs.length}</span>
          )}
        </div>

        {logs.length === 0 ? (
          <p className="text-[13px] text-[#526071]">Операций пока нет</p>
        ) : (
          <div className="rounded-[16px] border border-[#E6EAF0] overflow-hidden divide-y divide-[#EFF2F6] max-h-60 overflow-y-auto">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="bg-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold ${
                      entry.httpStatus === 200
                        ? 'bg-[#EAF7EF] text-[#0E6E36]'
                        : 'bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    {entry.httpStatus}
                  </span>
                  <span className="text-[#667085] font-mono text-[11.5px]">{entry.timestamp}</span>
                  <span className="font-semibold text-[#101828]">{entry.merchantName}</span>
                  <span className="text-[#344054] tabular-nums">
                    {entry.amount.toLocaleString('ru-RU')} ₽
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      entry.method === 'smile'
                        ? 'bg-[#EAF7EF] text-[#0E6E36]'
                        : 'bg-[#F2F4F7] text-[#526071]'
                    }`}
                  >
                    {entry.method === 'smile' ? 'Улыбка' : 'Карта'}
                  </span>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span
                    className={`font-semibold ${
                      entry.method === 'smile' ? 'text-[#0E6E36]' : 'text-[#C2410C]'
                    }`}
                  >
                    {entry.luchikiDelta}
                  </span>
                  <span className="text-[#2563EB] font-medium">{entry.charityDelta}</span>
                  <span className="text-[#667085] text-[11.5px]">{entry.latencyMs} мс</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
