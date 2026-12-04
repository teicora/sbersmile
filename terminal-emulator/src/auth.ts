const KEYCLOAK_BASE = (import.meta.env.VITE_KEYCLOAK_URL as string | undefined) || '';
const KEYCLOAK_REALM = (import.meta.env.VITE_KEYCLOAK_REALM as string | undefined) || 'sbersmile';
const STORAGE_KEY = 'sbersmile_admin_token';
const REFRESH_STORAGE_KEY = 'sbersmile_admin_refresh_token';
const USERNAME_STORAGE_KEY = 'sbersmile_admin_username';
const MANUAL_LOGOUT_KEY = 'sbersmile_admin_manual_logout';

export const OPERATOR_USERNAME = (import.meta.env.VITE_OPERATOR_USERNAME as string | undefined) || 'operator';
export const OPERATOR_PASSWORD = (import.meta.env.VITE_OPERATOR_PASSWORD as string | undefined) || 'operator123';

type TokenListener = (token: string | null) => void;

const tokenListeners = new Set<TokenListener>();
let renewInFlight: Promise<string | null> | null = null;

export function subscribeTokenChange(listener: TokenListener): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

function notifyTokenChange(token: string | null): void {
  for (const listener of tokenListeners) {
    listener(token);
  }
}

export function isManuallyLoggedOut(): boolean {
  try {
    return sessionStorage.getItem(MANUAL_LOGOUT_KEY) === '1';
  } catch {
    return false;
  }
}

function setManualLogout(value: boolean): void {
  try {
    if (value) {
      sessionStorage.setItem(MANUAL_LOGOUT_KEY, '1');
    } else {
      sessionStorage.removeItem(MANUAL_LOGOUT_KEY);
    }
  } catch {
    return;
  }
}

export function getTokenExpiryMs(token: string | null | undefined): number | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenExpiringSoon(token: string | null | undefined, skewMs = 45_000): boolean {
  if (!token) return true;
  const expMs = getTokenExpiryMs(token);
  if (expMs === null) return false;
  return Date.now() + skewMs >= expMs;
}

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
  try {
    const response = await fetch(
      `${KEYCLOAK_BASE}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`,
      { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { access_token?: string; refresh_token?: string };
    if (!data.access_token) return null;
    return { access_token: data.access_token, refresh_token: data.refresh_token };
  } catch {
    return null;
  }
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

function storedUsername(): string {
  try {
    return localStorage.getItem(USERNAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export async function renewOperatorSession(): Promise<string | null> {
  if (isManuallyLoggedOut()) return null;
  if (!renewInFlight) {
    renewInFlight = (async () => {
      const refreshed = await refreshOperatorToken();
      if (refreshed) {
        notifyTokenChange(refreshed);
        return refreshed;
      }
      const lastUser = storedUsername();
      const canAutoReauth =
        Boolean(OPERATOR_PASSWORD) && (!lastUser || lastUser === OPERATOR_USERNAME);
      if (canAutoReauth) {
        const tokens = await loginViaKeycloak(OPERATOR_USERNAME, OPERATOR_PASSWORD);
        if (tokens) {
          setManualLogout(false);
          saveToken(tokens.access_token, tokens.refresh_token, OPERATOR_USERNAME);
          notifyTokenChange(tokens.access_token);
          return tokens.access_token;
        }
      }
      return null;
    })().finally(() => {
      renewInFlight = null;
    });
  }
  return renewInFlight;
}

export async function signIn(username: string, password: string): Promise<string> {
  const tokens = await loginViaKeycloak(username, password);
  if (!tokens) {
    throw new Error('Неверный логин или пароль');
  }
  setManualLogout(false);
  saveToken(tokens.access_token, tokens.refresh_token, username);
  notifyTokenChange(tokens.access_token);
  return tokens.access_token;
}

export function saveToken(token: string, refreshToken?: string, username?: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, token);
    if (refreshToken) {
      localStorage.setItem(REFRESH_STORAGE_KEY, refreshToken);
    }
    if (username !== undefined) {
      localStorage.setItem(USERNAME_STORAGE_KEY, username);
    }
  } catch {
    return;
  }
}

export function storedToken(): string | null {
  if (isManuallyLoggedOut()) return null;
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearToken(manual = false): void {
  if (manual) {
    setManualLogout(true);
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(REFRESH_STORAGE_KEY);
    if (manual) {
      localStorage.removeItem(USERNAME_STORAGE_KEY);
    }
  } catch {
    return;
  }
  if (manual) {
    notifyTokenChange(null);
  }
}
