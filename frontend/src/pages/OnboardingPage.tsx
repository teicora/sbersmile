import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SberButton } from '../components/ui/SberButton';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';

const CITIES = [
  { code: 'yakutsk', label: 'Якутск · #1' },
  { code: 'kazan', label: 'Казань' },
  { code: 'moscow', label: 'Москва' },
] as const;

const ONBOARDING_FUNDS = [
  { id: 1, name: 'Приют для животных Якутии', meta: '74% цели собрано • Лимит 100 ₽/мес от банка' },
  { id: 2, name: 'Помощь детям', meta: '62% цели собрано • Лимит 100 ₽/мес от банка' },
  { id: 3, name: 'Леса России', meta: '64% цели собрано • Лимит 100 ₽/мес от банка' },
] as const;

export function OnboardingPage() {
  const { userId, offlineDemo, refreshDashboard } = useApp();
  const navigate = useNavigate();

  const [branch, setBranch] = useState<'has' | 'need'>('has');
  const [city, setCity] = useState<string>('yakutsk');
  const [fundId, setFundId] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [bonusBanner, setBonusBanner] = useState<number | null>(null);

  const selectedFund = ONBOARDING_FUNDS.find((f) => f.id === fundId) ?? ONBOARDING_FUNDS[0];

  const handleContinue = async () => {
    setSaving(true);
    try {
      if (!offlineDemo) {
        const res = await api.completeOnboarding(userId, {
          has_biometry: branch === 'has',
          onboarding_branch: branch === 'has' ? 'existing_bio' : 'new_bio',
          city_code: city,
          selected_fund_id: fundId,
          consent_biometrics: true,
        });
        await refreshDashboard();
        if (res.welcome_luchiki_awarded > 0) {
          setBonusBanner(res.welcome_luchiki_awarded);
          await new Promise((r) => setTimeout(r, 900));
        }
        navigate(
          branch === 'need' || res.user.biometrics_status === 'pending_ebs' ? '/guide' : '/',
        );
        return;
      }
      navigate(branch === 'need' ? '/guide' : '/');
    } catch {
      navigate(branch === 'need' ? '/guide' : '/');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-24px)] flex flex-col justify-between gap-4 pt-3 pb-4">
      <div className="space-y-4">
        {/* Green Hero */}
        <div className="rounded-[24px] bg-gradient-brand p-5 text-white shadow-brand-glow space-y-2.5">
          <span className="inline-block px-3 py-1 rounded-full bg-[#0A2E1A]/40 text-[11px] font-semibold">
            СберУлыбка · Бесплатно 0 ₽
          </span>
          <h1 className="text-[22px] font-bold leading-7 tracking-tight">
            Улыбнитесь на кассе — копите Лучики каждую неделю
          </h1>
          <p className="text-[13px] text-white/90 leading-5">
            Настройка займёт 2 минуты · +20 Лучиков на старт и 0 ₽ сверху за доброе округление.
          </p>
        </div>

        {/* Step 1: Biometry Status */}
        <section className="space-y-2.5">
          <h2 className="text-[14px] font-bold text-[#0F172A]">1. Ваш статус биометрии</h2>

          <button
            type="button"
            onClick={() => setBranch('has')}
            className={`w-full text-left rounded-[18px] p-4 transition active:scale-[0.99] ${
              branch === 'has'
                ? 'bg-[#EEFBF3] border-2 border-[#08A652]'
                : 'sber-card'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-bold text-[#067A3C]">У меня уже есть биометрия</p>
              <span className="px-2.5 py-0.5 rounded-full bg-[#08A652] text-white text-[11px] font-semibold shrink-0">
                1 мин
              </span>
            </div>
            <p className="text-[12px] text-[#64748B] mt-1 leading-4">
              Активируйте в СБОЛ и получайте +25 Лучиков за первую оплату
            </p>
          </button>

          <button
            type="button"
            onClick={() => setBranch('need')}
            className={`w-full text-left rounded-[18px] p-4 transition active:scale-[0.99] ${
              branch === 'need'
                ? 'bg-[#EEFBF3] border-2 border-[#08A652]'
                : 'sber-card'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-bold text-[#0F172A]">Хочу сдать биометрию</p>
              <span className="px-2.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#475569] text-[11px] font-semibold shrink-0">
                3–5 мин
              </span>
            </div>
            <p className="text-[12px] text-[#64748B] mt-1 leading-4">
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
