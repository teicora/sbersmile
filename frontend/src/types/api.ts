export interface FundMini {
  id: number;
  name: string;
  icon_emoji: string;
  accent_color: string;
}

export interface ConnectionSteps {
  step_gosuslugi_biometry: boolean;
  step_sbol_linked: boolean;
  step_first_payment: boolean;
}

export interface ShieldSettings {
  has_biometry: boolean;
  biometrics_status: string;
  pinless_limit_rub: number;
  notifications_enabled: boolean;
  anti_spoofing_enabled: boolean;
}

export interface UserSummary {
  id: number;
  phone: string;
  full_name: string;
  avatar_initials: string;
  city_code: string;
  city_name: string;
  has_biometry: boolean;
  biometrics_status: string;
  onboarding_branch: string | null;
  onboarding_completed: boolean;
  onboarding_bonus_awarded?: boolean;
  connection_steps: ConnectionSteps;
  streak_count: number;
  max_streak: number;
  streak_multiplier: number;
  streak_freezes: number;
  streak_at_risk: boolean;
  luchiki_balance: number;
  total_luchiki_earned: number;
  xp: number;
  level: number;
  level_title: string;
  xp_in_level: number;
  xp_for_next_level: number;
  raffle_tickets: number;
  total_smiles_count: number;
  total_transactions_count: number;
  smile_share_pct: number;
  charity_rounding_enabled: boolean;
  charity_cashback_percent?: number;
  cashback_rate_pct?: number;
  charity_monthly_spent: Rub;
  charity_monthly_limit: Rub;
  charity_monthly_remaining: Rub;
  total_charity_contributed: Rub;
  selected_fund: FundMini | null;
  pinless_limit_rub: number;
  a11y_large_font: boolean;
  shield: ShieldSettings;
}

export interface Story {
  id: number;
  title: string;
  subtitle: string;
  badge_text: string;
  body_text: string;
  impact_metric: string;
  total_raised_rub: Rub;
  total_smiles: number;
  personal_contribution_rub: Rub;
  gradient_theme: 'ice' | 'emerald' | 'aurora' | 'amber' | string;
  cover_emoji: string;
  is_closed_campaign: boolean;
  published_at: string;
}

export interface ActiveChallenge {
  city_name: string;
  city_rank: number;
  city_goal_title: string;
  city_goal_progress_pct: number;
  city_smiles_per_1000: number;
  next_badge_title: string | null;
  next_badge_progress: number;
  next_badge_target: number;
}

export interface TransactionItem {
  id: number;
  terminal_id: number | null;
  merchant_name: string;
  merchant_category: string;
  city_code: string;
  amount: Rub | number;
  method: 'smile' | 'card' | string;
  has_smile_terminal: boolean;
  luchiki_earned: number;
  bonus_luchiki: number;
  missed_luchiki: number;
  streak_before: number;
  streak_after: number;
  multiplier_applied: number;
  charity_rounding_rub: Rub;
  missed_charity_rub: Rub;
  streak_status: string;
  created_at: string;
}

export interface DashboardResponse {
  user: UserSummary;
  stories: Story[];
  active_challenge: ActiveChallenge;
  recent_transactions: TransactionItem[];
}

export interface TerminalPoint {
  id: number;
  name: string;
  category: 'coffee' | 'grocery' | 'cafe' | 'pharmacy' | string;
  address: string;
  city_code: string;
  lat: number;
  lng: number;
  bonus_luchiki: number;
  promo_text: string;
}

export interface GuideStep {
  key: keyof ConnectionSteps;
  step_number: number;
  title: string;
  short_description: string;
  estimated_time: string;
  action_label: string;
  deep_link_hint: string;
  instructions: string[];
}

export interface GuideResponse {
  title: string;
  subtitle: string;
  video: {
    title: string;
    duration_sec: number;
    video_url: string;
    thumbnail_label: string;
  };
  steps: GuideStep[];
  security_faq: Array<{ question: string; answer: string }>;
}

