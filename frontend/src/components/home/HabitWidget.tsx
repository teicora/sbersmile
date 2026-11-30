import { useState } from 'react';
import { motion } from 'framer-motion';
import { Flame, ShieldAlert, Snowflake, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { UserSummary } from '../../types/api';

interface HabitWidgetProps {
  user: UserSummary;
}

export function HabitWidget({ user }: HabitWidgetProps) {
  const { rescueUserStreak } = useApp();
  const [rescuing, setRescuing] = useState(false);

  const smilePct = Math.min(100, Math.max(0, Math.round(user.smile_share_pct)));
  const xpPct = Math.min(
    100,
    Math.round((user.xp_in_level / Math.max(1, user.xp_for_next_level)) * 100),
  );

  const size = 76;
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (smilePct / 100) * circumference;

  const handleQuickRescue = async () => {
    setRescuing(true);
    try {
      await rescueUserStreak(user.streak_freezes > 0 ? 'use_freeze' : 'pay_luchiki');
    } finally {
      setRescuing(false);
    }
  };

  return (
    <section className="dopamine-card p-5 space-y-5 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-16 -right-16 w-40 h-40 rounded-full bg-[#2CE651]/10 blur-3xl" />

      <div className="relative flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-400 font-medium">Стрик чистоты</p>
              <p className="text-2xl font-black text-white leading-none mt-0.5">
                {user.streak_count}{' '}
                <span className="text-sm font-semibold text-slate-300">подряд</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#2CE651]/15 border border-[#2CE651]/35 text-xs font-extrabold text-[#2CE651]">
              x{user.streak_multiplier} Лучиков
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#38BDF8]/10 border border-[#38BDF8]/25 text-xs font-semibold text-[#38BDF8]">
              <Snowflake className="w-3 h-3" />
              {user.streak_freezes}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-center shrink-0">
          <div className="relative w-[76px] h-[76px] flex items-center justify-center">
            <svg width={size} height={size} className="-rotate-90">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth={strokeWidth}
              />
              <motion.circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="url(#smileRingGrad)"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
              />
              <defs>
                <linearGradient id="smileRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#2CE651" />
                  <stop offset="100%" stopColor="#38BDF8" />
                </linearGradient>
              </defs>
            </svg>
            <span className="absolute text-base font-black text-white">{smilePct}%</span>
          </div>
          <span className="text-[11px] text-slate-400 font-medium mt-1">
            Доля улыбкой
          </span>
        </div>
      </div>

      {user.streak_at_risk && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0" />
            <p className="text-xs text-slate-200 leading-snug">
              Стрик под угрозой после оплаты картой
            </p>
          </div>
          <button
            type="button"
            disabled={rescuing}
            onClick={handleQuickRescue}
            className="px-3 py-1.5 rounded-xl bg-amber-400 text-[#070B12] text-xs font-extrabold shrink-0 hover:bg-amber-300 transition disabled:opacity-50"
          >
            {rescuing ? '...' : 'Спасти стрик'}
          </button>
        </div>
      )}

      <div className="pt-3 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span className="text-sm font-bold text-white">
              {user.luchiki_balance} Лучиков
            </span>
          </div>
          <span className="text-xs text-slate-400 font-medium">
            Ур. {user.level} · <span className="text-[#38BDF8]">{user.level_title}</span>
          </span>
        </div>

        <div className="space-y-1">
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${xpPct}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="h-full rounded-full bg-gradient-to-r from-[#21A038] via-[#2CE651] to-[#38BDF8]"
            />
          </div>
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Прогресс уровня</span>
            <span>
              {user.xp_in_level} / {user.xp_for_next_level} XP
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
