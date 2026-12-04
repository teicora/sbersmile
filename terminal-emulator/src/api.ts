export interface TerminalPoint {
  id: number;
  name: string;
  category: string;
  address: string;
  bonus_luchiki: number;
  promo_text: string;
}

export interface AdminUser {
  id: number;
  phone: string;
  full_name: string;
  city_name: string;
  luchiki_balance: number;
  streak_count: number;
  biometrics_status: string;
  has_biometry: boolean;
  push_subscriptions: number;
}

export interface Overview {
  users: number;
  biometry_active: number;
  payments_24h: number;
  push_subscriptions: number;
}

export interface BiometryState {
  user_id: number;
  status: string;
  has_biometry: boolean;
  requested_at: string | null;
  seconds_left: number;
  verification_delay_seconds: number;
  step_gosuslugi_biometry: boolean;
  step_sbol_linked: boolean;
}

export interface PushStat {
  user_id: number;
  full_name: string;
  phone: string;
  active: number;
  total: number;
  last_success_at: string | null;
}

export interface PushSendResult {
  sent: number;
  failed: number;
  subscriptions: number;
}

export interface SimulateResponse {
  transaction_id: number;
  method: 'smile' | 'card';
  status: string;
  merchant_name: string;
  amount: string;
  luchiki_earned: number;
  base_luchiki: number;
  bonus_luchiki: number;
  luchiki_balance: number;
  multiplier_applied: number;
  streak_after: number;
  charity_rounding_rub: string;
  fund_name: string | null;
  missed_luchiki: number;
  missed_charity_rub: string;
}

const API_BASE = '/api/v1';

export class AdminApiError extends Error {
  status: number;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
  }
}

export function formatAdminDetail(raw: unknown, status: number): string {
  if (typeof raw === 'string' && raw.trim()) {
    return raw;
  }
  if (Array.isArray(raw)) {
    const messages = raw
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'msg' in item && typeof item.msg === 'string') {
          return item.msg;
        }
        return null;
      })
      .filter((msg): msg is string => Boolean(msg));
    if (messages.length > 0) return messages.join('; ');
  }
  return `Ошибка ${status}`;
}

export function generateIdempotencyKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch {
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function request<T>(
  path: string,
  options: { token?: string | null; method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    let detail = `Ошибка ${response.status}`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      detail = formatAdminDetail(body?.detail, response.status);
    } catch {
      detail = response.statusText || detail;
    }
    throw new AdminApiError(response.status, detail);
  }

  if (response.status === 204) return {} as T;
  return (await response.json()) as T;
}

export const adminApi = {
  health(): Promise<{ status: string }> {
    return fetch('/health').then((response) => {
      if (!response.ok) throw new AdminApiError(response.status, 'Backend недоступен');
      return response.json() as Promise<{ status: string }>;
    });
  },
  terminals(): Promise<TerminalPoint[]> {
    return request('/terminals');
  },
  users(token: string): Promise<AdminUser[]> {
    return request('/admin/users', { token });
  },
  overview(token: string): Promise<Overview> {
    return request('/admin/overview', { token });
  },
  biometryState(token: string, userId: number): Promise<BiometryState> {
    return request(`/admin/biometrics/${userId}`, { token });
  },
  biometryRequest(token: string, userId: number): Promise<BiometryState> {
    return request(`/admin/biometrics/${userId}/request`, { token, body: {} });
  },
  biometryConfirm(token: string, userId: number): Promise<BiometryState> {
    return request(`/admin/biometrics/${userId}/confirm`, { token, body: {} });
  },
  biometryRevoke(token: string, userId: number): Promise<BiometryState> {
    return request(`/admin/biometrics/${userId}/revoke`, { token, body: {} });
  },
  pushStats(token: string): Promise<PushStat[]> {
    return request('/push/subscriptions', { token });
  },
  sendPush(
    token: string,
    payload: { user_id: number | null; title: string; body: string; url?: string | null },
  ): Promise<PushSendResult> {
    return request('/push/send', { token, body: payload });
  },
  simulate(
    token: string,
    payload: {
      user_id: number;
      terminal_id: number | null;
      merchant_name: string;
      amount: number;
      method: 'smile' | 'card';
      has_smile_terminal: boolean;
      idempotency_key: string;
    },
  ): Promise<{ status: number; data: SimulateResponse & { detail?: string } }> {
    return (async () => {
      const response = await fetch(`${API_BASE}/transactions/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      let data: SimulateResponse & { detail?: string };
      try {
        const raw = (await response.json()) as SimulateResponse & { detail?: unknown };
        data = {
          ...raw,
          detail:
            raw && 'detail' in raw && raw.detail !== undefined
              ? formatAdminDetail(raw.detail, response.status)
              : undefined,
        };
      } catch {
        data = {
          detail: response.statusText || `Ошибка сервера (${response.status})`,
        } as SimulateResponse & { detail?: string };
      }
      return { status: response.status, data };
    })();
  },
};
