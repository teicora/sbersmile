import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import { adminApi, type AdminUser, type PushSendResult, type PushStat } from '../api';

interface Props {
  token: string | null;
  users: AdminUser[];
  selectedUserId: number | null;
  onSent: () => void;
  onUnauthorized: (error: unknown) => void;
}

const TEMPLATES = [
  {
    label: 'Награда',
    title: 'Вам доступна награда 🎁',
    body: 'Хватит Лучиков на «Заморозку стрика» — заберите в «Лукошке», пока она не ушла.',
    url: '/rewards',
  },
  {
    label: 'Стрик',
    title: 'Стрик под угрозой ⏳',
    body: 'До конца дня осталось 3 часа. Оплатите улыбкой, чтобы сохранить серию.',
    url: '/',
  },
  {
    label: 'Добро',
    title: 'Спасибо за доброе округление ❤️',
    body: 'В этом месяце вы округлили 73 ₽ — они уже ушли в «Приют для животных Якутии».',
    url: '/charity',
  },
];

export function PushPanel({ token, users, selectedUserId, onSent, onUnauthorized }: Props) {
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

  const activeTotal = stats.reduce((sum, row) => sum + row.active, 0);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <section className="xl:col-span-7 rounded-3xl bg-[#101824] border border-white/10 p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center text-[#38BDF8]">
            <BellRing className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white">Отправка push-уведомления</h2>
            <p className="text-[11px] text-slate-400">
              Web Push через VAPID: приходит даже при закрытом приложении
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {TEMPLATES.map((template) => (
            <button
              key={template.label}
              type="button"
              onClick={() => applyTemplate(template)}
              className="px-3 py-1.5 rounded-full bg-[#070B12] border border-white/10 text-[11px] font-semibold text-slate-300 hover:border-[#38BDF8]/40 hover:text-white"
            >
              {template.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Получатель
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setRecipient('all')}
              className={`px-3 py-2 rounded-2xl border text-xs font-bold inline-flex items-center gap-1.5 ${
                recipient === 'all'
                  ? 'bg-[#2CE651]/15 border-[#2CE651] text-[#2CE651]'
                  : 'bg-[#070B12] border-white/10 text-slate-300'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Все подписчики ({activeTotal})
            </button>
            {users.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => setRecipient(user.id)}
                className={`px-3 py-2 rounded-2xl border text-xs font-bold ${
                  recipient === user.id
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                    : 'bg-[#070B12] border-white/10 text-slate-300'
                }`}
              >
                {user.full_name} · {user.push_subscriptions} устр.
              </button>
            ))}
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Заголовок
          </span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            className="w-full px-3.5 py-2.5 rounded-2xl bg-[#070B12] border border-white/15 text-sm text-white focus:border-[#38BDF8] focus:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Текст</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={240}
            rows={3}
            className="w-full px-3.5 py-2.5 rounded-2xl bg-[#070B12] border border-white/15 text-sm text-white focus:border-[#38BDF8] focus:outline-none resize-none"
          />
          <span className="text-[10px] text-slate-500">{body.length}/240</span>
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Куда открыть по нажатию
          </span>
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="/rewards"
            className="w-full px-3.5 py-2.5 rounded-2xl bg-[#070B12] border border-white/15 text-sm text-white focus:border-[#38BDF8] focus:outline-none"
          />
        </label>

        <button
          type="button"
          onClick={() => void send()}
          disabled={busy || !token}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] font-black text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Отправить push
        </button>

        {result && (
          <div className="rounded-2xl bg-[#2CE651]/10 border border-[#2CE651]/30 px-3.5 py-2.5 text-xs text-[#2CE651] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Доставлено: {result.sent} из {result.subscriptions}
            {result.failed > 0 && <span className="text-amber-300">· ошибок {result.failed}</span>}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
            <XCircle className="w-4 h-4" />
            {error}
          </div>
        )}
      </section>

      <section className="xl:col-span-5 space-y-4">
        <div className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white">Подписки устройств</h3>
            <button
              type="button"
              onClick={() => void loadStats()}
              className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Обновить
            </button>
          </div>

          {stats.length === 0 ? (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Пока нет подписок. Откройте PWA на этом устройстве → «Профиль» → включите
              «Push-уведомления».
            </p>
          ) : (
            <div className="space-y-1.5">
              {stats.map((row) => (
                <div
                  key={row.user_id}
                  className="rounded-xl bg-[#070B12] border border-white/10 px-3 py-2 flex items-center justify-between text-[11px]"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{row.full_name}</p>
                    <p className="text-slate-400">{row.phone}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold ${
                      row.active > 0
                        ? 'bg-[#2CE651]/15 text-[#2CE651]'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {row.active} / {row.total}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-3xl bg-[#101824] border border-white/10 p-4 space-y-2">
          <h3 className="text-xs font-bold text-white">Журнал отправок</h3>
          {history.length === 0 ? (
            <p className="text-[11px] text-slate-400">Отправок ещё не было.</p>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#070B12] border border-white/10 px-3 py-2 text-[11px] space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white truncate">{item.title}</span>
                  <span className="text-slate-500 font-mono">{item.at}</span>
                </div>
                <p className="text-slate-400">
                  {item.target} · доставлено {item.sent}
                  {item.failed > 0 ? ` · ошибок ${item.failed}` : ''}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
