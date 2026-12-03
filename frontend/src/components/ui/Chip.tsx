import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ChipVariant = 'active' | 'default' | 'mint';

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChipVariant;
  children: ReactNode;
}

const CHIP_STYLES: Record<ChipVariant, string> = {
  active: 'bg-[#08A652] text-white border border-[#08A652]',
  default: 'bg-white text-[#475569] border border-[#E6EDF3] hover:border-[#CBD5E1]',
  mint: 'bg-[#E6F9EE] text-[#067A3C] border border-[#10D876]/45 hover:bg-[#D5F5E3]',
};

export function Chip({
  variant = 'default',
  className = '',
  children,
  type = 'button',
  ...rest
}: ChipProps) {
  return (
    <button
      type={type}
      className={`px-3.5 py-2 rounded-full text-[13px] font-semibold leading-4 whitespace-nowrap transition-all duration-150 active:scale-[0.97] ${CHIP_STYLES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
