interface SettingToggleRowProps {
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

export function SettingToggleRow({
  title,
  subtitle,
  checked,
  onChange,
  disabled = false,
}: SettingToggleRowProps) {
  return (
    <div className="sber-card px-4 py-3.5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[14.5px] font-semibold text-[#101828] leading-5">{title}</p>
        <p className="text-[12.5px] text-[#526071] leading-4 mt-0.5">{subtitle}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={title}
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative w-[50px] h-[30px] rounded-full transition-colors duration-150 shrink-0 disabled:opacity-50 ${
          checked ? 'bg-[#159E4C]' : 'bg-[#D0D7E0]'
        }`}
      >
        <span
          className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white shadow-sm transition-transform duration-150 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
