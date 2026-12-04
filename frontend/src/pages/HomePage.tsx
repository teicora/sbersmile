import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  CreditCard,
  Loader2,
  RefreshCw,
  Smile,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import { MiniGamesSection } from '../components/home/MiniGamesSection';
import { StoriesModal } from '../components/home/StoriesModal';
import { StoriesRow } from '../components/home/StoriesRow';
import { SberButton } from '../components/ui/SberButton';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { DEMO_DASHBOARD, DEMO_RESCUE_PAYMENT, DEMO_SUCCESS_PAYMENT } from '../data/demoFallback';
import type { Story, TransactionItem } from '../types/api';
import { formatRub } from '../utils/money';
import { pluralRu } from '../utils/plural';

function formatTxTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return isToday ? `сегодня в ${time}` : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  } catch {
    return 'сегодня';
  }
}

export function HomePage() {
  const {
    dashboard,
    loading,
    error,
    refreshDashboard,
    enterOfflineDemo,
    openPaymentPreview,
  } = useApp();
  const navigate = useNavigate();

  const [activeStory, setActiveStory] = useState<Story | null>(null);
  const [seenStoryIds, setSeenStoryIds] = useState<Set<number>>(new Set());

  if (loading && !dashboard) {
    return (
      <div className="space-y-4 pt-2 animate-pulse">
        <div className="grid grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-[92px] rounded-[18px] bg-white" />
          ))}
        </div>
        <div className="h-52 rounded-[24px] bg-white" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-24 rounded-[20px] bg-white" />
          <div className="h-24 rounded-[20px] bg-white" />
        </div>
        <div className="h-[135px] rounded-[18px] bg-white" />
        <div className="h-44 rounded-[20px] bg-white" />
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="pt-8">
        <div className="sber-card p-6 text-center space-y-4">
          <SberKot mood="facepalm" className="w-24 h-24 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-[18px] font-bold text-[#101828]">Нет связи с сервером</h2>
            <p className="text-[13px] text-[#526071] leading-5">
              {error ?? 'Не удалось загрузить данные. Попробуйте обновить или откройте демо-режим.'}
            </p>
          </div>
          <div className="space-y-2">
            <SberButton onClick={() => void refreshDashboard()}>
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Повторить
            </SberButton>
            <SberButton variant="secondary" onClick={enterOfflineDemo}>
              Открыть без входа
            </SberButton>
          </div>
        </div>
      </div>
    );
  }

  const { user, stories, recent_transactions } = dashboard;
  const streakWeeks = Math.max(0, user.streak_count);
  const completedDots = Math.min(7, streakWeeks);
  const weeksToMax = Math.max(0, 7 - streakWeeks);
  const basePerSmile = Math.round(10 * user.streak_multiplier);

  const handleOpenStory = (story: Story) => {
    setSeenStoryIds((prev) => new Set(prev).add(story.id));
    setActiveStory(story);
  };

  const handleTxClick = (tx: TransactionItem) => {
    const isSmile = tx.method === 'smile';
    const isMissed = !isSmile && tx.has_smile_terminal;
    if (!isSmile) {
      openPaymentPreview({
        ...DEMO_RESCUE_PAYMENT,
        transaction_id: tx.id,
        merchant_name: tx.merchant_name,
        amount: tx.amount,
        method: 'card',
        has_smile_terminal: tx.has_smile_terminal,
        missed_luchiki: tx.missed_luchiki,
        missed_charity_rub: tx.missed_charity_rub,
        streak_before: user.streak_count,
        streak_after: user.streak_count,
        streak_at_risk: isMissed && user.streak_at_risk,
        streak_freezes: user.streak_freezes,
        luchiki_balance: user.luchiki_balance,
        multiplier_applied: user.streak_multiplier,
        unlocked_achievements: [],
      });
      return;
    }
    const baseLuchiki = Math.max(0, tx.luchiki_earned - tx.bonus_luchiki);
    openPaymentPreview({
      ...DEMO_SUCCESS_PAYMENT,
      transaction_id: tx.id,
      merchant_name: tx.merchant_name,
      amount: tx.amount,
      method: 'smile',
      has_smile_terminal: tx.has_smile_terminal,
      luchiki_earned: tx.luchiki_earned,
      bonus_luchiki: tx.bonus_luchiki,
      base_luchiki: baseLuchiki,
      luchiki_balance: user.luchiki_balance,
      charity_rounding_rub: tx.charity_rounding_rub,
      charity_monthly_spent: user.charity_monthly_spent,
      charity_monthly_limit: user.charity_monthly_limit,
      streak_before: tx.streak_before,
      streak_after: tx.streak_after,
      streak_status: tx.streak_status,
      streak_at_risk: false,
      multiplier_applied: tx.multiplier_applied || user.streak_multiplier,
      unlocked_achievements: [],
    });
  };

  return (
    <div className="space-y-4 pt-1">
      <StoriesRow
        stories={stories.length > 0 ? stories : DEMO_DASHBOARD.stories}
        seenIds={seenStoryIds}
        onOpenStory={handleOpenStory}
      />

      {user.biometrics_status === 'pending_ebs' ? (
        <button
          type="button"
          onClick={() => navigate('/guide')}
          className="w-full rounded-[18px] bg-[#FEF8E7] border border-[#FDE2A4] p-3.5 text-left flex items-center justify-between gap-3 active:scale-[0.985] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Loader2 className="w-5 h-5 text-[#B45309] animate-spin shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#78350F]">ЕБС проверяет биометрию</p>
              <p className="text-[12px] text-[#B45309] mt-0.5">
                Обычно занимает около 5 секунд
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#B45309] shrink-0" aria-hidden="true" />
        </button>
      ) : !user.has_biometry ? (
        <button
          type="button"
          onClick={() => navigate(user.onboarding_completed ? '/guide' : '/onboarding')}
          className="w-full rounded-[18px] bg-[#EAF7EF] border border-[#C6EBD4] p-4 text-left flex items-center justify-between gap-3 active:scale-[0.985] transition-transform"
        >
          <div className="min-w-0">
            <p className="text-[14.5px] font-bold text-[#0F291A]">Подключите оплату улыбкой</p>
            <p className="text-[12.5px] text-[#0E6E36] mt-0.5">
              {user.onboarding_bonus_awarded
                ? 'За 2 минуты через Госуслуги Биометрия'
                : 'За 2 минуты и сразу +20 Лучиков на счёт'}
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-[#0E6E36] shrink-0" aria-hidden="true" />
        </button>
      ) : null}

      {user.streak_at_risk && (
        <button
          type="button"
          onClick={() =>
            openPaymentPreview({
              ...DEMO_RESCUE_PAYMENT,
              streak_before: user.streak_count,
              streak_after: user.streak_count,
              streak_at_risk: true,
              streak_freezes: user.streak_freezes,
              luchiki_balance: user.luchiki_balance,
              multiplier_applied: user.streak_multiplier,
            })
          }
          className="w-full rounded-[18px] bg-[#FFF4EE] border border-[#FED7C3] p-3.5 text-left flex items-center justify-between gap-3 active:scale-[0.985] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-[#EA580C] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#9A3412]">
                Серия {user.streak_count}{' '}
                {pluralRu(user.streak_count, ['неделя', 'недели', 'недель'])} под угрозой
              </p>
              <p className="text-[12px] text-[#C2410C] mt-0.5">
                Можно спасти заморозкой или за Лучики
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#C2410C] shrink-0" aria-hidden="true" />
        </button>
      )}

      <button
        type="button"
        onClick={() => navigate('/path')}
        className="w-full text-left rounded-[24px] bg-gradient-brand p-5 text-white relative overflow-hidden active:scale-[0.99] transition-transform shadow-[0_8px_24px_rgba(13,82,47,0.18)]"
      >
        <div
          className="pointer-events-none absolute -top-16 -right-12 w-48 h-48 rounded-full opacity-25"
          style={{ background: 'radial-gradient(circle, #6EE7B7 0%, transparent 70%)' }}
        />

        <div className="flex items-start justify-between gap-2 relative">
          <div className="space-y-2.5">
            <p className="text-[13px] font-medium text-white/80">Серия улыбок</p>
            <h1 className="text-[26px] font-bold leading-8 tracking-[-0.025em] tabular-nums">
              {streakWeeks} {pluralRu(streakWeeks, ['неделя', 'недели', 'недель'])} подряд
            </h1>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm text-white text-[12px] font-semibold tabular-nums">
                <Sparkles className="w-3.5 h-3.5 text-[#FDE047]" aria-hidden="true" />
                ×{user.streak_multiplier.toFixed(1)} ({basePerSmile} Лучиков)
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm text-white text-[12px] font-semibold tabular-nums">
                <Snowflake className="w-3.5 h-3.5 text-[#BAE6FD]" aria-hidden="true" />
                {user.streak_freezes}{' '}
                {pluralRu(user.streak_freezes, ['заморозка', 'заморозки', 'заморозок'])}
              </span>
            </div>
          </div>

          <SberKot
            mood="cozy"
            className="w-[82px] h-[82px] shrink-0 -mr-1 -mt-1 drop-shadow-md"
          />
        </div>

        <div className="grid grid-cols-7 gap-1.5 mt-4 relative">
          {[1, 2, 3, 4, 5, 6, 7].map((week) => {
            const done = week <= completedDots;
            return (
              <div
                key={week}
                className={`h-8 rounded-xl flex items-center justify-center gap-0.5 text-[11px] font-semibold tabular-nums transition-colors ${
                  done
                    ? 'bg-white text-[#0D522F]'
                    : 'bg-black/20 text-white/75'
                }`}
              >
                <span>Н{week}</span>
                {done && <Check className="w-3 h-3 stroke-[2.8]" aria-hidden="true" />}
              </div>
            );
          })}
        </div>

        <p className="text-[12.5px] text-white/85 mt-3 leading-4 relative">
          {weeksToMax > 0
            ? `Оплачивайте улыбкой раз в неделю — ещё ${weeksToMax} нед. до множителя ×2.0`
            : 'Максимальный множитель ×2.0 уже действует'}
        </p>
      </button>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/rewards')}
          className="sber-card p-4 text-left hover:bg-[#FAFBFD] active:scale-[0.985] transition"
        >
          <p className="text-[12.5px] text-[#526071] font-medium">Лучики</p>
          <p className="text-[28px] font-bold text-[#101828] leading-9 mt-1 tracking-tight tabular-nums">
            {user.luchiki_balance}
          </p>
          <p className="text-[12px] font-medium text-[#0E6E36] mt-1 tabular-nums">
            {user.raffle_tickets}{' '}
            {pluralRu(user.raffle_tickets, ['билет', 'билета', 'билетов'])} в розыгрыш
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="sber-card p-4 text-left hover:bg-[#FAFBFD] active:scale-[0.985] transition"
        >
          <p className="text-[12.5px] text-[#526071] font-medium">Оплаты улыбкой</p>
          <p className="text-[28px] font-bold text-[#159E4C] leading-9 mt-1 tracking-tight tabular-nums">
            {user.smile_share_pct.toFixed(1)}%
          </p>
          <p className="text-[12px] text-[#526071] mt-1 tabular-nums">
            {user.total_smiles_count} из {user.total_transactions_count} покупок
          </p>
        </button>
      </div>

      <MiniGamesSection />

      <section className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[16px] font-bold text-[#101828]">Недавние покупки</h2>
        </div>

        <div className="sber-grouped divide-y divide-[#EFF2F6]">
          {recent_transactions.slice(0, 4).map((tx) => {
            const isSmile = tx.method === 'smile';
            const isMissed = !isSmile && tx.has_smile_terminal;
            const rounding = formatRub(tx.charity_rounding_rub);
            const missedCharity = formatRub(tx.missed_charity_rub);

            return (
              <button
                key={tx.id}
                type="button"
                onClick={() => handleTxClick(tx)}
                className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                  isMissed ? 'bg-[#FFF8F5] hover:bg-[#FFF2EB]' : 'bg-white hover:bg-[#FAFBFD]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      isMissed
                        ? 'bg-[#FFEDD5] text-[#C2410C]'
                        : isSmile
                          ? 'bg-[#EAF7EF] text-[#159E4C]'
                          : 'bg-[#F2F4F7] text-[#526071]'
                    }`}
                  >
                    {isSmile ? (
                      <Smile className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <CreditCard className="w-[18px] h-[18px]" aria-hidden="true" />
                    )}
                  </span>

                  <div className="min-w-0">
                    <p className="text-[14.5px] font-semibold text-[#101828] truncate">
                      {tx.merchant_name}
                    </p>
                    <p className="text-[12px] text-[#526071] mt-0.5 truncate">
                      {isMissed
                        ? 'Оплата картой, на кассе была улыбка'
                        : isSmile
                          ? `Оплата улыбкой, ${formatTxTime(tx.created_at)}`
                          : `Оплата картой, ${formatTxTime(tx.created_at)}`}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-[14.5px] font-semibold text-[#101828] tabular-nums">
                    −{formatRub(tx.amount)} ₽
                  </p>
                  {isMissed ? (
                    <p className="text-[11.5px] font-semibold text-[#C2410C] mt-0.5 tabular-nums">
                      −{tx.missed_luchiki} Лучиков
                      {missedCharity !== '0' ? ` и ${missedCharity} ₽` : ''}
                    </p>
                  ) : isSmile ? (
                    <p className="text-[11.5px] font-semibold text-[#0E6E36] mt-0.5 tabular-nums">
                      +{tx.luchiki_earned} Лучиков
                      {rounding !== '0' ? `, +${rounding} ₽` : ''}
                    </p>
                  ) : (
                    <p className="text-[11.5px] font-medium text-[#64748B] mt-0.5">
                      Оплата картой
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <StoriesModal story={activeStory} onClose={() => setActiveStory(null)} />
    </div>
  );
}
