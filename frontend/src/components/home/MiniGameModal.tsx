import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  Coins,
  Gamepad2,
  Layers,
  Leaf,
  PawPrint,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { MiniGameDefinition, MiniGameIconKey } from '../../data/miniGames';
import { SberButton } from '../ui/SberButton';

interface MiniGameIconProps {
  icon: MiniGameIconKey;
  className?: string;
}

export function MiniGameIcon({ icon, className = 'w-[26px] h-[26px]' }: MiniGameIconProps) {
  switch (icon) {
    case 'sberjump':
      return <Gamepad2 className={className} strokeWidth={2.15} aria-hidden="true" />;
    case 'catch-luchiki':
      return <Sparkles className={className} strokeWidth={2.15} aria-hidden="true" />;
    case 'match3':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <path d="M17.5 14v7" />
          <path d="M14 17.5h7" />
        </svg>
      );
    case 'blitz-quiz':
      return <Zap className={className} strokeWidth={2.15} aria-hidden="true" />;
    case 'eco-sort':
      return <Leaf className={className} strokeWidth={2.15} aria-hidden="true" />;
    case 'cat-run':
      return <PawPrint className={className} strokeWidth={2.15} aria-hidden="true" />;
    case 'fin-memory':
      return <Layers className={className} strokeWidth={2.15} aria-hidden="true" />;
    case 'charity-wheel':
      return <Coins className={className} strokeWidth={2.15} aria-hidden="true" />;
  }
}

interface MiniGameModalProps {
  game: MiniGameDefinition | null;
  onClose: () => void;
}

export function MiniGameModal({ game, onClose }: MiniGameModalProps) {
  return (
    <AnimatePresence>
      {game && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-[#0B131E]/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 16 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] overflow-hidden rounded-[28px] bg-white shadow-floating"
          >
            <div className="p-6 relative bg-gradient-brand text-white">
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть мини-игру"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-black/15 flex items-center justify-center text-white hover:bg-black/25 transition"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="w-12 h-12 rounded-[16px] bg-white/18 border border-white/25 flex items-center justify-center mb-3">
                <MiniGameIcon icon={game.icon} className="w-6 h-6 text-white" />
              </div>

              <h2 className="text-[22px] font-bold leading-7">{game.title}</h2>
              <p className="text-[13.5px] text-white/85 mt-1 leading-5">{game.tagline}</p>

              <div className="mt-3.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-[12px] font-semibold">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Скоро в СберУлыбке</span>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-2xl bg-[#F4F7F9] border border-[#E6EDF3] p-4 text-center space-y-1.5">
                <p className="text-[15px] font-bold text-[#0F172A]">Мини-игра в разработке</p>
                <p className="text-[13px] text-[#526071] leading-5">
                  Здесь появятся короткие ежедневные раунды с наградой до +{game.rewardLuchiki}{' '}
                  Лучиков. Пока копите Лучики за оплаты улыбкой на кассе.
                </p>
              </div>

              <SberButton onClick={onClose}>Понятно</SberButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
