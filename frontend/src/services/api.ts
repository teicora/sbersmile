import type {
  CharityFund,
  CharityOverviewResponse,
  ConnectionSteps,
  DashboardResponse,
  GuideResponse,
  ProfileResponse,
  RedeemRewardResponse,
  RewardsListResponse,
  StreakRescueResponse,
  TerminalPoint,
  UserNotificationItem,
  UserSummary,
} from '../types/api';
import { normalizePhone } from '../utils/phone';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';

const KEYCLOAK_BASE =
  (import.meta.env.VITE_KEYCLOAK_URL as string | undefined) || '';
const KEYCLOAK_REALM =
  (import.meta.env.VITE_KEYCLOAK_REALM as string | undefined) || 'sbersmile';
const KEYCLOAK_CLIENT_ID =
  (import.meta.env.VITE_KEYCLOAK_CLIENT_ID as string | undefined) || 'pwa';

const TOKEN_STORAGE_KEY = 'sbersmile_access_token';
const REFRESH_STORAGE_KEY = 'sbersmile_refresh_token';
const USERNAME_STORAGE_KEY = 'sbersmile_username';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

let accessToken: string | null = null;
let refreshHandler: (() => Promise<boolean>) | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(REFRESH_STORAGE_KEY);
      localStorage.removeItem(USERNAME_STORAGE_KEY);
    }
  } catch (err) {
    console.warn('Токен не сохранён в localStorage', err);
  }
}

export function restoreAccessToken(): string | null {
  if (accessToken) return accessToken;
  try {
    accessToken = localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    accessToken = null;
  }
  return accessToken;
}

export function setRefreshHandler(handler: (() => Promise<boolean>) | null): void {
  refreshHandler = handler;
}

