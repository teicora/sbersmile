import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SberButton } from '../components/ui/SberButton';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';

const CITIES = [
  { code: 'yakutsk', label: 'Якутск' },
  { code: 'kazan', label: 'Казань' },
  { code: 'moscow', label: 'Москва' },
] as const;

const ONBOARDING_FUNDS = [
  { id: 1, name: 'Приют для животных Якутии', meta: 'Собрано 74% цели, лимит 100 ₽ в месяц от банка' },
  { id: 2, name: 'Помощь детям', meta: 'Собрано 62% цели, лимит 100 ₽ в месяц от банка' },
  { id: 3, name: 'Леса России', meta: 'Собрано 64% цели, лимит 100 ₽ в месяц от банка' },
] as const;

export function OnboardingPage() {
  const { userId, dashboard, offlineDemo, refreshDashboard } = useApp();
  const navigate = useNavigate();

  const [branch, setBranch] = useState<'has' | 'need'>('has');
  const [city, setCity] = useState<string>('yakutsk');
  const [fundId, setFundId] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [bonusBanner, setBonusBanner] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const delayTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (delayTimerRef.current !== null) {
        window.clearTimeout(delayTimerRef.current);
      }
    };
  }, []);

  const selectedFund = ONBOARDING_FUNDS.find((f) => f.id === fundId) ?? ONBOARDING_FUNDS[0];
  const bonusAlreadyAwarded = Boolean(dashboard?.user.onboarding_bonus_awarded);

  const handleContinue = async () => {
    if (saving) return;
    setSaving(true);
    setSubmitError(null);
    try {
      if (!offlineDemo) {
        const res = await api.completeOnboarding(userId, {
          has_biometry: branch === 'has',
          onboarding_branch: branch === 'has' ? 'existing_bio' : 'new_bio',
          city_code: city,
          selected_fund_id: fundId,
          consent_biometrics: false,
        });
        await refreshDashboard();
        if (!mountedRef.current) return;
        if (res.welcome_luchiki_awarded > 0) {
          setBonusBanner(res.welcome_luchiki_awarded);
          await new Promise<void>((resolve) => {
            delayTimerRef.current = window.setTimeout(resolve, 900);
          });
          if (!mountedRef.current) return;
        }
        navigate(branch === 'need' || !res.user.has_biometry ? '/guide' : '/');
        return;
      }
      navigate(branch === 'need' ? '/guide' : '/');
    } catch (err) {
      if (mountedRef.current) {
        setSubmitError(err instanceof Error ? err.message : 'Не удалось сохранить настройки, попробуйте ещё раз');
      }
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  return (
    <div className="min-h-[calc(100dvh-24px)] flex flex-col justify-between gap-4 pt-3 pb-4">
      <div className="space-y-4">
        <div className="rounded-[24px] bg-gradient-brand p-5 text-white space-y-2.5 shadow-[0_8px_24px_rgba(13,82,47,0.18)]">
          <span className="inline-block px-2.5 py-1 rounded-full bg-white/15 text-[11.5px] font-semibold">
            Бесплатное подключение
          </span>
          <h1 className="text-[22px] font-bold leading-7 tracking-tight">
            Улыбнитесь на кассе и копите Лучики каждую неделю
          </h1>
          <p className="text-[13px] text-white/85 leading-5">
            {bonusAlreadyAwarded
              ? 'Настройка займёт пару минут. Выберите город и фонд для доброго округления за счёт банка.'
              : 'Настройка займёт пару минут. Начислим +20 Лучиков на старт и подключим доброе округление за счёт банка.'}
          </p>
        </div>

        <section className="space-y-2.5">
          <h2 className="text-[15px] font-bold text-[#101828]">Ваш статус биометрии</h2>

          <button
            type="button"
            onClick={() => setBranch('has')}
            className={`w-full text-left rounded-[18px] p-4 transition active:scale-[0.99] ${
              branch === 'has'
                ? 'bg-white ring-2 ring-[#159E4C]'
                : 'sber-card'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-bold text-[#101828]">У меня уже есть биометрия</p>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EAF7EF] text-[#0E6E36] text-[11.5px] font-semibold shrink-0">
                1 мин
              </span>
            </div>
            <p className="text-[12.5px] text-[#526071] mt-1 leading-4">
              Активируйте в СБОЛ и получите +25 Лучиков за первую оплату
            </p>
          </button>

          <button
            type="button"
            onClick={() => setBranch('need')}
            className={`w-full text-left rounded-[18px] p-4 transition active:scale-[0.99] ${
              branch === 'need'
                ? 'bg-white ring-2 ring-[#159E4C]'
                : 'sber-card'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-bold text-[#101828]">Хочу сдать биометрию</p>
              <span className="px-2.5 py-0.5 rounded-full bg-[#F2F4F7] text-[#526071] text-[11.5px] font-semibold shrink-0">
                3–5 мин
              </span>
            </div>
            <p className="text-[12.5px] text-[#526071] mt-1 leading-4">
              Простой маршрут через Госуслуги Биометрия или офис Сбера
            </p>
          </button>
        </section>

        {/* Step 2: City */}
        <section className="space-y-2">
          <h2 className="text-[14px] font-bold text-[#0F172A]">2. Ваш город в «Битве городов»</h2>
          <div className="flex gap-2 flex-wrap">
            {CITIES.map((c) => {
              const active = city === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setCity(c.code)}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition ${
                    active
                      ? 'bg-[#E0F2FE] text-[#0369A1]'
                      : 'bg-white border border-[#E6EDF3] text-[#475569]'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 3: Fund */}
        <section className="space-y-2">
          <h2 className="text-[14px] font-bold text-[#0F172A]">
            3. Фонд для добрых округлений (за счёт Сбера)
          </h2>
          <button
            type="button"
            onClick={() =>
              setFundId((prev) =>
                prev >= ONBOARDING_FUNDS.length ? ONBOARDING_FUNDS[0].id : prev + 1,
              )
            }
            className="w-full text-left sber-card px-4 py-3.5 flex items-center justify-between gap-2 active:scale-[0.99] transition"
          >
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#0F172A]">{selectedFund.name}</p>
              <p className="text-[12px] text-[#64748B] mt-0.5">{selectedFund.meta}</p>
            </div>
            <span className="text-[12px] font-bold text-[#067A3C] shrink-0">Выбран ›</span>
          </button>
        </section>
      </div>

      {/* Bottom CTA */}
      <div className="space-y-2.5 pt-2">
        {submitError && (
          <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-center text-[12.5px] font-medium text-[#DC2626]">
            {submitError}
          </div>
        )}
        {bonusBanner && (
          <div className="rounded-2xl bg-[#E6F9EE] border border-[#10D876]/45 px-4 py-2.5 text-center text-[13px] font-bold text-[#067A3C]">
            Начислено +{bonusBanner} Лучиков за старт!
          </div>
        )}
        <SberButton loading={saving} onClick={() => void handleContinue()}>
          Продолжить в СберУлыбку
        </SberButton>
        <button
          type="button"
          onClick={() => navigate('/rewards')}
          className="w-full py-1.5 text-center text-[13px] font-medium text-[#64748B] hover:text-[#0F172A]"
        >
          Сначала посмотреть призы и партнёров ›
        </button>
      </div>
    </div>
  );
}
