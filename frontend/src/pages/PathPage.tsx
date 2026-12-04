import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight, Clock, Copy, Gift, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SberButton } from '../components/ui/SberButton';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import {
  getNewYearSeasonCountdown,
  PATH_MILESTONES,
  PATH_MILESTONE_BY_STEP,
} from '../data/pathMilestones';
import { api } from '../services/api';
import { pluralRu } from '../utils/plural';

interface GridTile {
  index: number;
  u: number;
  v: number;
  stepValue: number;
  milestoneStep?: number;
  milestoneShort?: string;
  milestoneAlign?: 'left' | 'right';
}

const RAW_GRID_PATH: Array<Omit<GridTile, 'index'>> = [
  { u: -2, v: 0, stepValue: 1 },
  { u: -1, v: 0, stepValue: 2 },
  { u: 0, v: 0, stepValue: 3 },
  { u: 1, v: 0, stepValue: 4 },
  { u: 1, v: 1, stepValue: 5, milestoneStep: 5, milestoneShort: '5 · Кофе', milestoneAlign: 'right' },
  { u: 1, v: 2, stepValue: 6 },
  { u: 1, v: 3, stepValue: 7 },
  { u: 2, v: 3, stepValue: 8 },
  { u: 3, v: 3, stepValue: 9 },
  { u: 4, v: 3, stepValue: 10, milestoneStep: 10, milestoneShort: '10 · Okko', milestoneAlign: 'right' },
  { u: 4, v: 4, stepValue: 12 },
  { u: 4, v: 5, stepValue: 14 },
  { u: 4, v: 6, stepValue: 15, milestoneStep: 15, milestoneShort: '15 · Самокат', milestoneAlign: 'right' },
  { u: 4, v: 7, stepValue: 17 },
  { u: 5, v: 7, stepValue: 18 },
  { u: 6, v: 7, stepValue: 19 },
  { u: 7, v: 7, stepValue: 20, milestoneStep: 20, milestoneShort: '20 · SberBoom', milestoneAlign: 'left' },
  { u: 7, v: 8, stepValue: 24 },
  { u: 7, v: 9, stepValue: 27 },
  { u: 8, v: 9, stepValue: 30, milestoneStep: 30, milestoneShort: '30 · СберПрайм', milestoneAlign: 'right' },
];

const BOARD_W = 360;
const BOARD_H = 470;
const ISO_W = 28;
const ISO_H = 15;
const ISO_DEPTH = 11;
const ORIGIN_X = 172;
const ORIGIN_Y = 434;

function projectTile(u: number, v: number) {
  const x = ORIGIN_X + (u - v) * ISO_W;
  const y = ORIGIN_Y - (u + v + 2) * ISO_H;
  return { x, y };
}

function diamondTopPoints(x: number, y: number, w = ISO_W, h = ISO_H): string {
  return `${x},${y - h} ${x + w},${y} ${x},${y + h} ${x - w},${y}`;
}

function diamondLeftPoints(x: number, y: number, w = ISO_W, h = ISO_H, d = ISO_DEPTH): string {
  return `${x - w},${y} ${x},${y + h} ${x},${y + h + d} ${x - w},${y + d}`;
}

function diamondRightPoints(x: number, y: number, w = ISO_W, h = ISO_H, d = ISO_DEPTH): string {
  return `${x},${y + h} ${x + w},${y} ${x + w},${y + d} ${x},${y + h + d}`;
}

const STARS = [
  { x: 24, y: 24, r: 1.9, c: '#FEF08A', delay: '0s', fourPoint: true },
  { x: 82, y: 18, r: 1.5, c: '#E0F2FE', delay: '0.6s' },
  { x: 146, y: 34, r: 2.2, c: '#FEF08A', delay: '1.1s', fourPoint: true },
  { x: 208, y: 20, r: 1.6, c: '#A7F3D0', delay: '1.7s' },
  { x: 266, y: 40, r: 2, c: '#FEF08A', delay: '0.4s', fourPoint: true },
  { x: 336, y: 84, r: 1.7, c: '#E0F2FE', delay: '1.3s' },
  { x: 58, y: 74, r: 1.6, c: '#BAE6FD', delay: '0.9s' },
  { x: 238, y: 92, r: 1.8, c: '#FEF08A', delay: '2.1s' },
  { x: 18, y: 196, r: 1.6, c: '#E0F2FE', delay: '1.5s' },
  { x: 342, y: 266, r: 1.8, c: '#FEF08A', delay: '0.7s' },
];

const SVG_SNOWFLAKES = [
  { x: 112, y: 66, s: 5.5, delay: '0.3s' },
  { x: 214, y: 60, s: 6.5, delay: '1.2s' },
  { x: 316, y: 126, s: 5, delay: '0.8s' },
  { x: 32, y: 304, s: 5.5, delay: '1.8s' },
  { x: 294, y: 274, s: 5, delay: '0.5s' },
];

const FALLING_FLAKES = [
  { left: '6%', size: 4, duration: '9s', delay: '0s' },
  { left: '16%', size: 3, duration: '11s', delay: '-3s' },
  { left: '27%', size: 5, duration: '10s', delay: '-6s' },
  { left: '39%', size: 3.5, duration: '12s', delay: '-2s' },
  { left: '52%', size: 4.5, duration: '9.5s', delay: '-5s' },
  { left: '64%', size: 3, duration: '11.5s', delay: '-1s' },
  { left: '76%', size: 5, duration: '10.5s', delay: '-7s' },
  { left: '86%', size: 3.5, duration: '8.5s', delay: '-4s' },
  { left: '94%', size: 4, duration: '10s', delay: '-2.5s' },
];

interface FestiveTreeSpec {
  cx: number;
  baseY: number;
  scale: number;
  star?: boolean;
  candyCane?: boolean;
  gifts?: Array<{ dx: number; dy: number; box: string; ribbon: string; w: number; h: number }>;
}