export interface AchievementItem {
  id: number;
  code: string;
  title: string;
  description: string;
  icon_name: string;
  category: string;
  target_value: number;
  progress_value: number;
  luchiki_reward: number;
  unlocked: boolean;
  unlocked_at: string | null;
}

export interface RewardItem {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  partner_name: string;
  reward_type: string;
  cost_luchiki: number;
  charity_amount_rub: Rub;
  badge_text: string | null;
  icon_name: string;
}

export interface UserRewardItem {
  id: number;
  reward_id: number | null;
  title: string;
  reward_type: string;
  cost_luchiki: number;
  promo_code: string | null;
  status: string;
  redeemed_at: string;
}

export interface RewardsListResponse {
  luchiki_balance: number | null;
  streak_freezes: number | null;
  raffle_tickets: number | null;
  rewards: RewardItem[];
  redeemed_rewards: UserRewardItem[];
}

export interface RedeemRewardResponse {
  user_reward_id: number;
  reward_type: string;
  title: string;
  promo_code: string | null;
  luchiki_spent: number;
  luchiki_balance: number;
  streak_freezes: number;
  raffle_tickets: number;
  total_charity_contributed: Rub;
}

export type Rub = string;

export interface CharityFund {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  icon_emoji: string;
  accent_color: string;
  total_collected_rub: Rub;
  goal_rub: Rub;
  progress_pct: number;
  supporters_count: number;
  is_selected: boolean;
}

export interface CityStat {
  rank: number;
  code: string;
  name: string;
  region_badge: string;
  total_smiles: number;
  smiles_per_1000: number;
  total_charity_rub: Rub;
  active_users_count: number;
  goal_title: string;
  goal_progress_pct: number;
  goal_smiles: number;
  is_user_city: boolean;
}

export interface CharityOverviewResponse {
  charity_rounding_enabled: boolean;
  charity_cashback_percent: number;
  cashback_rate_pct: number;
  charity_monthly_spent: Rub;
  charity_monthly_limit: Rub;
  total_charity_contributed: Rub;
  selected_fund_id: number | null;
  funds: CharityFund[];
  user_city: CityStat;
  cities: CityStat[];
}

export interface ProfileResponse {
  user: UserSummary;
  achievements: AchievementItem[];
  transactions: TransactionItem[];
  redeemed_rewards: UserRewardItem[];
}

export interface UnlockedAchievementMini {
  code: string;
  title: string;
  luchiki_reward: number;
}

export interface PaymentProcessedPayload {
  transaction_id: number;
  terminal_id: number | null;
  method: 'smile' | 'card';
  merchant_name: string;
  amount: Rub | number;
  has_smile_terminal: boolean;
  luchiki_earned: number;
  base_luchiki: number;
  bonus_luchiki: number;
  luchiki_balance: number;
  multiplier_applied: number;
  streak_before: number;
  streak_after: number;
  streak_status: string;
  streak_at_risk: boolean;
  streak_freezes: number;
  charity_rounding_rub: Rub;
  fund_name: string | null;
  charity_monthly_spent: Rub;
  charity_monthly_limit: Rub;
  missed_luchiki: number;
  missed_charity_rub: Rub;
  rescue_cost_luchiki: number;
  xp: number;
  level: number;
  smile_share_pct: number;
  step_first_payment: boolean;
  city_code: string;
  city_smiles_per_1000: number;
  unlocked_achievements: UnlockedAchievementMini[];
}

export interface StreakRescueResponse {
  status: string;
  streak_count: number;
  streak_freezes: number;
  streak_at_risk: boolean;
  luchiki_balance: number;
}

export interface UserNotificationItem {
  id: number;
  kind: string;
  title: string;
  body: string;
  url: string | null;
  created_at: string;
}

export interface WSEvent {
  event:
    | 'connection_ready'
    | 'payment_processed'
    | 'streak_updated'
    | 'achievement_unlocked'
    | 'raffle_won'
    | 'push_notification'
    | 'pong'
    | string;
  event_id?: string;
  timestamp?: string;
  user_id?: number;
  payload?: Record<string, unknown>;
}

