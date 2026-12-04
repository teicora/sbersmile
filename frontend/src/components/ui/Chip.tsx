import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ChipVariant = 'active' | 'default' | 'mint';

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChipVariant;
  children: ReactNode;
}

const CHIP_STYLES: Record<ChipVariant, string> = {
  active: 'bg-[#101828] text-white border border-[#101828]',
  default: 'bg-white text-[#344054] border border-[#E2E7EE] hover:border-[#CBD4DF]',
  mint: 'bg-[#EAF7EF] text-[#0E6E36] border border-[#BFE6CE] hover:bg-[#DCF1E5]',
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
      className={`min-h-[36px] px-3.5 py-2 rounded-full text-[13px] font-semibold leading-4 whitespace-nowrap transition-colors duration-150 active:scale-[0.98] ${CHIP_STYLES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
