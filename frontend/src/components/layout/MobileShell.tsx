import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Gift, Heart, Home, MapPin, Sparkles, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const NAV_ITEMS = [
  { to: '/', label: 'Главная', icon: Home },
  { to: '/map', label: 'Карта', icon: MapPin },
  { to: '/rewards', label: 'Призы', icon: Gift },
  { to: '/charity', label: 'Добро', icon: Heart },
] as const;

export function MobileShell({ children }: { children: ReactNode }) {
  const { dashboard, wsStatus } = useApp();
  const location = useLocation();
  const user = dashboard?.user;

  const steps = user?.connection_steps;
  const incompleteSteps =
    steps &&
    !(
      steps.step_gosuslugi_biometry &&
      steps.step_sbol_linked &&
      steps.step_first_payment
    );

  return (
    <div className="min-h-dvh bg-[#05080F] text-slate-100 flex justify-center">
      <div className="w-full max-w-[430px] min-h-dvh bg-[#070B12] relative flex flex-col sm:border-x sm:border-white/10 shadow-2xl">
        <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#070B12]/85 border-b border-white/5 px-4 py-3 flex items-center justify-between gap-2">
          <Link
            to="/guide"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#101824] border border-[#38BDF8]/30 text-xs font-semibold text-slate-100 hover:border-[#2CE651]/60 transition active:scale-95"
          >
            <Zap className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Как подключить</span>
            {incompleteSteps && (
              <span className="w-2 h-2 rounded-full bg-[#2CE651] animate-pulse" />
            )}
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to="/rewards"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#101824] border border-white/10 text-xs font-bold text-[#2CE651] hover:border-[#2CE651]/50 transition"
              title="Баланс Лучиков"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{user?.luchiki_balance ?? '—'}</span>
            </Link>

            <Link
              to="/profile"
              className="relative w-9 h-9 rounded-full bg-gradient-to-br from-[#21A038] to-[#38BDF8] p-[1.5px] transition active:scale-95"
              title="Профиль, бейджи и Щит безопасности"
            >
              <div className="w-full h-full rounded-full bg-[#101824] flex items-center justify-center text-xs font-bold text-white">
                {user?.avatar_initials ?? 'СБ'}
              </div>
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#070B12] ${
                  wsStatus === 'connected'
                    ? 'bg-[#2CE651]'
                    : wsStatus === 'reconnecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-slate-500'
                }`}
                title={
                  wsStatus === 'connected'
                    ? 'Live WebSocket подключён'
                    : 'Подключение к терминалу...'
                }
              />
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 pt-3 pb-24 space-y-4 overflow-x-hidden">
          {children}
        </main>

        <nav
          aria-label="Основная навигация"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-30 backdrop-blur-xl bg-[#070B12]/90 border-t border-white/10 px-3 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))]"
        >
          <ul className="grid grid-cols-4 gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
              const isActive =
                to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(to);

              return (
                <li key={to}>
                  <NavLink
                    to={to}
                    className={`relative flex flex-col items-center justify-center py-1.5 rounded-2xl transition-colors ${
                      isActive
                        ? 'text-[#2CE651]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="bottom-nav-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className="absolute inset-0 bg-[#2CE651]/10 border border-[#2CE651]/25 rounded-2xl"
                      />
                    )}
                    <Icon className="relative w-5 h-5" />
                    <span className="relative text-[11px] font-semibold mt-0.5">
                      {label}
                    </span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
