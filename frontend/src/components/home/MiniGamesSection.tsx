import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  FEATURED_MINI_GAMES_COUNT,
  MINI_GAMES,
  type MiniGameDefinition,
} from '../../data/miniGames';
import { MiniGameIcon, MiniGameModal } from './MiniGameModal';

export function MiniGamesSection() {
  const [expanded, setExpanded] = useState(false);
  const [activeGame, setActiveGame] = useState<MiniGameDefinition | null>(null);

  const visibleGames = expanded
    ? MINI_GAMES
    : MINI_GAMES.slice(0, FEATURED_MINI_GAMES_COUNT);

  return (
    <>
      <section aria-label="Мини-игры" className="w-full">
        <div className="rounded-[18px] bg-surface-card border border-surface-border px-[14px] py-3 flex flex-col gap-[10px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[14px] font-semibold leading-4 text-[#0F172A]">Мини-игры</h2>
              <span className="px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[10.5px] font-semibold text-[#64748B] leading-none">
                Скоро
              </span>
            </div>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-[2px] rounded-full bg-[#F2FBF4] pl-[6px] pr-1 py-[2px] text-[12px] font-semibold leading-4 text-brand-dark hover:bg-[#E3F7E8] active:scale-[0.97] transition"
            >
              <span>{expanded ? 'Свернуть' : 'Все'}</span>
              <ChevronRight
                className={`w-[14px] h-[14px] text-brand-dark transition-transform ${
                  expanded ? 'rotate-90' : ''
                }`}
                strokeWidth={1.9}
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-x-[10px] gap-y-3">
            {visibleGames.map((game) => (
              <button
                key={game.id}
                type="button"
                onClick={() => setActiveGame(game)}
                aria-label={`${game.title} — скоро появится`}
                className="flex flex-col items-center gap-1 min-w-0 group text-center focus-visible:outline-none"
              >
                <span className="relative w-[62px] h-[62px] rounded-[16px] border bg-[#F4F7F9] border-[#E2E8F0] text-[#64748B] flex items-center justify-center transition-transform group-hover:scale-[1.03] group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-brand-primary group-focus-visible:ring-offset-2">
                  <MiniGameIcon icon={game.icon} className="w-[26px] h-[26px] opacity-85" />
                </span>

                <span className="text-[11px] font-medium leading-[13px] text-[#475569] text-center w-full truncate">
                  {game.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <MiniGameModal game={activeGame} onClose={() => setActiveGame(null)} />
    </>
  );
}
