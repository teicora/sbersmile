import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { HeartHandshake, Sparkles, X } from 'lucide-react';
import type { Story } from '../../types/api';

const THEME_GRADIENTS: Record<string, string> = {
  ice: 'from-[#0C2538] via-[#101824] to-[#070B12]',
  emerald: 'from-[#0D2E1A] via-[#101824] to-[#070B12]',
  aurora: 'from-[#0E292E] via-[#101824] to-[#070B12]',
  amber: 'from-[#2D210B] via-[#101824] to-[#070B12]',
};

interface StoriesModalProps {
  stories: Story[];
  initialIndex: number | null;
  onClose: () => void;
}

export function StoriesModal({ stories, initialIndex, onClose }: StoriesModalProps) {
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex ?? 0);

  useEffect(() => {
    if (initialIndex !== null) {
      setCurrentIndex(initialIndex);
    }
  }, [initialIndex]);

  useEffect(() => {
    if (initialIndex === null || stories.length === 0) return;

    const timer = window.setTimeout(() => {
      if (currentIndex < stories.length - 1) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        onClose();
      }
    }, 6000);

    return () => window.clearTimeout(timer);
  }, [currentIndex, initialIndex, onClose, stories.length]);

  const activeStory = initialIndex !== null ? stories[currentIndex] : null;

  const handleTapZone = (clientX: number, rect: DOMRect) => {
    const ratio = (clientX - rect.left) / rect.width;
    if (ratio < 0.35) {
      if (currentIndex > 0) {
        setCurrentIndex((prev) => prev - 1);
      }
    } else if (currentIndex < stories.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {activeStory && (
        <motion.div
          key="stories-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
        >
          <motion.div
            key={activeStory.id}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) =>
              handleTapZone(e.clientX, e.currentTarget.getBoundingClientRect())
            }
            className={`relative w-full max-w-[430px] h-dvh sm:h-[90dvh] sm:rounded-[2rem] overflow-hidden bg-gradient-to-b ${
              THEME_GRADIENTS[activeStory.gradient_theme] ?? THEME_GRADIENTS.emerald
            } border border-white/10 p-5 flex flex-col justify-between select-none cursor-pointer`}
          >
            <div className="space-y-4">
              <div className="flex gap-1.5">
                {stories.map((story, idx) => (
                  <div
                    key={story.id}
                    className="h-1 flex-1 rounded-full bg-white/20 overflow-hidden"
                  >
                    {idx < currentIndex && <div className="h-full w-full bg-white" />}
                    {idx === currentIndex && (
                      <motion.div
                        key={`progress-${story.id}-${currentIndex}`}
                        initial={{ width: '0%' }}
                        animate={{ width: '100%' }}
                        transition={{ duration: 6, ease: 'linear' }}
                        className="h-full bg-[#2CE651]"
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between">
                <span className="px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-bold text-[#38BDF8]">
                  {activeStory.badge_text}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  aria-label="Закрыть историю"
                  className="w-9 h-9 rounded-full bg-black/35 border border-white/15 flex items-center justify-center text-white hover:bg-black/50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="my-auto space-y-5 text-center px-2">
              <div className="w-28 h-28 mx-auto rounded-[2rem] bg-white/10 border border-white/15 flex items-center justify-center text-6xl shadow-ice-glow">
                {activeStory.cover_emoji}
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-extrabold text-white leading-tight">
                  {activeStory.title}
                </h2>
                <p className="text-sm font-semibold text-[#2CE651]">
                  {activeStory.subtitle}
                </p>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {activeStory.body_text}
                </p>
              </div>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="space-y-2.5 cursor-default"
            >
              <div className="rounded-2xl bg-black/40 border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>Итог кампании</span>
                  <span className="font-bold text-white">{activeStory.impact_metric}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>Собрано улыбками</span>
                  <span className="font-bold text-[#38BDF8]">
                    {activeStory.total_raised_rub.toLocaleString('ru-RU')} ₽ ·{' '}
                    {activeStory.total_smiles.toLocaleString('ru-RU')} улыбок
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-[#21A038]/20 border border-[#2CE651]/40 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <HeartHandshake className="w-5 h-5 text-[#2CE651]" />
                  <div>
                    <p className="text-xs text-slate-200 font-semibold">Ваш личный вклад</p>
                    <p className="text-[11px] text-slate-400">Через доброе округление Сбера</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-base font-black text-[#2CE651]">
                  <Sparkles className="w-3.5 h-3.5" />
                  {activeStory.personal_contribution_rub.toLocaleString('ru-RU')} ₽
                </span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
