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
      const body = (await response.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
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
      const data = (await response.json()) as SimulateResponse & { detail?: string };
      return { status: response.status, data };
    })();
  },
};
