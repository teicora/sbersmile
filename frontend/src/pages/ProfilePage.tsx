import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronRight,
  Coffee,
  Compass,
  Flame,
  Heart,
  SlidersHorizontal,
  Smile,
  Snowflake,
  Trophy,
  X,
} from 'lucide-react';
import { SberButton } from '../components/ui/SberButton';
import { useApp } from '../context/AppContext';
import { DEMO_PROFILE } from '../data/demoFallback';
import { api } from '../services/api';
import type { AchievementItem, ProfileResponse } from '../types/api';
import { formatRub } from '../utils/money';

const FAMILY_GOAL_PRESETS = [
  { title: 'Колонка SberBoom', luchiki: 500 },
  { title: 'Помощь приюту', luchiki: 300 },
  { title: 'Смартфон флагман', luchiki: 1500 },
] as const;

function BadgeIcon({ item }: { item: AchievementItem }) {
  const key = `${item.icon_name} ${item.code} ${item.title}`.toLowerCase();
  if (key.includes('smile') || key.includes('улыб')) {
    return <Smile className="w-5 h-5 text-[#08A652]" />;
  }
  if (key.includes('flame') || key.includes('серия')) {
    return <Flame className="w-5 h-5 text-[#EA580C]" />;
  }
  if (key.includes('coffee') || key.includes('кофе')) {
    return <Coffee className="w-5 h-5 text-[#0F172A]" />;
  }
  if (key.includes('heart') || key.includes('сердц')) {
    return <Heart className="w-5 h-5 text-[#0F172A]" />;
  }
  if (key.includes('compass') || key.includes('исслед')) {
    return <Compass className="w-5 h-5 text-[#0284C7]" />;
  }
  if (key.includes('snow') || key.includes('недел')) {
    return <Snowflake className="w-5 h-5 text-[#0284C7]" />;
  }
  return <Trophy className="w-5 h-5 text-[#FFB800]" />;
}

