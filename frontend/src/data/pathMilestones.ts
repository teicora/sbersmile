import { Coffee, Crown, Film, Gift, ShoppingBag, Speaker } from 'lucide-react';

export interface PathMilestoneMeta {
  step: number;
  title: string;
  shortTitle: string;
  subtitle: string;
  promoPrefix: string;
  accent: string;
  badgeBg: string;
  icon: typeof Gift;
}

export const PATH_MILESTONES: PathMilestoneMeta[] = [
  {
    step: 5,
    title: 'Кофе за улыбку',
    shortTitle: 'Кофе',
    subtitle: 'Промокод на кофе в партнёрских кофейнях',
    promoPrefix: 'COFFEE',
    accent: '#F59E0B',
    badgeBg: 'from-[#FDE047] to-[#F59E0B]',
    icon: Coffee,
  },
  {
    step: 10,
    title: 'Okko на 30 дней',
    shortTitle: 'Okko',
    subtitle: 'Промокод на месяц кино и сериалов без рекламы',
    promoPrefix: 'OKKO',
    accent: '#8B5CF6',
    badgeBg: 'from-[#C4B5FD] to-[#8B5CF6]',
    icon: Film,
  },
  {
    step: 15,
    title: 'Самокат −200 ₽',
    shortTitle: 'Самокат',
    subtitle: 'Промокод на скидку 200 ₽ на доставку продуктов',
    promoPrefix: 'SMK',
    accent: '#FB7185',
    badgeBg: 'from-[#FDA4AF] to-[#F43F5E]',
    icon: ShoppingBag,
  },
  {
    step: 20,
    title: 'Колонка SberBoom Mini 2',
    shortTitle: 'SberBoom',
    subtitle: 'Персональный код на получение умной колонки SberBoom Mini 2',
    promoPrefix: 'BOOM',
    accent: '#38BDF8',
    badgeBg: 'from-[#7DD3FC] to-[#0EA5E9]',
    icon: Speaker,
  },
  {
    step: 30,
    title: 'СберПрайм и 100 000 Спасибо',
    shortTitle: 'СберПрайм',
    subtitle: 'Главный промокод сезона: подписка СберПрайм и бонусы Спасибо',
    promoPrefix: 'PRIME',
    accent: '#FFD233',
    badgeBg: 'from-[#FEF08A] via-[#FFD233] to-[#F59E0B]',
    icon: Crown,
  },
];

export const PATH_MILESTONE_BY_STEP = new Map<number, PathMilestoneMeta>(
  PATH_MILESTONES.map((item) => [item.step, item]),
);

export interface SeasonCountdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  label: string;
  compact: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function getNewYearSeasonCountdown(): SeasonCountdown {
  const now = new Date();
  const isEarlyJan = now.getMonth() === 0 && now.getDate() <= 14;
  const target = isEarlyJan
    ? new Date(now.getFullYear(), 0, 15, 0, 0, 0)
    : new Date(now.getFullYear(), 11, 31, 23, 59, 59);
  const diffSec = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  const hms = `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  return {
    days,
    hours,
    minutes,
    seconds,
    label: days > 0 ? `${days} дн. ${hms}` : hms,
    compact: days > 0 ? `${days} дн. ${pad2(hours)}ч ${pad2(minutes)}м` : hms,
  };
}
