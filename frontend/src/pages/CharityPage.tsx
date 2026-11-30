import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, HeartHandshake, Sparkles, Trophy } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { CharityOverviewResponse } from '../types/api';

export function CharityPage() {
  const { userId, refreshDashboard } = useApp();
  const [data, setData] = useState<CharityOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingToggle, setSavingToggle] = useState(false);
  const [selectingFundId, setSelectingFundId] = useState<number | null>(null);

  const loadCharity = useCallback(async () => {
    try {
      const res = await api.getCharityOverview(userId);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadCharity();
  }, [loadCharity]);

  const handleToggleRounding = async () => {
    if (!data || savingToggle) return;
    const next = !data.charity_rounding_enabled;
    setSavingToggle(true);
    setData({ ...data, charity_rounding_enabled: next });
    try {
      await api.updateUserSettings(userId, { charity_rounding_enabled: next });
      await refreshDashboard();
    } finally {
      setSavingToggle(false);
    }
  };

  const handleSelectFund = async (fundId: number) => {
    if (!data || selectingFundId !== null || data.selected_fund_id === fundId) return;
    setSelectingFundId(fundId);
    try {
      await api.selectCharityFund(fundId, userId);
      await Promise.all([loadCharity(), refreshDashboard()]);
    } finally {
      setSelectingFundId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse pt-1">
        <div className="h-44 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="h-52 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="h-48 rounded-3xl bg-[#101824] border border-white/5" />
      </div>
    );
  }

  if (!data) return null;

  const limitPct = Math.min(
    100,
    Math.round((data.charity_monthly_spent / Math.max(1, data.charity_monthly_limit)) * 100),
  );
  const cityGoalPct = Math.min(100, Math.round(data.user_city.goal_progress_pct));

  return (
    <div className="space-y-4">
      <section className="dopamine-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#2CE651]/15 border border-[#2CE651]/30 flex items-center justify-center text-[#2CE651] shrink-0">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-white leading-snug">
                Доброе округление от Сбера
              </h1>
              <span className="inline-block text-[11px] font-bold text-[#2CE651] mt-0.5">
                0 ₽ с вашего счёта
              </span>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={data.charity_rounding_enabled}
            aria-label="Включить доброе округление от Сбера"
            disabled={savingToggle}
            onClick={() => void handleToggleRounding()}
            className={`relative w-14 h-8 rounded-full transition-colors shrink-0 p-1 ${
              data.charity_rounding_enabled ? 'bg-[#2CE651]' : 'bg-white/15'
            }`}
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 450, damping: 30 }}
              className={`block w-6 h-6 rounded-full bg-[#070B12] shadow ${
                data.charity_rounding_enabled ? 'ml-auto' : 'ml-0'
              }`}
            />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          С вашего счёта списывается ровно сумма чека (0 ₽ сверху). Сбер сам округляет чек до
          10 ₽ и отправляет разницу в фонд.
        </p>

        <div className="rounded-2xl bg-[#070B12] border border-white/10 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Подарено банком в этом месяце</span>
            <span className="font-extrabold text-[#38BDF8]">
              {data.charity_monthly_spent} ₽ / {data.charity_monthly_limit} ₽
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${limitPct}%` }}
              transition={{ duration: 0.6 }}
              className="h-full rounded-full bg-gradient-to-r from-[#21A038] via-[#2CE651] to-[#38BDF8]"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] pt-0.5">
            <span className="text-slate-400">Всего вы «наулыбали» на добро:</span>
            <span className="inline-flex items-center gap-1 font-bold text-[#2CE651]">
              <Sparkles className="w-3 h-3" />
              {data.total_charity_contributed.toLocaleString('ru-RU')} ₽
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Фонд «СберВместе»
          </h2>
          <span className="text-[11px] text-slate-400">Выберите получателя</span>
        </div>

        <div className="space-y-2.5">
          {data.funds.map((fund) => {
            const isSelected = fund.is_selected;
            return (
              <button
                key={fund.id}
                type="button"
                disabled={selectingFundId === fund.id}
                onClick={() => void handleSelectFund(fund.id)}
                className={`w-full text-left dopamine-card p-4 space-y-2.5 transition ${
                  isSelected
                    ? 'border-[#2CE651]/60 bg-[#102219] shadow-sber-glow'
                    : 'hover:border-white/25'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-2xl bg-[#070B12] border border-white/10 flex items-center justify-center text-xl shrink-0">
                      {fund.icon_emoji}
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">
                        {fund.category}
                      </span>
                      <h3 className="text-sm font-bold text-white leading-snug">
                        {fund.name}
                      </h3>
                      <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">
                        {fund.description}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                      isSelected
                        ? 'bg-[#2CE651] border-[#2CE651] text-[#070B12]'
                        : 'border-white/20 bg-white/5'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, fund.progress_pct)}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-[#21A038] to-[#38BDF8]"
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>
                      Собрано {fund.total_collected_rub.toLocaleString('ru-RU')} ₽
                    </span>
                    <span className="font-semibold text-slate-300">
                      {fund.progress_pct}% из {fund.goal_rub.toLocaleString('ru-RU')} ₽
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="dopamine-card p-5 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-300" />
              <h2 className="text-sm font-extrabold text-white">
                Цель города · {data.user_city.name}
              </h2>
            </div>
            <span className="text-xs font-extrabold text-[#2CE651]">{cityGoalPct}%</span>
          </div>
          <p className="text-xs text-slate-300">
            {data.user_city.goal_title}:{' '}
            <strong className="text-white">{cityGoalPct}%</strong>
          </p>
          <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${cityGoalPct}%` }}
              transition={{ duration: 0.7 }}
              className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#2CE651]"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Битва городов
            </h3>
            <span className="text-[11px] text-[#38BDF8]">Улыбок на 1000 жителей</span>
          </div>

          <div className="space-y-1.5">
            {data.cities.map((city) => (
              <div
                key={city.code}
                className={`rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2 border ${
                  city.is_user_city
                    ? 'bg-[#21A038]/15 border-[#2CE651]/40'
                    : 'bg-[#070B12] border-white/5'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                      city.rank === 1
                        ? 'bg-amber-400 text-[#070B12]'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {city.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {city.name}
                      {city.is_user_city && (
                        <span className="ml-1.5 text-[10px] text-[#2CE651]">· Вы</span>
                      )}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      {city.total_smiles.toLocaleString('ru-RU')} улыбок всего
                    </p>
                  </div>
                </div>

                <span className="text-xs font-extrabold text-[#38BDF8] shrink-0">
                  {city.smiles_per_1000.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
