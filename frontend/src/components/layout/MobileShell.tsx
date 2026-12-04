import type { ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChevronRight, Gift, Heart, Home, MapPin, Route, Sparkles, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const NAV_ITEMS = [
  { to: '/', label: 'Главная', icon: Home },
  { to: '/map', label: 'Карта', icon: MapPin },
  { to: '/path', label: 'Путь', icon: Route },
  { to: '/charity', label: 'Добро', icon: Heart },
  { to: '/rewards', label: 'Лучики', icon: Gift },
];

const DETAIL_ROUTES = ['/profile', '/settings', '/notifications', '/guide', '/onboarding'];

export function MobileShell({ children }: { children: ReactNode }) {
  const {
    dashboard,
    offlineDemo,
    logout,
    wsStatus,
    liveToast,
    dismissToast,
    unreadNotificationsCount,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const isDetailRoute = DETAIL_ROUTES.some((r) => location.pathname.startsWith(r));
  const isPathRoute = location.pathname === '/path';
  const isMapRoute = location.pathname === '/map';
  const showTopHeader = location.pathname === '/';

  const user = dashboard?.user;

  return (
    <div
      className={`min-h-dvh flex flex-col items-center ${
        isPathRoute ? 'bg-[#071923]' : 'bg-[#E9EDF2] sm:py-0'
      }`}
    >
      <div
        className={`w-full max-w-[430px] min-h-dvh flex flex-col relative ${
          isPathRoute
            ? 'bg-gradient-path-night text-white'
            : 'bg-[#F2F4F7] text-[#101828]'
        }`}
      >
        <AnimatePresence>
          {liveToast && (
            <div className="fixed inset-x-0 top-3 z-50 flex justify-center px-4 pointer-events-none">
              <motion.div
                initial={{ opacity: 0, y: -14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.2 }}
                className="pointer-events-auto w-full max-w-[398px] rounded-2xl bg-[#101828] text-white px-4 py-3 shadow-floating flex items-start justify-between gap-2.5 border border-white/10"
              >
                <button
                  type="button"
                  onClick={() => {
                    dismissToast();
                    navigate('/notifications');
                  }}
                  className="flex items-start gap-2.5 min-w-0 flex-1 text-left"
                >
                  <Sparkles className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-[12.5px] font-medium leading-4 break-words">{liveToast}</p>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dismissToast();
                  }}
                  aria-label="Закрыть уведомление"
                  className="w-8 h-8 -mr-1 -my-1 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 shrink-0 transition"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {offlineDemo && !isPathRoute && (
          <div className="px-4 pt-2.5">
            <div className="rounded-xl bg-[#EAF7EF] border border-[#BFE6CE] px-3 py-2 text-[12px] font-medium text-[#0E6E36] flex items-center justify-between gap-2">
              <span>Режим просмотра без входа</span>
              <button
                type="button"
                onClick={logout}
                className="font-semibold inline-flex items-center gap-0.5 underline underline-offset-2"
              >
                <span>Войти</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {showTopHeader && (
          <header className="sticky top-0 z-30 bg-[#F2F4F7]/92 backdrop-blur-md px-4 pt-3 pb-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2.5 min-w-0 text-left group active:opacity-80 transition-opacity"
            >
              <div className="relative shrink-0">
                <div className="w-10 h-10 rounded-full bg-[#159E4C] text-white font-semibold text-[15px] flex items-center justify-center">
                  {user?.avatar_initials ?? 'А'}
                </div>
                {!offlineDemo && (
                  <span
                    title={
                      wsStatus === 'connected'
                        ? 'Подключено к терминалам в реальном времени'
                        : 'Подключение к серверу событий…'
                    }
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#F2F4F7] ${
                      wsStatus === 'connected' ? 'bg-[#16A34A]' : 'bg-[#F59E0B] animate-pulse'
                    }`}
                  />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-[#101828] leading-tight truncate flex items-center gap-0.5">
                  <span className="truncate">{user?.full_name ?? 'Алексей'}</span>
                  <ChevronRight className="w-4 h-4 text-[#667085] shrink-0 group-hover:text-[#159E4C] transition-colors" aria-hidden="true" />
                </p>
                <p className="text-[12px] text-[#526071] leading-tight truncate mt-0.5">
                  {user?.city_name ?? 'Якутск'}
                </p>
              </div>
            </button>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                aria-label={
                  unreadNotificationsCount > 0
                    ? `Уведомления: ${unreadNotificationsCount} непрочитанных`
                    : 'Уведомления'
                }
                className="relative w-10 h-10 rounded-full bg-white border border-black/[0.06] shadow-sm flex items-center justify-center text-[#101828] hover:bg-[#F8FAFC] active:scale-[0.96] transition"
              >
                <Bell className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-[#EF4444] ring-2 ring-white" />
                )}
              </button>
            </div>
          </header>
        )}

        <main
          className={`flex-1 flex flex-col ${
            isPathRoute
              ? 'h-dvh overflow-hidden'
              : isMapRoute
                ? 'px-4 pb-[calc(4.75rem+env(safe-area-inset-bottom))]'
                : isDetailRoute
                  ? 'px-4 pb-8'
                  : 'px-4 pb-24'
          }`}
        >
          {children}
        </main>

        {!isDetailRoute && (
          <nav
            aria-label="Основная навигация"
            className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 bg-white/95 backdrop-blur-lg border-t border-black/[0.06] px-2 pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
          >
            <div className="grid grid-cols-5 gap-1">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    `min-h-[46px] flex flex-col items-center justify-center gap-1 py-1 rounded-2xl transition-colors ${
                      isActive ? 'text-[#159E4C]' : 'text-[#667085] hover:text-[#101828]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`w-11 h-7 rounded-full flex items-center justify-center transition-colors ${
                          isActive ? 'bg-[#EAF7EF]' : 'bg-transparent'
                        }`}
                      >
                        <Icon
                          className="w-[19px] h-[19px]"
                          strokeWidth={isActive ? 2.2 : 1.8}
                          aria-hidden="true"
                        />
                      </span>
                      <span className="text-[10.5px] font-semibold leading-3">{label}</span>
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
