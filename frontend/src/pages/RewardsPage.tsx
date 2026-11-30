import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Gift,
  HeartHandshake,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Ticket,
  Trophy,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, ApiError } from '../services/api';
import type { RedeemRewardResponse, RewardsListResponse } from '../types/api';
import { playCoinSound } from '../utils/sound';

function RewardIcon({ iconName }: { iconName: string }) {
  switch (iconName) {
    case 'Snowflake':
      return <Snowflake className="w-5 h-5 text-[#38BDF8]" />;
    case 'ShoppingBag':
      return <ShoppingBag className="w-5 h-5 text-pink-400" />;
    case 'Crown':
      return <Crown className="w-5 h-5 text-amber-300" />;
    case 'HeartHandshake':
      return <HeartHandshake className="w-5 h-5 text-[#2CE651]" />;
    case 'Ticket':
      return <Ticket className="w-5 h-5 text-amber-300" />;
    default:
      return <Gift className="w-5 h-5 text-[#2CE651]" />;
  }
}

function getTimeLeftInWeek(): string {
  const now = new Date();
  const day = now.getDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  const endOfWeek = new Date(now);
  endOfWeek.setDate(now.getDate() + daysUntilSunday);
  endOfWeek.setHours(23, 59, 59, 999);

  const diffMs = Math.max(0, endOfWeek.getTime() - now.getTime());
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diffMs / (1000 * 60)) % 60);
  return `${days}д ${String(hours).padStart(2, '0')}ч ${String(mins).padStart(2, '0')}м`;
}

