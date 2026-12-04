export const BIOMETRY_STATUS_LABEL: Record<string, string> = {
  none: 'Не подключена',
  pending_ebs: 'Проверка ЕБС',
  active: 'Активна',
  paused: 'На паузе',
};

const BIOMETRY_BADGE_CLASS: Record<string, string> = {
  active: 'bg-[#EAF7EF] text-[#0E6E36] border-[#C6EBD4]',
  pending_ebs: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  paused: 'bg-[#FEF6E6] text-[#B45309] border-[#FDE2A4]',
  none: 'bg-[#F2F4F7] text-[#526071] border-[#E2E7EE]',
};

export function BiometryStatusBadge({
  status,
  compact = false,
}: {
  status: string;
  compact?: boolean;
}) {
  const label = BIOMETRY_STATUS_LABEL[status] ?? status;
  const tone = BIOMETRY_BADGE_CLASS[status] ?? BIOMETRY_BADGE_CLASS.none;

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-[12px]'
      } ${tone}`}
    >
      {label}
    </span>
  );
}