const FESTIVE_TREES: FestiveTreeSpec[] = [
  {
    cx: 42,
    baseY: 174,
    scale: 0.78,
    star: true,
    gifts: [{ dx: -14, dy: -2, box: '#F43F5E', ribbon: '#FFD233', w: 13, h: 10 }],
  },
  {
    cx: 316,
    baseY: 230,
    scale: 0.9,
    star: true,
    gifts: [
      { dx: -16, dy: -2, box: '#38BDF8', ribbon: '#FEF08A', w: 14, h: 11 },
      { dx: 6, dy: 1, box: '#F43F5E', ribbon: '#FFFFFF', w: 11, h: 9 },
    ],
  },
  {
    cx: 44,
    baseY: 382,
    scale: 1.04,
    star: true,
    candyCane: true,
    gifts: [
      { dx: -18, dy: -2, box: '#EF4444', ribbon: '#FFD233', w: 15, h: 12 },
      { dx: 7, dy: 0, box: '#8B5CF6', ribbon: '#FEF08A', w: 13, h: 10 },
    ],
  },
  {
    cx: 314,
    baseY: 444,
    scale: 0.96,
    star: true,
    gifts: [
      { dx: -19, dy: -2, box: '#F59E0B', ribbon: '#EF4444', w: 15, h: 11 },
      { dx: 4, dy: 0, box: '#10B981', ribbon: '#FEF08A', w: 14, h: 10 },
    ],
  },
];

function FestiveSpruce({ cx, baseY, scale, star, candyCane, gifts }: FestiveTreeSpec) {
  return (
    <g transform={`translate(${cx} ${baseY}) scale(${scale})`}>
      <ellipse cx="0" cy="4" rx="28" ry="8" fill="#04120D" opacity="0.55" />
      <rect x="-4.5" y="-12" width="9" height="15" rx="2" fill="#5C3A21" />

      <polygon points="0,-54 -28,-8 28,-8" fill="#0F4632" />
      <polygon points="0,-54 0,-8 28,-8" fill="#0B3626" />
      <path d="M-24,-12 Q-14,-7 -4,-11 Q8,-6 24,-12" stroke="#E0F2FE" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity="0.82" />

      <polygon points="0,-78 -23,-34 23,-34" fill="#145A40" />
      <polygon points="0,-78 0,-34 23,-34" fill="#0F4632" />
      <path d="M-19,-37 Q-9,-32 1,-36 Q11,-32 19,-37" stroke="#E0F2FE" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.86" />

      <polygon points="0,-98 -16,-60 16,-60" fill="#1A7151" />
      <polygon points="0,-98 0,-60 16,-60" fill="#13563D" />
      <path d="M-13,-63 Q-4,-58 3,-62 Q9,-59 13,-63" stroke="#F0FDF4" strokeWidth="2.1" strokeLinecap="round" fill="none" opacity="0.9" />

      <path d="M-11,-70 Q0,-63 11,-69" stroke="#FFD233" strokeWidth="1.4" fill="none" opacity="0.88" />
      <path d="M-17,-46 Q0,-37 17,-45" stroke="#FFD233" strokeWidth="1.5" fill="none" opacity="0.88" />
      <path d="M-22,-22 Q0,-12 22,-21" stroke="#FFD233" strokeWidth="1.6" fill="none" opacity="0.88" />

      <circle cx="-8" cy="-68" r="2.7" fill="#FF4D6D" />
      <circle cx="7" cy="-65" r="2.5" fill="#38BDF8" />
      <circle cx="-13" cy="-43" r="3" fill="#FFD233" />
      <circle cx="2" cy="-47" r="2.8" fill="#FF4D6D" />
      <circle cx="13" cy="-41" r="2.8" fill="#34D399" />
      <circle cx="-17" cy="-19" r="3.2" fill="#38BDF8" />
      <circle cx="-4" cy="-24" r="3" fill="#FFD233" />
      <circle cx="10" cy="-18" r="3.2" fill="#FF4D6D" />
      <circle cx="19" cy="-15" r="2.6" fill="#FDE047" />

      <circle cx="-8" cy="-68" r="5" fill="#FF4D6D" opacity="0.22" className="animate-path-twinkle" />
      <circle cx="-13" cy="-43" r="5.5" fill="#FFD233" opacity="0.25" className="animate-path-twinkle" />
      <circle cx="10" cy="-18" r="5.5" fill="#FF4D6D" opacity="0.24" className="animate-path-twinkle" />
      <circle cx="-17" cy="-19" r="5" fill="#38BDF8" opacity="0.24" className="animate-path-twinkle" />

      {star && (
        <g transform="translate(0 -101)">
          <circle cx="0" cy="0" r="9.5" fill="#FFD233" opacity="0.3" className="animate-path-twinkle" />
          <polygon
            points="0,-7.2 2,-2.2 7.2,-2.2 3,0.9 4.5,6.2 0,3.1 -4.5,6.2 -3,0.9 -7.2,-2.2 -2,-2.2"
            fill="#FFE15A"
            stroke="#FFFBEB"
            strokeWidth="0.6"
          />
        </g>
      )}

      {candyCane && (
        <g transform="translate(22 -4)">
          <path d="M0,10 L0,-2 A3.5,3.5 0 0 1 7,-2" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          <path
            d="M0,10 L0,-2 A3.5,3.5 0 0 1 7,-2"
            stroke="#EF4444"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray="2.5 3"
            fill="none"
          />
        </g>
      )}

      {gifts?.map((g, idx) => (
        <g key={idx} transform={`translate(${g.dx} ${g.dy})`}>
          <rect x="0" y="0" width={g.w} height={g.h} rx="2" fill={g.box} />
          <rect x={g.w / 2 - 1.3} y="0" width="2.6" height={g.h} fill={g.ribbon} />
          <rect x="0" y={g.h / 2 - 1.2} width={g.w} height="2.4" fill={g.ribbon} />
          <path
            d={`M${g.w / 2},0 C${g.w / 2 - 4},-4 ${g.w / 2 - 5},-1 ${g.w / 2},0 C${g.w / 2 + 4},-4 ${g.w / 2 + 5},-1 ${g.w / 2},0`}
            fill={g.ribbon}
          />
        </g>
      ))}
    </g>
  );
}

