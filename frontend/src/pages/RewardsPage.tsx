import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Coffee,
  Copy,
  Crown,
  Gift,
  HeartHandshake,
  Shield,
  ShoppingBag,
  Snowflake,
  Ticket,
  Trophy,
  X,
} from 'lucide-react';
import { SberButton } from '../components/ui/SberButton';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { DEMO_REWARDS } from '../data/demoFallback';
import { api } from '../services/api';
import type { RedeemRewardResponse, RewardItem, RewardsListResponse } from '../types/api';
import { pluralRu } from '../utils/plural';

type RewardTab = 'raffle' | 'promo' | 'protection';

function RewardIcon({ iconName }: { iconName: string }) {
  const key = iconName.toLowerCase();
  if (key === 'trophy') return <Trophy className="w-5 h-5 text-[#FF8A00]" />;
  if (key === 'coffee') return <Coffee className="w-5 h-5 text-[#08A652]" />;
  if (key === 'ticket') return <Ticket className="w-5 h-5 text-[#FF8A00]" />;
  if (key === 'shoppingbag') return <ShoppingBag className="w-5 h-5 text-[#08A652]" />;
  if (key === 'crown') return <Crown className="w-5 h-5 text-[#FFB800]" />;
  if (key === 'hearthandshake') return <HeartHandshake className="w-5 h-5 text-[#08A652]" />;
  if (key === 'snowflake') return <Snowflake className="w-5 h-5 text-[#0284C7]" />;
  if (key === 'shield') return <Shield className="w-5 h-5 text-[#0284C7]" />;
  return <Gift className="w-5 h-5 text-[#08A652]" />;
}

