import { useEffect, useState } from 'react';
import { Check, Heart, PawPrint, Trees } from 'lucide-react';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { DEMO_CHARITY } from '../data/demoFallback';
import { api } from '../services/api';
import type { CharityFund, CharityOverviewResponse } from '../types/api';
import { formatRub, rubNumber } from '../utils/money';

function FundIcon({ fund }: { fund: CharityFund }) {
  const key = `${fund.slug} ${fund.category} ${fund.name}`.toLowerCase();
  if (key.includes('animal') || key.includes('приют') || key.includes('живот')) {
    return <PawPrint className="w-5 h-5 text-[#159E4C]" strokeWidth={2} aria-hidden="true" />;
  }
  if (key.includes('forest') || key.includes('eco') || key.includes('лес')) {
    return <Trees className="w-5 h-5 text-[#159E4C]" strokeWidth={2} aria-hidden="true" />;
  }
  return <Heart className="w-5 h-5 text-[#E11D48]" strokeWidth={2} aria-hidden="true" />;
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
    const prevSelectedId = data?.selected_fund_id ?? null;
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
    } catch {
      setData((prev) =>
        prev
          ? {
              ...prev,
              selected_fund_id: prevSelectedId,
              funds: prev.funds.map((f) => ({ ...f, is_selected: f.id === prevSelectedId })),
            }
          : prev,
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 pt-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold text-[#101828] tracking-tight">
          Добро «СберВместе»
        </h1>
        <span className="px-3 py-1 rounded-full bg-[#EAF7EF] text-[#0E6E36] text-[12px] font-semibold shrink-0 tabular-nums">
          Ваш вклад: {formatRub(data.total_charity_contributed)} ₽
        </span>
      </div>

      <div className="sber-card p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SberKot mood="charity" className="w-14 h-14 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[15.5px] font-bold text-[#101828] leading-5">
                Доброе округление
              </h2>
              <p className="text-[12.5px] text-[#0E6E36] font-medium mt-0.5 leading-4">
                За счёт Сбера — с вас 0 ₽ сверху
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-label="Доброе округление от Сбера"
            aria-checked={data.charity_rounding_enabled}
            disabled={toggling}
            onClick={() => void handleToggleRounding()}
            className={`relative w-[50px] h-[30px] rounded-full transition-colors duration-150 shrink-0 ${
              data.charity_rounding_enabled ? 'bg-[#159E4C]' : 'bg-[#CBD5E1]'
            }`}
          >
            <span
              className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                data.charity_rounding_enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="rounded-[16px] bg-[#F6F8FA] px-3.5 py-3 space-y-2">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[#526071] font-medium">Банк направил за месяц</span>
            <span className="font-bold text-[#101828] tabular-nums">
              {formatRub(data.charity_monthly_spent)} из {formatRub(data.charity_monthly_limit)} ₽
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E4E8EE] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#159E4C] transition-all duration-300"
              style={{ width: `${limitPct}%` }}
            />
          </div>
          <p className="text-[12px] text-[#526071] leading-4">
            Например, с покупки на 243 ₽ банк сам переведёт 7 ₽ в фонд. Ваш вклад уже равен
            примерно {foodKg} кг корма для приюта.
          </p>
        </div>
      </div>

      <section className="space-y-2.5">
        <h2 className="text-[16px] font-bold text-[#101828] px-0.5">Куда идут переводы</h2>

        <div className="space-y-2.5">
          {data.funds.map((fund) => {
            const selected = fund.is_selected || fund.id === data.selected_fund_id;
            return (
              <div
                key={fund.id}
                onClick={() => void handleSelectFund(fund.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleSelectFund(fund.id);
                  }
                }}
                className={`rounded-[20px] p-4 space-y-3 transition active:scale-[0.99] ${
                  selected
                    ? 'bg-white ring-2 ring-[#159E4C] shadow-[0_4px_16px_rgba(21,158,76,0.08)]'
                    : 'sber-card hover:bg-[#FAFBFD]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                        selected ? 'bg-[#EAF7EF]' : 'bg-[#F2F4F7]'
                      }`}
                    >
                      <FundIcon fund={fund} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-bold text-[#101828] truncate">{fund.name}</p>
                      <p className="text-[12px] text-[#526071] truncate mt-0.5 tabular-nums">
                        Собрано {formatRub(fund.total_collected_rub)} из {formatRub(fund.goal_rub)} ₽,{' '}
                        {fund.supporters_count.toLocaleString('ru-RU')} участников
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0 inline-flex items-center gap-1 ${
                      selected
                        ? 'bg-[#EAF7EF] text-[#0E6E36]'
                        : 'bg-[#F2F4F7] text-[#344054]'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                    <span>{selected ? 'Выбран' : 'Выбрать'}</span>
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-[#ECEFF3] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#159E4C] transition-all duration-300"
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
