import { Link } from 'react-router-dom';
import { ChevronRight, ShieldCheck, Zap } from 'lucide-react';
import type { ConnectionSteps } from '../../types/api';

interface ConnectionBannerProps {
  steps: ConnectionSteps;
}

export function ConnectionBanner({ steps }: ConnectionBannerProps) {
  const completedCount = [
    steps.step_gosuslugi_biometry,
    steps.step_sbol_linked,
    steps.step_first_payment,
  ].filter(Boolean).length;

  if (completedCount === 3) {
    return (
      <Link
        to="/guide"
        className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[#21A038]/15 border border-[#2CE651]/35 hover:border-[#2CE651]/60 transition"
      >
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#2CE651] shrink-0" />
          <span className="text-xs font-bold text-[#2CE651]">Биометрия активна</span>
          <span className="text-xs text-slate-300">· Все 3 шага выполнены</span>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-400" />
      </Link>
    );
  }

  const progressList = [
    steps.step_gosuslugi_biometry,
    steps.step_sbol_linked,
    steps.step_first_payment,
  ];

  return (
    <Link
      to="/guide"
      className="block rounded-3xl bg-gradient-to-r from-[#101824] via-[#122234] to-[#101824] border border-[#38BDF8]/30 p-4 space-y-3 hover:border-[#2CE651]/50 transition shadow-ice-glow"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center text-[#38BDF8] shrink-0">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-white leading-snug">
              Выполнено {completedCount} из 3 шагов — до первой оплаты 1 минута!
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Откройте гайд Госуслуги + СБОЛ и проверьте статус
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#38BDF8] shrink-0 mt-0.5" />
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {progressList.map((done, idx) => (
          <div
            key={idx}
            className={`h-1.5 rounded-full transition-colors ${
              done ? 'bg-[#2CE651]' : 'bg-white/10'
            }`}
          />
        ))}
      </div>
    </Link>
  );
}

