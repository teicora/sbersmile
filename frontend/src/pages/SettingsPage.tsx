import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, BellRing, ChevronRight, ShieldAlert, Trash2 } from 'lucide-react';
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
  sendLocalPreview,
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
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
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
    setPinlessLimit(limit);
    if (offlineDemo) return;
    setSaving(true);
    try {
      await api.updateUserSettings(userId, { pinless_limit_rub: limit });
      await refreshDashboard();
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
    setPushStatusMsg(null);
    if (offlineDemo) {
      setPushState('subscribed');
      setPushStatusMsg('Включено в демо-режиме');
      setPushBusy(false);
      return;
    }
    try {
      await api.updateUserSettings(userId, { shield_notifications_enabled: true });
      const res = await enablePush();
      setPushStatusMsg(res.message);
      if (res.ok) {
        setPushState('subscribed');
      } else if (notificationPermission() === 'denied') {
        setPushState('blocked');
      }
      await refreshDashboard();
    } catch (err) {
      setPushStatusMsg(err instanceof Error ? err.message : 'Не удалось подключить уведомления');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushStatusMsg(null);
    if (offlineDemo) {
      setPushState('unsubscribed');
      setPushStatusMsg('Уведомления отключены');
      setPushBusy(false);
      return;
    }
    try {
      await api.updateUserSettings(userId, { shield_notifications_enabled: false });
      const res = await disablePush();
      setPushStatusMsg(res.message);
      setPushState('unsubscribed');
      await refreshDashboard();
    } catch (err) {
      setPushStatusMsg(err instanceof Error ? err.message : 'Не удалось отключить уведомления');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    try {
      await sendLocalPreview(
        'СберУлыбка · Проверка',
        'Так придёт уведомление после оплаты улыбкой на кассе (+15 Лучиков)',
      );
      setPushStatusMsg('Тестовое уведомление отправлено');
    } catch {
      setPushStatusMsg('Браузер заблокировал локальное уведомление');
    }
  };

  const handleReminderToggle = async (next: boolean) => {
    setStreakReminder(next);
    try {
      localStorage.setItem('sbersmile_v2_streak_reminder', String(next));
    } catch {
      // ignore
    }
    if (offlineDemo) return;
    try {
      await api.updateUserPreferences(userId, { streak_reminder_sunday: next });
    } catch {
      return;
    }
  };

  const handleSelectCard = async (card: string) => {
    setSelectedCard(card);
    setCardModalOpen(false);
    if (offlineDemo) return;
    try {
      await api.updateUserPreferences(userId, { selected_card_mask: card });
    } catch {
      return;
    }
  };

  const handleRevokeBiometrics = async () => {
    if (revoking || offlineDemo) return;
    setRevoking(true);
    try {
      await api.revokeBiometrics(userId);
      setRevokeConfirm(false);
      await refreshDashboard();
    } finally {
      setRevoking(false);
    }
  };

  const hasBioRecord =
    user && (user.has_biometry || user.biometrics_status !== 'none');

  return (
    <div className="space-y-4 pt-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6EDF3] text-[13px] font-semibold text-[#08A652] active:scale-[0.97] transition"
        >
          ‹ Назад
        </button>
        <h1 className="text-[17px] font-bold text-[#0F172A]">Настройки</h1>
        <div className="w-[68px]" />
      </div>

      {/* Section: Оплата улыбкой */}
      <section className="space-y-2.5">
        <h2 className="text-[12px] font-semibold text-[#64748B] px-1">Оплата улыбкой</h2>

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
                  Отключить биометрию? Её можно будет подключить снова в гайде.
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

      {/* Section: Уведомления (full 5-state Web Push) */}
      <section className="space-y-2.5">
        <h2 className="text-[12px] font-semibold text-[#64748B] px-1">Уведомления</h2>

        <div className="sber-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  pushState === 'subscribed'
                    ? 'bg-[#E6F9EE] text-[#08A652]'
                    : pushState === 'blocked'
                      ? 'bg-[#FEF2F2] text-[#DC2626]'
                      : 'bg-[#F4F7F9] text-[#64748B]'
                }`}
              >
                {pushState === 'subscribed' ? (
                  <BellRing className="w-4 h-4" />
                ) : pushState === 'blocked' || pushState === 'unsupported' ? (
                  <BellOff className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[#0F172A]">Пуши после оплаты</p>
                <p className="text-[12px] text-[#64748B] mt-0.5 leading-4">
                  {pushState === 'loading' && 'Проверяем статус уведомлений…'}
                  {pushState === 'subscribed' && 'Активны на этом устройстве'}
                  {pushState === 'unsubscribed' && 'Мгновенное уведомление после улыбки на кассе'}
                  {pushState === 'blocked' && 'Заблокированы в настройках браузера'}
                  {pushState === 'unsupported' &&
                    'Доступны только по HTTPS или на localhost в современном браузере'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {pushState === 'unsubscribed' && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleEnablePush()}
                className="px-4 py-2 rounded-full bg-[#08A652] text-white text-[12px] font-bold active:scale-[0.97] transition"
              >
                {pushBusy ? 'Подключаем…' : 'Включить push'}
              </button>
            )}
            {pushState === 'subscribed' && (
              <>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleTestPush()}
                  className="px-3.5 py-2 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[12px] font-bold active:scale-[0.97] transition"
                >
                  Проверить уведомление
                </button>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleDisablePush()}
                  className="px-3.5 py-2 rounded-full bg-[#F1F5F9] text-[#475569] text-[12px] font-semibold"
                >
                  {pushBusy ? 'Отключаем…' : 'Отключить'}
                </button>
              </>
            )}
            {pushState === 'blocked' && (
              <p className="text-[11px] text-[#B45309] inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                Разрешите уведомления в иконке замка в адресной строке браузера
              </p>
            )}
          </div>

          {pushStatusMsg && (
            <p className="text-[11px] font-medium text-[#067A3C]">{pushStatusMsg}</p>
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
            {storedPhone && <p className="text-[#64748B] mt-0.5">{storedPhone}</p>}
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
