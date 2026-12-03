import { useEffect, useState } from 'react';
import { Heart, PawPrint, Trees } from 'lucide-react';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { DEMO_CHARITY } from '../data/demoFallback';
import { api } from '../services/api';
import type { CharityFund, CharityOverviewResponse } from '../types/api';
import { formatRub, rubNumber } from '../utils/money';

function FundIcon({ fund }: { fund: CharityFund }) {
  const key = `${fund.slug} ${fund.category} ${fund.name}`.toLowerCase();
  if (key.includes('animal') || key.includes('приют') || key.includes('живот')) {
    return <PawPrint className="w-5 h-5 text-[#08A652]" strokeWidth={2} />;
  }
  if (key.includes('forest') || key.includes('eco') || key.includes('лес')) {
    return <Trees className="w-5 h-5 text-[#08A652]" strokeWidth={2} />;
  }
  return <Heart className="w-5 h-5 text-[#0F172A]" strokeWidth={2} />;
}

export function CharityPage() {
  const { userId, offlineDemo, dataVersion, refreshDashboard } = useApp();
  const [data, setData] = useState<CharityOverviewResponse | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (offlineDemo) {
      setData(DEMO_CHARITY);
      return;
    }
    api
      .getCharityOverview(userId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(DEMO_CHARITY);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, offlineDemo, dataVersion]);

  if (!data) {
    return (
      <div className="space-y-3 pt-4 animate-pulse">
        <div className="h-8 w-48 rounded-xl bg-white" />
        <div className="h-44 rounded-[24px] bg-white" />
        <div className="h-28 rounded-[20px] bg-white" />
        <div className="h-28 rounded-[20px] bg-white" />
      </div>
    );
  }

  const spent = rubNumber(data.charity_monthly_spent);
  const limit = Math.max(1, rubNumber(data.charity_monthly_limit));
  const limitPct = Math.min(100, Math.round((spent / limit) * 100));
  const totalRub = rubNumber(data.total_charity_contributed);
  const foodKg = Math.max(1, Math.round(totalRub / 62));

  const handleToggleRounding = async () => {
    if (toggling) return;
    const next = !data.charity_rounding_enabled;
    setData({ ...data, charity_rounding_enabled: next });
    if (offlineDemo) return;
    setToggling(true);
    try {
      await api.updateUserSettings(userId, { charity_rounding_enabled: next });
      await refreshDashboard();
    } catch {
      setData((prev) => (prev ? { ...prev, charity_rounding_enabled: !next } : prev));
    } finally {
      setToggling(false);
    }
  };

  const handleSelectFund = async (fundId: number) => {
    if (busyId !== null) return;
    setBusyId(fundId);
    setData((prev) =>
      prev
        ? {
            ...prev,
            selected_fund_id: fundId,
            funds: prev.funds.map((f) => ({ ...f, is_selected: f.id === fundId })),
          }
        : prev,
    );
    if (offlineDemo) {
      setBusyId(null);
      return;
    }
    try {
      await api.selectCharityFund(fundId, userId);
      await refreshDashboard();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 pt-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[20px] font-bold text-[#0F172A] tracking-tight">
          Добро «СберВместе»
        </h1>
        <span className="px-3 py-1 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[12px] font-semibold shrink-0">
          Мой вклад: {formatRub(data.total_charity_contributed)} ₽
        </span>
      </div>

      {/* Rounding Hero Card */}
      <div className="rounded-[24px] bg-white border border-[#10D876]/45 p-4 shadow-card-soft space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SberKot mood="charity" className="w-14 h-14 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-[#0F172A] leading-5">
                Доброе округление от Сбера
              </h2>
              <p className="text-[12px] font-semibold text-[#067A3C] mt-0.5 leading-4">
                0 ₽ с вас · Сбер округлит чек до 10 ₽
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={data.charity_rounding_enabled}
            disabled={toggling}
            onClick={() => void handleToggleRounding()}
            className={`relative w-[50px] h-[30px] rounded-full transition-colors duration-150 shrink-0 ${
              data.charity_rounding_enabled ? 'bg-[#08A652]' : 'bg-[#CBD5E1]'
            }`}
          >
            <span
              className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                data.charity_rounding_enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Monthly Bank Limit Box */}
        <div className="rounded-[16px] bg-[#F4F7F9] px-3.5 py-3 space-y-2">
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-[#475569] font-medium">Подарено банком за месяц</span>
            <span className="font-bold text-[#067A3C]">
              {formatRub(data.charity_monthly_spent)} ₽ / {formatRub(data.charity_monthly_limit)} ₽
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-brand transition-all duration-300"
              style={{ width: `${limitPct}%` }}
            />
          </div>
          <p className="text-[11px] text-[#64748B] leading-4">
            Чек 243 ₽ → с вас ровно 243 ₽ · Ваши {formatRub(data.total_charity_contributed)} ₽ ={' '}
            {foodKg} кг корма для приюта
          </p>
        </div>
      </div>

      {/* Funds List */}
      <section className="space-y-2.5">
        <h2 className="text-[15px] font-bold text-[#0F172A]">Фонд «СберВместе»</h2>

        <div className="space-y-3">
          {data.funds.map((fund) => {
            const selected = fund.is_selected || fund.id === data.selected_fund_id;
            return (
              <div
                key={fund.id}
                onClick={() => void handleSelectFund(fund.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') void handleSelectFund(fund.id);
                }}
                className={`rounded-[20px] p-4 space-y-3 cursor-pointer transition active:scale-[0.99] ${
                  selected
                    ? 'bg-[#F0FDF5] border-2 border-[#08A652]'
                    : 'sber-card hover:border-[#08A652]/35'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                        selected ? 'bg-[#DCFCE7]' : 'bg-[#F4F7F9]'
                      }`}
                    >
                      <FundIcon fund={fund} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[#0F172A] truncate">{fund.name}</p>
                      <p className="text-[12px] text-[#64748B] truncate mt-0.5">
                        {formatRub(fund.total_collected_rub)} из {formatRub(fund.goal_rub)} ₽ ·{' '}
                        {fund.supporters_count.toLocaleString('ru-RU')} чел.
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0 ${
                      selected
                        ? 'bg-[#DCFCE7] text-[#067A3C]'
                        : 'text-[#475569] hover:text-[#08A652]'
                    }`}
                  >
                    {selected ? 'Выбран' : 'Выбрать'}
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-brand transition-all duration-300"
                    style={{ width: `${Math.min(100, fund.progress_pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
