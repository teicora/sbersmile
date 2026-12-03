import { UserRound } from 'lucide-react';
import type { AdminUser } from '../api';

interface Props {
  users: AdminUser[];
  value: number | null;
  onChange: (userId: number) => void;
  label?: string;
  biometryHint?: Record<number, string>;
}

export function ClientSelector({ users, value, onChange, label = 'Клиент', biometryHint }: Props) {
  const selected = users.find((user) => user.id === value) ?? null;
  const hint = selected && biometryHint ? biometryHint[selected.id] : undefined;

  return (
    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#070B12] border border-white/10 text-xs">
      <UserRound className="w-3.5 h-3.5 text-slate-400" />
      <span className="text-slate-400">{label}:</span>
      <select
        value={value ?? ''}
        onChange={(event) => onChange(Number(event.target.value))}
        className="bg-transparent font-bold text-white focus:outline-none cursor-pointer"
      >
        {users.map((user) => (
          <option key={user.id} value={user.id} className="bg-[#101824]">
            {user.full_name} · ID {user.id}
          </option>
        ))}
      </select>
      {hint && (
        <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 font-semibold">
          {hint}
        </span>
      )}
    </label>
  );
}