export function RewardsPage() {
  const { userId, refreshDashboard } = useApp();
  const [data, setData] = useState<RewardsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [redeemingId, setRedeemingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
    promoCode?: string | null;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<string>(() => getTimeLeftInWeek());

  const loadRewards = useCallback(async () => {
    try {
      const res = await api.getRewards(userId);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadRewards();
  }, [loadRewards]);

  useEffect(() => {
    const id = window.setInterval(() => setCountdown(getTimeLeftInWeek()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = (
    type: 'success' | 'error',
    message: string,
    promoCode?: string | null,
  ) => {
    setToast({ type, message, promoCode });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const handleRedeem = async (rewardId: number) => {
    if (redeemingId !== null) return;
    setRedeemingId(rewardId);
    try {
      const res: RedeemRewardResponse = await api.redeemReward(userId, rewardId);
      playCoinSound();
      showToast('success', `Получено: ${res.title}`, res.promo_code);
      await Promise.all([loadRewards(), refreshDashboard()]);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : 'Не удалось обменять Лучики';
      showToast('error', msg);
    } finally {
      setRedeemingId(null);
    }
  };

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 2000);
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse pt-1">
        <div className="h-24 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="h-44 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-3xl bg-[#101824] border border-white/5" />
          ))}
        </div>
      </div>
    );
  }

  const balance = data?.luchiki_balance ?? 0;
  const tickets = data?.raffle_tickets ?? 0;
  const raffleReward = data?.rewards.find((r) => r.reward_type === 'raffle_ticket');
  const guaranteedRewards =
    data?.rewards.filter((r) => r.reward_type !== 'raffle_ticket') ?? [];

  return (
    <div className="space-y-4">
      <AnimatePresence>
        {toast && (
          <motion.div
            key="reward-toast"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className={`fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-[398px] rounded-2xl p-3.5 shadow-2xl border backdrop-blur-xl ${
              toast.type === 'success'
                ? 'bg-[#0F2417]/95 border-[#2CE651]/50 text-white'
                : 'bg-rose-950/95 border-rose-500/50 text-rose-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Sparkles className="w-4 h-4 text-[#2CE651] shrink-0" />
                <span>{toast.message}</span>
              </div>
              {toast.promoCode && (
                <span className="px-2 py-0.5 rounded-lg bg-white/10 font-mono text-[11px] text-[#38BDF8]">
                  {toast.promoCode}
                </span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <section className="dopamine-card p-5 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-400 font-medium">Лукошко наград</p>
          <div className="flex items-center gap-2 mt-1">
            <Sparkles className="w-6 h-6 text-amber-300" />
            <span className="text-3xl font-black text-white tracking-tight">
              {balance}
            </span>
            <span className="text-sm font-bold text-[#2CE651]">Лучиков</span>
          </div>
        </div>

        <div className="rounded-2xl bg-[#070B12] border border-amber-400/30 px-3.5 py-2 text-right">
          <div className="flex items-center justify-end gap-1 text-[11px] text-amber-300 font-bold">
            <Ticket className="w-3.5 h-3.5" />
            <span>Розыгрыш</span>
          </div>
          <p className="text-sm font-extrabold text-white mt-0.5">
            {tickets} {tickets === 1 ? 'билет' : tickets >= 2 && tickets <= 4 ? 'билета' : 'билетов'}
          </p>
        </div>
      </section>

      {raffleReward && (
        <section className="rounded-3xl bg-gradient-to-br from-[#10261E] via-[#101824] to-[#0D2136] border border-[#2CE651]/35 p-5 space-y-4 relative overflow-hidden shadow-sber-glow">
          <div className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#38BDF8]/15 blur-2xl" />

          <div className="flex items-center justify-between gap-2 relative">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-[11px] font-bold text-amber-300">
              <Trophy className="w-3.5 h-3.5" />
              Еженедельный розыгрыш
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#38BDF8]">
              <Clock className="w-3.5 h-3.5" />
              До финала: {countdown}
            </span>
          </div>

          <div className="space-y-1.5 relative">
            <h1 className="text-lg font-extrabold text-white leading-snug">
              Выиграй 100 000 бонусов Спасибо и призы!
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Призы недели: 100 000 Спасибо, умные гаджеты и подписки СберПрайм. Больше билетов —
              выше шанс на победу.
            </p>
          </div>

          <button
            type="button"
            disabled={redeemingId === raffleReward.id || balance < raffleReward.cost_luchiki}
            onClick={() => void handleRedeem(raffleReward.id)}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] font-extrabold text-sm flex items-center justify-center gap-2 shadow-sber-glow disabled:opacity-45 active:scale-[0.98] transition"
          >
            <Ticket className="w-4 h-4" />
            {redeemingId === raffleReward.id
              ? 'Оформляем билет...'
              : `Взять билет за ${raffleReward.cost_luchiki} Лучиков`}
          </button>
        </section>
      )}

      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Гарантированные награды
          </h2>
          <span className="text-[11px] text-slate-400">Мгновенный обмен</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {guaranteedRewards.map((reward) => {
            const canAfford = balance >= reward.cost_luchiki;
            const isBuying = redeemingId === reward.id;
            return (
              <div
                key={reward.id}
                className="dopamine-card p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <div className="w-9 h-9 rounded-2xl bg-[#070B12] border border-white/10 flex items-center justify-center">
                      <RewardIcon iconName={reward.icon_name} />
                    </div>
                    {reward.badge_text && (
                      <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-[#38BDF8]">
                        {reward.badge_text}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-bold text-white leading-snug">
                      {reward.title}
                    </h3>
                    <p className="text-[11px] text-slate-400 leading-tight mt-1 line-clamp-2">
                      {reward.subtitle}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canAfford || isBuying}
                  onClick={() => void handleRedeem(reward.id)}
                  className={`w-full py-2 px-2.5 rounded-xl text-xs font-extrabold transition ${
                    canAfford
                      ? 'bg-[#2CE651]/15 border border-[#2CE651]/40 text-[#2CE651] hover:bg-[#2CE651] hover:text-[#070B12]'
                      : 'bg-white/5 border border-white/10 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {isBuying ? 'Обмен...' : `${reward.cost_luchiki} Лучиков`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {data && data.redeemed_rewards.length > 0 && (
        <section className="dopamine-card p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Мои билеты и промокоды
          </h2>
          <div className="space-y-2">
            {data.redeemed_rewards.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-[#070B12] border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                  <p className="text-[11px] text-slate-400">
                    -{item.cost_luchiki} Лучиков
                  </p>
                </div>
                {item.promo_code ? (
                  <button
                    type="button"
                    onClick={() => handleCopy(item.promo_code!)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 font-mono text-[11px] font-bold text-[#38BDF8] shrink-0"
                  >
                    {copiedCode === item.promo_code ? (
                      <>
                        <Check className="w-3 h-3 text-[#2CE651]" />
                        Скопировано
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        {item.promo_code}
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-[11px] font-bold text-[#2CE651] shrink-0">
                    Активировано
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
