import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  Award,
  Flame,
  HeartHandshake,
  ShieldAlert,
  Snowflake,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { playCoinSound, playSoftAlertSound } from '../../utils/sound';

export function RewardBottomSheet() {
  const { activePayment, dismissPaymentSheet, rescueUserStreak } = useApp();
  const [rescuing, setRescuing] = useState(false);

  useEffect(() => {
    if (!activePayment) return;

    if (activePayment.method === 'smile') {
      playCoinSound();
      void confetti({
        particleCount: 70,
        spread: 70,
        origin: { y: 0.72 },
        colors: ['#2CE651', '#21A038', '#38BDF8', '#FACC15'],
      }).catch(() => undefined);
    } else {
      playSoftAlertSound();
    }
  }, [activePayment]);

  const handleRescue = async (action: 'use_freeze' | 'pay_luchiki' | 'reset') => {
    setRescuing(true);
    try {
      await rescueUserStreak(action);
    } finally {
      setRescuing(false);
    }
  };

  return (
    <AnimatePresence>
      {activePayment && (
        <motion.div
          key="reward-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end justify-center"
          onClick={dismissPaymentSheet}
        >
          <motion.div
            key="reward-sheet-card"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] bg-[#101824] border-t border-white/15 rounded-t-[2rem] p-5 pb-7 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="w-10 h-1 rounded-full bg-white/15 mx-auto translate-x-4" />
              <button
                type="button"
                onClick={dismissPaymentSheet}
                aria-label="Закрыть шторку"
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activePayment.method === 'smile' ? (
              <>
                <div className="text-center space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2CE651]/15 border border-[#2CE651]/30 text-xs font-bold text-[#2CE651]">
                    <Sparkles className="w-3.5 h-3.5" />
                    Оплата улыбкой прошла!
                  </span>
                  <h3 className="text-lg font-bold text-white">
                    {activePayment.merchant_name} · {activePayment.amount} ₽
                  </h3>
                </div>

                <div className="rounded-3xl bg-gradient-to-br from-[#21A038]/25 via-[#101824] to-[#38BDF8]/15 border border-[#2CE651]/30 p-4 text-center space-y-2 shadow-sber-glow">
                  <div className="text-4xl font-black text-[#2CE651] tracking-tight">
                    +{activePayment.luchiki_earned} Лучиков
                  </div>
                  <div className="flex items-center justify-center flex-wrap gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-white/10 text-slate-200 font-medium">
                      База {activePayment.base_luchiki} · множитель x
                      {activePayment.multiplier_applied}
                    </span>
                    {activePayment.bonus_luchiki > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-[#38BDF8]/20 border border-[#38BDF8]/30 text-[#38BDF8] font-semibold">
                        +{activePayment.bonus_luchiki} бонус точки
                      </span>
                    )}
                  </div>
                </div>

                {activePayment.charity_rounding_rub > 0 && (
                  <div className="rounded-2xl bg-[#0B121D] border border-[#38BDF8]/25 p-3.5 flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[#38BDF8]/15 flex items-center justify-center text-[#38BDF8] shrink-0">
                      <HeartHandshake className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white leading-snug">
                          Сбер перевёл +{activePayment.charity_rounding_rub} ₽ в фонд «
                          {activePayment.fund_name ?? 'СберВместе'}»
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="text-[#2CE651] font-semibold">0 ₽ с вас</span>
                        <span>
                          Лимит месяца: {activePayment.charity_monthly_spent} /{' '}
                          {activePayment.charity_monthly_limit} ₽
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Flame className="w-5 h-5 text-amber-400" />
                    <div>
                      <p className="text-xs text-slate-400">Стрик чистоты улыбок</p>
                      <p className="text-sm font-bold text-white">
                        {activePayment.streak_before} → {activePayment.streak_after} покупок подряд
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 text-xs font-bold">
                    x{activePayment.multiplier_applied}
                  </span>
                </div>

                {activePayment.unlocked_achievements.length > 0 && (
                  <div className="space-y-2">
                    {activePayment.unlocked_achievements.map((ach) => (
                      <div
                        key={ach.code}
                        className="rounded-2xl bg-amber-400/10 border border-amber-400/30 px-3.5 py-2.5 flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2.5">
                          <Award className="w-5 h-5 text-amber-300 shrink-0" />
                          <div>
                            <p className="text-[11px] uppercase tracking-wider text-amber-300 font-bold">
                              Новый бейдж открыт!
                            </p>
                            <p className="text-sm font-semibold text-white">{ach.title}</p>
                          </div>
                        </div>
                        {ach.luchiki_reward > 0 && (
                          <span className="text-xs font-bold text-[#2CE651]">
                            +{ach.luchiki_reward} Лучиков
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={dismissPaymentSheet}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] font-extrabold text-sm shadow-sber-glow active:scale-[0.98] transition"
                >
                  Отлично!
                </button>
              </>
            ) : (
              <>
                <div className="text-center space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-xs font-bold text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Оплата картой на биотерминале
                  </span>
                  <h3 className="text-lg font-bold text-white">
                    {activePayment.merchant_name} · {activePayment.amount} ₽
                  </h3>
                </div>

                <div className="rounded-3xl bg-[#0B121D] border border-amber-400/25 p-4 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Упущенная выгода на этой кассе
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-white/5 p-3">
                      <p className="text-xs text-slate-400">Не начислено</p>
                      <p className="text-xl font-extrabold text-amber-300">
                        -{activePayment.missed_luchiki} Лучиков
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/5 p-3">
                      <p className="text-xs text-slate-400">Доброе округление</p>
                      <p className="text-xl font-extrabold text-[#38BDF8]">
                        -{activePayment.missed_charity_rub} ₽
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    В этой точке работает оплата улыбкой — в следующий раз просто посмотрите в
                    камеру терминала, чтобы забрать бонусы и помочь фонду за счёт банка.
                  </p>
                </div>

                {activePayment.streak_at_risk ? (
                  <div className="space-y-2.5">
                    <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 flex items-center gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                      <p className="text-xs text-slate-200">
                        Ваш стрик <strong>{activePayment.streak_after}</strong> под угрозой.
                        Сохраните множитель сейчас!
                      </p>
                    </div>

                    {activePayment.streak_freezes > 0 && (
                      <button
                        type="button"
                        disabled={rescuing}
                        onClick={() => handleRescue('use_freeze')}
                        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#38BDF8] to-[#2CE651] text-[#070B12] font-extrabold text-sm flex items-center justify-center gap-2 shadow-ice-glow disabled:opacity-50"
                      >
                        <Snowflake className="w-4 h-4" />
                        Сохранить стрик (Заморозка · доступно {activePayment.streak_freezes})
                      </button>
                    )}

                    {activePayment.luchiki_balance >= activePayment.rescue_cost_luchiki && (
                      <button
                        type="button"
                        disabled={rescuing}
                        onClick={() => handleRescue('pay_luchiki')}
                        className="w-full py-3 rounded-2xl bg-[#162030] border border-[#2CE651]/40 text-[#2CE651] font-bold text-sm disabled:opacity-50"
                      >
                        Спасти за {activePayment.rescue_cost_luchiki} Лучиков
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={rescuing}
                      onClick={() => handleRescue('reset')}
                      className="w-full py-2.5 text-xs text-slate-400 hover:text-slate-200 transition"
                    >
                      Не спасать (сбросить серию)
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={dismissPaymentSheet}
                    className="w-full py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm transition"
                  >
                    Понятно, в следующий раз улыбкой
                  </button>
                )}
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
