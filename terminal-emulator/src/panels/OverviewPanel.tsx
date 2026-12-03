import { Activity, BellRing, Fingerprint, ScanFace, Users } from 'lucide-react';
import type { AdminUser, Overview, PushStat, TerminalPoint } from '../api';

interface Props {
  overview: Overview | null;
  users: AdminUser[];
  terminals: TerminalPoint[];
  pushStats: PushStat[];
  apiOnline: boolean;
}

export function OverviewPanel({ overview, users, terminals, pushStats, apiOnline }: Props) {
  const cards = [
    {
      label: 'Клиенты',
      value: overview?.users ?? users.length,
      hint: 'в демо-контуре',
      icon: Users,
      accent: 'text-[#38BDF8]',
    },
    {
      label: 'Биометрия активна',
      value: overview?.biometry_active ?? 0,
      hint: 'подтверждено ЕБС',
      icon: Fingerprint,
      accent: 'text-[#2CE651]',
    },
    {
      label: 'Платежи за 24 ч',
      value: overview?.payments_24h ?? 0,
      hint: 'через эмулятор кассы',
      icon: ScanFace,
      accent: 'text-amber-300',
    },
    {
      label: 'Push-подписки',
      value: overview?.push_subscriptions ?? pushStats.reduce((sum, r) => sum + r.active, 0),
      hint: 'устройств с доступом',
      icon: BellRing,
      accent: 'text-[#A78BFA]',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-1.5">
              <Icon className={`w-4 h-4 ${card.accent}`} />
              <p className="text-2xl font-black text-white tabular-nums">{card.value}</p>
              <p className="text-[11px] font-bold text-slate-300">{card.label}</p>
              <p className="text-[10px] text-slate-500">{card.hint}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-2.5">
          <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#38BDF8]" />
            Клиенты стенда
          </h3>
          <div className="space-y-1.5">
            {users.map((user) => (
              <div
                key={user.id}
                className="rounded-xl bg-[#070B12] border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0">
                  <p className="font-bold text-white truncate">{user.full_name}</p>
                  <p className="text-slate-400">{user.phone}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-full border font-bold ${
                      user.biometrics_status === 'active'
                        ? 'bg-[#2CE651]/15 border-[#2CE651]/35 text-[#2CE651]'
                        : user.biometrics_status === 'pending_ebs'
                          ? 'bg-[#38BDF8]/15 border-[#38BDF8]/35 text-[#38BDF8]'
                          : 'bg-white/5 border-white/15 text-slate-300'
                    }`}
                  >
                    {user.biometrics_status === 'active'
                      ? 'Био'
                      : user.biometrics_status === 'pending_ebs'
                        ? 'ЕБС'
                        : 'нет био'}
                  </span>
                  <span className="text-amber-300 font-bold">{user.luchiki_balance}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-2.5">
          <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#2CE651]" />
            Состояние контура
          </h3>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between rounded-xl bg-[#070B12] border border-white/10 px-3 py-2">
              <span className="text-slate-300">Backend API</span>
              <span
                className={`font-bold ${apiOnline ? 'text-[#2CE651]' : 'text-rose-300'}`}
              >
                {apiOnline ? 'доступен' : 'недоступен'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[#070B12] border border-white/10 px-3 py-2">
              <span className="text-slate-300">Торговых точек</span>
              <span className="font-bold text-white">{terminals.length}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[#070B12] border border-white/10 px-3 py-2">
              <span className="text-slate-300">Push-подписок</span>
              <span className="font-bold text-white">
                {pushStats.reduce((sum, row) => sum + row.active, 0)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[#070B12] border border-white/10 px-3 py-2">
              <span className="text-slate-300">Токен оператора</span>
              <span className="font-bold text-[#2CE651]">активен</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
