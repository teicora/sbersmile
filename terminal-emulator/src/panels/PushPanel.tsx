import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import { adminApi, type AdminUser, type PushSendResult, type PushStat } from '../api';
import { ClientSelector } from '../components/ClientSelector';
import { AdminButton } from '../components/ui/AdminButton';
import { PanelHeader } from '../components/ui/PanelHeader';

interface Props {
  token: string | null;
  users: AdminUser[];
  selectedUserId: number | null;
  onSelectUser: (userId: number) => void;
  onSent: () => void;
  onUnauthorized: (error: unknown) => void;
}

const TEMPLATES = [
  {
    label: 'Награда',
    title: 'Вам доступна награда',
    body: 'Хватит Лучиков на заморозку серии — заберите её в разделе «Лучики».',
    url: '/rewards',
  },
  {
    label: 'Серия под угрозой',
    title: 'Серия улыбок под угрозой',
    body: 'До конца недели осталось немного времени. Оплатите улыбкой, чтобы сохранить множитель.',
    url: '/',
  },
  {
    label: 'Добро',
    title: 'Спасибо за доброе округление',
    body: 'В этом месяце банк направил ваши округления в выбранный фонд «СберВместе».',
    url: '/charity',
  },
];

export function PushPanel({
  token,
  users,
  selectedUserId,
  onSelectUser,
  onSent,
  onUnauthorized,
}: Props) {
  const [recipient, setRecipient] = useState<'all' | number>('all');
  const [title, setTitle] = useState(TEMPLATES[0].title);
  const [body, setBody] = useState(TEMPLATES[0].body);
  const [url, setUrl] = useState(TEMPLATES[0].url);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PushSendResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<PushStat[]>([]);
  const [history, setHistory] = useState<
    { id: string; title: string; target: string; sent: number; failed: number; at: string }[]
  >([]);

  const loadStats = useCallback(async () => {
    if (!token) return;
    try {
      setStats(await adminApi.pushStats(token));
    } catch (err) {
      onUnauthorized(err);
      setStats([]);
    }
  }, [token, onUnauthorized]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (selectedUserId !== null) {
      setRecipient(selectedUserId);
    }
  }, [selectedUserId]);

  const handleRecipientChange = (next: number | 'all') => {
    setRecipient(next);
    if (typeof next === 'number') {
      onSelectUser(next);
    }
  };

  const applyTemplate = (template: (typeof TEMPLATES)[number]) => {
    setTitle(template.title);
    setBody(template.body);
    setUrl(template.url);
    setResult(null);
    setError(null);
  };

  const send = async () => {
    if (!token || busy) return;
    if (!title.trim() || !body.trim()) {
      setError('Заполните заголовок и текст уведомления');
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const userId = recipient === 'all' ? null : Number(recipient);
      const response = await adminApi.sendPush(token, {
        user_id: userId,
        title: title.trim(),
        body: body.trim(),
        url: url.trim() || null,
      });
      setResult(response);
      const targetName =
        userId === null
          ? 'все подписчики'
          : users.find((user) => user.id === userId)?.full_name ?? `ID ${userId}`;
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          title: title.trim(),
          target: targetName,
          sent: response.sent,
          failed: response.failed,
          at: new Date().toLocaleTimeString('ru-RU'),
        },
        ...prev,
      ]);
      await loadStats();
      onSent();
    } catch (sendError) {
      onUnauthorized(sendError);
      setError(
        sendError instanceof Error ? sendError.message : 'Не удалось отправить уведомление',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <section className="xl:col-span-7 sber-card p-5 space-y-4">
        <PanelHeader
          icon={BellRing}
          tone="info"
          title="Push-уведомления"
        />

        <div className="space-y-1.5">
          <span className="text-[12.5px] font-medium text-[#526071]">Шаблоны</span>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((template) => (
              <button
                key={template.label}
                type="button"
                onClick={() => applyTemplate(template)}
                className="px-3 py-1.5 rounded-full bg-[#F6F8FA] border border-[#E2E7EE] text-[12px] font-semibold text-[#344054] hover:border-[#159E4C] hover:text-[#101828] transition"
              >
                {template.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[12.5px] font-medium text-[#526071]">Получатель</span>
          <ClientSelector
            variant="pills"
            users={users}
            value={recipient}
            onChange={handleRecipientChange}
            allowAll
            allLabel="Все"
            renderMeta={(user) => `${user.push_subscriptions} устр.`}
          />
        </div>

        <label className="block space-y-1.5">
          <span className="text-[12.5px] font-medium text-[#526071]">Заголовок</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            className="w-full px-3.5 py-2.5 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[14px] text-[#101828] focus:bg-white focus:border-[#159E4C] focus:outline-none transition-colors"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-[12.5px] font-medium text-[#526071]">Текст</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={240}
            rows={3}
            className="w-full px-3.5 py-2.5 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[14px] text-[#101828] focus:bg-white focus:border-[#159E4C] focus:outline-none resize-none transition-colors"
          />
          <span className="text-[11px] text-[#667085] tabular-nums">{body.length} / 240</span>
        </label>

        <label className="block space-y-1.5">
          <span className="text-[12.5px] font-medium text-[#526071]">Ссылка</span>
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="/rewards"
            className="w-full px-3.5 py-2.5 rounded-[14px] bg-[#F6F8FA] border border-[#E2E7EE] text-[14px] text-[#101828] focus:bg-white focus:border-[#159E4C] focus:outline-none transition-colors"
          />
        </label>

        <AdminButton
          loading={busy}
          loadingText="Отправляем…"
          disabled={!token}
          onClick={() => void send()}
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>Отправить</span>
        </AdminButton>

        {result && (
          <div className="rounded-[14px] bg-[#EAF7EF] border border-[#C6EBD4] px-3.5 py-2.5 text-[13px] font-semibold text-[#0E6E36] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Доставлено: {result.sent} из {result.subscriptions}
              {result.failed > 0 ? `, ошибок: ${result.failed}` : ''}
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-[14px] bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-[13px] font-medium text-[#B91C1C] flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      <section className="xl:col-span-5 space-y-4">
        <div className="sber-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14.5px] font-bold text-[#101828]">Подписки</h3>
            <button
              type="button"
              onClick={() => void loadStats()}
              className="text-[12px] font-semibold text-[#526071] hover:text-[#101828] inline-flex items-center gap-1 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Обновить</span>
            </button>
          </div>

          {stats.length === 0 ? (
            <p className="text-[12.5px] text-[#526071] leading-5">Подписок пока нет</p>
          ) : (
            <div className="rounded-[16px] border border-[#E6EAF0] overflow-hidden divide-y divide-[#EFF2F6]">
              {stats.map((row) => (
                <div
                  key={row.user_id}
                  className="bg-white px-3.5 py-2.5 flex items-center justify-between text-[12.5px] gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#101828] truncate">{row.full_name}</p>
                    <p className="text-[#526071] text-[11.5px]">{row.phone}</p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold tabular-nums ${
                      row.active > 0
                        ? 'bg-[#EAF7EF] text-[#0E6E36]'
                        : 'bg-[#F2F4F7] text-[#526071]'
                    }`}
                  >
                    {row.active} / {row.total}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sber-card p-4 sm:p-5 space-y-3">
          <h3 className="text-[14.5px] font-bold text-[#101828]">Журнал отправок</h3>
          {history.length === 0 ? (
            <p className="text-[12.5px] text-[#526071]">Отправок пока нет</p>
          ) : (
            <div className="rounded-[16px] border border-[#E6EAF0] overflow-hidden divide-y divide-[#EFF2F6]">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="bg-white px-3.5 py-2.5 text-[12.5px] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#101828] truncate">{item.title}</span>
                    <span className="text-[#667085] font-mono text-[11.5px] shrink-0">
                      {item.at}
                    </span>
                  </div>
                  <p className="text-[#526071] text-[12px]">
                    {item.target} — доставлено {item.sent}
                    {item.failed > 0 ? `, ошибок: ${item.failed}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
