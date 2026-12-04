import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PhoneInput } from '../components/ui/PhoneInput';
import { SberButton } from '../components/ui/SberButton';
import { useApp } from '../context/AppContext';
import { DEMO_GUIDE } from '../data/demoFallback';
import { api } from '../services/api';
import type { ConnectionSteps, GuideResponse } from '../types/api';
import { isCompleteRuPhone } from '../utils/phone';

interface BiometricsState {
  status: string;
  has_biometry: boolean;
  seconds_left: number;
  verification_delay_seconds: number;
}

export function GuidePage() {
  const { userId, dashboard, offlineDemo, dataVersion, refreshDashboard } = useApp();
  const navigate = useNavigate();

  const [guide, setGuide] = useState<GuideResponse>(DEMO_GUIDE);
  const [steps, setSteps] = useState<ConnectionSteps>(
    dashboard?.user.connection_steps ?? {
      step_gosuslugi_biometry: false,
      step_sbol_linked: false,
      step_first_payment: false,
    },
  );
  const [bioState, setBioState] = useState<BiometricsState>({
    status: dashboard?.user.biometrics_status ?? 'none',
    has_biometry: dashboard?.user.has_biometry ?? false,
    seconds_left: 0,
    verification_delay_seconds: 5,
  });
  const [requestingBio, setRequestingBio] = useState(false);
  const [bioError, setBioError] = useState<string | null>(null);
  const [deeplinkHint, setDeeplinkHint] = useState<string | null>(null);

  const [parentModalOpen, setParentModalOpen] = useState(false);
  const [parentPhone, setParentPhone] = useState('');
  const [parentBusy, setParentBusy] = useState(false);
  const [parentLink, setParentLink] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    if (dashboard?.user.connection_steps) {
      setSteps(dashboard.user.connection_steps);
    }
  }, [dashboard?.user.connection_steps]);

  useEffect(() => {
    if (offlineDemo) return;
    let cancelled = false;
    api
      .getGuide()
      .then((res) => {
        if (!cancelled) setGuide(res);
      })
      .catch(() => {
        if (!cancelled) setGuide(DEMO_GUIDE);
      });
    api
      .getBiometricsState(userId)
      .then((state) => {
        if (!cancelled) setBioState(state);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [offlineDemo, userId, dataVersion]);

  useEffect(() => {
    if (bioState.status !== 'pending_ebs') return;
    let cancelled = false;

    const tickTimer = window.setInterval(() => {
      setBioState((prev) =>
        prev.status === 'pending_ebs'
          ? { ...prev, seconds_left: Math.max(0, prev.seconds_left - 1) }
          : prev,
      );
    }, 1000);

    if (offlineDemo) {
      const doneTimer = window.setTimeout(() => {
        if (cancelled) return;
        setBioState({
          status: 'active',
          has_biometry: true,
          seconds_left: 0,
          verification_delay_seconds: 5,
        });
        setSteps((prev) => ({
          ...prev,
          step_gosuslugi_biometry: true,
          step_sbol_linked: true,
        }));
      }, 5000);
      return () => {
        cancelled = true;
        window.clearInterval(tickTimer);
        window.clearTimeout(doneTimer);
      };
    }

    const pollTimer = window.setInterval(async () => {
      try {
        const fresh = await api.getBiometricsState(userId);
        if (cancelled) return;
        setBioState(fresh);
        if (fresh.status === 'active') {
          window.clearInterval(pollTimer);
          window.clearInterval(tickTimer);
          await refreshDashboard();
        }
      } catch {
        return;
      }
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(tickTimer);
      window.clearInterval(pollTimer);
    };
  }, [bioState.status, offlineDemo, userId, refreshDashboard]);

  const handleRequestBiometrics = async () => {
    if (requestingBio) return;
    setBioError(null);
    setRequestingBio(true);

    if (offlineDemo) {
      setBioState({
        status: 'pending_ebs',
        has_biometry: false,
        seconds_left: 5,
        verification_delay_seconds: 5,
      });
      setRequestingBio(false);
      return;
    }

    try {
      const next = await api.requestBiometrics(userId);
      setBioState(next);
      await refreshDashboard();
    } catch (err) {
      setBioError(err instanceof Error ? err.message : 'Не удалось отправить запрос в ЕБС');
    } finally {
      setRequestingBio(false);
    }
  };

  const handleParentSubmit = async () => {
    if (!parentPhone.trim() || parentBusy) return;
    setParentBusy(true);
    setBioError(null);
    try {
      if (offlineDemo) {
        setParentLink('https://online.sberbank.ru/smile/parent-consent/PCR-001-2026');
      } else {
        const res = await api.requestParentConsent(userId, parentPhone.trim());
        setParentLink(res.consent_link);
      }
    } catch (err) {
      setBioError(err instanceof Error ? err.message : 'Не удалось создать ссылку для родителя');
    } finally {
      setParentBusy(false);
    }
  };

  const isActive = bioState.status === 'active' || bioState.has_biometry;
  const isPending = bioState.status === 'pending_ebs';
  const totalDelay = Math.max(1, bioState.verification_delay_seconds || 5);
  const ebsProgressPct = isPending
    ? Math.min(100, Math.max(8, Math.round(((totalDelay - bioState.seconds_left) / totalDelay) * 100)))
    : isActive
      ? 100
      : 0;

  const step1Done = steps.step_gosuslugi_biometry || isActive;
  const step2Done = steps.step_sbol_linked || isActive;
  const step3Done = steps.step_first_payment;
  const doneCount = Number(step1Done) + Number(step2Done) + Number(step3Done);
  const progressPct = Math.round((doneCount / 3) * 100);

  return (
    <div className="min-h-[calc(100dvh-24px)] flex flex-col justify-between gap-4 pt-3 pb-4">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="px-3 py-1.5 rounded-full bg-white border border-[#E6EDF3] text-[12px] font-semibold text-[#0F172A] shrink-0"
            >
              ‹
            </button>
            <h1 className="text-[18px] leading-tight font-bold text-[#0F172A] tracking-tight">
              Подключение оплаты улыбкой
            </h1>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[12px] font-semibold shrink-0">
            {doneCount} из 3 готово
          </span>
        </div>

        {/* Top Progress Bar */}
        <div className="h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-brand transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Video Card (placeholder) */}
        <div className="rounded-[20px] bg-[#132032] p-4 text-white flex items-center gap-3.5 shadow-card-soft">
          <div className="w-12 h-12 rounded-full bg-[#E6F9EE] flex items-center justify-center shrink-0">
            <Play className="w-5 h-5 text-[#08A652] fill-[#08A652] ml-0.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-bold">{guide.video.title}</p>
            <p className="text-[12px] text-white/75 mt-0.5 leading-4">
              {guide.video.thumbnail_label}
            </p>
          </div>
        </div>

        {/* 3 Checklist Steps with Live ЕБС Registration & Countdown */}
        <section className="space-y-2.5">
          <h2 className="text-[15px] font-bold text-[#0F172A]">3 шага к выгодной привычке</h2>

          {/* Step 1: ЕБС Biometry */}
          <div
            className={`rounded-[20px] p-4 space-y-3 ${
              step1Done
                ? 'sber-card'
                : isPending
                  ? 'bg-[#FFFBEB] border-2 border-[#FFB800]'
                  : 'bg-[#F0FDF5] border-2 border-[#08A652]'
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  step1Done
                    ? 'bg-[#E6F9EE] text-[#08A652]'
                    : isPending
                      ? 'bg-[#FEF3C7] text-[#B45309]'
                      : 'bg-[#DCFCE7] text-[#067A3C]'
                }`}
              >
                {step1Done ? (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                ) : isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span className="text-[13px] font-bold">1</span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-bold text-[#0F172A]">
                    {guide.steps[0]?.title ?? 'Сдать биометрию в ЕБС'}
                  </p>
                  {step1Done && (
                    <span className="text-[11px] font-bold text-[#067A3C] shrink-0">Готово</span>
                  )}
                </div>
                <p className="text-[12px] text-[#64748B] mt-0.5 leading-4">
                  {guide.steps[0]?.short_description ??
                    'Регистрация в Единой биометрической системе через «Госуслуги Биометрия»'}
                </p>
              </div>
            </div>

            {isPending && (
              <div className="rounded-[14px] bg-white border border-[#FDE68A] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-bold text-[#B45309] inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    ЕБС проверяет биометрию…
                  </span>
                  <span className="font-bold text-[#0F172A] tabular-nums">
                    {bioState.seconds_left > 0 ? `${bioState.seconds_left} с` : 'почти готово'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#FEF3C7] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-brand transition-all duration-700"
                    style={{ width: `${ebsProgressPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#64748B] leading-4">
                  Приложение само получит подтверждение из ЕБС и активирует оплату улыбкой —
                  страницу можно не обновлять.
                </p>
              </div>
            )}

            {isActive && (
              <div className="rounded-[12px] bg-[#E6F9EE] px-3 py-2 text-[12px] font-semibold text-[#067A3C] flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>Биометрия подтверждена в ЕБС — можно оплачивать улыбкой</span>
              </div>
            )}

            {!isActive && !isPending && (
              <div className="space-y-2">
                <SberButton
                  loading={requestingBio}
                  onClick={() => void handleRequestBiometrics()}
                >
                  Проверить регистрацию в ЕБС
                </SberButton>
                <button
                  type="button"
                  onClick={() =>
                    setDeeplinkHint(
                      'В реальном приложении открывается «Госуслуги Биометрия» (esia://biometrics). Для проверки нажмите «Проверить регистрацию в ЕБС» выше.',
                    )
                  }
                  className="w-full py-1.5 text-[12px] font-semibold text-[#0284C7] inline-flex items-center justify-center gap-1"
                >
                  <span>Открыть «Госуслуги Биометрия»</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                {deeplinkHint && (
                  <p className="text-[11px] text-[#475569] bg-[#F4F7F9] rounded-xl px-3 py-2 leading-4">
                    {deeplinkHint}
                  </p>
                )}
              </div>
            )}

            {bioError && (
              <p className="text-[12px] font-semibold text-[#DC2626] bg-[#FEF2F2] rounded-xl px-3 py-2">
                {bioError}
              </p>
            )}
          </div>

          {/* Step 2: SberBank Online auto-link */}
          {guide.steps[1] && (
            <div className="w-full sber-card p-3.5 flex items-center gap-3">
              <span
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  step2Done ? 'bg-[#E6F9EE] text-[#08A652]' : 'bg-[#F1F5F9] text-[#64748B]'
                }`}
              >
                {step2Done ? (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                ) : (
                  <span className="text-[13px] font-bold">2</span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-bold text-[#0F172A]">{guide.steps[1].title}</p>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      step2Done ? 'text-[#067A3C]' : 'text-[#64748B]'
                    }`}
                  >
                    {step2Done ? 'Готово' : isPending ? 'Авто после ЕБС' : 'Ждёт шаг 1'}
                  </span>
                </div>
                <p className="text-[12px] text-[#64748B] mt-0.5 leading-4">
                  {guide.steps[1].short_description}
                </p>
              </div>
            </div>
          )}

          {/* Step 3: First Payment */}
          {guide.steps[2] && (
            <div
              className={`w-full rounded-[20px] p-3.5 flex items-center gap-3 ${
                step3Done
                  ? 'sber-card'
                  : step1Done
                    ? 'bg-[#F0FDF5] border-2 border-[#08A652]'
                    : 'sber-card opacity-85'
              }`}
            >
              <span
                className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-[14px] shrink-0 ${
                  step3Done
                    ? 'bg-[#E6F9EE] text-[#08A652]'
                    : step1Done
                      ? 'bg-[#DCFCE7] text-[#067A3C]'
                      : 'bg-[#F1F5F9] text-[#64748B]'
                }`}
              >
                {step3Done ? <Check className="w-4 h-4 stroke-[2.5]" /> : '3'}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-bold text-[#0F172A]">{guide.steps[2].title}</p>
                  {step3Done && (
                    <span className="text-[11px] font-bold text-[#067A3C] shrink-0">Готово</span>
                  )}
                </div>
                <p className="text-[12px] text-[#475569] mt-0.5 leading-4">
                  {guide.steps[2].short_description}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Clean 3-line FAQ without 3D Liveness */}
        <div className="rounded-[20px] bg-[#E8F4FD] p-4 space-y-2">
          <div className="flex items-center gap-2 text-[#0369A1]">
            <ShieldCheck className="w-4 h-4 text-[#08A652] shrink-0" />
            <h3 className="text-[14px] font-bold">FAQ: почему это безопасно?</h3>
          </div>
          <ul className="space-y-1 text-[12px] text-[#0F172A] leading-4">
            <li>• Камера распознаёт живого человека — фото или экран не пройдут</li>
            <li>• Биометрия хранится в ЕБС, а не в магазине</li>
            <li>• В любой момент можно поставить паузу в Настройках</li>
          </ul>
        </div>
      </div>

      {/* Bottom CTA */}
      <div className="space-y-2.5 pt-2">
        <SberButton onClick={() => navigate('/map')}>Найти точку с бонусом на карте</SberButton>
        <button
          type="button"
          onClick={() => setParentModalOpen(true)}
          className="w-full py-1.5 text-center text-[12px] font-semibold text-[#067A3C]"
        >
          Подключаете подростку? Отправить запрос родителю ›
        </button>
      </div>

      {/* Parent Consent Request Modal */}
      <AnimatePresence>
        {parentModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setParentModalOpen(false)}
            className="fixed inset-0 z-50 bg-[#0B131E]/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          >
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[380px] rounded-[28px] bg-white p-5 space-y-4 shadow-floating relative"
            >
              <button
                type="button"
                onClick={() => setParentModalOpen(false)}
                aria-label="Закрыть"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#F4F7F9] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
              <h3 className="text-[18px] font-bold text-[#0F172A]">Запрос родителю</h3>
              <p className="text-[13px] text-[#64748B] leading-5">
                Отправим ссылку на подтверждение подключения «Оплаты улыбкой» в СберБанк Онлайн
                родителя.
              </p>

              {!parentLink ? (
                <div className="space-y-3">
                  <PhoneInput
                    value={parentPhone}
                    onChange={setParentPhone}
                    placeholder="(914) 000-00-00"
                  />
                  <SberButton
                    loading={parentBusy}
                    disabled={!isCompleteRuPhone(parentPhone)}
                    onClick={() => void handleParentSubmit()}
                  >
                    Сформировать запрос
                  </SberButton>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#E6F9EE] p-3 text-[12px] text-[#067A3C] break-all">
                    Запрос создан: <span className="font-semibold">{parentLink}</span>
                  </div>
                  <SberButton
                    variant="secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(parentLink).catch(() => undefined);
                      setLinkCopied(true);
                      setTimeout(() => setLinkCopied(false), 1800);
                    }}
                  >
                    {linkCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {linkCopied ? 'Ссылка скопирована' : 'Скопировать ссылку родителю'}
                  </SberButton>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
