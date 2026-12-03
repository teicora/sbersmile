import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { SberButton } from '../components/ui/SberButton';
import { SberKot } from '../components/ui/SberKot';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { pluralRu } from '../utils/plural';

interface GridTile {
  index: number;
  u: number;
  v: number;
  stepValue: number;
  milestoneStep?: number;
  milestoneLabel?: string;
  milestoneAlign?: 'left' | 'right';
  fade?: number;
}

const RAW_GRID_PATH: Array<{
  u: number;
  v: number;
  stepValue: number;
  milestoneStep?: number;
  milestoneLabel?: string;
  milestoneAlign?: 'left' | 'right';
  fade?: number;
}> = [
  // Segment 1: bottom-left ascending up-right (steps 1..4)
  { u: -2, v: 0, stepValue: 1 },
  { u: -1, v: 0, stepValue: 2 },
  { u: 0, v: 0, stepValue: 3 },
  { u: 1, v: 0, stepValue: 4 },
  // Segment 2: turning up-left (steps 5..7)
  { u: 1, v: 1, stepValue: 5 },
  { u: 1, v: 2, stepValue: 6 },
  { u: 1, v: 3, stepValue: 7 },
  // Segment 3: sweeping up-right to Milestone 10
  { u: 2, v: 3, stepValue: 8 },
  { u: 3, v: 3, stepValue: 9 },
  {
    u: 4,
    v: 3,
    stepValue: 10,
    milestoneStep: 10,
    milestoneLabel: '10 · +100 Лучиков',
    milestoneAlign: 'right',
  },
  // Segment 4: sweeping up-left (steps 12..16)
  { u: 4, v: 4, stepValue: 12 },
  { u: 4, v: 5, stepValue: 14 },
  { u: 4, v: 6, stepValue: 16 },
  { u: 4, v: 7, stepValue: 17 },
  // Segment 5: sweeping up-right to Milestone 20
  { u: 5, v: 7, stepValue: 18 },
  { u: 6, v: 7, stepValue: 19 },
  {
    u: 7,
    v: 7,
    stepValue: 20,
    milestoneStep: 20,
    milestoneLabel: '20 · Умная колонка',
    milestoneAlign: 'left',
  },
  // Segment 6: fading into snowy night toward Step 30
  { u: 7, v: 8, stepValue: 25, fade: 0.55 },
  { u: 7, v: 9, stepValue: 30, fade: 0.25 },
];

const ISO_W = 30;
const ISO_H = 16;
const ISO_DEPTH = 12;
const ORIGIN_X = 174;
const ORIGIN_Y = 398;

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

