import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BellOff,
  BellRing,
  CheckCheck,
  ChevronLeft,
  Gift,
  Smile,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useApp, type NotificationKind } from '../context/AppContext';

function NotificationIcon({ kind }: { kind: NotificationKind }) {
  if (kind === 'push') {
    return (
      <span className="w-10 h-10 rounded-full bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center shrink-0">
        <BellRing className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'payment') {
    return (
      <span className="w-10 h-10 rounded-full bg-[#EAF7EF] text-[#159E4C] flex items-center justify-center shrink-0">
        <Smile className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'reward') {
    return (
      <span className="w-10 h-10 rounded-full bg-[#FEF6E6] text-[#D97706] flex items-center justify-center shrink-0">
        <Gift className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'achievement') {
    return (
      <span className="w-10 h-10 rounded-full bg-[#FEF6E6] text-[#B45309] flex items-center justify-center shrink-0">
        <Trophy className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'warning') {
    return (
      <span className="w-10 h-10 rounded-full bg-[#FFEDD5] text-[#C2410C] flex items-center justify-center shrink-0">
        <AlertTriangle className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="w-10 h-10 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
      <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
    </span>
  );
}

function formatNotifTime(iso: string): string {
  try {
    const d = new Date(iso);
    const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMin < 1) return 'Только что';
    if (diffMin < 60) return `${diffMin} мин назад`;
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    if (isToday) return `Сегодня, ${time}`;
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  } catch {
    return 'Недавно';
  }
}

export function NotificationsPage() {
  const {
    notifications,
    unreadNotificationsCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();
  const navigate = useNavigate();

  return (
    <div className="space-y-4 pt-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Назад"
          className="w-10 h-10 rounded-full bg-white border border-black/[0.07] shadow-sm flex items-center justify-center text-[#101828] active:scale-[0.96] transition"
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <h1 className="text-[17px] font-bold text-[#101828]">Уведомления</h1>
        <div className="w-10" />
      </div>

      {unreadNotificationsCount > 0 && (
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-[12.5px] font-semibold text-[#526071] tabular-nums">
            Непрочитанных: {unreadNotificationsCount}
          </span>
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#159E4C] hover:text-[#0E6E36] active:opacity-75 transition"
          >
            <CheckCheck className="w-4 h-4" aria-hidden="true" />
            <span>Прочитать все</span>
          </button>
        </div>
      )}

      {notifications.length === 0 ? (
        <div className="sber-card p-8 text-center space-y-2.5">
          <span className="w-12 h-12 rounded-full bg-[#F2F4F7] text-[#667085] flex items-center justify-center mx-auto">
            <BellOff className="w-5 h-5" aria-hidden="true" />
          </span>
          <p className="text-[15px] font-bold text-[#101828]">Пока нет уведомлений</p>
          <p className="text-[13px] text-[#526071] leading-5">
            Здесь появятся начисления Лучиков, призы и важные события по серии улыбок
          </p>
        </div>
      ) : (
        <div className="sber-grouped divide-y divide-[#EFF2F6]">
          {notifications.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                markNotificationRead(item.id);
                if (item.route) navigate(item.route);
              }}
              className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors ${
                item.read ? 'bg-white hover:bg-[#FAFBFD]' : 'bg-[#F5FBF7] hover:bg-[#EDF8F1]'
              }`}
            >
              <NotificationIcon kind={item.kind} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[14px] font-semibold text-[#101828] leading-5">
                    {item.title}
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <span className="text-[11px] text-[#667085] whitespace-nowrap">
                      {formatNotifTime(item.createdAt)}
                    </span>
                    {!item.read && (
                      <span
                        aria-label="Непрочитано"
                        className="w-2 h-2 rounded-full bg-[#EF4444] shrink-0"
                      />
                    )}
                  </div>
                </div>
                <p className="text-[12.5px] text-[#526071] leading-4 mt-1">{item.body}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
