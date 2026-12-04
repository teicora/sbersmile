import { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  Crown,
  Gift,
  HeartHandshake,
  Route,
  Shield,
  ShoppingBag,
  Snowflake,
  Ticket,
  Trophy,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SberButton } from '../components/ui/SberButton';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { DEMO_REWARDS } from '../data/demoFallback';
import {
  getNewYearSeasonCountdown,
  PATH_MILESTONES,
  PATH_MILESTONE_BY_STEP,
} from '../data/pathMilestones';
import { api } from '../services/api';
import type { RedeemRewardResponse, RewardItem, RewardsListResponse } from '../types/api';
import { pluralRu } from '../utils/plural';

type RewardTab = 'raffle' | 'promo' | 'path' | 'protection';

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
  const navigate = useNavigate();

  const [rewardsData, setRewardsData] = useState<RewardsListResponse | null>(null);
  const [pathData, setPathData] = useState<{
    current_step: number;
    total_steps: number;
    milestones: Array<{
      step: number;
      title: string;
      reward_luchiki: number;
      promo_code: string | null;
      reached: boolean;
      claimed: boolean;
    }>;
  } | null>(null);
  const [claimingPathStep, setClaimingPathStep] = useState<number | null>(null);
  const [pathBanner, setPathBanner] = useState<string | null>(null);
  const [copiedPathCode, setCopiedPathCode] = useState<string | null>(null);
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

    api
      .getSmilePath(userId)
      .then((res) => {
        if (!cancelled) setPathData(res);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [userId, offlineDemo, dataVersion]);

  const currentPathStep =
    pathData?.current_step ??
    Math.min(30, Math.max(1, dashboard?.user.total_smiles_count || dashboard?.user.streak_count || 1));

  const pathMilestones = useMemo(() => {
    if (pathData?.milestones?.length) {
      return pathData.milestones.map((m) => {
        const meta = PATH_MILESTONE_BY_STEP.get(m.step);
        return {
          ...m,
          subtitle: meta?.subtitle ?? 'Промокод за прохождение шага',
          accent: meta?.accent ?? '#FFB800',
          icon: meta?.icon ?? Gift,
        };
      });
    }
    return PATH_MILESTONES.map((meta) => ({
      step: meta.step,
      title: meta.title,
      subtitle: meta.subtitle,
      reward_luchiki: 0,
      promo_code: null as string | null,
      reached: currentPathStep >= meta.step,
      claimed: false,
      accent: meta.accent,
      icon: meta.icon,
    }));
  }, [pathData, currentPathStep]);

  const readyPathCount = useMemo(
    () => pathMilestones.filter((m) => m.reached && !m.claimed).length,
    [pathMilestones],
  );
  const [seasonCountdown, setSeasonCountdown] = useState(() => getNewYearSeasonCountdown());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSeasonCountdown(getNewYearSeasonCountdown());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleClaimPathMilestone = async (step: number) => {
    if (claimingPathStep !== null || offlineDemo) return;
    setClaimingPathStep(step);
    try {
      const res = await api.claimPathMilestone(userId, step);
      const meta = PATH_MILESTONE_BY_STEP.get(res.step);
      const prizeTitle = res.title || meta?.title || `Шаг ${res.step}`;
      setPathBanner(`${prizeTitle}: промокод ${res.promo_code} получен!`);
      setRedeemedModal({
        user_reward_id: res.user_reward_id,
        reward_type: 'path_promo',
        title: prizeTitle,
        promo_code: res.promo_code,
        luchiki_spent: 0,
        luchiki_balance: res.luchiki_balance,
        streak_freezes: freezesCount,
        raffle_tickets: ticketsCount,
        total_charity_contributed: dashboard?.user.total_charity_contributed ?? '0',
      });
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.65 },
        colors: ['#FFD233', '#10D876', '#FF4D6D', '#38BDF8'],
      });
      const [freshPath, freshRewards] = await Promise.all([
        api.getSmilePath(userId),
        api.getRewards(userId),
      ]);
      setPathData(freshPath);
      setRewardsData(freshRewards);
      await refreshDashboard();
    } catch (err) {
      setPathBanner(err instanceof Error ? err.message : 'Не удалось получить награду');
    } finally {
      setClaimingPathStep(null);
    }
  };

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
    } catch (err) {
      setPathBanner(err instanceof Error ? err.message : 'Не удалось обменять Лучики');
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
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold text-[#101828] tracking-tight tabular-nums">
          {balance} Лучиков
        </h1>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="px-2.5 py-1 rounded-full bg-[#FEF6E6] text-[#92400E] text-[12px] font-semibold tabular-nums">
            {ticketsCount} {pluralRu(ticketsCount, ['билет', 'билета', 'билетов'])}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#E8F4FD] text-[#0369A1] text-[12px] font-semibold inline-flex items-center gap-1 tabular-nums">
            <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
            {freezesCount}
          </span>
        </div>
      </div>

      <div className="rounded-[24px] bg-gradient-dark-raffle p-4.5 p-5 text-white shadow-[0_8px_24px_rgba(16,24,40,0.16)] border border-white/[0.06] space-y-3.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-semibold text-[#FDE047]">Розыгрыш недели</span>
          <span className="text-white/75 font-medium tabular-nums">До итогов {countdownText}</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1.5 min-w-0">
            <h2 className="text-[19px] font-bold leading-6 tracking-tight">
              100 000 Спасибо и призы Сбера
            </h2>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="text-[12.5px] text-[#86EFAC] hover:underline inline-flex items-center gap-0.5 text-left"
            >
              <span>Больше билетов — выше шанс. Правила</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <SberKot mood="cool" className="w-[74px] h-[74px] shrink-0" />
        </div>

        <SberButton
          variant="gold"
          loading={busyId === weeklyRaffleReward?.id}
          loadingText="Оформляем…"
          disabled={!weeklyRaffleReward || balance < weeklyRaffleReward.cost_luchiki}
          onClick={() => weeklyRaffleReward && void handleRedeem(weeklyRaffleReward)}
        >
          Взять билет за {weeklyRaffleReward?.cost_luchiki ?? 25} Лучиков
        </SberButton>
      </div>

      <div className="grid grid-cols-4 bg-[#E5E9EF] rounded-[14px] p-1 gap-1">
        {(
          [
            { id: 'raffle', label: 'Розыгрыши' },
            { id: 'promo', label: 'Промо' },
            { id: 'path', label: 'Путь' },
            { id: 'protection', label: 'Защита' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-[10px] py-2 text-[12px] font-semibold transition-all relative flex items-center justify-center gap-1 ${
                active
                  ? 'bg-white text-[#101828] shadow-sm'
                  : 'text-[#526071] hover:text-[#101828]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.id === 'path' && readyPathCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
              )}
            </button>
          );
        })}
      </div>

      {pathBanner && (
        <div className="rounded-[16px] bg-[#E6F9EE] border border-[#10D876]/40 px-3.5 py-2.5 text-[12px] font-bold text-[#067A3C] text-center">
          {pathBanner}
        </div>
      )}

      {activeTab === 'path' && (
        <>
          <div className="rounded-[20px] bg-gradient-path-night text-white px-4 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold flex items-center gap-1.5">
                  <Route className="w-4 h-4 text-[#22C55E] shrink-0" aria-hidden="true" />
                  <span>Новогодний путь</span>
                </p>
                <p className="text-[12px] text-[#A7F3D0]/90 mt-0.5 leading-4">
                  Оплачивайте улыбкой, чтобы открывать новые призы
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/path')}
                className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-[12px] font-semibold text-white shrink-0 inline-flex items-center gap-0.5 transition"
              >
                <span>На путь</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11.5px] text-[#FEF3C7]">
              <Clock className="w-3.5 h-3.5 text-[#FFD233] shrink-0" aria-hidden="true" />
              <span>
                До конца сезона{' '}
                <strong className="text-white tabular-nums">{seasonCountdown.label}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {pathMilestones.map((m) => {
              const Icon = m.claimed ? Check : m.icon;
              const isReady = m.reached && !m.claimed;
              const missingSteps = Math.max(0, m.step - currentPathStep);
              const pct = Math.min(100, Math.round((currentPathStep / m.step) * 100));

              return (
                <div
                  key={m.step}
                  className={`rounded-[20px] border p-3.5 flex flex-col justify-between gap-3 ${
                    m.claimed
                      ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                      : isReady
                        ? 'bg-[#FFFBEB] border-[#F59E0B]/60'
                        : 'bg-white border-[#E6EDF3]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-sm"
                        style={{ backgroundColor: m.claimed ? '#94A3B8' : m.accent }}
                      >
                        <Icon className="w-4.5 h-4.5" />
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.claimed
                            ? 'bg-[#E6F9EE] text-[#067A3C]'
                            : isReady
                              ? 'bg-[#FEF3C7] text-[#B45309]'
                              : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        Шаг {m.step}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-[14px] font-bold text-[#0F172A] leading-5">{m.title}</h3>
                      <p className="text-[12px] text-[#64748B] leading-4 mt-0.5">
                        {m.claimed
                          ? 'Приз пути получен'
                          : isReady
                            ? m.subtitle
                            : `Ещё ${missingSteps} ${pluralRu(missingSteps, ['улыбка', 'улыбки', 'улыбок'])}`}
                      </p>
                    </div>

                    {!m.reached && (
                      <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#08A652]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {m.claimed ? (
                    m.promo_code ? (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(m.promo_code!).catch(() => undefined);
                          setCopiedPathCode(m.promo_code!);
                          setTimeout(
                            () =>
                              setCopiedPathCode((prev) => (prev === m.promo_code ? null : prev)),
                            1600,
                          );
                        }}
                        className="w-full py-2.5 px-2 rounded-full text-[11.5px] font-bold text-center bg-[#E6F9EE] text-[#067A3C] inline-flex items-center justify-center gap-1 active:scale-[0.97] transition"
                      >
                        {copiedPathCode === m.promo_code ? (
                          <>
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>Скопировано</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate tabular-nums">{m.promo_code}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="w-full py-2.5 rounded-full text-[12px] font-bold text-center bg-[#E6F9EE] text-[#067A3C] inline-flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>Получено</span>
                      </div>
                    )
                  ) : isReady ? (
                    <button
                      type="button"
                      disabled={claimingPathStep === m.step || offlineDemo}
                      onClick={() => void handleClaimPathMilestone(m.step)}
                      className="w-full py-2.5 rounded-full text-[12px] font-bold bg-gradient-gold-cta text-[#0A2E1A] active:scale-[0.97] transition"
                    >
                      {claimingPathStep === m.step ? 'Забираем…' : 'Забрать промокод'}
                    </button>
                  ) : (
                    <div className="w-full py-2.5 rounded-full text-[12px] font-bold text-center bg-[#F1F5F9] text-[#64748B] inline-flex items-center justify-center gap-1">
                      <Gift className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Промокод</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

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

      {activeTab !== 'path' && (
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
      )}

      {(rewardsData?.redeemed_rewards ?? []).length > 0 && (
        <section className="sber-card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold text-[#101828]">Мои награды и промокоды</h2>
            <span className="text-[12px] font-semibold text-[#526071] tabular-nums">
              {(rewardsData?.redeemed_rewards ?? []).length} шт.
            </span>
          </div>
          <div className="space-y-2">
            {(rewardsData?.redeemed_rewards ?? []).map((item) => {
              const isPath = item.reward_type === 'path_promo';
              const isFamily = item.reward_type === 'family_prize';
              return (
                <div
                  key={item.id}
                  className={`rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                    isPath
                      ? 'bg-[#FEF8E7] border border-[#FDE2A4]'
                      : isFamily
                        ? 'bg-[#EAF7EF] border border-[#C6EBD4]'
                        : 'bg-[#F4F7F9]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                      {item.promo_code
                        ? isPath
                          ? `Путь улыбки · ${item.promo_code}`
                          : isFamily
                            ? `Семейная копилка · ${item.promo_code}`
                            : item.promo_code
                        : 'Активировано'}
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
              );
            })}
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