function CozySnowman({ cx, baseY }: { cx: number; baseY: number }) {
  return (
    <g transform={`translate(${cx} ${baseY})`}>
      <ellipse cx="0" cy="4" rx="16" ry="5" fill="#04120D" opacity="0.45" />
      <circle cx="0" cy="-6" r="12" fill="#F0F9FF" stroke="#BAE6FD" strokeWidth="0.9" />
      <circle cx="0" cy="-21" r="8.5" fill="#F8FAFC" stroke="#BAE6FD" strokeWidth="0.9" />
      <circle cx="0" cy="-32" r="6.2" fill="#FFFFFF" stroke="#BAE6FD" strokeWidth="0.8" />
      <path d="M-8,-21 L-16,-27 M8,-21 L16,-26" stroke="#78350F" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M-6,-27 Q0,-24 6,-27" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <path d="M3,-26 L7,-19" stroke="#EF4444" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="-2.2" cy="-33.2" r="0.9" fill="#0F172A" />
      <circle cx="2.2" cy="-33.2" r="0.9" fill="#0F172A" />
      <polygon points="0,-31.5 6,-30.5 0,-29.6" fill="#F97316" />
      <circle cx="0" cy="-19" r="1.1" fill="#1E293B" />
      <circle cx="0" cy="-14" r="1.1" fill="#1E293B" />
      <path d="M-6,-36.5 Q0,-45 6,-36.5 Z" fill="#EF4444" />
      <rect x="-6.5" y="-37.5" width="13" height="2.4" rx="1.2" fill="#FFFFFF" />
      <circle cx="0" cy="-42.5" r="2" fill="#FFFFFF" />
    </g>
  );
}

function FestiveLantern({ cx, baseY }: { cx: number; baseY: number }) {
  return (
    <g transform={`translate(${cx} ${baseY})`}>
      <ellipse cx="0" cy="3" rx="10" ry="3.5" fill="#04120D" opacity="0.45" />
      <circle cx="0" cy="-42" r="24" fill="url(#lanternGlow)" className="animate-path-twinkle" />
      <rect x="-1.6" y="-36" width="3.2" height="38" rx="1.5" fill="#334155" />
      <rect x="-5" y="-2" width="10" height="4" rx="1.5" fill="#475569" />
      <polygon points="-5,-35 5,-35 7,-47 -7,-47" fill="#FEF08A" stroke="#F59E0B" strokeWidth="1" />
      <polygon points="-8,-47 8,-47 0,-54" fill="#1E293B" />
      <circle cx="0" cy="-41" r="2.8" fill="#FFFFFF" opacity="0.9" />
      <circle cx="0" cy="-28" r="2.3" fill="#EF4444" />
      <path d="M0,-28 L-4.5,-25 M0,-28 L4.5,-25" stroke="#EF4444" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  );
}

function CozyCottage({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-13" y="-12" width="26" height="14" rx="1.5" fill="#17382B" stroke="#245340" strokeWidth="0.8" />
      <polygon points="-16,-11 0,-23 16,-11" fill="#1F4D3A" />
      <path d="M-16,-11 L0,-23 L16,-11" stroke="#E0F2FE" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="6" y="-21" width="3.6" height="7" fill="#334155" />
      <circle cx="8" cy="-24" r="1.8" fill="#E0F2FE" opacity="0.45" />
      <circle cx="10.5" cy="-27.5" r="2.3" fill="#E0F2FE" opacity="0.3" />
      <rect x="-8" y="-8.5" width="5.5" height="5.5" rx="0.8" fill="#FDE047" />
      <rect x="2.5" y="-8.5" width="5.5" height="5.5" rx="0.8" fill="#FDE047" />
      <rect x="-8" y="-8.5" width="5.5" height="5.5" fill="#FFD233" opacity="0.35" className="animate-path-twinkle" />
    </g>
  );
}

