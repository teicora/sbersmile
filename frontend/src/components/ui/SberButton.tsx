import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type SberButtonVariant = 'primary' | 'secondary' | 'ice' | 'gold' | 'outline' | 'ghost';

interface SberButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: SberButtonVariant;
  loading?: boolean;
  loadingText?: string;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<SberButtonVariant, string> = {
  primary:
    'bg-[#159E4C] text-white hover:bg-[#118A42] active:bg-[#0D7336] active:scale-[0.985]',
  secondary:
    'bg-[#EAF7EF] text-[#0E6E36] hover:bg-[#DCF1E5] active:bg-[#CEE9D9] active:scale-[0.985]',
  ice:
    'bg-gradient-ice-freeze text-[#0C4A6E] hover:brightness-[0.98] active:scale-[0.985]',
  gold:
    'bg-gradient-gold-cta text-[#1A1606] hover:brightness-[0.98] active:scale-[0.985]',
  outline:
    'bg-white text-[#101828] border border-[#DCE2EA] hover:bg-[#F8FAFC] active:scale-[0.985]',
  ghost:
    'bg-transparent text-[#526071] hover:text-[#101828] hover:bg-[#EAEFF4]/60 active:scale-[0.985]',
};

export function SberButton({
  variant = 'primary',
  loading = false,
  loadingText = 'Загружаем…',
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
      className={`min-h-[48px] px-4 py-3 rounded-[14px] font-semibold text-[15px] leading-5 inline-flex items-center justify-center gap-2 transition-all duration-150 select-none disabled:opacity-50 disabled:pointer-events-none ${
        fullWidth ? 'w-full' : ''
      } ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>{loadingText}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
