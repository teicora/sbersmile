import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Info,
  MapPin,
  Play,
  ShieldCheck,
  Sparkles,
  Video,
  FileText,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { ConnectionSteps } from '../types/api';

type GuideFormat = 'text' | 'video';

const FAQ_ITEMS = [
  {
    q: 'Хранится ли моё фото на терминалах или в магазинах?',
    a: 'Нет. Ваше лицо преобразуется в обезличенный математический вектор в государственной ЕБС. Магазин получает только подтверждение оплаты — как при касании картой.',
  },
  {
    q: 'Можно ли обмануть терминал фотографией или видео с телефона?',
    a: 'Нет. Камеры терминалов Сбера оснащены 3D-датчиками глубины и Liveness-проверкой: они определяют объём живого лица и мгновенно блокируют фото и экраны.',
  },
  {
    q: 'Как быстро отключить, если я передумаю?',
    a: 'В разделе «Профиль → Щит безопасности» можно поставить оплату по биометрии на паузу одним касанием или полностью отозвать согласие.',
  },
];

export function GuidePage() {
  const { userId, dashboard, refreshDashboard } = useApp();
  const [format, setFormat] = useState<GuideFormat>('text');
  const [savingKey, setSavingKey] = useState<keyof ConnectionSteps | null>(null);
  const [videoMissing, setVideoMissing] = useState(false);
  const [videoPreviewActive, setVideoPreviewActive] = useState(false);
  const [deeplinkHint, setDeeplinkHint] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const steps: ConnectionSteps = dashboard?.user.connection_steps ?? {
    step_gosuslugi_biometry: false,
    step_sbol_linked: false,
    step_first_payment: false,
  };

  const completedCount = [
    steps.step_gosuslugi_biometry,
    steps.step_sbol_linked,
    steps.step_first_payment,
  ].filter(Boolean).length;

  const toggleStep = async (key: keyof ConnectionSteps) => {
    if (savingKey) return;
    setSavingKey(key);
    try {
      await api.updateConnectionSteps(userId, { [key]: !steps[key] });
      await refreshDashboard();
    } finally {
      setSavingKey(null);
    }
  };

  const handleGosuslugiAction = () => {
    setDeeplinkHint(
      'Переход в «Госуслуги Биометрия» (демо): сделайте селфи и произнесите 3 цифры — займёт 2 минуты.',
    );
    window.setTimeout(() => setDeeplinkHint(null), 5000);
  };

  return (
    <div className="space-y-4">
      <section className="dopamine-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/30 text-[11px] font-bold text-[#38BDF8]">
            <Sparkles className="w-3.5 h-3.5" />
            Понятный старт
          </span>
          <span className="text-xs font-bold text-[#2CE651]">
            {completedCount} из 3 шагов
          </span>
        </div>

        <h1 className="text-xl font-extrabold text-white leading-snug">
          Как подключить оплату улыбкой
        </h1>
        <p className="text-xs text-slate-300 leading-relaxed">
          Настройка занимает 2 минуты и работает в одно касание на кассах без карты и телефона.
        </p>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#070B12] border border-white/10">
          <button
            type="button"
            onClick={() => setFormat('text')}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              format === 'text'
                ? 'bg-[#2CE651] text-[#070B12]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Пошаговый текст
          </button>
          <button
            type="button"
            onClick={() => setFormat('video')}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              format === 'video'
                ? 'bg-[#38BDF8] text-[#070B12]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            Видео-инструкция
          </button>
        </div>
      </section>

      <AnimatePresence mode="wait">
        {format === 'video' && (
          <motion.section
            key="guide-video-block"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="dopamine-card p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Подключение за 2 минуты</h2>
              <span className="text-[11px] text-[#38BDF8] font-semibold">01:15</span>
            </div>

            {!videoMissing ? (
              <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#070B12]">
                <video
                  controls
                  preload="metadata"
                  poster="/videos/guide-poster.svg"
                  src="/videos/guide.mp4"
                  onError={() => setVideoMissing(true)}
                  className="w-full aspect-video object-cover"
                />
              </div>
            ) : (
              <div className="relative rounded-2xl overflow-hidden border border-[#38BDF8]/30 bg-[#070B12]">
                <img
                  src="/videos/guide-poster.svg"
                  alt="Превью видео-инструкции"
                  className="w-full aspect-video object-cover"
                />
                {!videoPreviewActive ? (
                  <button
                    type="button"
                    onClick={() => setVideoPreviewActive(true)}
                    className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-2 hover:bg-black/25 transition"
                  >
                    <span className="w-12 h-12 rounded-full bg-[#2CE651] text-[#070B12] flex items-center justify-center shadow-sber-glow">
                      <Play className="w-5 h-5 ml-0.5" />
                    </span>
                    <span className="text-xs font-bold text-white px-3 py-1 rounded-full bg-black/60">
                      Смотреть краткий разбор
                    </span>
                  </button>
                ) : (
                  <div className="absolute inset-0 bg-[#070B12]/95 p-4 flex flex-col justify-between text-xs">
                    <div className="space-y-1.5">
                      <p className="font-bold text-[#2CE651]">Краткий сценарий видео-гайда:</p>
                      <p className="text-slate-200">1. Откройте «Госуслуги Биометрия» → селфи за 2 минуты.</p>
                      <p className="text-slate-200">2. В СберБанк Онлайн выберите карту списания.</p>
                      <p className="text-slate-200">3. На кассе посмотрите в камеру — оплата за 2 секунды!</p>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Чтобы включить реальное видео, положите файл в <code>public/videos/guide.mp4</code>.
                    </p>
                  </div>
                )}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      <section className="space-y-3">
        <div
          className={`dopamine-card p-4 space-y-3 transition ${
            steps.step_gosuslugi_biometry ? 'border-[#2CE651]/40' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                  steps.step_gosuslugi_biometry
                    ? 'bg-[#2CE651] text-[#070B12]'
                    : 'bg-white/10 text-slate-200'
                }`}
              >
                {steps.step_gosuslugi_biometry ? <Check className="w-4 h-4" /> : '1'}
              </span>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Регистрация биометрии на Госуслугах (ЕБС)
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">Займёт 2 минуты</p>
              </div>
            </div>
          </div>

          <ol className="space-y-1.5 text-xs text-slate-300 pl-2">
            <li>
              1) Скачайте приложение <strong className="text-white">«Госуслуги Биометрия»</strong>{' '}
              (нужна подтверждённая учётная запись).
            </li>
            <li>
              2) Сделайте фото лица и запишите голос — займёт 2 минуты (либо сдайте за 5 минут в
              любом отделении Сбера с паспортом).
            </li>
          </ol>

          {deeplinkHint && (
            <div className="rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 px-3 py-2 text-xs text-[#BAE6FD]">
              {deeplinkHint}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={handleGosuslugiAction}
              className="w-full py-2.5 px-3 rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-xs font-bold text-[#38BDF8] flex items-center justify-center gap-1.5 hover:bg-[#38BDF8]/20 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Открыть Госуслуги Биометрия
            </button>

            <label className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#070B12] border border-white/10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={steps.step_gosuslugi_biometry}
                disabled={savingKey === 'step_gosuslugi_biometry'}
                onChange={() => void toggleStep('step_gosuslugi_biometry')}
                className="w-4 h-4 accent-[#2CE651] rounded"
              />
              <span className="text-xs font-semibold text-white">
                Я уже сдал биометрию
              </span>
            </label>
          </div>
        </div>

        <div
          className={`dopamine-card p-4 space-y-3 transition ${
            steps.step_sbol_linked ? 'border-[#2CE651]/40' : ''
          }`}
        >
          <div className="flex items-start gap-3">
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                steps.step_sbol_linked
                  ? 'bg-[#2CE651] text-[#070B12]'
                  : 'bg-white/10 text-slate-200'
              }`}
            >
              {steps.step_sbol_linked ? <Check className="w-4 h-4" /> : '2'}
            </span>
            <div>
              <h2 className="text-sm font-bold text-white">
                Включение «Оплаты улыбкой» в СберБанк Онлайн
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">Займёт 30 секунд</p>
            </div>
          </div>

          <ol className="space-y-1.5 text-xs text-slate-300 pl-2">
            <li>
              1) Откройте СберБанк Онлайн → Профиль →{' '}
              <strong className="text-white">«Распознавание по лицу и голосу»</strong>.
            </li>
            <li>2) Нажмите «Подключить оплату улыбкой».</li>
            <li>
              3) Выберите основную карту списания и задайте код безопасности (на случай крупных
              покупок).
            </li>
          </ol>

          <div className="rounded-2xl bg-[#21A038]/15 border border-[#2CE651]/30 p-3 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#2CE651] shrink-0 mt-0.5" />
            <p className="text-xs text-slate-200 leading-relaxed">
              <strong className="text-[#2CE651]">Улыбаться на кассе не обязательно!</strong>{' '}
              Терминалу достаточно просто увидеть ваше лицо в кадре — оплата проходит за 2 секунды.
            </p>
          </div>

          <label className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#070B12] border border-white/10 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={steps.step_sbol_linked}
              disabled={savingKey === 'step_sbol_linked'}
              onChange={() => void toggleStep('step_sbol_linked')}
              className="w-4 h-4 accent-[#2CE651] rounded"
            />
            <span className="text-xs font-semibold text-white">
              Оплата улыбкой подключена
            </span>
          </label>
        </div>

        <div
          className={`dopamine-card p-4 space-y-3 transition ${
            steps.step_first_payment ? 'border-[#2CE651]/40' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                  steps.step_first_payment
                    ? 'bg-[#2CE651] text-[#070B12]'
                    : 'bg-white/10 text-slate-200'
                }`}
              >
                {steps.step_first_payment ? <Check className="w-4 h-4" /> : '3'}
              </span>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Первая оплата и получение бонуса
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Отмечается автоматически после первой оплаты
                </p>
              </div>
            </div>
            {steps.step_first_payment && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2CE651]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Готово
              </span>
            )}
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Найдите ближайший терминал на карте, нажмите «Оплатить улыбкой» на экране терминала и
            посмотрите в камеру — Лучики и доброе округление начислятся мгновенно.
          </p>

          <Link
            to="/map"
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] text-xs font-extrabold flex items-center justify-center gap-2 shadow-sber-glow"
          >
            <MapPin className="w-4 h-4" />
            Найти ближайший терминал на карте
          </Link>
        </div>
      </section>

      <section className="dopamine-card p-4 space-y-2.5">
        <div className="flex items-center gap-2 px-1">
          <ShieldCheck className="w-4 h-4 text-[#38BDF8]" />
          <h2 className="text-sm font-bold text-white">А это безопасно?</h2>
        </div>

        <div className="divide-y divide-white/10">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="py-2 first:pt-1 last:pb-0">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-2 py-1 text-left"
                >
                  <span className="text-xs font-semibold text-slate-100">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#38BDF8]' : ''
                    }`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.p
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden text-xs text-slate-400 leading-relaxed pt-1"
                    >
                      {item.a}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