async function refreshSession(): Promise<boolean> {
  if (!refreshHandler) return false;
  if (!refreshInFlight) {
    refreshInFlight = refreshHandler().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export function getStoredUsername(): string {
  try {
    return localStorage.getItem(USERNAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function formatApiDetail(raw: unknown, status: number): string {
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
    if (messages.length > 0) {
      return messages.join('; ');
    }
  }
  return `Ошибка сервера (${status})`;
}

async function request<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = formatApiDetail(data?.detail, response.status);
    if (response.status === 401) {
      const canRenew = !retried && !path.startsWith('/auth/demo-login');
      if (canRenew && (await refreshSession())) {
        return request<T>(path, init, true);
      }
      setAccessToken(null);
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

interface KeycloakTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

interface WsTicketResponse {
  ticket: string;
  expires_in_seconds: number;
}

interface AuthMeResponse {
  user: { id: number };
  is_new: boolean;
}

interface RegisterResponse {
  user_id: number;
  access_token: string | null;
  refresh_token: string | null;
  expires_in_seconds: number | null;
}

export const keycloakAuth = {
  enabled(): boolean {
    return KEYCLOAK_BASE.length > 0;
  },

  async login(username: string, password: string): Promise<void> {
    const body = new URLSearchParams({
      grant_type: 'password',
      client_id: KEYCLOAK_CLIENT_ID,
      username: normalizePhone(username),
      password,
      scope: 'openid',
    });
    const response = await fetch(
      `${KEYCLOAK_BASE}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      },
    );
    if (!response.ok) {
      throw new ApiError(response.status, 'Неверный логин или пароль');
    }
    const data = (await response.json()) as KeycloakTokenResponse;
    setAccessToken(data.access_token);
    try {
      localStorage.setItem(REFRESH_STORAGE_KEY, data.refresh_token);
      localStorage.setItem(USERNAME_STORAGE_KEY, username);
    } catch (err) {
      console.warn('Токены не сохранены в localStorage', err);
    }
  },

  async refresh(): Promise<boolean> {
    if (!KEYCLOAK_BASE) return false;
    let refreshToken: string | null = null;
    try {
      refreshToken = localStorage.getItem(REFRESH_STORAGE_KEY);
    } catch {
      refreshToken = null;
    }
    if (!refreshToken) return false;
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: KEYCLOAK_CLIENT_ID,
      refresh_token: refreshToken,
    });
    try {
      const response = await fetch(
        `${KEYCLOAK_BASE}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        },
      );
      if (!response.ok) {
        setAccessToken(null);
        return false;
      }
      const data = (await response.json()) as KeycloakTokenResponse;
      setAccessToken(data.access_token);
      try {
        localStorage.setItem(REFRESH_STORAGE_KEY, data.refresh_token);
      } catch (err) {
        console.warn('Refresh-токен не сохранён', err);
      }
      return true;
    } catch {
      return false;
    }
  },

  logout(): void {
    setAccessToken(null);
  },
};

export const api = {
  async demoLogin(userId: number): Promise<{ access_token: string }> {
    const token = await request<{ access_token: string }>('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
    setAccessToken(token.access_token);
    return token;
  },

  async authMe(): Promise<AuthMeResponse> {
    return request<AuthMeResponse>('/auth/me');
  },

  async register(
    phone: string,
    password: string,
    firstName: string,
    lastName: string,
  ): Promise<RegisterResponse> {
    const response = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        password,
        first_name: firstName,
        last_name: lastName,
      }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { detail?: unknown } | null;
      throw new ApiError(response.status, formatApiDetail(data?.detail, response.status));
    }
    const data = (await response.json()) as RegisterResponse;
    if (data.access_token) {
      setAccessToken(data.access_token);
      try {
        if (data.refresh_token) {
          localStorage.setItem(REFRESH_STORAGE_KEY, data.refresh_token);
        }
        localStorage.setItem(USERNAME_STORAGE_KEY, phone);
      } catch (err) {
        console.warn('Токены не сохранены в localStorage', err);
      }
    }
    return data;
  },

  async requestWsTicket(): Promise<string> {
    const ticket = await request<WsTicketResponse>('/auth/ws-ticket', { method: 'POST' });
    return ticket.ticket;
  },

  getDashboard(userId: number): Promise<DashboardResponse> {
    return request<DashboardResponse>(`/dashboard/${userId}`);
  },

  getTerminals(category?: string): Promise<TerminalPoint[]> {
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    return request<TerminalPoint[]>(`/terminals${query}`);
  },

  getGuide(): Promise<GuideResponse> {
    return request<GuideResponse>('/guide');
  },

  updateConnectionSteps(
    userId: number,
    steps: Partial<ConnectionSteps>,
  ): Promise<UserSummary> {
    return request<UserSummary>(`/users/${userId}/connection-steps`, {
      method: 'PATCH',
      body: JSON.stringify(steps),
    });
  },

  completeOnboarding(
    userId: number,
    payload: {
      has_biometry: boolean;
      onboarding_branch: 'existing_bio' | 'new_bio';
      city_code: string;
      selected_fund_id?: number;
      consent_biometrics?: boolean;
    },
  ): Promise<{ user: UserSummary; welcome_luchiki_awarded: number }> {
    return request<{ user: UserSummary; welcome_luchiki_awarded: number }>(
      `/users/${userId}/onboarding`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  getFamilyPiggy(userId: number): Promise<{
    goal_title: string;
    goal_luchiki: number;
    total_luchiki: number;
    progress_pct: number;
    remaining_luchiki: number;
    invite_code: string;
    members: Array<{
      user_id: number | null;
      name: string;
      luchiki: number;
      is_you: boolean;
    }>;
  }> {
    return request(`/users/${userId}/family-piggy`);
  },

  updateFamilyPiggyGoal(
    userId: number,
    payload: { goal_title: string; goal_luchiki: number },
  ): Promise<{
    goal_title: string;
    goal_luchiki: number;
    total_luchiki: number;
    progress_pct: number;
    remaining_luchiki: number;
    invite_code: string;
    members: Array<{
      user_id: number | null;
      name: string;
      luchiki: number;
      is_you: boolean;
    }>;
  }> {
    return request(`/users/${userId}/family-piggy/goal`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getSmilePath(userId: number): Promise<{
    current_step: number;
    total_steps: number;
    next_milestone_step: number;
    next_milestone_title: string;
    steps_to_next: number;
    claimed_steps: number[];
    milestones: Array<{
      step: number;
      title: string;
      reward_luchiki: number;
      promo_code: string | null;
      reached: boolean;
      claimed: boolean;
    }>;
    friends: Array<{ name: string; step: number }>;
  }> {
    return request(`/users/${userId}/smile-path`);
  },

  claimPathMilestone(
    userId: number,
    step: number,
  ): Promise<{
    step: number;
    title: string;
    promo_code: string;
    user_reward_id: number;
    reward_luchiki: number;
    luchiki_balance: number;
    claimed_steps: number[];
  }> {
    return request(`/users/${userId}/smile-path/claim`, {
      method: 'POST',
      body: JSON.stringify({ step }),
    });
  },

  claimFamilyPiggy(userId: number): Promise<{
    user_reward_id: number;
    title: string;
    promo_code: string;
    luchiki_spent: number;
    your_luchiki_spent: number;
    piggy: {
      goal_title: string;
      goal_luchiki: number;
      total_luchiki: number;
      progress_pct: number;
      remaining_luchiki: number;
      invite_code: string;
      members: Array<{
        user_id: number | null;
        name: string;
        luchiki: number;
        is_you: boolean;
      }>;
    };
  }> {
    return request(`/users/${userId}/family-piggy/claim`, {
      method: 'POST',
    });
  },

  joinFamilyPiggy(
    userId: number,
    inviteCode: string,
  ): Promise<{
    goal_title: string;
    goal_luchiki: number;
    total_luchiki: number;
    progress_pct: number;
    remaining_luchiki: number;
    invite_code: string;
    members: Array<{
      user_id: number | null;
      name: string;
      luchiki: number;
      is_you: boolean;
    }>;
  }> {
    return request(`/users/${userId}/family-piggy/join`, {
      method: 'POST',
      body: JSON.stringify({ invite_code: inviteCode }),
    });
  },

  leaveFamilyPiggy(userId: number): Promise<{
    goal_title: string;
    goal_luchiki: number;
    total_luchiki: number;
    progress_pct: number;
    remaining_luchiki: number;
    invite_code: string;
    members: Array<{
      user_id: number | null;
      name: string;
      luchiki: number;
      is_you: boolean;
    }>;
  }> {
    return request(`/users/${userId}/family-piggy/leave`, {
      method: 'POST',
    });
  },

  getUserPreferences(userId: number): Promise<{
    streak_reminder_sunday: boolean;
    selected_card_mask: string;
    available_cards: string[];
  }> {
    return request(`/users/${userId}/preferences`);
  },

  updateUserPreferences(
    userId: number,
    payload: Partial<{
      streak_reminder_sunday: boolean;
      selected_card_mask: string;
    }>,
  ): Promise<{
    streak_reminder_sunday: boolean;
    selected_card_mask: string;
    available_cards: string[];
  }> {
    return request(`/users/${userId}/preferences`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  requestParentConsent(
    userId: number,
    parentPhone: string,
  ): Promise<{
    request_id: string;
    parent_phone: string;
    status: string;
    consent_link: string;
  }> {
    return request(`/users/${userId}/parent-consent-request`, {
      method: 'POST',
      body: JSON.stringify({ parent_phone: parentPhone }),
    });
  },

  updateUserSettings(
    userId: number,
    payload: Partial<{
      charity_rounding_enabled: boolean;
      charity_cashback_percent: number;
      selected_fund_id: number;
      pinless_limit_rub: number;
      a11y_large_font: boolean;
      city_code: string;
      biometrics_status: 'active' | 'paused';
      shield_notifications_enabled: boolean;
      shield_anti_spoofing_enabled: boolean;
    }>,
  ): Promise<UserSummary> {
    return request<UserSummary>(`/users/${userId}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  rescueStreak(
    userId: number,
    action: 'use_freeze' | 'pay_luchiki' | 'reset',
  ): Promise<StreakRescueResponse> {
    return request<StreakRescueResponse>('/streak/rescue', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, action }),
    });
  },

  getRewards(userId: number): Promise<RewardsListResponse> {
    return request<RewardsListResponse>(`/rewards?user_id=${userId}`);
  },

  redeemReward(userId: number, rewardId: number): Promise<RedeemRewardResponse> {
    return request<RedeemRewardResponse>('/rewards/redeem', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, reward_id: rewardId }),
    });
  },

  getCharityOverview(userId: number): Promise<CharityOverviewResponse> {
    return request<CharityOverviewResponse>(`/charity/overview/${userId}`);
  },

  selectCharityFund(fundId: number, userId: number): Promise<CharityFund> {
    return request<CharityFund>(`/charity/funds/${fundId}/select`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  getProfile(userId: number): Promise<ProfileResponse> {
    return request<ProfileResponse>(`/profile/${userId}`);
  },

  getDemoUsers(): Promise<UserSummary[]> {
    return request<UserSummary[]>('/users/demo');
  },

  getVapidKey(): Promise<{ public_key: string; enabled: boolean }> {
    return request<{ public_key: string; enabled: boolean }>('/push/public-key');
  },

  subscribePush(payload: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }): Promise<{ subscribed: boolean; user_id: number; subscriptions: number }> {
    return request('/push/subscribe', { method: 'POST', body: JSON.stringify(payload) });
  },

  unsubscribePush(endpoint: string): Promise<{ unsubscribed: boolean }> {
    return request(`/push/subscribe?endpoint=${encodeURIComponent(endpoint)}`, {
      method: 'DELETE',
    });
  },

  getNotifications(userId: number): Promise<UserNotificationItem[]> {
    return request<UserNotificationItem[]>(`/users/${userId}/notifications`);
  },

  getBiometricsState(
    userId: number,
  ): Promise<{
    status: string;
    has_biometry: boolean;
    seconds_left: number;
    verification_delay_seconds: number;
  }> {
    return request(`/users/${userId}/biometrics`);
  },

  requestBiometrics(
    userId: number,
  ): Promise<{
    status: string;
    has_biometry: boolean;
    seconds_left: number;
    verification_delay_seconds: number;
  }> {
    return request(`/users/${userId}/biometrics/request`, { method: 'POST' });
  },

  revokeBiometrics(userId: number): Promise<UserSummary> {
    return request<UserSummary>(`/users/${userId}/biometrics`, { method: 'DELETE' });
  },
};
