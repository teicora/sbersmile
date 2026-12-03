import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, ChevronRight, Loader2, RefreshCw, Sparkles } from 'lucide-react';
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
    return isToday ? `Сегодня, ${time}` : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  } catch {
    return 'Сегодня';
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
        <div className="grid grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <div className="w-14 h-14 rounded-full bg-white" />
              <div className="w-12 h-2.5 rounded bg-white" />
            </div>
          ))}
        </div>
        <div className="h-52 rounded-[26px] bg-white" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-24 rounded-[20px] bg-white" />
          <div className="h-24 rounded-[20px] bg-white" />
        </div>
        <div className="h-20 rounded-[20px] bg-white" />
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="pt-8">
        <div className="sber-card p-6 text-center space-y-4">
          <SberKot mood="facepalm" className="w-24 h-24 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-[18px] font-bold text-[#0F172A]">Нет связи с сервером</h2>
            <p className="text-[13px] text-[#64748B]">
              {error ?? 'Не удалось загрузить данные. Можно запустить бэкенд или открыть демо-превью.'}
            </p>
          </div>
          <div className="space-y-2">
            <SberButton onClick={() => void refreshDashboard()}>
              <RefreshCw className="w-4 h-4" />
              Повторить
            </SberButton>
            <SberButton variant="secondary" onClick={enterOfflineDemo}>
              <Sparkles className="w-4 h-4" />
              Открыть демо-превью (без бэкенда)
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
    const isMissed = tx.method !== 'smile' && tx.has_smile_terminal;
    if (isMissed) {
      openPaymentPreview({
        ...DEMO_RESCUE_PAYMENT,
        transaction_id: tx.id,
        merchant_name: tx.merchant_name,
        amount: tx.amount,
        missed_luchiki: tx.missed_luchiki || 15,
        missed_charity_rub: tx.missed_charity_rub || '5',
        streak_before: user.streak_count,
        streak_after: user.streak_count,
        streak_freezes: user.streak_freezes,
        luchiki_balance: user.luchiki_balance,
        multiplier_applied: user.streak_multiplier,
      });
      return;
    }
    openPaymentPreview({
      ...DEMO_SUCCESS_PAYMENT,
      transaction_id: tx.id,
      merchant_name: tx.merchant_name,
      amount: tx.amount,
      luchiki_earned: tx.luchiki_earned || 25,
      bonus_luchiki: tx.bonus_luchiki || 10,
      base_luchiki: Math.max(10, (tx.luchiki_earned || 25) - (tx.bonus_luchiki || 10)),
      luchiki_balance: user.luchiki_balance,
      charity_rounding_rub: tx.charity_rounding_rub || '7',
      charity_monthly_spent: user.charity_monthly_spent,
      charity_monthly_limit: user.charity_monthly_limit,
      streak_before: Math.max(0, user.streak_count - 1),
      streak_after: user.streak_count,
      multiplier_applied: user.streak_multiplier,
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
          className="w-full rounded-[20px] bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-left flex items-center justify-between gap-3 active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-5 h-5 text-[#B45309] animate-spin shrink-0" />
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#92400E]">ЕБС проверяет биометрию…</p>
              <p className="text-[12px] text-[#B45309] mt-0.5">
                Обычно 10–15 сек · открыть статус ›
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#B45309] shrink-0" />
        </button>
      ) : !user.has_biometry ? (
        <button
          type="button"
          onClick={() => navigate('/onboarding')}
          className="w-full rounded-[20px] bg-gradient-mint-ice p-3.5 text-left flex items-center justify-between gap-3 active:scale-[0.98] transition-transform"
        >
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-[#0A2E1A]">Подключите оплату улыбкой</p>
            <p className="text-[12px] text-[#0A2E1A]/80 mt-0.5">
              За 2 минуты · +20 Лучиков на старт
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-[#0A2E1A] shrink-0" />
        </button>
      ) : null}

      {user.streak_at_risk && user.streak_count > 0 && (
        <button
          type="button"
          onClick={() =>
            openPaymentPreview({
              ...DEMO_RESCUE_PAYMENT,
              streak_before: user.streak_count,
              streak_after: user.streak_count,
              streak_freezes: user.streak_freezes,
              luchiki_balance: user.luchiki_balance,
              multiplier_applied: user.streak_multiplier,
            })
          }
          className="w-full rounded-[20px] bg-[#FFF3ED] border border-[#FED7C3] p-3.5 text-left flex items-center justify-between gap-3 active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-[#EA580C] shrink-0" />
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#9A3412]">
                Стрик {user.streak_count}{' '}
                {pluralRu(user.streak_count, ['неделя', 'недели', 'недель'])} под угрозой
              </p>
              <p className="text-[12px] text-[#C2410C] mt-0.5">
                Нажмите, чтобы спасти серию заморозкой или Лучиками
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#C2410C] shrink-0" />
        </button>
      )}

      {/* Weekly Streak Hero Card */}
      <button
        type="button"
        onClick={() => navigate('/path')}
        className="w-full text-left rounded-[26px] bg-gradient-brand p-5 text-white shadow-brand-glow relative overflow-hidden active:scale-[0.99] transition-transform"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-2 z-10">
            <p className="text-[13px] font-medium text-white/90">Стрик чистоты</p>
            <h1 className="text-[26px] font-bold leading-8 tracking-[-0.025em]">
              {streakWeeks} {pluralRu(streakWeeks, ['неделя', 'недели', 'недель'])} подряд
            </h1>
            <div className="flex items-center gap-2 flex-wrap pt-0.5">
              <span className="px-3 py-1 rounded-full bg-[#FFD233] text-[#0A2E1A] text-[12px] font-bold">
                ×{user.streak_multiplier.toFixed(1)} · {basePerSmile} Лучиков
              </span>
              <span className="px-3 py-1 rounded-full bg-[#CBEFF7] text-[#0A2E1A] text-[12px] font-semibold">
                {user.streak_freezes}{' '}
                {pluralRu(user.streak_freezes, ['заморозка', 'заморозки', 'заморозок'])}
              </span>
            </div>
          </div>

          <SberKot
            mood="cozy"
            className="w-[84px] h-[84px] shrink-0 -mr-1 -mt-1 drop-shadow-md"
          />
        </div>

        {/* Weekly tracker Н1-Н7 */}
        <div className="grid grid-cols-7 gap-1.5 mt-4">
          {[1, 2, 3, 4, 5, 6, 7].map((week) => {
            const done = week <= completedDots;
            return (
              <div
                key={week}
                className={`h-8 rounded-full flex items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                  done
                    ? 'bg-white text-[#067A3C]'
                    : 'bg-[#0A2E1A]/40 text-white/85'
                }`}
              >
                <span>Н{week}</span>
                {done && <Check className="w-3 h-3 stroke-[2.8]" />}
              </div>
            );
          })}
        </div>

        <p className="text-[12px] text-white/90 mt-3 leading-4">
          {weeksToMax > 0
            ? `1 улыбка в неделю сохраняет стрик · ещё ${weeksToMax} нед. до ×2.0`
            : 'Максимальный множитель ×2.0 активен!'}
        </p>
      </button>

      {/* 2 KPI Cards */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/rewards')}
          className="sber-card p-4 text-left hover:border-[#08A652]/30 active:scale-[0.98] transition"
        >
          <p className="text-[12px] text-[#64748B] font-medium">Баланс Лучиков</p>
          <p className="text-[28px] font-bold text-[#0F172A] leading-9 mt-1 tracking-tight">
            {user.luchiki_balance}
          </p>
          <p className="text-[12px] font-semibold text-[#067A3C] mt-1">
            {user.raffle_tickets}{' '}
            {pluralRu(user.raffle_tickets, ['билет', 'билета', 'билетов'])} в розыгрыш
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="sber-card p-4 text-left hover:border-[#08A652]/30 active:scale-[0.98] transition"
        >
          <p className="text-[12px] text-[#64748B] font-medium">Доля улыбок</p>
          <p className="text-[28px] font-bold text-[#08A652] leading-9 mt-1 tracking-tight">
            {user.smile_share_pct.toFixed(1)}%
          </p>
          <p className="text-[12px] text-[#64748B] mt-1">
            {user.total_smiles_count} из {user.total_transactions_count} покупок
          </p>
        </button>
      </div>

      {/* Recent Transactions */}
      <section className="space-y-2.5 pt-1">
        <h2 className="text-[16px] font-bold text-[#0F172A]">Недавние покупки</h2>

        <div className="space-y-2.5">
          {recent_transactions.slice(0, 4).map((tx) => {
            const isMissed = tx.method !== 'smile' && tx.has_smile_terminal;
            const rounding = formatRub(tx.charity_rounding_rub);
            const missedCharity = formatRub(tx.missed_charity_rub);

            return (
              <button
                key={tx.id}
                type="button"
                onClick={() => handleTxClick(tx)}
                className={`w-full text-left rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-3 transition active:scale-[0.99] ${
                  isMissed
                    ? 'bg-[#FFF3ED] border border-[#FED7C3]'
                    : 'sber-card hover:border-[#08A652]/30'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-[#0F172A] truncate">
                    {tx.merchant_name}
                  </p>
                  <p className="text-[12px] text-[#64748B] mt-0.5 truncate">
                    {isMissed
                      ? 'Карта · был биотерминал'
                      : `Улыбка · ${formatTxTime(tx.created_at)}`}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-[15px] font-bold text-[#0F172A]">−{tx.amount} ₽</p>
                  {isMissed ? (
                    <p className="text-[12px] font-semibold text-[#C2410C] mt-0.5">
                      Упущено {tx.missed_luchiki} Лучиков
                      {missedCharity !== '0' ? ` · ${missedCharity} ₽` : ''}
                    </p>
                  ) : (
                    <p className="text-[12px] font-semibold text-[#067A3C] mt-0.5">
                      +{tx.luchiki_earned} Лучиков
                      {rounding !== '0' ? ` · +${rounding} ₽` : ''}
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
