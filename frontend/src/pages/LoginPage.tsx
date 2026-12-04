import { useState, type FormEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import { PhoneInput } from '../components/ui/PhoneInput';
import { SberButton } from '../components/ui/SberButton';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { isCompleteRuPhone, normalizePhone } from '../utils/phone';

type Tab = 'login' | 'register';

const SBER_ID_UNAVAILABLE = 'Вход по СберID скоро появится. Сейчас используйте телефон и пароль.';

export function LoginPage() {
  const { login, register, enterOfflineDemo } = useApp();
  const [tab, setTab] = useState<Tab>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regFirstName, setRegFirstName] = useState('');
  const [regLastName, setRegLastName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordRepeat, setRegPasswordRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchTab = (value: Tab) => {
    setTab(value);
    setError(null);
    setNotice(null);
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(normalizePhone(username), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (regPassword !== regPasswordRepeat) {
      setError('Пароли не совпадают');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await api.register(
        normalizePhone(regPhone),
        regPassword,
        regFirstName.trim(),
        regLastName.trim(),
      );
      if (data.access_token) {
        setNotice(null);
        await register();
      } else {
        setNotice('Аккаунт создан — войдите с вашим телефоном и паролем');
        setTab('login');
        setUsername(regPhone.trim());
        setRegPassword('');
        setRegPasswordRepeat('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось зарегистрироваться');
    } finally {
      setBusy(false);
    }
  };

  const handleSberId = () => {
    setError(SBER_ID_UNAVAILABLE);
    setNotice(null);
  };

  return (
    <div className="min-h-dvh bg-[#F2F4F7] text-[#101828] flex flex-col items-center justify-center px-5 py-8">
      <div className="w-full max-w-[390px] space-y-5">
        <div className="text-center space-y-1.5">
          <SberKot mood="happy" className="w-20 h-20 mx-auto" />
          <h1 className="text-[24px] font-bold tracking-tight text-[#101828]">СберУлыбка</h1>
          <p className="text-[13.5px] text-[#526071] leading-5">
            Копите Лучики за оплату улыбкой и помогайте фондам
          </p>
        </div>

        <div className="grid grid-cols-2 bg-[#E5E9EF] rounded-[14px] p-1">
          {(['login', 'register'] as Tab[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => switchTab(value)}
              className={`rounded-[10px] py-2 text-[13.5px] font-semibold transition-all ${
                tab === value
                  ? 'bg-white text-[#101828] shadow-sm'
                  : 'text-[#526071] hover:text-[#101828]'
              }`}
            >
              {value === 'login' ? 'Вход' : 'Регистрация'}
            </button>
          ))}
        </div>

        {tab === 'login' ? (
          <form key="login" onSubmit={handleLogin} className="sber-card p-5 space-y-3.5">
            <label className="block">
              <span className="text-[12px] font-medium text-[#64748B]">Телефон</span>
              <PhoneInput
                value={username}
                onChange={setUsername}
                autoComplete="username"
                placeholder="(914) 000-00-01"
              />
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-[#64748B]">Пароль</span>
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                className="mt-1 w-full bg-[#F4F7F9] border border-[#E6EDF3] rounded-xl px-3.5 py-3 text-[15px] outline-none focus:border-[#08A652]"
              />
            </label>

            {error && (
              <p className="text-[13px] text-[#DC2626] bg-[#FEF2F2] rounded-xl px-3.5 py-2.5">
                {error}
              </p>
            )}
            {notice && (
              <p className="text-[13px] text-[#067A3C] bg-[#E6F9EE] rounded-xl px-3.5 py-2.5">
                {notice}
              </p>
            )}

            <SberButton
              type="submit"
              loading={busy}
              disabled={!isCompleteRuPhone(username) || !password}
            >
              Войти
            </SberButton>
          </form>
        ) : (
          <form key="register" onSubmit={handleRegister} className="sber-card p-5 space-y-3">
            <label className="block">
              <span className="text-[12px] font-medium text-[#64748B]">Телефон</span>
              <PhoneInput
                value={regPhone}
                onChange={setRegPhone}
                autoComplete="tel-national"
                placeholder="(914) 000-00-00"
                compact
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[12px] font-medium text-[#64748B]">Имя</span>
                <input
                  value={regFirstName}
                  onChange={(e) => setRegFirstName(e.target.value)}
                  placeholder="Алексей"
                  className="mt-1 w-full bg-[#F4F7F9] border border-[#E6EDF3] rounded-xl px-3 py-2.5 text-[15px] outline-none focus:border-[#08A652]"
                />
              </label>
              <label className="block">
                <span className="text-[12px] font-medium text-[#64748B]">Фамилия</span>
                <input
                  value={regLastName}
                  onChange={(e) => setRegLastName(e.target.value)}
                  placeholder="Иванов"
                  className="mt-1 w-full bg-[#F4F7F9] border border-[#E6EDF3] rounded-xl px-3 py-2.5 text-[15px] outline-none focus:border-[#08A652]"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-[12px] font-medium text-[#64748B]">Пароль (от 8 символов)</span>
              <input
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                type="password"
                placeholder="••••••••"
                className="mt-1 w-full bg-[#F4F7F9] border border-[#E6EDF3] rounded-xl px-3.5 py-2.5 text-[15px] outline-none focus:border-[#08A652]"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-medium text-[#64748B]">Повторите пароль</span>
              <input
                value={regPasswordRepeat}
                onChange={(e) => setRegPasswordRepeat(e.target.value)}
                type="password"
                placeholder="••••••••"
                className="mt-1 w-full bg-[#F4F7F9] border border-[#E6EDF3] rounded-xl px-3.5 py-2.5 text-[15px] outline-none focus:border-[#08A652]"
              />
            </label>

            {error && (
              <p className="text-[13px] text-[#DC2626] bg-[#FEF2F2] rounded-xl px-3.5 py-2.5">
                {error}
              </p>
            )}
            {notice && (
              <p className="text-[13px] text-[#067A3C] bg-[#E6F9EE] rounded-xl px-3.5 py-2.5">
                {notice}
              </p>
            )}

            <SberButton
              type="submit"
              loading={busy}
              disabled={!isCompleteRuPhone(regPhone) || !regFirstName.trim() || regPassword.length < 8}
            >
              Создать аккаунт
            </SberButton>
          </form>
        )}

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-[#E2E8F0]" />
          <span className="text-[12px] text-[#94A3B8]">или</span>
          <div className="flex-1 h-px bg-[#E2E8F0]" />
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleSberId}
            className="w-full min-h-[48px] flex items-center justify-center gap-2.5 bg-white border border-black/[0.08] hover:bg-[#F8FAFC] text-[#101828] rounded-[14px] text-[15px] font-semibold transition active:scale-[0.985]"
          >
            <span className="w-6 h-6 rounded-full bg-[#159E4C] flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="white" aria-hidden="true">
                <path d="M12 2C7 2 3.4 5.8 3.4 10.6c0 3.2 1.7 5.4 3.9 6.6l-1 4.8 5-3c.6.1 1.2.1 1.7.1 5 0 8.6-3.8 8.6-8.5C21.6 5.8 17 2 12 2zm.1 13.4c-3 0-5.4-2.4-5.4-5.3 0-3 2.4-5.3 5.4-5.3s5.4 2.4 5.4 5.3c0 2.9-2.4 5.3-5.4 5.3z" />
              </svg>
            </span>
            <span>{tab === 'login' ? 'Войти по СберID' : 'Зарегистрироваться по СберID'}</span>
          </button>

          <SberButton variant="ghost" onClick={enterOfflineDemo}>
            <span>Посмотреть приложение без входа</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </SberButton>
        </div>

        <p className="text-[11.5px] text-[#526071] text-center leading-4 px-2">
          Биометрия хранится в государственной ЕБС в виде зашифрованного вектора — восстановить
          фотографию лица из него невозможно.
        </p>
      </div>
    </div>
  );
}
