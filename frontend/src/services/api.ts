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
  UserSummary,
} from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `Ошибка сервера (${response.status})`;
    const data = (await response.json().catch(() => null)) as { detail?: string } | null;
    if (data?.detail) {
      detail = data.detail;
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export const api = {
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

  updateUserSettings(
    userId: number,
    payload: Partial<{
      charity_rounding_enabled: boolean;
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
};
