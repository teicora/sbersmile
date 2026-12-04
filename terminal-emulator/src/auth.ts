const KEYCLOAK_BASE = (import.meta.env.VITE_KEYCLOAK_URL as string | undefined) || '';
const KEYCLOAK_REALM = (import.meta.env.VITE_KEYCLOAK_REALM as string | undefined) || 'sbersmile';
const STORAGE_KEY = 'sbersmile_admin_token';
const REFRESH_STORAGE_KEY = 'sbersmile_admin_refresh_token';

export const OPERATOR_USERNAME = (import.meta.env.VITE_OPERATOR_USERNAME as string | undefined) || 'operator';
export const OPERATOR_PASSWORD = (import.meta.env.VITE_OPERATOR_PASSWORD as string | undefined) || 'operator123';
export const DEFAULT_OPERATOR = (import.meta.env.VITE_ADMIN_OPERATOR as string | undefined) || 'Оператор стенда';

async function loginViaKeycloak(
  username: string,
  password: string,
): Promise<{ access_token: string; refresh_token?: string } | null> {
  if (!KEYCLOAK_BASE) return null;
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: 'terminal-emulator',
    username,
    password,
    scope: 'openid',
  });
  const response = await fetch(
    `${KEYCLOAK_BASE}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`,
    { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body },
  );
  if (!response.ok) return null;
  const data = (await response.json()) as { access_token?: string; refresh_token?: string };
  if (!data.access_token) return null;
  return { access_token: data.access_token, refresh_token: data.refresh_token };
}

export async function refreshOperatorToken(): Promise<string | null> {
  if (!KEYCLOAK_BASE) return null;
  let refreshToken: string | null = null;
  try {
    refreshToken = localStorage.getItem(REFRESH_STORAGE_KEY);
  } catch {
    refreshToken = null;
  }
  if (!refreshToken) return null;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: 'terminal-emulator',
    refresh_token: refreshToken,
  });
  try {
    const response = await fetch(
      `${KEYCLOAK_BASE}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`,
      { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { access_token?: string; refresh_token?: string };
    if (!data.access_token) return null;
    saveToken(data.access_token, data.refresh_token);
    return data.access_token;
  } catch {
    return null;
  }
}

export async function signIn(username: string, password: string): Promise<string> {
  const tokens = await loginViaKeycloak(username, password);
  if (!tokens) {
    throw new Error('Не удалось войти: проверьте логин и пароль оператора');
  }
  saveToken(tokens.access_token, tokens.refresh_token);
  return tokens.access_token;
}

export function saveToken(token: string, refreshToken?: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, token);
    if (refreshToken) {
      localStorage.setItem(REFRESH_STORAGE_KEY, refreshToken);
    }
  } catch {
    return;
  }
}

export function storedToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearToken(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(REFRESH_STORAGE_KEY);
  } catch {
    return;
  }
}
