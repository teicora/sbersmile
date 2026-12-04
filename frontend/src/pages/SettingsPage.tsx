import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, BellRing, ChevronLeft, ChevronRight, ShieldAlert, Trash2 } from 'lucide-react';
import { Chip } from '../components/ui/Chip';
import { SettingToggleRow } from '../components/ui/SettingToggleRow';
import { useApp } from '../context/AppContext';
import { api, getStoredUsername, keycloakAuth } from '../services/api';
import {
  currentSubscription,
  disablePush,
  enablePush,
  notificationPermission,
  pushSupport,
} from '../services/push';
import type { UserSummary } from '../types/api';

const PINLESS_LIMITS = [500, 1000, 3000] as const;
type PushState = 'loading' | 'unsupported' | 'blocked' | 'unsubscribed' | 'subscribed';

export function SettingsPage() {
  const { userId, setUserId, dashboard, offlineDemo, wsStatus, refreshDashboard, logout } =
    useApp();
  const navigate = useNavigate();

  const user = dashboard?.user;

  const [pinlessLimit, setPinlessLimit] = useState<number>(user?.pinless_limit_rub ?? 1000);
  const [paused, setPaused] = useState<boolean>(user?.biometrics_status === 'paused');
  const [pushState, setPushState] = useState<PushState>('loading');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [streakReminder, setStreakReminder] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sbersmile_v2_streak_reminder') !== 'false';
    } catch {
      return true;
    }
  });
  const [saving, setSaving] = useState(false);
  const [revokeConfirm, setRevokeConfirm] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [demoUsers, setDemoUsers] = useState<UserSummary[]>([]);
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState('СберКарта МИР •• 4812');
  const [availableCards, setAvailableCards] = useState<string[]>([
    'СберКарта МИР •• 4812',
    'СберКарта Travel •• 9034',
    'Молодёжная МИР •• 1176',
  ]);

  const storedPhone = getStoredUsername();

  useEffect(() => {
    if (user) {
      setPinlessLimit(user.pinless_limit_rub);
      setPaused(user.biometrics_status === 'paused');
    }
  }, [user]);

  useEffect(() => {
    if (offlineDemo) {
      setPushState('unsubscribed');
      return;
    }

    const { supported, secure } = pushSupport();
    if (!supported || !secure) {
      setPushState('unsupported');
    } else if (notificationPermission() === 'denied') {
      setPushState('blocked');
    } else {
      currentSubscription()
        .then((sub) => setPushState(sub ? 'subscribed' : 'unsubscribed'))
        .catch(() => setPushState('unsubscribed'));
    }

    api
      .getUserPreferences(userId)
      .then((prefs) => {
        setStreakReminder(prefs.streak_reminder_sunday);
        setSelectedCard(prefs.selected_card_mask);
        if (prefs.available_cards.length > 0) setAvailableCards(prefs.available_cards);
      })
      .catch(() => undefined);

    if (!keycloakAuth.enabled()) {
      api
        .getDemoUsers()
        .then(setDemoUsers)
        .catch(() => undefined);
    }
  }, [offlineDemo, userId]);

  const handleLimitChange = async (limit: number) => {
    const previous = pinlessLimit;
    setPinlessLimit(limit);
    if (offlineDemo) return;
    setSaving(true);
    try {
      await api.updateUserSettings(userId, { pinless_limit_rub: limit });
      await refreshDashboard();
    } catch {
      setPinlessLimit(previous);
    } finally {
      setSaving(false);
    }
  };

  const handlePauseToggle = async (next: boolean) => {
    setPaused(next);
    if (offlineDemo) return;
    setSaving(true);
    try {
      await api.updateUserSettings(userId, {
        biometrics_status: next ? 'paused' : 'active',
      });
      await refreshDashboard();
    } catch {
      setPaused(!next);
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushError(null);
    if (offlineDemo) {
      setPushState('subscribed');
      setPushBusy(false);
      return;
    }
    try {
      const res = await enablePush();
      if (res.ok) {
        setPushState('subscribed');
        await api.updateUserSettings(userId, { shield_notifications_enabled: true });
        await refreshDashboard();
      } else {
        if (notificationPermission() === 'denied') {
          setPushState('blocked');
        } else {
          setPushError(res.message);
        }
      }
    } catch (err) {
      setPushError(err instanceof Error ? err.message : 'Не удалось подключить уведомления');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushError(null);
    if (offlineDemo) {
      setPushState('unsubscribed');
      setPushBusy(false);
      return;
    }
    try {
      await disablePush();
      await api.updateUserSettings(userId, { shield_notifications_enabled: false });
      setPushState('unsubscribed');
      await refreshDashboard();
    } catch (err) {
      setPushError(err instanceof Error ? err.message : 'Не удалось отключить уведомления');
    } finally {
      setPushBusy(false);
    }
  };

  const handlePushToggle = (next: boolean) => {
    if (next) {
      void handleEnablePush();
    } else {
      void handleDisablePush();
    }
  };

  const handleReminderToggle = async (next: boolean) => {
    const previous = streakReminder;
    setStreakReminder(next);
    if (offlineDemo) {
      try {
        localStorage.setItem('sbersmile_v2_streak_reminder', String(next));
      } catch {
      }
      return;
    }
    try {
      await api.updateUserPreferences(userId, { streak_reminder_sunday: next });
      try {
        localStorage.setItem('sbersmile_v2_streak_reminder', String(next));
      } catch {
      }
    } catch {
      setStreakReminder(previous);
    }
  };

  const handleSelectCard = async (card: string) => {
    const previous = selectedCard;
    setSelectedCard(card);
    setCardModalOpen(false);
    if (offlineDemo) return;
    try {
      await api.updateUserPreferences(userId, { selected_card_mask: card });
    } catch {
      setSelectedCard(previous);
    }
  };

  const handleRevokeBiometrics = async () => {
    if (revoking || offlineDemo) return;
    setRevoking(true);
    try {
      await api.revokeBiometrics(userId);
      setRevokeConfirm(false);
      await refreshDashboard();
    } catch {
      setRevokeConfirm(false);
    } finally {
      setRevoking(false);
    }
  };

  const hasBioRecord =
    user && (user.has_biometry || user.biometrics_status !== 'none');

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
        <h1 className="text-[17px] font-bold text-[#101828]">Настройки</h1>
        <div className="w-10" />
      </div>

      <section className="space-y-2.5">
        <h2 className="text-[12.5px] font-semibold text-[#526071] px-1">Оплата улыбкой</h2>

        <div className="sber-card p-4 space-y-3">
          <div>
            <p className="text-[14px] font-semibold text-[#0F172A]">Лимит без ПИН-кода</p>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Выше этой суммы терминал попросит подтвердить кодом
            </p>
          </div>
          <div className="flex gap-2">
            {PINLESS_LIMITS.map((val) => (
              <Chip
                key={val}
                variant={pinlessLimit === val ? 'active' : 'default'}
                disabled={saving}
                onClick={() => void handleLimitChange(val)}
              >
                {val.toLocaleString('ru-RU')} ₽
              </Chip>
            ))}
          </div>
        </div>

        <SettingToggleRow
          title="Пауза оплаты по лицу"
          subtitle="Временно отключить на всех терминалах"
          checked={paused}
          disabled={saving || !user?.has_biometry}
          onChange={(next) => void handlePauseToggle(next)}
        />

        {hasBioRecord && !offlineDemo && (
          <div className="sber-card p-4 space-y-2.5">
            {!revokeConfirm ? (
              <button
                type="button"
                onClick={() => setRevokeConfirm(true)}
                className="w-full flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Trash2 className="w-4 h-4 text-[#DC2626] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#DC2626]">
                      Отозвать биометрию
                    </p>
                    <p className="text-[12px] text-[#64748B] mt-0.5">
                      Удалить привязку ЕБС и отключить оплату улыбкой
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
              </button>
            ) : (
              <div className="space-y-2.5">
                <p className="text-[13px] font-semibold text-[#0F172A]">
                  Отключить биометрию? Её можно будет подключить снова в разделе «Подключение оплаты улыбкой».
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={() => void handleRevokeBiometrics()}
                    className="flex-1 py-2.5 rounded-full bg-[#DC2626] text-white text-[13px] font-semibold active:scale-[0.98] transition"
                  >
                    {revoking ? 'Отзываем…' : 'Да, отозвать'}
                  </button>
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={() => setRevokeConfirm(false)}
                    className="flex-1 py-2.5 rounded-full bg-[#F1F5F9] text-[#0F172A] text-[13px] font-semibold"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section: Уведомления */}
      <section className="space-y-2.5">
        <h2 className="text-[12.5px] font-semibold text-[#526071] px-1">Уведомления</h2>

        <div className="sber-card px-4 py-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                  pushState === 'subscribed'
                    ? 'bg-[#EAF7EF] text-[#159E4C]'
                    : pushState === 'blocked'
                      ? 'bg-[#FEF2F2] text-[#DC2626]'
                      : 'bg-[#F2F4F7] text-[#64748B]'
                }`}
              >
                {pushState === 'subscribed' ? (
                  <BellRing className="w-[18px] h-[18px]" aria-hidden="true" />
                ) : pushState === 'blocked' || pushState === 'unsupported' ? (
                  <BellOff className="w-[18px] h-[18px]" aria-hidden="true" />
                ) : (
                  <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold text-[#101828] leading-5">
                  Push-уведомления
                </p>
                {(pushBusy ||
                  pushState === 'loading' ||
                  pushState === 'blocked' ||
                  pushState === 'unsupported') && (
                  <p className="text-[12.5px] text-[#526071] leading-4 mt-0.5">
                    {pushBusy
                      ? pushState === 'subscribed'
                        ? 'Отключаем…'
                        : 'Подключаем…'
                      : pushState === 'loading'
                        ? 'Проверяем статус…'
                        : pushState === 'blocked'
                          ? 'Заблокированы в настройках браузера'
                          : 'Доступны по HTTPS или на localhost'}
                  </p>
                )}
              </div>
            </div>

            {(pushState === 'subscribed' ||
              pushState === 'unsubscribed' ||
              pushState === 'loading') && (
              <button
                type="button"
                role="switch"
                aria-label="Push-уведомления"
                aria-checked={pushState === 'subscribed'}
                disabled={pushBusy || pushState === 'loading'}
                onClick={() => handlePushToggle(pushState !== 'subscribed')}
                className={`relative w-[50px] h-[30px] rounded-full transition-colors duration-150 shrink-0 disabled:opacity-50 ${
                  pushState === 'subscribed' ? 'bg-[#159E4C]' : 'bg-[#D0D7E0]'
                }`}
              >
                <span
                  className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                    pushState === 'subscribed' ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            )}
          </div>

          {pushState === 'blocked' && (
            <p className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[11.5px] text-[#B45309] flex items-start gap-2 leading-4">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Разрешите уведомления в иконке замка в адресной строке браузера</span>
            </p>
          )}

          {pushError && (
            <p className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-[12px] font-medium text-[#DC2626] leading-4">
              {pushError}
            </p>
          )}
        </div>

        <SettingToggleRow
          title="Напоминание о стрике"
          subtitle="В воскресенье, если за неделю не было улыбки"
          checked={streakReminder}
          onChange={(next) => void handleReminderToggle(next)}
        />
      </section>

      {/* Section: Аккаунт */}
      <section className="space-y-2.5">
        <h2 className="text-[12px] font-semibold text-[#64748B] px-1">Аккаунт</h2>

        <div className="sber-card px-4 py-3 flex items-center justify-between gap-2 text-[12px]">
          <div className="min-w-0">
            <p className="font-semibold text-[#0F172A] truncate">
              {user?.full_name ?? 'Пользователь'} · ID #{userId}
            </p>
            {(user?.phone || storedPhone) && (
              <p className="text-[#64748B] mt-0.5">{user?.phone || storedPhone}</p>
            )}
          </div>
          {!offlineDemo && (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                wsStatus === 'connected'
                  ? 'bg-[#E6F9EE] text-[#067A3C]'
                  : 'bg-[#FEF3C7] text-[#B45309]'
              }`}
            >
              {wsStatus === 'connected' ? 'Онлайн' : 'Подключение…'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCardModalOpen((v) => !v)}
          className="w-full sber-card px-4 py-3.5 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition"
        >
          <div>
            <p className="text-[14px] font-semibold text-[#0F172A]">Карта списания</p>
            <p className="text-[12px] text-[#64748B] mt-0.5">{selectedCard}</p>
          </div>
          <ChevronRight className="w-5 h-5 text-[#94A3B8]" />
        </button>

        {cardModalOpen && (
          <div className="sber-card p-3 space-y-1.5">
            {availableCards.map((card) => {
              const active = card === selectedCard;
              return (
                <button
                  key={card}
                  type="button"
                  onClick={() => void handleSelectCard(card)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-left text-[13px] font-semibold flex items-center justify-between transition ${
                    active
                      ? 'bg-[#E6F9EE] text-[#067A3C]'
                      : 'hover:bg-[#F4F7F9] text-[#0F172A]'
                  }`}
                >
                  <span>{card}</span>
                  {active && <span>Выбрана</span>}
                </button>
              );
            })}
          </div>
        )}

        {demoUsers.length > 1 && (
          <div className="sber-card p-4 space-y-2">
            <p className="text-[13px] font-semibold text-[#0F172A]">Демо-профиль (dev)</p>
            <div className="flex gap-2 flex-wrap">
              {demoUsers.map((u) => (
                <Chip
                  key={u.id}
                  variant={u.id === userId ? 'active' : 'default'}
                  onClick={() => setUserId(u.id)}
                >
                  {u.full_name}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={logout}
          className="w-full sber-card px-4 py-3.5 text-center text-[14px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] active:scale-[0.99] transition"
        >
          Выйти из аккаунта
        </button>
      </section>
    </div>
  );
}
