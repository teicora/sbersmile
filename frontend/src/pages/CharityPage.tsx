import { useEffect, useState } from 'react';
import { Check, Heart, PawPrint, Trees } from 'lucide-react';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { DEMO_CHARITY } from '../data/demoFallback';
import { api } from '../services/api';
import type { CharityFund, CharityOverviewResponse } from '../types/api';
import { formatRub } from '../utils/money';

const PERCENT_STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

function snapToStep10(raw: number): number {
  const clamped = Math.min(100, Math.max(0, Math.round(raw / 10) * 10));
  return clamped;
}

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
  const [sliderPct, setSliderPct] = useState<number>(0);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [savingPct, setSavingPct] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (offlineDemo) {
      setData(DEMO_CHARITY);
      setSliderPct(snapToStep10(DEMO_CHARITY.charity_cashback_percent ?? 0));
      return;
    }
    api
      .getCharityOverview(userId)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setSliderPct(snapToStep10(res.charity_cashback_percent ?? 0));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(DEMO_CHARITY);
          setSliderPct(snapToStep10(DEMO_CHARITY.charity_cashback_percent ?? 0));
        }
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

  const cashbackRate = data.cashback_rate_pct || 5;
  const examplePurchase = 1000;
  const exampleCashback = (examplePurchase * cashbackRate) / 100;
  const exampleDonation = (exampleCashback * sliderPct) / 100;
  const exampleKeep = exampleCashback - exampleDonation;

  const commitPercent = async (rawNext: number) => {
    const nextPct = snapToStep10(rawNext);
    const prevPct = snapToStep10(data.charity_cashback_percent ?? 0);
    setSliderPct(nextPct);
    if (nextPct === prevPct) return;

    setData((prev) =>
      prev
        ? {
            ...prev,
            charity_cashback_percent: nextPct,
            charity_rounding_enabled: nextPct > 0,
          }
        : prev,
    );
    if (offlineDemo) return;

    setSavingPct(true);
    try {
      const updated = await api.updateUserSettings(userId, {
        charity_cashback_percent: nextPct,
      });
      const confirmed = snapToStep10(updated.charity_cashback_percent ?? nextPct);
      setSliderPct(confirmed);
      setData((prev) =>
        prev
          ? {
              ...prev,
              charity_cashback_percent: confirmed,
              charity_rounding_enabled: confirmed > 0,
            }
          : prev,
      );
      await refreshDashboard();
    } catch {
      setSliderPct(prevPct);
      setData((prev) =>
        prev
          ? {
              ...prev,
              charity_cashback_percent: prevPct,
              charity_rounding_enabled: prevPct > 0,
            }
          : prev,
      );
    } finally {
      setSavingPct(false);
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

      <div className="sber-card p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SberKot mood="charity" className="w-14 h-14 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[15.5px] font-bold text-[#101828] leading-5">
                Отчисление от кэшбэка
              </h2>
              <p className="text-[12.5px] text-[#526071] mt-0.5 leading-4">
                Доля вашего кэшбэка {cashbackRate}% в выбранный фонд
              </p>
            </div>
          </div>

          <span
            className={`px-3 py-1.5 rounded-full text-[15px] font-bold tabular-nums shrink-0 transition-colors ${
              sliderPct > 0
                ? 'bg-[#EAF7EF] text-[#0E6E36]'
                : 'bg-[#F2F4F7] text-[#526071]'
            }`}
          >
            {sliderPct}%
          </span>
        </div>

        <div className="space-y-2">
          <input
            type="range"
            min={0}
            max={100}
            step={10}
            value={sliderPct}
            disabled={savingPct}
            aria-label="Процент отчисления от кэшбэка"
            aria-valuetext={`${sliderPct}%`}
            onChange={(event) => {
              const next = snapToStep10(Number(event.target.value));
              setSliderPct(next);
            }}
            onPointerUp={(event) => {
              void commitPercent(Number((event.target as HTMLInputElement).value));
            }}
            onTouchEnd={(event) => {
              void commitPercent(Number((event.target as HTMLInputElement).value));
            }}
            onKeyUp={(event) => {
              void commitPercent(Number((event.target as HTMLInputElement).value));
            }}
            style={{
              background: `linear-gradient(to right, #159E4C 0%, #159E4C ${sliderPct}%, #E4E8EE ${sliderPct}%, #E4E8EE 100%)`,
            }}
            className="w-full h-2 rounded-full appearance-none cursor-pointer accent-[#159E4C] disabled:opacity-60"
          />

          <div className="grid grid-cols-11 gap-0.5 pt-0.5">
            {PERCENT_STEPS.map((step) => {
              const active = sliderPct === step;
              const showLabel = step % 20 === 0;
              return (
                <button
                  key={step}
                  type="button"
                  disabled={savingPct}
                  onClick={() => void commitPercent(step)}
                  aria-label={`${step}%`}
                  className="flex flex-col items-center gap-1 py-0.5 group focus:outline-none"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full transition-colors ${
                      step <= sliderPct ? 'bg-[#159E4C]' : 'bg-[#CBD5E1] group-hover:bg-[#94A3B8]'
                    }`}
                  />
                  <span
                    className={`text-[10px] tabular-nums leading-none ${
                      active
                        ? 'font-bold text-[#0E6E36]'
                        : showLabel
                          ? 'font-medium text-[#64748B]'
                          : 'text-transparent select-none'
                    }`}
                  >
                    {step}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-[16px] bg-[#F6F8FA] px-3.5 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[#526071] font-medium">Отчислено за месяц</span>
            <span className="font-bold text-[#101828] tabular-nums">
              {formatRub(data.charity_monthly_spent)} ₽
            </span>
          </div>
          <p className="text-[12px] text-[#526071] leading-4">
            {sliderPct === 0 ? (
              'Отчисления отключены (0%). Сдвиньте ползунок с шагом 10%, чтобы направлять часть кэшбэка в выбранный фонд.'
            ) : (
              <>
                С покупки на {examplePurchase.toLocaleString('ru-RU')} ₽ начислится{' '}
                <strong className="text-[#101828]">{formatRub(exampleCashback)} ₽</strong> кэшбэка:{' '}
                <strong className="text-[#0E6E36]">{formatRub(exampleDonation)} ₽</strong> уйдёт в
                фонд, а <strong className="text-[#101828]">{formatRub(exampleKeep)} ₽</strong>{' '}
                останется вам.
              </>
            )}
          </p>
        </div>
      </div>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[16px] font-bold text-[#101828]">Куда идут переводы</h2>
          {sliderPct > 0 && !data.selected_fund_id && (
            <span className="text-[11.5px] font-semibold text-[#B45309]">Выберите фонд</span>
          )}
        </div>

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