export function ProfilePage() {
  const { userId, dashboard, offlineDemo, dataVersion } = useApp();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [showAllTx, setShowAllTx] = useState(false);
  const [piggy, setPiggy] = useState<{
    goal_title: string;
    goal_luchiki: number;
    total_luchiki: number;
    progress_pct: number;
    remaining_luchiki: number;
    invite_code: string;
    members: Array<{ user_id: number | null; name: string; luchiki: number; is_you: boolean }>;
  } | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [piggyModalOpen, setPiggyModalOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [piggyMsg, setPiggyMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [piggyBusy, setPiggyBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (offlineDemo) {
      setProfile(DEMO_PROFILE);
      return;
    }
    api
      .getProfile(userId)
      .then((res) => {
        if (!cancelled) setProfile(res);
      })
      .catch(() => {
        if (!cancelled) setProfile(DEMO_PROFILE);
      });
    api
      .getFamilyPiggy(userId)
      .then((res) => {
        if (!cancelled) setPiggy(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, offlineDemo, dataVersion]);

  const user = profile?.user ?? dashboard?.user ?? DEMO_PROFILE.user;
  const achievements = profile?.achievements ?? DEMO_PROFILE.achievements;
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  const familyMembers = piggy?.members ?? [
    { user_id: user.id, name: 'Вы', luchiki: user.luchiki_balance, is_you: true },
    ...(offlineDemo ? [{ user_id: null, name: 'Никита', luchiki: 170, is_you: false }] : []),
  ];
  const familyGoalTitle = piggy?.goal_title ?? 'Колонка SberBoom';
  const familyTotal =
    piggy?.total_luchiki ?? familyMembers.reduce((acc, m) => acc + m.luchiki, 0);
  const familyGoal = piggy?.goal_luchiki ?? 500;
  const familyPct = piggy?.progress_pct ?? Math.min(100, Math.round((familyTotal / familyGoal) * 100));
  const familyRemaining = piggy?.remaining_luchiki ?? Math.max(0, familyGoal - familyTotal);
  const inviteCode = piggy?.invite_code ?? `SMILE-FAM-${String(user.id).padStart(3, '0')}`;

  const completedSteps =
    Number(user.connection_steps.step_gosuslugi_biometry) +
    Number(user.connection_steps.step_sbol_linked) +
    Number(user.connection_steps.step_first_payment);

  const handleSelectGoal = async (title: string, luchiki: number) => {
    setPiggyBusy(true);
    setPiggyMsg(null);
    try {
      if (offlineDemo) {
        setPiggy({
          goal_title: title,
          goal_luchiki: luchiki,
          total_luchiki: familyTotal,
          progress_pct: Math.min(100, Math.round((familyTotal / luchiki) * 100)),
          remaining_luchiki: Math.max(0, luchiki - familyTotal),
          invite_code: inviteCode,
          members: familyMembers,
        });
      } else {
        const updated = await api.updateFamilyPiggyGoal(userId, {
          goal_title: title,
          goal_luchiki: luchiki,
        });
        setPiggy(updated);
      }
      setPiggyMsg({ text: `Цель обновлена: ${title}` });
    } catch (err) {
      setPiggyMsg({
        text: err instanceof Error ? err.message : 'Не удалось обновить цель',
        isError: true,
      });
    } finally {
      setPiggyBusy(false);
    }
  };

  const handleJoinCode = async () => {
    if (!joinCode.trim() || piggyBusy) return;
    setPiggyBusy(true);
    setPiggyMsg(null);
    try {
      if (offlineDemo) {
        setPiggyMsg({ text: 'В демо-режиме присоединение доступно с живым сервером', isError: true });
      } else {
        const updated = await api.joinFamilyPiggy(userId, joinCode.trim());
        setPiggy(updated);
        setJoinCode('');
        setPiggyMsg({ text: 'Вы присоединились к семейной копилке!' });
      }
    } catch (err) {
      setPiggyMsg({
        text: err instanceof Error ? err.message : 'Код не найден',
        isError: true,
      });
    } finally {
      setPiggyBusy(false);
    }
  };

  const handleLeaveFamily = async () => {
    if (piggyBusy || offlineDemo) return;
    setPiggyBusy(true);
    setPiggyMsg(null);
    try {
      const updated = await api.leaveFamilyPiggy(userId);
      setPiggy(updated);
      setPiggyMsg({ text: 'Вы вернулись в личную копилку' });
    } catch (err) {
      setPiggyMsg({
        text: err instanceof Error ? err.message : 'Не удалось выйти из семьи',
        isError: true,
      });
    } finally {
      setPiggyBusy(false);
    }
  };

  const handleInvite = () => {
    navigator.clipboard?.writeText(inviteCode).catch(() => undefined);
    setInviteCopied(true);
    setTimeout(() => setInviteCopied(false), 2000);
  };

  return (
    <div className="space-y-4 pt-3">
      {/* Detail Nav Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6EDF3] text-[13px] font-semibold text-[#0F172A] active:scale-[0.97] transition"
        >
          ‹ Назад
        </button>
        <h1 className="text-[17px] font-bold text-[#0F172A]">Профиль</h1>
        <span className="text-[13px] font-bold text-[#067A3C] min-w-[54px] text-right">
          Ур. {user.level}
        </span>
      </div>

      {/* User Card */}
      <div className="sber-card p-4 flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-full bg-gradient-brand text-white font-bold text-[19px] flex items-center justify-center shrink-0">
          {user.avatar_initials}
        </div>
        <div className="min-w-0">
          <p className="text-[16px] font-bold text-[#0F172A] truncate">
            {user.full_name} • {user.city_name}
          </p>
          <p className="text-[12px] font-medium text-[#067A3C] mt-0.5 truncate">
            Уровень {user.level} ({user.xp_in_level} / {user.xp_for_next_level} XP) •{' '}
            {user.total_smiles_count} улыбок
          </p>
          <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
            Макс. стрик: {user.max_streak} нед. · Доля улыбок: {user.smile_share_pct.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Expanded Family Piggy Bank Hero Widget */}
      <div className="rounded-[24px] bg-gradient-mint-ice p-4 text-[#0A2E1A] space-y-3 shadow-card-soft">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold">Семейная копилка</h2>
          <button
            type="button"
            onClick={() => {
              setPiggyMsg(null);
              setPiggyModalOpen(true);
            }}
            className="px-2.5 py-1 rounded-full bg-white text-[#067A3C] text-[11px] font-semibold shrink-0 active:scale-[0.97] transition"
          >
            Цель: {familyGoalTitle} ✎
          </button>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[22px] font-bold tracking-tight">
            {familyTotal} / {familyGoal} Лучиков
          </p>
          <span className="text-[14px] font-bold text-[#067A3C]">{familyPct}%</span>
        </div>

        <div className="h-2.5 rounded-full bg-white/70 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#08A652] transition-all duration-300"
            style={{ width: `${familyPct}%` }}
          />
        </div>

        <p className="text-[12px] text-[#0A2E1A]/80 leading-4">
          {familyMembers.length <= 1
            ? `Пока вы копите один — пригласите близких по коду ${inviteCode} или введите код друга`
            : familyRemaining > 0
              ? `Улыбки ${familyMembers.length} участников складываются в общий баланс — осталось ${familyRemaining} Лучиков`
              : `Цель достигнута! Можно забирать «${familyGoalTitle}»`}
        </p>

        <div className="flex items-center gap-2 flex-wrap pt-0.5">
          {familyMembers.map((m, i) => (
            <span
              key={m.user_id ?? i}
              className="px-3 py-1.5 rounded-full bg-white/95 text-[12px] font-semibold text-[#0A2E1A]"
            >
              {m.name} · {m.luchiki}
            </span>
          ))}
          <button
            type="button"
            onClick={handleInvite}
            className="px-3 py-1.5 rounded-full bg-[#0A2E1A] text-white text-[12px] font-semibold active:scale-[0.96] transition"
          >
            {inviteCopied ? `Код ${inviteCode} скопирован ✓` : '+ Пригласить'}
          </button>
          <button
            type="button"
            onClick={() => {
              setPiggyMsg(null);
              setPiggyModalOpen(true);
            }}
            className="px-3 py-1.5 rounded-full bg-white/75 text-[#067A3C] text-[12px] font-semibold active:scale-[0.96] transition"
          >
            Ввести код
          </button>
        </div>
      </div>

      {/* Achievements 2x3 Grid */}
      <section className="space-y-2.5">
        <h2 className="text-[15px] font-bold text-[#0F172A]">
          Достижения ({unlockedCount} из {achievements.length} открыто)
        </h2>

        <div className="grid grid-cols-3 gap-2.5">
          {achievements.slice(0, 6).map((item) => {
            const pct = Math.min(100, Math.round((item.progress_value / Math.max(1, item.target_value)) * 100));
            return (
              <div
                key={item.id}
                className={`rounded-[18px] p-3 text-center flex flex-col items-center justify-between gap-2 min-h-[104px] ${
                  item.unlocked
                    ? 'bg-[#EEFBF3] border border-[#10D876]/25'
                    : 'sber-card'
                }`}
              >
                <BadgeIcon item={item} />
                <p className="text-[12px] font-semibold text-[#0F172A] leading-4 line-clamp-2">
                  {item.title}
                </p>
                {item.unlocked ? (
                  <span className="text-[11px] font-semibold text-[#067A3C]">Открыт</span>
                ) : (
                  <div className="w-full space-y-1">
                    <div className="h-1 rounded-full bg-[#E2E8F0] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#08A652]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-[#64748B] block">
                      {item.progress_value} / {item.target_value}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Navigation Links: Guide & Settings */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => navigate('/guide')}
          className="w-full sber-card px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:border-[#08A652]/35 active:scale-[0.99] transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Compass className="w-5 h-5 text-[#0284C7] shrink-0" />
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#0F172A]">
                Онбординг и гайд подключения
              </p>
              <p className="text-[12px] text-[#64748B] truncate">
                {completedSteps} из 3 шагов • Биометрия, город и фонд
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#94A3B8] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="w-full sber-card px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:border-[#08A652]/35 active:scale-[0.99] transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <SlidersHorizontal className="w-5 h-5 text-[#08A652] shrink-0" />
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#0F172A]">Настройки</p>
              <p className="text-[12px] text-[#64748B] truncate">
                Лимит без ПИН, пауза оплаты и уведомления
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#94A3B8] shrink-0" />
        </button>
      </div>

      {/* Full Transaction History */}
      {(profile?.transactions ?? []).length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold text-[#0F172A]">История покупок</h2>
            <span className="text-[12px] text-[#64748B]">
              {(profile?.transactions ?? []).length} операций
            </span>
          </div>
          <div className="space-y-2">
            {(profile?.transactions ?? [])
              .slice(0, showAllTx ? 20 : 5)
              .map((tx) => {
                const isSmile = tx.method === 'smile';
                const isMissed = !isSmile && tx.has_smile_terminal;
                const rounding = formatRub(tx.charity_rounding_rub);
                return (
                  <div
                    key={tx.id}
                    className={`rounded-[16px] px-3.5 py-3 flex items-center justify-between gap-3 ${
                      isMissed
                        ? 'bg-[#FFF3ED] border border-[#FED7C3]'
                        : 'sber-card'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#0F172A] truncate">
                        {tx.merchant_name}
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                        {isSmile
                          ? 'Оплата улыбкой'
                          : isMissed
                            ? 'Карта · был биотерминал'
                            : 'Оплата картой'}{' '}
                        ·{' '}
                        {new Date(tx.created_at).toLocaleDateString('ru-RU', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[14px] font-bold text-[#0F172A]">−{tx.amount} ₽</p>
                      {isSmile ? (
                        <p className="text-[11px] font-semibold text-[#067A3C] mt-0.5">
                          +{tx.luchiki_earned} Лучиков
                          {rounding !== '0' ? ` · +${rounding} ₽` : ''}
                        </p>
                      ) : isMissed ? (
                        <p className="text-[11px] font-semibold text-[#C2410C] mt-0.5">
                          Упущено {tx.missed_luchiki} Лучиков
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
          </div>
          {(profile?.transactions ?? []).length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllTx((v) => !v)}
              className="w-full py-2 rounded-full bg-white border border-[#E6EDF3] text-[12px] font-semibold text-[#067A3C]"
            >
              {showAllTx
                ? 'Свернуть историю'
                : `Показать все (${(profile?.transactions ?? []).length})`}
            </button>
          )}
        </section>
      )}

      {/* Family Piggy Bank Goal & Join Modal */}
      <AnimatePresence>
        {piggyModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPiggyModalOpen(false)}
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
                onClick={() => setPiggyModalOpen(false)}
                aria-label="Закрыть"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#F4F7F9] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="text-[18px] font-bold text-[#0F172A]">Семейная копилка</h3>

              <div className="space-y-2">
                <p className="text-[12px] font-semibold text-[#64748B]">Выберите общую цель</p>
                {FAMILY_GOAL_PRESETS.map((g) => {
                  const active = g.title === familyGoalTitle;
                  return (
                    <button
                      key={g.title}
                      type="button"
                      disabled={piggyBusy}
                      onClick={() => void handleSelectGoal(g.title, g.luchiki)}
                      className={`w-full rounded-[16px] px-3.5 py-3 flex items-center justify-between text-left transition ${
                        active
                          ? 'bg-[#EEFBF3] border-2 border-[#08A652]'
                          : 'bg-[#F4F7F9] border border-transparent hover:border-[#CBD5E1]'
                      }`}
                    >
                      <span className="text-[14px] font-semibold text-[#0F172A]">{g.title}</span>
                      <span className="text-[12px] font-bold text-[#067A3C]">
                        {g.luchiki} Лучиков
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 pt-1 border-t border-[#E6EDF3]">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold text-[#64748B]">Код вашей семьи:</span>
                  <button
                    type="button"
                    onClick={handleInvite}
                    className="font-bold text-[#067A3C] hover:underline"
                  >
                    {inviteCopied ? `${inviteCode} скопирован ✓` : `${inviteCode} · копировать`}
                  </button>
                </div>
                <p className="text-[12px] font-semibold text-[#64748B]">
                  Присоединиться по коду друга:
                </p>
                <div className="flex gap-2">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder="SMILE-FAM-001"
                    className="flex-1 bg-[#F4F7F9] border border-[#E6EDF3] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#08A652]"
                  />
                  <SberButton
                    fullWidth={false}
                    loading={piggyBusy}
                    disabled={!joinCode.trim()}
                    onClick={() => void handleJoinCode()}
                    className="px-4"
                  >
                    Войти
                  </SberButton>
                </div>
              </div>

              {familyMembers.length > 1 && !offlineDemo && (
                <button
                  type="button"
                  disabled={piggyBusy}
                  onClick={() => void handleLeaveFamily()}
                  className="w-full py-2.5 rounded-full bg-[#FEF2F2] text-[#DC2626] text-[13px] font-semibold active:scale-[0.98] transition"
                >
                  Выйти из общей копилки
                </button>
              )}

              {piggyMsg && (
                <p
                  className={`text-[12px] font-semibold rounded-xl px-3 py-2 ${
                    piggyMsg.isError
                      ? 'text-[#DC2626] bg-[#FEF2F2]'
                      : 'text-[#067A3C] bg-[#E6F9EE]'
                  }`}
                >
                  {piggyMsg.text}
                </p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