export function PathPage() {
  const { userId, dashboard, offlineDemo, dataVersion, refreshDashboard } = useApp();
  const navigate = useNavigate();

  const [pathData, setPathData] = useState<{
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
  } | null>(null);
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [claimingStep, setClaimingStep] = useState<number | null>(null);
  const [claimBanner, setClaimBanner] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimedModal, setClaimedModal] = useState<{ title: string; promo_code: string } | null>(
    null,
  );
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [seasonCountdown, setSeasonCountdown] = useState(() => getNewYearSeasonCountdown());

  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const prizesScrollRef = useRef<HTMLDivElement | null>(null);
  const prizeButtonRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const [boardScrollEdges, setBoardScrollEdges] = useState({ top: false, bottom: false });
  const [prizeScrollEdges, setPrizeScrollEdges] = useState({ left: false, right: true });

  const syncBoardEdges = useCallback(() => {
    const el = boardScrollRef.current;
    if (!el) return;
    setBoardScrollEdges({
      top: el.scrollTop > 8,
      bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 8,
    });
  }, []);

  const syncPrizeEdges = useCallback(() => {
    const el = prizesScrollRef.current;
    if (!el) return;
    setPrizeScrollEdges({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSeasonCountdown(getNewYearSeasonCountdown());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (offlineDemo) return;
    let cancelled = false;
    api
      .getSmilePath(userId)
      .then((res) => {
        if (!cancelled) setPathData(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, offlineDemo, dataVersion]);

  const currentStep =
    pathData?.current_step ??
    Math.min(30, Math.max(1, dashboard?.user.total_smiles_count || dashboard?.user.streak_count || 5));

  const milestones = useMemo(() => {
    if (pathData?.milestones?.length) {
      return pathData.milestones.map((m) => {
        const meta = PATH_MILESTONE_BY_STEP.get(m.step);
        return {
          ...m,
          shortTitle: meta?.shortTitle ?? m.title,
          subtitle: meta?.subtitle ?? 'Промокод за прохождение шага',
          accent: meta?.accent ?? '#FFD233',
          badgeBg: meta?.badgeBg ?? 'from-[#FEF08A] to-[#F59E0B]',
          icon: meta?.icon ?? Gift,
        };
      });
    }
    return PATH_MILESTONES.map((meta) => ({
      step: meta.step,
      title: meta.title,
      shortTitle: meta.shortTitle,
      subtitle: meta.subtitle,
      reward_luchiki: 0,
      promo_code: null as string | null,
      reached: currentStep >= meta.step,
      claimed: false,
      accent: meta.accent,
      badgeBg: meta.badgeBg,
      icon: meta.icon,
    }));
  }, [pathData, currentStep]);

  const claimableMilestone = milestones.find((m) => m.reached && !m.claimed);
  const nextMilestone = milestones.find((m) => !m.reached) ?? milestones[milestones.length - 1];
  const activeMilestone =
    milestones.find((m) => m.step === selectedStep) ?? claimableMilestone ?? nextMilestone;

  const stepsLeftToActive = Math.max(0, activeMilestone.step - currentStep);
  const familyFriends = useMemo(
    () => (offlineDemo ? [] : (pathData?.friends ?? [])),
    [offlineDemo, pathData],
  );

  const tiles = useMemo<GridTile[]>(
    () => RAW_GRID_PATH.map((item, index) => ({ ...item, index })),
    [],
  );

  const activeTileIndex = useMemo(() => {
    let best = 0;
    for (let i = 0; i < tiles.length; i += 1) {
      if (tiles[i].stepValue <= currentStep) best = i;
    }
    return best;
  }, [tiles, currentStep]);

  const activePos = projectTile(tiles[activeTileIndex].u, tiles[activeTileIndex].v);
  const nextTileIndex = Math.min(tiles.length - 1, activeTileIndex + 1);

  useEffect(() => {
    const el = boardScrollRef.current;
    if (!el) return;
    const centerOnKot = () => {
      if (el.scrollHeight > el.clientHeight + 4) {
        const kotY = (activePos.y / BOARD_H) * el.scrollHeight;
        const targetTop = Math.max(0, kotY - el.clientHeight * 0.56);
        el.scrollTo({ top: targetTop, behavior: 'auto' });
      }
      syncBoardEdges();
    };
    const raf = window.requestAnimationFrame(centerOnKot);
    window.addEventListener('resize', syncBoardEdges);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', syncBoardEdges);
    };
  }, [activePos.y, syncBoardEdges]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(syncPrizeEdges);
    window.addEventListener('resize', syncPrizeEdges);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', syncPrizeEdges);
    };
  }, [milestones.length, syncPrizeEdges]);

  useEffect(() => {
    const btn = prizeButtonRefs.current[activeMilestone.step];
    if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeMilestone.step]);

  const scrollPrizesBy = (delta: number) => {
    prizesScrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const milestonePills = useMemo(() => {
    const kotLeft = activePos.x - 38;
    const kotRight = activePos.x + 38;
    const kotTop = activePos.y - 68;
    const kotBottom = activePos.y + 4;

    const overlapsKot = (x1: number, x2: number, yCenter: number) =>
      x2 > kotLeft && x1 < kotRight && yCenter + 15 > kotTop && yCenter - 15 < kotBottom;

    return tiles
      .filter((t) => t.milestoneStep && t.milestoneShort)
      .map((tile) => {
        const { x, y } = projectTile(tile.u, tile.v);
        const ms = milestones.find((m) => m.step === tile.milestoneStep);
        const estWidth = Math.min(148, Math.max(102, (tile.milestoneShort?.length ?? 8) * 7 + 44));
        const defaultAlign = tile.milestoneAlign ?? 'right';
        const offsetPx = 36;

        const rightBox = { x1: x + offsetPx, x2: x + offsetPx + estWidth };
        const leftBox = { x1: x - offsetPx - estWidth, x2: x - offsetPx };
        const canRight = rightBox.x2 <= BOARD_W - 4;
        const canLeft = leftBox.x1 >= 4;

        let align: 'left' | 'right' = defaultAlign;
        let yAdj = y;
        let extraX = offsetPx;

        const currentBox = align === 'right' ? rightBox : leftBox;
        if (overlapsKot(currentBox.x1, currentBox.x2, yAdj)) {
          const altAlign: 'left' | 'right' = align === 'right' ? 'left' : 'right';
          const altBox = altAlign === 'right' ? rightBox : leftBox;
          const altFits = altAlign === 'right' ? canRight : canLeft;
          if (altFits && !overlapsKot(altBox.x1, altBox.x2, yAdj)) {
            align = altAlign;
          } else {
            extraX = 46;
            const pushedBox =
              align === 'right'
                ? { x1: x + extraX, x2: x + extraX + estWidth }
                : { x1: x - extraX - estWidth, x2: x - extraX };
            if (overlapsKot(pushedBox.x1, pushedBox.x2, yAdj)) {
              yAdj = yAdj >= activePos.y - 26 ? Math.min(BOARD_H - 18, yAdj + 24) : Math.max(20, yAdj - 24);
            }
          }
        }

        const leftPct = ((x + extraX) / BOARD_W) * 100;
        const rightPct = ((BOARD_W - (x - extraX)) / BOARD_W) * 100;
        const topPct = (yAdj / BOARD_H) * 100;

        return {
          tile,
          ms,
          align,
          leftPct: Math.min(68, leftPct),
          rightPct: Math.min(68, rightPct),
          topPct,
        };
      })
      .filter((entry): entry is typeof entry & { ms: NonNullable<typeof entry.ms> } => Boolean(entry.ms));
  }, [tiles, milestones, activePos.x, activePos.y]);

  const familyBadges = useMemo(() => {
    const usedByTile = new Map<number, number>();
    return familyFriends.map((member, idx) => {
      let best = 0;
      for (let i = 0; i < tiles.length; i += 1) {
        if (tiles[i].stepValue <= member.step) best = i;
      }
      const pos = projectTile(tiles[best].u, tiles[best].v);
      const count = usedByTile.get(best) ?? 0;
      usedByTile.set(best, count + 1);
      const sameAsSelf = best === activeTileIndex;
      const leftPct = Math.min(76, Math.max(24, (pos.x / BOARD_W) * 100 + (sameAsSelf ? 22 : 14)));
      const topPct = Math.max(
        8,
        Math.min(92, (pos.y / BOARD_H) * 100 - count * 7 + (sameAsSelf ? 6 : 0)),
      );
      return {
        key: `${member.name}-${member.step}-${idx}`,
        name: member.name,
        step: member.step,
        leftPct,
        topPct,
      };
    });
  }, [familyFriends, tiles, activeTileIndex]);

  const renderOrderedTiles = useMemo(
    () =>
      [...tiles].sort((a, b) => {
        const pa = projectTile(a.u, a.v);
        const pb = projectTile(b.u, b.v);
        return pa.y - pb.y;
      }),
    [tiles],
  );

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
  };

  const handleClaim = async (step: number) => {
    if (claimingStep !== null) return;
    if (offlineDemo) {
      setClaimError('Получение промокодов доступно после входа в аккаунт');
      return;
    }
    setClaimingStep(step);
    setClaimError(null);
    try {
      const res = await api.claimPathMilestone(userId, step);
      const meta = PATH_MILESTONE_BY_STEP.get(res.step);
      const prizeTitle = res.title || meta?.title || `Шаг ${res.step}`;
      setClaimBanner(`${prizeTitle}: промокод ${res.promo_code} доступен в разделе «Лучики»`);
      setClaimedModal({ title: prizeTitle, promo_code: res.promo_code });
      confetti({
        particleCount: 55,
        spread: 65,
        origin: { y: 0.65 },
        colors: ['#FFD233', '#10D876', '#FF4D6D', '#38BDF8', '#FFFFFF'],
      });
      const fresh = await api.getSmilePath(userId);
      setPathData(fresh);
      setSelectedStep(step);
      await refreshDashboard();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Не удалось получить награду');
    } finally {
      setClaimingStep(null);
    }
  };

  const ActiveIcon = activeMilestone.icon;

  return (
    <div className="h-dvh flex flex-col relative overflow-hidden px-4 pt-3 pb-[calc(4.75rem+env(safe-area-inset-bottom))]">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -top-8 -left-16 w-[140%] h-48 opacity-55 blur-2xl"
          style={{
            background:
              'linear-gradient(112deg, transparent 8%, rgba(16,216,118,0.38) 32%, rgba(56,189,248,0.4) 56%, rgba(168,85,247,0.28) 78%, transparent 95%)',
          }}
        />
        <div className="absolute top-36 right-2 w-48 h-48 rounded-full bg-[#FFD233]/14 blur-3xl" />
        <div className="absolute bottom-32 left-0 w-52 h-52 rounded-full bg-[#10D876]/16 blur-3xl" />

        {FALLING_FLAKES.map((flake, idx) => (
          <span
            key={idx}
            style={{
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
            }}
            className="absolute top-0 rounded-full bg-white/85 shadow-[0_0_6px_rgba(255,255,255,0.9)] animate-path-snow"
          />
        ))}
      </div>

      <div className="relative z-20 shrink-0 space-y-1.5">
        <div>
          <h1 className="text-[20px] font-bold text-white tracking-tight leading-tight">
            Новогодний путь улыбки
          </h1>
          <p className="text-[12px] text-[#A7F3D0]/90 mt-0.5">
            Оплачивайте улыбкой, чтобы продвигаться дальше
          </p>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-[#FFD233]/40 backdrop-blur-sm text-[11.5px] text-[#FEF3C7] w-fit max-w-full">
          <Clock className="w-3.5 h-3.5 text-[#FFD233] shrink-0" aria-hidden="true" />
          <span className="truncate">
            До конца сезона:{' '}
            <strong className="text-white font-bold tabular-nums">{seasonCountdown.label}</strong>
          </span>
        </div>

        <svg
          viewBox="0 0 390 36"
          className="w-[calc(100%+2rem)] -mx-4 h-8 pointer-events-none block -mb-1"
          fill="none"
        >
          <path
            d="M-6 5 Q68 28 142 12 T282 15 T396 6"
            stroke="#1F5E44"
            strokeWidth="1.8"
          />
          {[
            { cx: 28, cy: 15, c: '#FF4D6D', delay: '0s' },
            { cx: 74, cy: 18, c: '#FFD233', delay: '0.4s' },
            { cx: 122, cy: 15, c: '#10D876', delay: '0.9s' },
            { cx: 174, cy: 11, c: '#38BDF8', delay: '1.3s' },
            { cx: 226, cy: 16, c: '#FFD233', delay: '0.2s' },
            { cx: 278, cy: 15, c: '#FF4D6D', delay: '1.1s' },
            { cx: 330, cy: 13, c: '#10D876', delay: '0.6s' },
            { cx: 372, cy: 9, c: '#38BDF8', delay: '1.5s' },
          ].map((b, i) => (
            <g key={i}>
              <circle
                cx={b.cx}
                cy={b.cy + 4}
                r="8.5"
                fill={b.c}
                opacity="0.28"
                style={{ animationDelay: b.delay }}
                className="animate-path-twinkle"
              />
              <rect x={b.cx - 1.5} y={b.cy - 1} width="3" height="2.6" rx="0.7" fill="#94A3B8" />
              <ellipse cx={b.cx} cy={b.cy + 4} rx="3.2" ry="4.2" fill={b.c} />
              <circle cx={b.cx - 1} cy={b.cy + 2.5} r="1" fill="white" opacity="0.75" />
            </g>
          ))}
        </svg>
      </div>

      <div className="relative flex-1 min-h-0 my-1 select-none">
        {boardScrollEdges.top && (
          <div className="pointer-events-none absolute top-0 inset-x-0 h-7 bg-gradient-to-b from-[#081F20] to-transparent z-30" />
        )}
        {boardScrollEdges.bottom && (
          <div className="pointer-events-none absolute bottom-0 inset-x-0 h-7 bg-gradient-to-t from-[#071C15] to-transparent z-30" />
        )}

        <div
          ref={boardScrollRef}
          onScroll={syncBoardEdges}
          className="h-full overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar flex flex-col items-center"
        >
          <div className="relative w-full max-w-[356px] aspect-[360/470] shrink-0 my-auto">
          <svg
            viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
            className="w-full h-full overflow-visible"
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <linearGradient id="isoActiveTop" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#34F599" />
                <stop offset="100%" stopColor="#08A652" />
              </linearGradient>
              <linearGradient id="isoGoldTop" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="55%" stopColor="#FFD233" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
              <linearGradient id="isoClaimedGoldTop" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8F6E2A" />
                <stop offset="100%" stopColor="#5D4415" />
              </linearGradient>
              <linearGradient id="isoPassedTop" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#1E6B4B" />
                <stop offset="100%" stopColor="#134C34" />
              </linearGradient>
              <linearGradient id="snowHillFar" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#134234" stopOpacity="0.82" />
                <stop offset="100%" stopColor="#09211A" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="snowHillNear" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#1A5442" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#071C15" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="moonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FEF9C3" />
                <stop offset="100%" stopColor="#FDE047" />
              </linearGradient>
              <radialGradient id="isoGoldHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFD233" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#FFD233" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="isoGreenHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#10D876" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#10D876" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="lanternGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FDE047" stopOpacity="0.58" />
                <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="moonHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle cx="312" cy="40" r="44" fill="url(#moonHalo)" />
            <g transform="translate(312 40)">
              <circle cx="0" cy="0" r="19" fill="url(#moonGrad)" />
              <circle cx="8" cy="-4" r="16.5" fill="#092324" />
            </g>

            {STARS.map((star, idx) =>
              star.fourPoint ? (
                <g
                  key={idx}
                  transform={`translate(${star.x} ${star.y})`}
                  style={{ animationDelay: star.delay }}
                  className="animate-path-twinkle"
                >
                  <path
                    d={`M0,${-star.r * 2.2} L${star.r * 0.65},${-star.r * 0.65} L${star.r * 2.2},0 L${star.r * 0.65},${star.r * 0.65} L0,${star.r * 2.2} L${-star.r * 0.65},${star.r * 0.65} L${-star.r * 2.2},0 L${-star.r * 0.65},${-star.r * 0.65} Z`}
                    fill={star.c}
                  />
                </g>
              ) : (
                <circle
                  key={idx}
                  cx={star.x}
                  cy={star.y}
                  r={star.r}
                  fill={star.c}
                  style={{ animationDelay: star.delay }}
                  className="animate-path-twinkle"
                />
              ),
            )}

            {SVG_SNOWFLAKES.map((sf, idx) => (
              <g
                key={idx}
                transform={`translate(${sf.x} ${sf.y})`}
                opacity="0.55"
                style={{ animationDelay: sf.delay }}
                className="animate-path-twinkle"
              >
                <line x1={-sf.s} y1="0" x2={sf.s} y2="0" stroke="#E0F2FE" strokeWidth="1" strokeLinecap="round" />
                <line x1="0" y1={-sf.s} x2="0" y2={sf.s} stroke="#E0F2FE" strokeWidth="1" strokeLinecap="round" />
                <line
                  x1={-sf.s * 0.7}
                  y1={-sf.s * 0.7}
                  x2={sf.s * 0.7}
                  y2={sf.s * 0.7}
                  stroke="#E0F2FE"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
                <line
                  x1={sf.s * 0.7}
                  y1={-sf.s * 0.7}
                  x2={-sf.s * 0.7}
                  y2={sf.s * 0.7}
                  stroke="#E0F2FE"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
              </g>
            ))}

            <path
              d="M-12 128 Q64 94 146 116 T310 102 T372 118 L372 184 L-12 184 Z"
              fill="url(#snowHillFar)"
            />
            <path
              d="M-12 128 Q64 94 146 116 T310 102 T372 118"
              stroke="#BAE6FD"
              strokeWidth="1.3"
              opacity="0.35"
              fill="none"
            />
            <path
              d="M-12 146 Q92 124 188 144 T372 132 L372 192 L-12 192 Z"
              fill="url(#snowHillNear)"
            />

            <CozyCottage x={88} y={118} scale={0.92} />
            <CozyCottage x={264} y={114} scale={0.82} />

            <ellipse cx="176" cy="442" rx="158" ry="30" fill="#0F3527" opacity="0.52" />
            <path
              d="M20 444 Q98 424 182 436 T344 434"
              stroke="#BAE6FD"
              strokeWidth="1.2"
              opacity="0.22"
              fill="none"
            />

            <FestiveSpruce {...FESTIVE_TREES[0]} />
            <FestiveSpruce {...FESTIVE_TREES[1]} />
            <CozySnowman cx={36} baseY={272} />
            <FestiveLantern cx={330} baseY={344} />

            {renderOrderedTiles.map((tile) => {
              const { x, y } = projectTile(tile.u, tile.v);
              const isCurrent = tile.index === activeTileIndex;
              const isNext = tile.index === nextTileIndex && tile.index !== activeTileIndex;
              const isPassed = tile.index < activeTileIndex;
              const isMilestone = Boolean(tile.milestoneStep);
              const milestoneState = tile.milestoneStep
                ? milestones.find((m) => m.step === tile.milestoneStep)
                : undefined;
              const isClaimed = Boolean(milestoneState?.claimed);
              const isClaimable = Boolean(milestoneState?.reached && !milestoneState?.claimed);
              const isSelected = Boolean(tile.milestoneStep && tile.milestoneStep === activeMilestone.step);

              let topFill = '#133A2C';
              let leftFill = '#0C281E';
              let rightFill = '#081D16';
              let stroke = '#276A4E';
              let strokeWidth = 1.1;
              let strokeDasharray: string | undefined;

              if (isMilestone && !isClaimed) {
                topFill = 'url(#isoGoldTop)';
                leftFill = '#D97706';
                rightFill = '#92400E';
                stroke = isCurrent ? '#86EFAC' : isSelected ? '#FFFFFF' : '#FEF08A';
                strokeWidth = isCurrent || isSelected ? 2.1 : 1.6;
              } else if (isMilestone && isClaimed) {
                topFill = 'url(#isoClaimedGoldTop)';
                leftFill = '#4B3611';
                rightFill = '#33240B';
                stroke = isCurrent ? '#86EFAC' : isSelected ? '#FDE68A' : '#B89348';
                strokeWidth = isCurrent || isSelected ? 1.9 : 1.4;
              } else if (isCurrent) {
                topFill = 'url(#isoActiveTop)';
                leftFill = '#08A652';
                rightFill = '#067A3C';
                stroke = '#BBF7D0';
                strokeWidth = 1.8;
              } else if (isPassed) {
                topFill = 'url(#isoPassedTop)';
                leftFill = '#0F3D2A';
                rightFill = '#0B2C1E';
                stroke = '#2DD4BF';
                strokeWidth = 1.1;
              } else if (isNext) {
                topFill = '#1A523C';
                leftFill = '#103828';
                rightFill = '#0B271C';
                stroke = '#6EE7B7';
                strokeWidth = 1.6;
                strokeDasharray = '4 2.5';
              }

              return (
                <g
                  key={tile.index}
                  onClick={() => {
                    if (tile.milestoneStep) {
                      setSelectedStep(tile.milestoneStep);
                      if (isClaimable) {
                        void handleClaim(tile.milestoneStep);
                      }
                    }
                  }}
                  style={{ cursor: isMilestone ? 'pointer' : 'default' }}
                >
                  {isMilestone && !isClaimed && (
                    <ellipse cx={x} cy={y + 3} rx={44} ry={25} fill="url(#isoGoldHalo)" />
                  )}
                  {isCurrent && (
                    <ellipse cx={x} cy={y + 5} rx={48} ry={28} fill="url(#isoGreenHalo)" />
                  )}

                  <polygon points={diamondLeftPoints(x, y)} fill={leftFill} />
                  <polygon points={diamondRightPoints(x, y)} fill={rightFill} />

                  <polygon
                    points={diamondTopPoints(x, y)}
                    fill={topFill}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeDasharray={strokeDasharray}
                    strokeLinejoin="round"
                  />

                  {(isCurrent || (isMilestone && !isClaimed)) && (
                    <polygon
                      points={diamondTopPoints(x, y, ISO_W - 7, ISO_H - 3.5)}
                      fill="none"
                      stroke="white"
                      strokeOpacity="0.34"
                      strokeWidth="1"
                    />
                  )}

                  {isMilestone && (
                    <g transform={`translate(${x} ${y - 2})`} opacity={isClaimed ? 0.78 : 1}>
                      <rect
                        x="-6.5"
                        y="-5"
                        width="13"
                        height="10"
                        rx="2"
                        fill={isClaimed ? '#7C2D12' : '#EF4444'}
                        stroke={isClaimed ? '#D6B36A' : '#FFFBEB'}
                        strokeWidth="0.8"
                      />
                      <rect x="-1.2" y="-5" width="2.4" height="10" fill={isClaimed ? '#D6B36A' : '#FEF08A'} />
                      <rect x="-6.5" y="-1" width="13" height="2.2" fill={isClaimed ? '#D6B36A' : '#FEF08A'} />
                      {isClaimed && (
                        <g transform="translate(5.5 4)">
                          <circle cx="0" cy="0" r="4.2" fill="#08A652" stroke="#0B2920" strokeWidth="1" />
                          <path
                            d="M-2,0 L-0.5,1.6 L2.2,-1.4"
                            stroke="#FFFFFF"
                            strokeWidth="1.3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            fill="none"
                          />
                        </g>
                      )}
                    </g>
                  )}

                  {isNext && !isMilestone && (
                    <g opacity="0.9">
                      <ellipse cx={x} cy={y} rx={8} ry={4.2} fill="#34D399" opacity="0.28" />
                      <ellipse cx={x} cy={y} rx={3.5} ry={2} fill="#A7F3D0" />
                    </g>
                  )}
                </g>
              );
            })}

            <FestiveSpruce {...FESTIVE_TREES[2]} />
            <FestiveSpruce {...FESTIVE_TREES[3]} />
          </svg>

          {milestonePills.map(({ tile, ms, align, leftPct, rightPct, topPct }) => {
            const claimed = ms.claimed;
            const claimable = ms.reached && !ms.claimed;
            const isSelected = ms.step === activeMilestone.step;
            const PillIcon = claimed ? Check : ms.icon;

            return (
              <button
                key={tile.stepValue}
                type="button"
                onClick={() => {
                  setSelectedStep(ms.step);
                  if (claimable) {
                    void handleClaim(ms.step);
                  }
                }}
                style={
                  align === 'left'
                    ? { right: `${rightPct}%`, top: `${topPct}%` }
                    : { left: `${leftPct}%`, top: `${topPct}%` }
                }
                className={`absolute -translate-y-1/2 z-30 whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-bold shadow-lg transition flex items-center gap-1 active:scale-95 ${
                  claimed
                    ? 'bg-[#2C2414]/92 text-[#E8CA82] border border-[#A68236]/70'
                    : claimable
                      ? `bg-gradient-to-r ${ms.badgeBg} text-[#0A2E1A] ring-2 ring-white animate-pulse`
                      : isSelected
                        ? 'bg-[#FFFBEB] text-[#0F172A] ring-2 ring-[#FFD233]'
                        : 'bg-[#0F2F24]/92 text-[#FEF3C7] border border-[#FFD233]/55 backdrop-blur-sm'
                }`}
              >
                <PillIcon className={`w-3 h-3 shrink-0 ${claimed ? 'text-[#34D399]' : ''}`} />
                <span>{tile.milestoneShort}</span>
              </button>
            );
          })}

          {familyBadges.map((badge) => (
            <div
              key={badge.key}
              style={{
                left: `${badge.leftPct}%`,
                top: `${badge.topPct}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none"
            >
              <span className="px-3 py-1 rounded-full bg-[#5B35E5] text-white text-[11px] font-semibold shadow-lg whitespace-nowrap border-[1.5px] border-white/80">
                {badge.name} · шаг {badge.step}
              </span>
            </div>
          ))}

          <div
            style={{
              left: `${(activePos.x / BOARD_W) * 100}%`,
              top: `${((activePos.y - 30) / BOARD_H) * 100}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none"
          >
            <motion.div
              animate={{ y: [0, -6, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            >
              <SberKot
                mood="newyear"
                className="w-[66px] h-[66px] drop-shadow-[0_8px_14px_rgba(0,0,0,0.5)]"
              />
            </motion.div>
          </div>
          </div>
        </div>
      </div>

      <div className="rounded-[22px] bg-white p-3.5 text-[#101828] shadow-floating relative z-20 shrink-0 space-y-2.5 border border-[#E6F9EE]/80 mb-1.5">
        {claimBanner && (
          <div className="rounded-xl bg-[#EAF7EF] border border-[#BFE6CE] px-3 py-2 text-[12px] font-bold text-[#0E6E36] text-center">
            {claimBanner}
          </div>
        )}
        {claimError && (
          <div className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-[12px] font-semibold text-[#DC2626] text-center">
            {claimError}
          </div>
        )}

        <div className="relative flex items-center">
          {prizeScrollEdges.left && (
            <button
              type="button"
              aria-label="Предыдущие призы"
              onClick={() => scrollPrizesBy(-150)}
              className="absolute left-0 z-10 w-7 h-7 rounded-full bg-white/95 border border-[#E2E7EE] shadow-sm flex items-center justify-center text-[#101828] active:scale-95 transition"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <div
            ref={prizesScrollRef}
            onScroll={syncPrizeEdges}
            onWheel={(event) => {
              if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
                event.currentTarget.scrollLeft += event.deltaY;
              }
            }}
            className={`flex gap-1.5 overflow-x-auto touch-pan-x scroll-smooth no-scrollbar py-0.5 w-full ${
              prizeScrollEdges.left ? 'pl-8' : ''
            } ${prizeScrollEdges.right ? 'pr-8' : ''}`}
          >
            {milestones.map((m) => {
              const Icon = m.claimed ? Check : m.icon;
              const isActive = m.step === activeMilestone.step;
              const isReady = m.reached && !m.claimed;
              return (
                <button
                  key={m.step}
                  ref={(node) => {
                    prizeButtonRefs.current[m.step] = node;
                  }}
                  type="button"
                  onClick={() => setSelectedStep(m.step)}
                  className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11.5px] font-semibold border transition ${
                    m.claimed
                      ? isActive
                        ? 'bg-[#EAF7EF] border-[#159E4C] text-[#0E6E36]'
                        : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#0E6E36]'
                      : isReady
                        ? 'bg-[#FEF8E7] border-[#F59E0B] text-[#92400E]'
                        : isActive
                          ? 'bg-[#101828] border-[#101828] text-white'
                          : 'bg-[#F6F8FA] border-[#E2E7EE] text-[#475569]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{m.step} · {m.shortTitle}</span>
                </button>
              );
            })}
          </div>

          {prizeScrollEdges.right && (
            <button
              type="button"
              aria-label="Следующие призы"
              onClick={() => scrollPrizesBy(150)}
              className="absolute right-0 z-10 w-7 h-7 rounded-full bg-white/95 border border-[#E2E7EE] shadow-sm flex items-center justify-center text-[#101828] active:scale-95 transition"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-[#F8FAFC] border border-[#E6EDF3] px-3 py-2.5 space-y-2">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white shadow-sm"
              style={{ backgroundColor: activeMilestone.claimed ? '#08A652' : activeMilestone.accent }}
            >
              <ActiveIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-[#0F172A] truncate">
                  {activeMilestone.title}
                </p>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                    activeMilestone.claimed
                      ? 'bg-[#E6F9EE] text-[#067A3C]'
                      : activeMilestone.reached
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#F1F5F9] text-[#64748B]'
                  }`}
                >
                  {activeMilestone.claimed
                    ? 'Получен'
                    : activeMilestone.reached
                      ? 'Доступен'
                      : 'Промокод'}
                </span>
              </div>
              <p className="text-[11.5px] text-[#64748B] mt-0.5 leading-4">
                {activeMilestone.claimed
                  ? 'Промокод доступен ниже и в разделе «Лучики»'
                  : activeMilestone.reached
                    ? activeMilestone.subtitle
                    : `Шаг ${activeMilestone.step} — осталось ${stepsLeftToActive} ${pluralRu(stepsLeftToActive, ['шаг', 'шага', 'шагов'])}`}
              </p>
            </div>
          </div>

          {activeMilestone.claimed && activeMilestone.promo_code && (
            <button
              type="button"
              onClick={() => handleCopyCode(activeMilestone.promo_code!)}
              className="w-full rounded-xl bg-[#E6F9EE] border border-[#10D876]/40 px-3 py-2 flex items-center justify-between text-[#067A3C] font-bold text-[13px] active:scale-[0.99] transition"
            >
              <span className="tabular-nums">{activeMilestone.promo_code}</span>
              <span className="inline-flex items-center gap-1 text-[11.5px]">
                {copiedCode === activeMilestone.promo_code ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Скопировано</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Копировать</span>
                  </>
                )}
              </span>
            </button>
          )}
        </div>

        {activeMilestone.reached && !activeMilestone.claimed ? (
          <SberButton
            variant="gold"
            loading={claimingStep === activeMilestone.step}
            onClick={() => void handleClaim(activeMilestone.step)}
          >
            Забрать промокод
          </SberButton>
        ) : claimableMilestone ? (
          <SberButton
            variant="gold"
            loading={claimingStep === claimableMilestone.step}
            onClick={() => void handleClaim(claimableMilestone.step)}
          >
            Забрать промокод шага {claimableMilestone.step}
          </SberButton>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <SberButton variant="secondary" onClick={() => navigate('/map')}>
              Терминалы рядом
            </SberButton>
            <SberButton onClick={() => navigate('/rewards')}>Призы сезона</SberButton>
          </div>
        )}
      </div>

      <AnimatePresence>
        {claimedModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setClaimedModal(null)}
            className="fixed inset-0 z-50 bg-[#0B131E]/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          >
            <motion.div
              initial={{ y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 60, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[380px] rounded-[28px] bg-white p-6 text-center space-y-4 shadow-floating relative"
            >
              <button
                type="button"
                onClick={() => setClaimedModal(null)}
                aria-label="Закрыть"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#F4F7F9] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
              <SberKot mood="thumbsup" className="w-24 h-24 mx-auto" />
              <div>
                <h3 className="text-[20px] font-bold text-[#0F172A]">Промокод получен!</h3>
                <p className="text-[13px] text-[#64748B] mt-1">{claimedModal.title}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyCode(claimedModal.promo_code)}
                className="w-full rounded-2xl bg-[#E6F9EE] border border-[#10D876]/40 px-4 py-3 flex items-center justify-between text-[#067A3C] font-bold"
              >
                <span className="tabular-nums">{claimedModal.promo_code}</span>
                <span className="inline-flex items-center gap-1 text-[12px]">
                  {copiedCode === claimedModal.promo_code ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copiedCode === claimedModal.promo_code ? 'Скопировано' : 'Копировать'}
                </span>
              </button>
              <p className="text-[12px] text-[#64748B]">
                Промокод сохранён в разделе «Лучики → Мои награды и промокоды»
              </p>
              <SberButton onClick={() => setClaimedModal(null)}>Отлично</SberButton>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