const SNOW_DOTS = [
  { x: 48, y: 68, r: 2, o: 0.65 },
  { x: 118, y: 52, r: 1.5, o: 0.5, gold: true },
  { x: 222, y: 74, r: 2, o: 0.55 },
  { x: 326, y: 108, r: 1.8, o: 0.6 },
  { x: 266, y: 146, r: 1.6, o: 0.45 },
  { x: 74, y: 242, r: 2, o: 0.5 },
  { x: 304, y: 232, r: 2.2, o: 0.6 },
  { x: 52, y: 312, r: 1.6, o: 0.55, gold: true },
  { x: 276, y: 368, r: 1.8, o: 0.5 },
  { x: 146, y: 314, r: 1.5, o: 0.45 },
];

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
      reached: boolean;
      claimed: boolean;
    }>;
    friends: Array<{ name: string; step: number }>;
  } | null>(null);
  const [claimingStep, setClaimingStep] = useState<number | null>(null);
  const [claimBanner, setClaimBanner] = useState<string | null>(null);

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
    pathData?.current_step ?? Math.min(30, Math.max(1, dashboard?.user.streak_count ?? 5));
  const totalSteps = pathData?.total_steps ?? 30;
  const nextMilestoneTitle = pathData?.next_milestone_title ?? '+100 Лучиков';
  const stepsLeft =
    pathData?.steps_to_next ?? Math.max(1, (Math.ceil(currentStep / 10) * 10 || 10) - currentStep);
  const topFriend = pathData?.friends[0] ?? { name: 'Никита', step: 7 };

  const claimableMilestone = pathData?.milestones.find((m) => m.reached && !m.claimed);

  const tiles = useMemo<GridTile[]>(
    () => RAW_GRID_PATH.map((item, index) => ({ ...item, index })),
    [],
  );

  // Map currentStep & friend step onto tile indices cleanly
  const activeTileIndex = useMemo(() => {
    let best = 0;
    for (let i = 0; i < tiles.length; i += 1) {
      if (tiles[i].stepValue <= currentStep) best = i;
    }
    return best;
  }, [tiles, currentStep]);

  const friendTileIndex = useMemo(() => {
    let best = 6;
    for (let i = 0; i < tiles.length; i += 1) {
      if (tiles[i].stepValue <= topFriend.step) best = i;
    }
    if (best === activeTileIndex) {
      return Math.min(tiles.length - 3, best + 2);
    }
    return best;
  }, [tiles, topFriend.step, activeTileIndex]);

  // Painter's algorithm: render back-to-front (smaller y first, larger y last)
  const renderOrderedTiles = useMemo(
    () =>
      [...tiles].sort((a, b) => {
        const pa = projectTile(a.u, a.v);
        const pb = projectTile(b.u, b.v);
        return pa.y - pb.y;
      }),
    [tiles],
  );

  const activePos = projectTile(tiles[activeTileIndex].u, tiles[activeTileIndex].v);
  const friendPos = projectTile(tiles[friendTileIndex].u, tiles[friendTileIndex].v);
  const nextTileIndex = Math.min(tiles.length - 1, activeTileIndex + 1);
  const nextPos = projectTile(tiles[nextTileIndex].u, tiles[nextTileIndex].v);

  const handleClaim = async (step: number) => {
    if (claimingStep !== null || offlineDemo) return;
    setClaimingStep(step);
    try {
      const res = await api.claimPathMilestone(userId, step);
      setClaimBanner(`Получено +${res.reward_luchiki} Лучиков за шаг ${res.step}!`);
      const fresh = await api.getSmilePath(userId);
      setPathData(fresh);
      await refreshDashboard();
    } finally {
      setClaimingStep(null);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-76px)] flex flex-col justify-between relative overflow-hidden px-4 pt-4 pb-24">
      {/* Subtle Night Ambient Glow */}
      <div className="absolute -top-8 right-2 w-48 h-48 rounded-full bg-[#FEF08A]/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-28 left-2 w-44 h-44 rounded-full bg-[#10D876]/12 blur-3xl pointer-events-none" />

      {/* Festive Garland */}
      <svg
        viewBox="0 0 390 48"
        className="w-full h-11 absolute top-14 left-0 pointer-events-none"
        fill="none"
      >
        <path
          d="M0 10 Q100 34 195 16 T390 22"
          stroke="#1D4B36"
          strokeWidth="1.5"
        />
        {[
          { cx: 44, cy: 20, c: '#FFD233' },
          { cx: 102, cy: 25, c: '#10D876' },
          { cx: 158, cy: 20, c: '#FB7185' },
          { cx: 218, cy: 17, c: '#FFD233' },
          { cx: 278, cy: 14, c: '#10D876' },
          { cx: 336, cy: 17, c: '#FFD233' },
        ].map((b, i) => (
          <g key={i}>
            <circle cx={b.cx} cy={b.cy} r="7" fill={b.c} opacity="0.22" />
            <circle cx={b.cx} cy={b.cy} r="3.8" fill={b.c} />
          </g>
        ))}
      </svg>

      {/* Crescent Moon */}
      <div className="absolute top-[74px] right-10 w-12 h-12 rounded-full bg-[#FEF3C7] shadow-[0_0_45px_rgba(254,243,199,0.45)] pointer-events-none">
        <div className="w-10 h-10 rounded-full bg-[#092117] translate-x-3 -translate-y-1" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-2 relative z-10">
        <h1 className="text-[20px] font-bold text-white tracking-tight">
          Новогодний путь улыбки
        </h1>
        <span className="px-3 py-1 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[12px] font-bold shrink-0 shadow-sm">
          Шаг {currentStep} / {totalSteps}
        </span>
      </div>

      {/* Isometric Diamond Board (exact aspect ratio so SVG and overlays lock 1:1) */}
      <div className="relative flex-1 flex items-center justify-center my-1 select-none">
        <div className="relative w-full max-w-[360px] aspect-[360/440]">
          <svg
            viewBox="0 0 360 440"
            className="w-full h-full overflow-visible"
            preserveAspectRatio="xMidYMid meet"
          >
          <defs>
            <linearGradient id="isoActiveTop" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2BF08E" />
              <stop offset="100%" stopColor="#08A652" />
            </linearGradient>
            <linearGradient id="isoGoldTop" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFE15A" />
              <stop offset="100%" stopColor="#FFB000" />
            </linearGradient>
            <linearGradient id="isoBeam" x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#FFD233" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#FFD233" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="isoGoldHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFD233" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#FFD233" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="isoGreenHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#10D876" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#10D876" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Drifting snow / starry dots */}
          {SNOW_DOTS.map((dot, idx) => (
            <circle
              key={idx}
              cx={dot.x}
              cy={dot.y}
              r={dot.r}
              fill={dot.gold ? '#FDE047' : '#E2F8EE'}
              opacity={dot.o}
            />
          ))}

          {/* Winter Spruce Trees (matching Figma layout) */}
          {/* Left mid spruce */}
          <g opacity="0.9">
            <polygon points="44,148 25,196 63,196" fill="#113A2A" />
            <polygon points="44,174 20,228 68,228" fill="#154734" />
          </g>
          {/* Right upper spruce */}
          <g opacity="0.88">
            <polygon points="304,116 286,158 322,158" fill="#113A2A" />
            <polygon points="304,140 282,186 326,186" fill="#154734" />
          </g>
          {/* Bottom-left spruce */}
          <g opacity="0.72">
            <polygon points="28,332 10,384 46,384" fill="#0F3525" />
            <polygon points="28,360 4,414 52,414" fill="#144430" />
          </g>
          {/* Bottom-right spruce */}
          <g opacity="0.92">
            <polygon points="326,282 304,340 348,340" fill="#113A2A" />
            <polygon points="326,314 298,378 354,378" fill="#164A36" />
          </g>

          {/* 3D Isometric Diamond Tiles (back-to-front) */}
          {renderOrderedTiles.map((tile) => {
            const { x, y } = projectTile(tile.u, tile.v);
            const isCurrent = tile.index === activeTileIndex;
            const isNext = tile.index === nextTileIndex && tile.index !== activeTileIndex;
            const isPassed = tile.index < activeTileIndex;
            const isMilestone = Boolean(tile.milestoneStep);
            const milestoneState = tile.milestoneStep
              ? pathData?.milestones.find((m) => m.step === tile.milestoneStep)
              : undefined;
            const isClaimed = Boolean(milestoneState?.claimed);
            const isClaimable = Boolean(milestoneState?.reached && !milestoneState?.claimed);

            let topFill = '#113325';
            let leftFill = '#0B241A';
            let rightFill = '#081B13';
            let stroke = '#1E523C';
            let strokeWidth = 1;

            if (isCurrent) {
              topFill = 'url(#isoActiveTop)';
              leftFill = '#08A652';
              rightFill = '#067A3C';
              stroke = '#86EFAC';
              strokeWidth = 1.6;
            } else if (isMilestone && !isClaimed) {
              topFill = 'url(#isoGoldTop)';
              leftFill = '#D97706';
              rightFill = '#92400E';
              stroke = '#FEF08A';
              strokeWidth = 1.5;
            } else if (isMilestone && isClaimed) {
              topFill = 'url(#isoActiveTop)';
              leftFill = '#08A652';
              rightFill = '#067A3C';
              stroke = '#A7F3D0';
              strokeWidth = 1.4;
            } else if (isPassed) {
              topFill = '#154B34';
              leftFill = '#0E3625';
              rightFill = '#0A271B';
              stroke = '#22724F';
              strokeWidth = 1.1;
            } else if (isNext) {
              topFill = '#17402F';
              leftFill = '#0E2C1F';
              rightFill = '#0A2117';
              stroke = '#FFD233';
              strokeWidth = 1.5;
            }

            const opacity = tile.fade ?? 1;

            return (
              <g
                key={tile.index}
                opacity={opacity}
                onClick={() => {
                  if (isClaimable && tile.milestoneStep) {
                    void handleClaim(tile.milestoneStep);
                  }
                }}
                style={{ cursor: isClaimable ? 'pointer' : 'default' }}
              >
                {/* Glow Halo under Milestones or Current Tile */}
                {isMilestone && !isClaimed && (
                  <ellipse cx={x} cy={y + 4} rx={48} ry={28} fill="url(#isoGoldHalo)" />
                )}
                {isCurrent && (
                  <ellipse cx={x} cy={y + 6} rx={48} ry={28} fill="url(#isoGreenHalo)" />
                )}

                {/* Extruded 3D Side Faces */}
                <polygon points={diamondLeftPoints(x, y)} fill={leftFill} />
                <polygon points={diamondRightPoints(x, y)} fill={rightFill} />

                {/* Top Isometric Diamond Face */}
                <polygon
                  points={diamondTopPoints(x, y)}
                  fill={topFill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeLinejoin="round"
                />

                {/* Soft inner highlight on active or gold tile */}
                {(isCurrent || (isMilestone && !isClaimed)) && (
                  <polygon
                    points={diamondTopPoints(x, y, ISO_W - 7, ISO_H - 3.5)}
                    fill="none"
                    stroke="white"
                    strokeOpacity="0.28"
                    strokeWidth="0.9"
                  />
                )}

                {/* Subtle spotlight circle on the next step tile */}
                {isNext && (
                  <ellipse cx={x} cy={y} rx={11} ry={6} fill="#FFD233" opacity="0.38" />
                )}
              </g>
            );
          })}

          {/* Volumetric soft beam rising from the next step tile (just like Figma!) */}
          {nextTileIndex !== activeTileIndex && (
            <polygon
              points={`${nextPos.x - 16},${nextPos.y} ${nextPos.x + 16},${nextPos.y} ${nextPos.x + 36},${nextPos.y - 86} ${nextPos.x - 4},${nextPos.y - 86}`}
              fill="url(#isoBeam)"
              className="pointer-events-none"
            />
          )}
        </svg>

          {/* HTML Overlay: Milestone Pills, Friend Pill & Animated SberKot */}
          {tiles
            .filter((t) => t.milestoneStep && t.milestoneLabel)
            .map((tile) => {
              const { x, y } = projectTile(tile.u, tile.v);
              const leftPct = (x / 360) * 100;
              const topPct = (y / 440) * 100;
              const ms = pathData?.milestones.find((m) => m.step === tile.milestoneStep);
              const claimed = Boolean(ms?.claimed);
              const claimable = Boolean(ms?.reached && !ms?.claimed);
              const isLeft = tile.milestoneAlign === 'left';

              return (
                <button
                  key={tile.stepValue}
                  type="button"
                  disabled={!claimable}
                  onClick={() =>
                    claimable && tile.milestoneStep && void handleClaim(tile.milestoneStep)
                  }
                  style={
                    isLeft
                      ? { right: `${100 - leftPct + 11}%`, top: `${topPct}%` }
                      : { left: `${leftPct + 10}%`, top: `${topPct}%` }
                  }
                  className={`absolute -translate-y-1/2 whitespace-nowrap px-3 py-1.5 rounded-full text-[11.5px] font-bold shadow-md transition ${
                    claimed
                      ? 'bg-[#E6F9EE] text-[#067A3C]'
                      : claimable
                        ? 'bg-[#FFD233] text-[#0A2E1A] ring-2 ring-white animate-pulse cursor-pointer'
                        : 'bg-[#FFD233] text-[#0A2E1A]'
                  }`}
                >
                  {tile.milestoneLabel}
                  {claimed ? ' ✓' : ''}
                </button>
              );
            })}

          {/* Friend Floating Badge */}
          <div
            style={{
              left: `${Math.min(72, Math.max(24, (friendPos.x / 360) * 100 + 14))}%`,
              top: `${(friendPos.y / 440) * 100}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none"
          >
            <span className="px-3 py-1 rounded-full bg-[#5B35E5] text-white text-[11px] font-semibold shadow-lg whitespace-nowrap border-[1.5px] border-white/80">
              {topFriend.name} · шаг {topFriend.step}
            </span>
          </div>

          {/* Animated SberKot Standing on the Active Green Diamond */}
          <div
            style={{
              left: `${(activePos.x / 360) * 100}%`,
              top: `${((activePos.y - 30) / 440) * 100}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none"
          >
            <motion.div
              animate={{ y: [0, -6, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            >
              <SberKot
                mood="newyear"
                className="w-[68px] h-[68px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]"
              />
            </motion.div>
          </div>
        </div>
      </div>

      {/* Bottom Floating Card */}
      <div className="rounded-[24px] bg-white p-4 text-[#0F172A] shadow-floating relative z-10 space-y-3">
        {claimBanner && (
          <div className="rounded-xl bg-[#E6F9EE] px-3 py-2 text-[12px] font-bold text-[#067A3C] text-center">
            {claimBanner}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-bold text-[#0F172A]">
            {claimableMilestone
              ? `Доступна награда за шаг ${claimableMilestone.step}!`
              : `До приза «${nextMilestoneTitle}» — ${stepsLeft} ${pluralRu(stepsLeft, ['шаг', 'шага', 'шагов'])}`}
          </p>
          <span className="px-2.5 py-1 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[11px] font-semibold shrink-0">
            Каждые 10 шагов
          </span>
        </div>

        {claimableMilestone ? (
          <SberButton
            variant="gold"
            loading={claimingStep === claimableMilestone.step}
            onClick={() => void handleClaim(claimableMilestone.step)}
          >
            Забрать +{claimableMilestone.reward_luchiki} Лучиков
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
    </div>
  );
}
