import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface PanelHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  tone?: 'brand' | 'info' | 'warm';
  actions?: ReactNode;
}

const TONE_CLASS = {
  brand: 'bg-[#EAF7EF] text-[#159E4C]',
  info: 'bg-[#EFF6FF] text-[#2563EB]',
  warm: 'bg-[#FEF6E6] text-[#D97706]',
} as const;

export function PanelHeader({
  icon: Icon,
  title,
  subtitle,
  tone = 'brand',
  actions,
}: PanelHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${TONE_CLASS[tone]}`}
        >
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold text-[#101828] leading-tight truncate">{title}</h2>
          {subtitle ? (
            <p className="text-[12.5px] text-[#526071] mt-0.5 leading-4">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="shrink-0">{actions}</div> : null}
    </div>
  );
}
