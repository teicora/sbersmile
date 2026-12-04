import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatRub } from '../../utils/money';
import { pluralRu } from '../../utils/plural';
import { playCoinSound, playSoftAlertSound } from '../../utils/sound';
import { SberButton } from '../ui/SberButton';
import { SberKot } from '../ui/SberKot';

export function RewardBottomSheet() {
  const { activePayment, dashboard, dismissPaymentSheet, rescueUserStreak } = useApp();
  const navigate = useNavigate();
  const [busyAction, setBusyAction] = useState<'use_freeze' | 'pay_luchiki' | 'reset' | null>(null);
  const [rescueError, setRescueError] = useState<string | null>(null);

  const isSuccess = activePayment?.method === 'smile';
  const isRisk = activePayment?.method === 'card' && activePayment?.has_smile_terminal;
  const canRescue = Boolean(!isSuccess && activePayment?.streak_at_risk);
  const currentPathStep = Math.min(30, Math.max(1, dashboard?.user.total_smiles_count ?? activePayment?.streak_after ?? 1));
  const prevPathStep = Math.max(0, currentPathStep - 1);

  useEffect(() => {
    setRescueError(null);
    if (!activePayment) return;
    if (isSuccess) {
      playCoinSound();
      try {
        confetti({
          particleCount: 45,
          spread: 70,
          origin: { y: 0.35 },
          colors: ['#08A652', '#10D876', '#FFD233', '#7CE8C8', '#38BDF8'],
        });
      } catch {
        return;
      }
    } else if (isRisk) {
      playSoftAlertSound();
    }
  }, [activePayment, isSuccess, isRisk]);

  const handleRescue = async (action: 'use_freeze' | 'pay_luchiki' | 'reset') => {
    if (busyAction) return;
    setBusyAction(action);
    setRescueError(null);
    try {
      await rescueUserStreak(action);
    } catch (err) {
      setRescueError(err instanceof Error ? err.message : 'Не удалось обновить стрик');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <AnimatePresence>
      {activePayment && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={dismissPaymentSheet}
          className="fixed inset-0 z-50 bg-[#0B131E]/75 backdrop-blur-sm flex items-end justify-center"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 200 }}
            dragElastic={0.18}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90) dismissPaymentSheet();
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] min-h-[78dvh] max-h-[90dvh] rounded-t-[30px] bg-white px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-y-auto shadow-floating"
          >
            <div className="space-y-4">
              <div className="w-10 h-1 rounded-full bg-[#E2E8F0] mx-auto" />

              {isSuccess ? (
                <>
                  <div className="text-center space-y-1.5 pt-1">
                    <motion.div
                      initial={{ scale: 0.75, y: 12 }}
                      animate={{ scale: 1, y: 0 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                      className="inline-block"
                    >
                      <SberKot mood="hearts" className="w-[100px] h-[100px] mx-auto" />
                    </motion.div>
                    <h2 className="text-[22px] font-bold text-[#0F172A] tracking-tight">
                      Оплата улыбкой прошла!
                    </h2>
                    <p className="text-[14px] text-[#64748B]">
                      {activePayment.merchant_name} • {formatRub(activePayment.amount)} ₽
                    </p>
                  </div>

                  <div className="rounded-[20px] bg-[#FEF9E7] px-4 py-4 text-center space-y-1">
                    <p className="text-[28px] font-bold text-[#B45309] leading-8">
                      +{activePayment.luchiki_earned} Лучиков
                    </p>
                    <p className="text-[12px] font-semibold text-[#0F172A]">
                      {activePayment.base_luchiki} база (×
                      {activePayment.multiplier_applied.toFixed(1)})
                      {activePayment.bonus_luchiki > 0
                        ? ` + ${activePayment.bonus_luchiki} бонус точки`
                        : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-[16px] bg-[#FEF9E7] px-3 py-3 text-center">
                      <p className="text-[13px] font-bold text-[#B45309]">
                        Стрик: {activePayment.streak_before} → {activePayment.streak_after} нед.
                      </p>
                      <p className="text-[11px] text-[#475569] mt-0.5">
                        Баланс: {activePayment.luchiki_balance} Лучиков
                      </p>
                    </div>
                    <div className="rounded-[16px] bg-[#EEFBF3] px-3 py-3 text-center">
                      <p className="text-[13px] font-bold text-[#067A3C]">
                        +{formatRub(activePayment.charity_rounding_rub)} ₽ в фонд
                      </p>
                      <p className="text-[11px] text-[#475569] mt-0.5">
                        {Number(activePayment.charity_rounding_rub) > 0
                          ? `От кэшбэка (${formatRub(activePayment.charity_monthly_spent)} ₽/мес)`
                          : 'Отчисления 0% — настроить в «Добро»'}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-[14px] bg-gradient-mint-ice px-3.5 py-2.5 flex items-center justify-between text-[#0A2E1A]">
                    <span className="text-[12px] font-bold">
                      Новогодний путь улыбки: шаг {prevPathStep} → {currentPathStep}
                    </span>
                    <span className="text-[12px] font-bold text-[#067A3C] shrink-0">+1 шаг</span>
                  </div>

                  {activePayment.unlocked_achievements.length > 0 && (
                    <div className="rounded-[16px] bg-[#E6F9EE] px-4 py-3 flex items-center gap-3">
                      <Trophy className="w-6 h-6 text-[#FFB800] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-[#067A3C] truncate">
                          Новый бейдж: «{activePayment.unlocked_achievements[0].title}»!
                        </p>
                        <p className="text-[11px] text-[#0F172A]">
                          Доп. награда: +{activePayment.unlocked_achievements[0].luchiki_reward}{' '}
                          Лучиков и +10 XP
                        </p>
                      </div>
                    </div>
                  )}
                </>
              ) : isRisk || canRescue ? (
                <>
                  <div className="text-center space-y-1.5 pt-2">
                    <SberKot mood="facepalm" className="w-[100px] h-[100px] mx-auto" />
                    <h2 className="text-[22px] font-bold text-[#0F172A] tracking-tight">
                      {canRescue
                        ? activePayment.streak_before > 0
                          ? `Стрик ${activePayment.streak_before} ${pluralRu(activePayment.streak_before, ['неделя', 'недели', 'недель'])} под угрозой!`
                          : 'Серия улыбок под угрозой!'
                        : 'Вы упустили Лучики на кассе!'}
                    </h2>
                    <p className="text-[14px] text-[#64748B] leading-5">
                      В «{activePayment.merchant_name}» был терминал оплаты улыбкой, но вы оплатили
                      картой (−{formatRub(activePayment.amount)} ₽).
                    </p>
                  </div>

                  <div className="rounded-[18px] bg-[#FFF3ED] p-4 space-y-1.5">
                    <p className="text-[13px] font-bold text-[#C2410C]">
                      Упущенная выгода за этот визит:
                    </p>
                    <p className="text-[13px] text-[#0F172A]">
                      • {activePayment.missed_luchiki} Лучиков (множитель ×
                      {activePayment.multiplier_applied.toFixed(1)})
                    </p>
                    <p className="text-[13px] text-[#0F172A]">
                      • {formatRub(activePayment.missed_charity_rub)} ₽ доброго округления в фонд
                    </p>
                  </div>

                  {canRescue && (
                    <div className="rounded-[16px] bg-[#E8F4FD] px-4 py-3 flex items-center justify-between text-[#0369A1]">
                      <span className="text-[13px] font-medium">Без спасения множитель упадёт</span>
                      <span className="text-[13px] font-bold">
                        ×{activePayment.multiplier_applied.toFixed(1)} → ×1.0
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center space-y-2 pt-4">
                  <SberKot mood="cozy" className="w-[100px] h-[100px] mx-auto" />
                  <h2 className="text-[20px] font-bold text-[#0F172A] tracking-tight">
                    Оплата картой
                  </h2>
                  <p className="text-[14px] text-[#64748B] leading-5">
                    {activePayment.merchant_name} • −{formatRub(activePayment.amount)} ₽. На этой
                    кассе пока нет биотерминала — серия улыбок в безопасности.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-6">
              {rescueError && (
                <p className="text-center text-[12px] font-medium text-[#DC2626]">{rescueError}</p>
              )}
              {isSuccess ? (
                <>
                  <SberButton onClick={dismissPaymentSheet}>Отлично! Продолжить</SberButton>
                  <SberButton
                    variant="secondary"
                    onClick={() => {
                      dismissPaymentSheet();
                      navigate('/rewards');
                    }}
                  >
                    Открыть «Лучики» ({activePayment.luchiki_balance})
                  </SberButton>
                </>
              ) : canRescue ? (
                <>
                  <p className="text-center text-[14px] font-bold text-[#0F172A] pb-0.5">
                    Спасите серию одним нажатием:
                  </p>
                  <SberButton
                    variant="ice"
                    loading={busyAction === 'use_freeze'}
                    disabled={activePayment.streak_freezes <= 0}
                    onClick={() => void handleRescue('use_freeze')}
                  >
                    Использовать заморозку (есть {activePayment.streak_freezes})
                  </SberButton>
                  <SberButton
                    variant="secondary"
                    loading={busyAction === 'pay_luchiki'}
                    disabled={activePayment.luchiki_balance < activePayment.rescue_cost_luchiki}
                    onClick={() => void handleRescue('pay_luchiki')}
                  >
                    Спасти за {activePayment.rescue_cost_luchiki} Лучиков (баланс:{' '}
                    {activePayment.luchiki_balance})
                  </SberButton>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleRescue('reset')}
                    className="w-full py-2 text-center text-[13px] font-medium text-[#64748B] hover:text-[#0F172A]"
                  >
                    Сбросить стрик до 0
                  </button>
                </>
              ) : (
                <SberButton onClick={dismissPaymentSheet}>Понятно</SberButton>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
