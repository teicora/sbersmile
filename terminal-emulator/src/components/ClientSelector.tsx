import { ChevronDown, UserRound, Users } from 'lucide-react';
import type { AdminUser } from '../api';
import { BiometryStatusBadge } from './ui/StatusBadge';

interface DropdownProps {
  variant?: 'dropdown';
  users: AdminUser[];
  value: number | null;
  onChange: (userId: number) => void;
  label?: string;
  statusByUser?: Record<number, string>;
}

interface PillsProps {
  variant: 'pills';
  users: AdminUser[];
  value: number | 'all' | null;
  onChange: (value: number | 'all') => void;
  allowAll?: boolean;
  allLabel?: string;
  renderMeta?: (user: AdminUser) => string;
}

type ClientSelectorProps = DropdownProps | PillsProps;

export function ClientSelector(props: ClientSelectorProps) {
  if (props.variant === 'pills') {
    const { users, value, onChange, allowAll = false, allLabel = 'Все клиенты', renderMeta } = props;

    return (
      <div className="flex flex-wrap gap-2">
        {allowAll && (
          <button
            type="button"
            onClick={() => onChange('all')}
            className={`min-h-[38px] px-3.5 py-2 rounded-full border text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
              value === 'all'
                ? 'bg-[#101828] border-[#101828] text-white'
                : 'bg-white border-[#E2E7EE] text-[#344054] hover:border-[#CBD4DF]'
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{allLabel}</span>
          </button>
        )}

        {users.map((user) => {
          const active = value === user.id;
          const meta = renderMeta ? renderMeta(user) : undefined;
          return (
            <button
              key={user.id}
              type="button"
              onClick={() => onChange(user.id)}
              className={`min-h-[38px] px-3.5 py-2 rounded-full border text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-[#EAF7EF] border-[#159E4C] text-[#0E6E36]'
                  : 'bg-white border-[#E2E7EE] text-[#344054] hover:border-[#CBD4DF]'
              }`}
            >
              <span>{user.full_name}</span>
              {meta && (
                <span
                  className={`text-[11px] font-medium tabular-nums ${
                    active ? 'text-[#159E4C]' : 'text-[#667085]'
                  }`}
                >
                  {meta}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const { users, value, onChange, label = 'Клиент', statusByUser } = props;
  const selected = users.find((user) => user.id === value) ?? null;
  const status = selected ? (statusByUser?.[selected.id] ?? selected.biometrics_status) : null;

  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <label className="relative inline-flex items-center gap-2 pl-3 pr-8 py-2 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[13px] hover:border-[#CBD4DF] transition-colors">
        <UserRound className="w-4 h-4 text-[#526071] shrink-0" aria-hidden="true" />
        <span className="text-[#526071] font-medium">{label}:</span>
        <select
          value={value ?? ''}
          onChange={(event) => onChange(Number(event.target.value))}
          className="appearance-none bg-transparent font-semibold text-[#101828] focus:outline-none pr-1 cursor-pointer"
        >
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.full_name}
            </option>
          ))}
        </select>
        <ChevronDown
          className="w-4 h-4 text-[#526071] pointer-events-none absolute right-2.5"
          aria-hidden="true"
        />
      </label>
      {status && <BiometryStatusBadge status={status} />}
    </div>
  );
}