export function RewardsPage() {
  const { userId, dashboard, offlineDemo, dataVersion, refreshDashboard } = useApp();

  const [rewardsData, setRewardsData] = useState<RewardsListResponse | null>(null);
  const [activeTab, setActiveTab] = useState<RewardTab>('raffle');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [redeemedModal, setRedeemedModal] = useState<RedeemRewardResponse | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [countdownText, setCountdownText] = useState('2д 14ч');

  useEffect(() => {
    const computeCountdown = () => {
      const now = new Date();
      const day = now.getDay();
      const daysUntilSunday = day === 0 ? 0 : 7 - day;
      const target = new Date(now);
      target.setDate(now.getDate() + daysUntilSunday);
      target.setHours(23, 59, 59, 999);
      const diffMs = Math.max(0, target.getTime() - now.getTime());
      const totalMinutes = Math.floor(diffMs / 60000);
      const d = Math.floor(totalMinutes / (60 * 24));
      const h = Math.floor((totalMinutes % (60 * 24)) / 60);
      const m = totalMinutes % 60;
      setCountdownText(d > 0 ? `${d}д ${h}ч` : `${h}ч ${m}м`);
    };
    computeCountdown();
    const timer = window.setInterval(computeCountdown, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (offlineDemo) {
      setRewardsData(DEMO_REWARDS);
      return;
    }

    api
      .getRewards(userId)
      .then((res) => {
        if (!cancelled) setRewardsData(res);
      })
      .catch(() => {
        if (!cancelled) setRewardsData(DEMO_REWARDS);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, offlineDemo, dataVersion]);

  const balance = rewardsData?.luchiki_balance ?? dashboard?.user.luchiki_balance ?? 0;
  const ticketsCount = rewardsData?.raffle_tickets ?? dashboard?.user.raffle_tickets ?? 0;
  const freezesCount = rewardsData?.streak_freezes ?? dashboard?.user.streak_freezes ?? 0;

  const allRewards = rewardsData?.rewards ?? [];

  const weeklyRaffleReward = useMemo(
    () =>
      allRewards.find((r) => r.code === 'weekly_raffle_ticket') ??
      allRewards.find((r) => r.reward_type === 'raffle_ticket'),
    [allRewards],
  );

  const tabRewards = useMemo(() => {
    if (activeTab === 'raffle') {
      return allRewards.filter((r) => r.reward_type === 'raffle_ticket');
    }
    if (activeTab === 'promo') {
      return allRewards.filter(
        (r) =>
          r.reward_type === 'promocode' ||
          r.reward_type === 'promo' ||
          r.reward_type === 'charity_boost',
      );
    }
    return allRewards.filter((r) => r.reward_type === 'streak_freeze');
  }, [allRewards, activeTab]);

  const ticketCodes = useMemo(() => {
    const codes = (rewardsData?.redeemed_rewards ?? [])
      .filter((r) => r.reward_type === 'raffle_ticket')
      .map((r) => r.promo_code || `#${r.id}`);
    return codes.slice(0, 4);
  }, [rewardsData]);

  const handleRedeem = async (reward: RewardItem) => {
    if (busyId !== null || balance < reward.cost_luchiki) return;
    setBusyId(reward.id);

    if (offlineDemo) {
      const nextCode =
        reward.reward_type === 'raffle_ticket'
          ? `ICE-${100000 + Math.floor(Math.random() * 899999)}`
          : reward.reward_type === 'streak_freeze'
            ? null
            : `SMILE-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const freezeDelta =
        reward.reward_type === 'streak_freeze'
          ? reward.code === 'streak_freeze_pack_2'
            ? 2
            : 1
          : 0;
      const mockResp: RedeemRewardResponse = {
        user_reward_id: Date.now(),
        reward_type: reward.reward_type,
        title: reward.title,
        promo_code: nextCode,
        luchiki_spent: reward.cost_luchiki,
        luchiki_balance: balance - reward.cost_luchiki,
        streak_freezes: freezesCount + freezeDelta,
        raffle_tickets:
          reward.reward_type === 'raffle_ticket' ? ticketsCount + 1 : ticketsCount,
        total_charity_contributed: '248',
      };
      setRewardsData((prev) =>
        prev
          ? {
              ...prev,
              luchiki_balance: mockResp.luchiki_balance,
              raffle_tickets: mockResp.raffle_tickets,
              streak_freezes: mockResp.streak_freezes,
              redeemed_rewards: [
                {
                  id: mockResp.user_reward_id,
                  reward_id: reward.id,
                  title: reward.title,
                  reward_type: reward.reward_type,
                  cost_luchiki: reward.cost_luchiki,
                  promo_code: mockResp.promo_code,
                  status: 'active',
                  redeemed_at: new Date().toISOString(),
                },
                ...prev.redeemed_rewards,
              ],
            }
          : prev,
      );
      setRedeemedModal(mockResp);
      setBusyId(null);
      return;
    }

    try {
      const res = await api.redeemReward(userId, reward.id);
      setRedeemedModal(res);
      const updated = await api.getRewards(userId);
      setRewardsData(updated);
      await refreshDashboard();
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-4 pt-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold text-[#0F172A] tracking-tight">
          {balance} Лучиков
        </h1>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="px-2.5 py-1 rounded-full bg-[#FEF9E7] text-[#B45309] text-[12px] font-bold">
            {ticketsCount} {pluralRu(ticketsCount, ['билет', 'билета', 'билетов'])}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#E8F4FD] text-[#0369A1] text-[12px] font-bold inline-flex items-center gap-1">
            <Snowflake className="w-3.5 h-3.5" />
            {freezesCount}
          </span>
        </div>
      </div>

      {/* Dark Raffle Hero Banner */}
      <div className="rounded-[24px] bg-gradient-dark-raffle p-4 text-white shadow-card-soft space-y-3.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-semibold text-[#FFD233]">Еженедельный розыгрыш</span>
          <span className="text-white/80 font-medium">До финала: {countdownText}</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1.5 min-w-0">
            <h2 className="text-[19px] font-bold leading-6 tracking-tight">
              Выиграй 100 000 Спасибо и призы
            </h2>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="text-[12px] text-[#7CE8C8] hover:underline text-left"
            >
              Больше билетов — выше шанс · Правила ›
            </button>
          </div>
          <SberKot mood="cool" className="w-[74px] h-[74px] shrink-0" />
        </div>

        <SberButton
          variant="gold"
          loading={busyId === weeklyRaffleReward?.id}
          disabled={!weeklyRaffleReward || balance < weeklyRaffleReward.cost_luchiki}
          onClick={() => weeklyRaffleReward && void handleRedeem(weeklyRaffleReward)}
        >
          Взять билет за {weeklyRaffleReward?.cost_luchiki ?? 25} Лучиков
        </SberButton>
      </div>

      {/* 3-Tab Segmented Switch: Розыгрыши | Промо | Защита */}
      <div className="grid grid-cols-3 bg-white rounded-2xl p-1 border border-[#E6EDF3] gap-1">
        {(
          [
            { id: 'raffle', label: 'Розыгрыши' },
            { id: 'promo', label: 'Промо' },
            { id: 'protection', label: 'Защита' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl py-2.5 text-[13px] font-bold transition ${
                active
                  ? 'bg-[#08A652] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Protection info banner on "Защита" tab */}
      {activeTab === 'protection' && (
        <div className="rounded-[18px] bg-[#E8F4FD] border border-[#BAE6FD] px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-[#0369A1]">
              Заморозки стрика: {freezesCount} шт.
            </p>
            <p className="text-[12px] text-[#0F172A]/75 mt-0.5 leading-4">
              Сохраняют серию улыбок и множитель ×2.0, если пропустили неделю или оплатили картой
            </p>
          </div>
          <Snowflake className="w-7 h-7 text-[#0284C7] shrink-0" />
        </div>
      )}

      {/* 2-column Rewards Grid */}
      <div className="grid grid-cols-2 gap-3">
        {tabRewards.map((item) => {
          const canAfford = balance >= item.cost_luchiki;
          const missing = Math.max(0, item.cost_luchiki - balance);
          const pct = Math.min(100, Math.round((balance / item.cost_luchiki) * 100));

          return (
            <div
              key={item.id}
              className="rounded-[20px] bg-white border border-[#E6EDF3] p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <div className="w-9 h-9 rounded-xl bg-[#F4F7F9] flex items-center justify-center">
                    <RewardIcon iconName={item.icon_name} />
                  </div>
                  {item.badge_text && canAfford ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[10px] font-bold">
                      {item.badge_text}
                    </span>
                  ) : !canAfford ? (
                    <span className="text-[11px] font-semibold text-[#64748B]">
                      {balance} / {item.cost_luchiki}
                    </span>
                  ) : null}
                </div>

                <div>
                  <h3 className="text-[14px] font-bold text-[#0F172A] leading-5">{item.title}</h3>
                  <p className="text-[12px] text-[#64748B] leading-4 mt-0.5">
                    {canAfford ? item.subtitle : `Ещё ${missing} Лучиков`}
                  </p>
                </div>

                {!canAfford && (
                  <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FFB800]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!canAfford || busyId === item.id}
                onClick={() => void handleRedeem(item)}
                className={`w-full py-2.5 rounded-full text-[12px] font-bold transition active:scale-[0.97] ${
                  canAfford
                    ? 'bg-[#E6F9EE] text-[#067A3C] hover:bg-[#D5F5E3]'
                    : 'bg-[#F1F5F9] text-[#64748B] cursor-not-allowed'
                }`}
              >
                {busyId === item.id ? 'Оформляем…' : `${item.cost_luchiki} Лучиков`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Synced My Tickets Pill (shown on Розыгрыши tab) */}
      {activeTab === 'raffle' && (
        <div className="rounded-[18px] bg-[#F0FDF5] border border-[#10D876]/45 px-4 py-3 flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-[#0F172A]">
            Мои билеты · Розыгрыш недели ({ticketsCount} шт.)
          </span>
          <span className="text-[12px] font-bold text-[#067A3C] shrink-0">
            {ticketCodes.length > 0 ? ticketCodes.join(', ') : 'Пока нет билетов'}
          </span>
        </div>
      )}

      {/* Redeemed Promo Codes & Prizes */}
      {(rewardsData?.redeemed_rewards ?? []).length > 0 && (
        <section className="sber-card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-bold text-[#0F172A]">Мои награды и промокоды</h2>
            <span className="text-[11px] font-semibold text-[#64748B]">
              {(rewardsData?.redeemed_rewards ?? []).length} шт.
            </span>
          </div>
          <div className="space-y-2">
            {(rewardsData?.redeemed_rewards ?? []).slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="rounded-[14px] bg-[#F4F7F9] px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    {item.promo_code ? item.promo_code : 'Активировано'}
                  </p>
                </div>
                {item.promo_code && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(item.promo_code!).catch(() => undefined);
                      setCopiedId(item.id);
                      setTimeout(() => setCopiedId(null), 1600);
                    }}
                    className="px-2.5 py-1.5 rounded-full bg-white border border-[#E6EDF3] text-[11px] font-semibold text-[#067A3C] inline-flex items-center gap-1 shrink-0 active:scale-[0.96] transition"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Скопировано</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Код</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Raffle Rules Modal */}
      <AnimatePresence>
        {rulesOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRulesOpen(false)}
            className="fixed inset-0 z-50 bg-[#0B131E]/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          >
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[380px] rounded-[28px] bg-white p-5 space-y-4 shadow-floating relative"
            >
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                aria-label="Закрыть правила"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#F4F7F9] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
              <h3 className="text-[18px] font-bold text-[#0F172A]">Правила розыгрыша</h3>
              <ul className="space-y-2 text-[13px] text-[#334155] leading-5">
                <li>• Итоги подводятся каждое воскресенье в 23:59 по Москве.</li>
                <li>• Каждый купленный билет участвует в текущем розыгрыше недели.</li>
                <li>
                  • Чем больше билетов у вас в этом раунде, тем выше шанс выиграть 100 000 Спасибо
                  или колонку SberBoom.
                </li>
                <li>• Выигрыш зачисляется автоматически, а уведомление придёт в пуш.</li>
              </ul>
              <SberButton onClick={() => setRulesOpen(false)}>Понятно</SberButton>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Redeem Success Modal */}
      <AnimatePresence>
        {redeemedModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRedeemedModal(null)}
            className="fixed inset-0 z-50 bg-[#0B131E]/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          >
            <motion.div
              initial={{ y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 60, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[380px] rounded-[28px] bg-white p-6 text-center space-y-4 shadow-floating relative"
            >
              <button
                type="button"
                onClick={() => setRedeemedModal(null)}
                aria-label="Закрыть"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#F4F7F9] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
              <SberKot mood="thumbsup" className="w-24 h-24 mx-auto" />
              <div>
                <h3 className="text-[20px] font-bold text-[#0F172A]">Награда оформлена!</h3>
                <p className="text-[13px] text-[#64748B] mt-1">{redeemedModal.title}</p>
              </div>
              {redeemedModal.promo_code && (
                <button
                  type="button"
                  onClick={() => handleCopyCode(redeemedModal.promo_code!)}
                  className="w-full rounded-2xl bg-[#E6F9EE] border border-[#10D876]/40 px-4 py-3 flex items-center justify-between text-[#067A3C] font-bold"
                >
                  <span>{redeemedModal.promo_code}</span>
                  <span className="inline-flex items-center gap-1 text-[12px]">
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Скопировано' : 'Копировать'}
                  </span>
                </button>
              )}
              <SberButton onClick={() => setRedeemedModal(null)}>Отлично</SberButton>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
