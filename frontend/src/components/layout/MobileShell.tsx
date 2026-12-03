import type { ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Gift, Heart, Home, MapPin, Route, Sparkles, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const NAV_ITEMS = [
  { to: '/', label: 'Главная', icon: Home },
  { to: '/map', label: 'Карта', icon: MapPin },
  { to: '/path', label: 'Путь', icon: Route },
  { to: '/charity', label: 'Добро', icon: Heart },
  { to: '/rewards', label: 'Лучики', icon: Gift },
];

const DETAIL_ROUTES = ['/profile', '/settings', '/guide', '/onboarding'];

export function MobileShell({ children }: { children: ReactNode }) {
  const { dashboard, offlineDemo, logout, wsStatus, liveToast, dismissToast } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const isDetailRoute = DETAIL_ROUTES.some((r) => location.pathname.startsWith(r));
  const isPathRoute = location.pathname === '/path';
  const showTopHeader = location.pathname === '/';

  const user = dashboard?.user;

  return (
    <div
      className={`min-h-dvh flex flex-col items-center ${
        isPathRoute ? 'bg-[#071912]' : 'bg-[#F4F7F9]'
      }`}
    >
      <div
        className={`w-full max-w-[430px] min-h-dvh flex flex-col relative ${
          isPathRoute ? 'bg-gradient-path-night text-white' : 'bg-[#F4F7F9] text-[#0F172A]'
        }`}
      >
        <AnimatePresence>
          {liveToast && (
            <motion.div
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              className="fixed top-3 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-[398px] z-50 rounded-2xl bg-[#0B131E] text-white px-4 py-3 shadow-floating flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-[#10D876] shrink-0" />
                <p className="text-[12px] font-semibold leading-4">{liveToast}</p>
              </div>
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Закрыть уведомление"
                className="text-white/70 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {offlineDemo && !isPathRoute && (
          <div className="px-4 pt-2">
            <div className="rounded-xl bg-[#E6F9EE] border border-[#10D876]/35 px-3 py-1.5 text-[11px] font-medium text-[#067A3C] flex items-center justify-between gap-2">
              <span>Гостевой / демо-режим</span>
              <button
                type="button"
                onClick={logout}
                className="font-bold underline underline-offset-2"
              >
                Войти ›
              </button>
            </div>
          </div>
        )}

        {showTopHeader && (
          <header className="sticky top-0 z-30 bg-[#F4F7F9]/90 backdrop-blur-md px-4 pt-3 pb-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2.5 min-w-0 text-left group active:scale-[0.98] transition-transform"
            >
              <div className="relative shrink-0">
                <div className="w-10 h-10 rounded-full bg-gradient-brand text-white font-bold text-[15px] flex items-center justify-center shadow-sm">
                  {user?.avatar_initials ?? 'А'}
                </div>
                {!offlineDemo && (
                  <span
                    title={
                      wsStatus === 'connected'
                        ? 'Подключено к терминалам в реальном времени'
                        : 'Подключение к серверу событий…'
                    }
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#F4F7F9] ${
                      wsStatus === 'connected' ? 'bg-[#10D876]' : 'bg-[#FFB800] animate-pulse'
                    }`}
                  />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-[#0F172A] leading-tight truncate">
                  {user?.full_name ?? 'Алексей'}
                </p>
                <p className="text-[12px] text-[#64748B] leading-tight truncate group-hover:text-[#08A652] transition-colors">
                  {user?.city_name ?? 'Якутск'} · Профиль ›
                </p>
              </div>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/rewards')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[12px] font-semibold active:scale-[0.97] transition"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FF8A00]" />
                <span>{user?.luchiki_balance ?? 0} Лучиков</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/settings')}
                aria-label="Уведомления и настройки"
                className="w-9 h-9 rounded-full bg-white border border-[#E6EDF3] flex items-center justify-center text-[#0F172A] hover:border-[#08A652]/40 active:scale-[0.96] transition"
              >
                <Bell className="w-4 h-4" />
              </button>
            </div>
          </header>
        )}

        <main
          className={`flex-1 ${
            isPathRoute ? '' : isDetailRoute ? 'px-4 pb-8' : 'px-4 pb-24'
          }`}
        >
          {children}
        </main>

        {!isDetailRoute && (
          <nav
            aria-label="Основная навигация"
            className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 bg-white/95 backdrop-blur-lg border-t border-[#E6EDF3] px-2 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))]"
          >
            <div className="grid grid-cols-5 gap-1">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    `flex flex-col items-center justify-center gap-1 py-1 rounded-2xl transition-colors ${
                      isActive ? 'text-[#08A652]' : 'text-[#64748B] hover:text-[#0F172A]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`w-12 h-7 rounded-full flex items-center justify-center transition-colors ${
                          isActive ? 'bg-[#E6F9EE]' : 'bg-transparent'
                        }`}
                      >
                        <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.2 : 1.8} />
                      </span>
                      <span className="text-[10px] font-semibold leading-3">{label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
