import { useRef } from 'react';
import { IMaskInput } from 'react-imask';
import { Check, X } from 'lucide-react';
import { extractRuLocalDigits } from '../../utils/phone';

interface PhoneInputProps {
  value: string;
  onChange: (normalizedE164: string) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  id?: string;
  compact?: boolean;
}

function preparePhoneInput(
  appended: string,
  masked: { unmaskedValue: string },
  flags?: { input?: boolean },
): string {
  const trimmed = appended.trim();
  if (masked.unmaskedValue.length === 0 && trimmed.startsWith('+7')) {
    return trimmed.slice(2).replace(/\D+/g, '').slice(0, 10);
  }
  const digitsOnly = appended.replace(/\D+/g, '');
  if (!digitsOnly) return '';
  if (masked.unmaskedValue.length === 0) {
    if (digitsOnly.length >= 11 && (digitsOnly.startsWith('7') || digitsOnly.startsWith('8'))) {
      return digitsOnly.slice(1, 11);
    }
    if (flags?.input && digitsOnly.length === 1 && (digitsOnly === '7' || digitsOnly === '8')) {
      return '';
    }
  }
  return digitsOnly;
}

export function PhoneInput({
  value,
  onChange,
  placeholder = '(914) 000-00-01',
  autoComplete = 'tel-national',
  disabled = false,
  id,
  compact = false,
}: PhoneInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const localDigits = extractRuLocalDigits(value);
  const isComplete = localDigits.length === 10;

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className={`mt-1 w-full flex items-center bg-[#F4F7F9] border rounded-xl transition-colors focus-within:bg-white ${
        isComplete
          ? 'border-[#08A652]/60 focus-within:border-[#08A652]'
          : 'border-[#E6EDF3] focus-within:border-[#08A652]'
      } ${disabled ? 'opacity-60 pointer-events-none' : 'cursor-text'}`}
    >
      <span
        className={`pl-3.5 pr-2.5 text-[15px] font-semibold text-[#0F172A] select-none border-r border-[#E2E8F0] shrink-0 ${
          compact ? 'py-2.5' : 'py-3'
        }`}
      >
        +7
      </span>

      <IMaskInput
        id={id}
        inputRef={inputRef}
        mask="(000) 000-00-00"
        unmask={true}
        value={localDigits}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        placeholder={placeholder}
        disabled={disabled}
        prepare={preparePhoneInput}
        onAccept={(unmaskedValue: string) => {
          const clean = String(unmaskedValue || '').replace(/\D+/g, '').slice(0, 10);
          const nextValue = clean ? `+7${clean}` : '';
          if (nextValue !== value) {
            onChange(nextValue);
          }
        }}
        className={`flex-1 min-w-0 bg-transparent px-3 text-[15px] font-medium text-[#0F172A] placeholder:text-[#94A3B8] outline-none tracking-[0.01em] ${
          compact ? 'py-2.5' : 'py-3'
        }`}
      />

      <div className="pr-2.5 flex items-center gap-1 shrink-0">
        {isComplete && (
          <span className="w-5 h-5 rounded-full bg-[#E6F9EE] text-[#08A652] flex items-center justify-center">
            <Check className="w-3.5 h-3.5 stroke-[2.6]" />
          </span>
        )}
        {localDigits.length > 0 && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Очистить номер"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
              inputRef.current?.focus();
            }}
            className="w-6 h-6 rounded-full text-[#94A3B8] hover:text-[#475569] hover:bg-[#E2E8F0]/60 flex items-center justify-center transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
