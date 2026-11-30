import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Coffee,
  CreditCard,
  Flame,
  Heart,
  History,
  Lock,
  ShieldCheck,
  Smile,
  Snowflake,
  Sparkles,
  Trophy,
  Type,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { ProfileResponse } from '../types/api';

function BadgeIcon({ iconName, unlocked }: { iconName: string; unlocked: boolean }) {
  const cls = `w-5 h-5 ${unlocked ? 'text-[#2CE651]' : 'text-slate-500'}`;
  switch (iconName) {
    case 'Smile':
      return <Smile className={cls} />;
    case 'Snowflake':
      return <Snowflake className={cls} />;
    case 'Flame':
      return <Flame className={cls} />;
    case 'Heart':
      return <Heart className={cls} />;
    case 'Coffee':
      return <Coffee className={cls} />;
    case 'Trophy':
      return <Trophy className={cls} />;
    default:
      return <Award className={cls} />;
  }
}

export function ProfilePage() {
  const navigate = useNavigate();
  const { userId, largeFont, toggleLargeFont, refreshDashboard } = useApp();
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pinlessLimit, setPinlessLimit] = useState<number>(1000);
  const [savedPinNotice, setSavedPinNotice] = useState(false);
  const saveTimerRef = useRef<number | undefined>(undefined);

  const loadProfile = useCallback(async () => {
    try {
      const res = await api.getProfile(userId);
      setProfile(res);
      setPinlessLimit(res.user.pinless_limit_rub);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    return () => window.clearTimeout(saveTimerRef.current);
  }, []);

  const handlePinlessChange = (val: number) => {
    setPinlessLimit(val);
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      await api.updateUserSettings(userId, { pinless_limit_rub: val });
      setSavedPinNotice(true);
      window.setTimeout(() => setSavedPinNotice(false), 1800);
    }, 300);
  };

  const handleToggleBioPause = async () => {
    if (!profile) return;
    const nextStatus =
      profile.user.biometrics_status === 'paused' ? 'active' : 'paused';
    const updated = await api.updateUserSettings(userId, {
      biometrics_status: nextStatus,
    });
    setProfile({ ...profile, user: updated });
    await refreshDashboard();
  };

  if (loading && !profile) {
    return (
      <div className="space-y-4 animate-pulse pt-1">
        <div className="h-24 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="h-48 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="h-44 rounded-3xl bg-[#101824] border border-white/5" />
      </div>
    );
  }

  if (!profile) return null;

  const { user, achievements, transactions } = profile;
  const isPaused = user.biometrics_status === 'paused';

  return (
    <div className="space-y-4">
      <section className="dopamine-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Назад
          </button>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#38BDF8]/15 text-[#38BDF8]">
            Уровень {user.level} · {user.level_title}
          </span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#2CE651] to-[#38BDF8] p-[2px] shrink-0">
            <div className="w-full h-full rounded-full bg-[#101824] flex items-center justify-center text-lg font-black text-white">
              {user.avatar_initials}
            </div>
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-white">{user.full_name}</h1>
            <p className="text-xs text-slate-400">
              г. {user.city_name} · {user.total_smiles_count} оплат улыбкой
            </p>
          </div>
        </div>
      </section>

      <section className="dopamine-card p-4 space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#2CE651]" />
            <h2 className="text-sm font-bold text-white">Достижения</h2>
          </div>
          <span className="text-xs font-semibold text-[#2CE651]">
            {achievements.filter((a) => a.unlocked).length} / {achievements.length}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {achievements.map((ach) => (
            <div
              key={ach.id}
              className={`rounded-2xl p-3 border transition space-y-2 ${
                ach.unlocked
                  ? 'bg-[#21A038]/15 border-[#2CE651]/45 shadow-sber-glow'
                  : 'bg-[#070B12] border-white/10 opacity-70'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    ach.unlocked ? 'bg-[#2CE651]/15' : 'bg-white/5'
                  }`}
                >
                  <BadgeIcon iconName={ach.icon_name} unlocked={ach.unlocked} />
                </div>
                {ach.unlocked ? (
                  <CheckCircle2 className="w-4 h-4 text-[#2CE651]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                )}
              </div>

              <div>
                <h3 className="text-xs font-bold text-white leading-snug">{ach.title}</h3>
                <p className="text-[10px] text-slate-400 leading-tight mt-0.5 line-clamp-2">
                  {ach.description}
                </p>
              </div>

              {!ach.unlocked && (
                <div className="text-[10px] font-semibold text-[#38BDF8]">
                  Прогресс: {ach.progress_value} / {ach.target_value}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="dopamine-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-bold text-white">Щит безопасности и Доступность</h2>
          </div>
          {savedPinNotice && (
            <span className="text-[11px] font-bold text-[#2CE651]">Сохранено ✓</span>
          )}
        </div>

        <div className="rounded-2xl bg-[#070B12] border border-white/10 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">Лимит оплаты без кода</span>
            <span className="font-extrabold text-[#38BDF8]">
              {pinlessLimit.toLocaleString('ru-RU')} ₽
            </span>
          </div>
          <input
            type="range"
            min={500}
            max={5000}
            step={100}
            value={pinlessLimit}
            onChange={(e) => handlePinlessChange(Number(e.target.value))}
            className="w-full accent-[#2CE651] cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>500 ₽</span>
            <span>2 500 ₽</span>
            <span>5 000 ₽</span>
          </div>
        </div>

        <div className="rounded-2xl bg-[#070B12] border border-white/10 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Type className="w-4 h-4 text-[#2CE651] shrink-0" />
            <div>
              <p className="text-xs font-bold text-white">Крупный шрифт (Доступность)</p>
              <p className="text-[11px] text-slate-400">Увеличивает текст во всём приложении</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={largeFont}
            onClick={() => void toggleLargeFont()}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 p-1 ${
              largeFont ? 'bg-[#2CE651]' : 'bg-white/15'
            }`}
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 450, damping: 30 }}
              className={`block w-5 h-5 rounded-full bg-[#070B12] ${
                largeFont ? 'ml-auto' : 'ml-0'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleToggleBioPause()}
            className={`py-2.5 px-3 rounded-2xl border text-xs font-bold transition ${
              isPaused
                ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                : 'bg-[#21A038]/15 border-[#2CE651]/35 text-[#2CE651]'
            }`}
          >
            {isPaused ? 'Биометрия на паузе' : 'Биометрия активна'}
          </button>

          <Link
            to="/guide"
            className="py-2.5 px-3 rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 text-xs font-bold text-[#38BDF8] flex items-center justify-center gap-1.5"
          >
            <Zap className="w-3.5 h-3.5" />
            Как подключить
          </Link>
        </div>
      </section>

      <section className="dopamine-card p-4 space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-bold text-white">История покупок</h2>
          </div>
          <span className="text-[11px] text-slate-400">Последние {transactions.length}</span>
        </div>

        <div className="space-y-2">
          {transactions.map((tx) => {
            const isSmile = tx.method === 'smile';
            return (
              <div
                key={tx.id}
                className="rounded-2xl bg-[#070B12] border border-white/10 p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-white truncate">{tx.merchant_name}</p>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isSmile
                          ? 'bg-[#2CE651]/15 text-[#2CE651]'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {isSmile ? (
                        <>
                          <Smile className="w-2.5 h-2.5" />
                          Биометрия
                        </>
                      ) : (
                        <>
                          <CreditCard className="w-2.5 h-2.5" />
                          Карта
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {new Date(tx.created_at).toLocaleDateString('ru-RU', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>

                <div className="text-right shrink-0 space-y-0.5">
                  <p className="text-xs font-extrabold text-white">
                    -{tx.amount.toLocaleString('ru-RU')} ₽
                  </p>
                  {isSmile ? (
                    <div className="text-[11px] space-y-0.5">
                      <p className="font-bold text-[#2CE651] inline-flex items-center gap-0.5">
                        <Sparkles className="w-3 h-3" />+{tx.luchiki_earned} Лучиков
                      </p>
                      {tx.charity_rounding_rub > 0 && (
                        <p className="text-[10px] text-[#38BDF8]">
                          +{tx.charity_rounding_rub} ₽ добро
                        </p>
                      )}
                    </div>
                  ) : (
                    tx.missed_luchiki > 0 && (
                      <p className="text-[10px] text-amber-300">
                        упущено {tx.missed_luchiki} Лучиков
                      </p>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
