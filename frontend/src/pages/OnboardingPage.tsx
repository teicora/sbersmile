import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronRight, MapPin, Search, X } from 'lucide-react';
import { SberButton } from '../components/ui/SberButton';
import { useApp } from '../context/AppContext';
import { findCityByCode, POPULAR_CITY_CODES, RUSSIAN_CITIES } from '../data/cities';
import { api } from '../services/api';

export function OnboardingPage() {
  const { userId, dashboard, offlineDemo, refreshDashboard } = useApp();
  const navigate = useNavigate();

  const [branch, setBranch] = useState<'has' | 'need'>('has');
  const [city, setCity] = useState<string>('yakutsk');
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [bonusBanner, setBonusBanner] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const delayTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (delayTimerRef.current !== null) {
        window.clearTimeout(delayTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!cityModalOpen) {
      setCityQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [cityModalOpen]);

  const selectedCity = findCityByCode(city);
  const bonusAlreadyAwarded = Boolean(dashboard?.user.onboarding_bonus_awarded);

  const popularCities = useMemo(
    () => POPULAR_CITY_CODES.map((code) => findCityByCode(code)),
    [],
  );

  const filteredCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    const sorted = [...RUSSIAN_CITIES].sort((a, b) => {
      if (a.code === 'yakutsk') return -1;
      if (b.code === 'yakutsk') return 1;
      return a.name.localeCompare(b.name, 'ru');
    });
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q) ||
        (c.aliases?.some((alias) => alias.includes(q)) ?? false),
    );
  }, [cityQuery]);

  const handleSelectCity = (code: string) => {
    setCity(code);
    setCityModalOpen(false);
  };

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
        setSubmitError(
          err instanceof Error ? err.message : 'Не удалось сохранить настройки, попробуйте ещё раз',
        );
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
              ? 'Настройка займёт пару минут. Выберите статус биометрии и ваш город.'
              : 'Настройка займёт пару минут. Начислим +20 Лучиков на старт и выберем ваш город.'}
          </p>
        </div>

        <section className="space-y-2.5">
          <h2 className="text-[15px] font-bold text-[#101828]">1. Ваш статус биометрии</h2>

          <button
            type="button"
            onClick={() => setBranch('has')}
            className={`w-full text-left rounded-[18px] p-4 transition active:scale-[0.99] ${
              branch === 'has' ? 'bg-white ring-2 ring-[#159E4C]' : 'sber-card'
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
              branch === 'need' ? 'bg-white ring-2 ring-[#159E4C]' : 'sber-card'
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

        {/* Step 2: City selector */}
        <section className="space-y-2">
          <h2 className="text-[15px] font-bold text-[#101828]">2. Ваш город в «Битве городов»</h2>

          <button
            type="button"
            onClick={() => setCityModalOpen(true)}
            className="w-full sber-card px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBFD] active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-[14px] bg-[#EAF7EF] text-[#159E4C] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-[#101828] truncate">{selectedCity.name}</p>
                <p className="text-[12px] text-[#526071] truncate mt-0.5">{selectedCity.region}</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-[#0E6E36] shrink-0">
              <span>Изменить</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </span>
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

      {/* City Picker Bottom Sheet */}
      <AnimatePresence>
        {cityModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCityModalOpen(false)}
            className="fixed inset-0 z-50 bg-[#0B131E]/65 backdrop-blur-sm flex items-end justify-center"
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[430px] h-[78dvh] rounded-t-[28px] bg-white flex flex-col overflow-hidden shadow-floating"
            >
              <div className="px-5 pt-3 pb-3 border-b border-[#EFF2F6] space-y-3 shrink-0">
                <div className="w-10 h-1 rounded-full bg-[#E2E8F0] mx-auto" />
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[18px] font-bold text-[#101828]">Выберите город</h3>
                  <button
                    type="button"
                    onClick={() => setCityModalOpen(false)}
                    aria-label="Закрыть выбор города"
                    className="w-8 h-8 rounded-full bg-[#F4F7F9] flex items-center justify-center text-[#526071]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    placeholder="Поиск города или региона…"
                    className="w-full bg-[#F4F7F9] border border-[#E6EDF3] rounded-xl pl-10 pr-9 py-2.5 text-[14.5px] text-[#101828] placeholder:text-[#94A3B8] outline-none focus:bg-white focus:border-[#159E4C] transition-colors"
                  />
                  {cityQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setCityQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Очистить поиск"
                      className="w-6 h-6 rounded-full text-[#94A3B8] hover:text-[#475569] absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {!cityQuery.trim() && (
                  <div className="flex gap-1.5 flex-wrap pt-0.5">
                    {popularCities.map((item) => {
                      const active = item.code === city;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => handleSelectCity(item.code)}
                          className={`px-3 py-1 rounded-full text-[12px] font-semibold transition ${
                            active
                              ? 'bg-[#159E4C] text-white'
                              : 'bg-[#F2F4F7] text-[#344054] hover:bg-[#E5E9EF]'
                          }`}
                        >
                          {item.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#EFF2F6] px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {filteredCities.length === 0 ? (
                  <div className="py-12 text-center space-y-1">
                    <p className="text-[14px] font-semibold text-[#101828]">Город не найден</p>
                    <p className="text-[12.5px] text-[#64748B]">
                      Попробуйте ввести другое название или регион
                    </p>
                  </div>
                ) : (
                  filteredCities.map((item) => {
                    const active = item.code === city;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => handleSelectCity(item.code)}
                        className={`w-full px-3 py-3 flex items-center justify-between gap-3 text-left rounded-xl transition ${
                          active ? 'bg-[#F2FBF4]' : 'hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-[14.5px] truncate ${
                              active ? 'font-bold text-[#0E6E36]' : 'font-semibold text-[#101828]'
                            }`}
                          >
                            {item.name}
                          </p>
                          <p className="text-[12px] text-[#64748B] truncate mt-0.5">
                            {item.region}
                          </p>
                        </div>
                        {active && (
                          <span className="w-6 h-6 rounded-full bg-[#159E4C] text-white flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
