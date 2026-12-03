import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type SberButtonVariant = 'primary' | 'secondary' | 'ice' | 'gold' | 'outline' | 'ghost';

interface SberButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: SberButtonVariant;
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<SberButtonVariant, string> = {
  primary:
    'bg-gradient-brand text-white shadow-brand-glow hover:brightness-105 active:scale-[0.97] active:bg-[#067A3C]',
  secondary:
    'bg-[#E6F9EE] text-[#067A3C] hover:bg-[#D5F5E3] active:scale-[0.97]',
  ice:
    'bg-gradient-ice-freeze text-[#0A2E1A] shadow-card-soft hover:brightness-105 active:scale-[0.97]',
  gold:
    'bg-gradient-gold-cta text-[#0A2E1A] shadow-card-soft hover:brightness-105 active:scale-[0.97]',
  outline:
    'bg-white text-[#0F172A] border border-[#E6EDF3] hover:border-[#08A652]/40 active:scale-[0.97]',
  ghost:
    'bg-transparent text-[#64748B] hover:text-[#0F172A] active:scale-[0.97]',
};

export function SberButton({
  variant = 'primary',
  loading = false,
  fullWidth = true,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: SberButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`min-h-[48px] px-4 py-3 rounded-[16px] font-semibold text-[15px] leading-5 inline-flex items-center justify-center gap-2 transition-all duration-150 select-none disabled:opacity-55 disabled:pointer-events-none ${
        fullWidth ? 'w-full' : ''
      } ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Проверяем...</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
