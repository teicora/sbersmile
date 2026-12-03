import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trophy, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { DEMO_CHARITY } from '../../data/demoFallback';
import { api } from '../../services/api';
import type { CharityOverviewResponse, Story } from '../../types/api';
import { SberButton } from '../ui/SberButton';

interface StoriesModalProps {
  story: Story | null;
  onClose: () => void;
}

const THEME_BG: Record<string, string> = {
  emerald: 'bg-gradient-brand text-white',
  ice: 'bg-gradient-mint-ice text-[#0A2E1A]',
  aurora: 'bg-gradient-dark-raffle text-white',
  amber: 'bg-gradient-to-br from-[#FFD233] to-[#FF8A00] text-[#0A2E1A]',
};

export function StoriesModal({ story, onClose }: StoriesModalProps) {
  const { userId, offlineDemo } = useApp();
  const navigate = useNavigate();
  const [charityOverview, setCharityOverview] = useState<CharityOverviewResponse | null>(null);

  const isCityBattle = Boolean(
    story &&
      (story.title.toLowerCase().includes('битв') || story.title.toLowerCase().includes('город')),
  );

  useEffect(() => {
    if (!isCityBattle) return;
    let cancelled = false;
    if (offlineDemo) {
      setCharityOverview(DEMO_CHARITY);
      return;
    }
    api
      .getCharityOverview(userId)
      .then((res) => {
        if (!cancelled) setCharityOverview(res);
      })
      .catch(() => {
        if (!cancelled) setCharityOverview(DEMO_CHARITY);
      });
    return () => {
      cancelled = true;
    };
  }, [isCityBattle, offlineDemo, userId]);

  const handleAction = () => {
    if (!story) return;
    const t = story.title.toLowerCase();
    onClose();
    if (isCityBattle) {
      navigate('/map');
    } else if (t.includes('приют') || t.includes('добр') || t.includes('дет') || t.includes('лес')) {
      navigate('/charity');
    } else if (t.includes('сезон') || t.includes('путь')) {
      navigate('/path');
    } else {
      navigate('/rewards');
    }
  };

  const cities = charityOverview?.cities ?? [];
  const userCity = charityOverview?.user_city;

  return (
    <AnimatePresence>
      {story && (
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
            className="w-full max-w-[380px] max-h-[88dvh] overflow-y-auto rounded-[28px] bg-white shadow-floating"
          >
            <div className={`p-6 relative ${THEME_BG[story.gradient_theme] ?? THEME_BG.emerald}`}>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть историю"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-black/15 flex items-center justify-center text-current hover:bg-black/25 transition"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/25 text-[11px] font-bold mb-3">
                {isCityBattle && <Trophy className="w-3.5 h-3.5" />}
                {story.badge_text}
              </span>
              <h2 className="text-[22px] font-bold leading-7">{story.title}</h2>
              <p className="text-[14px] opacity-90 mt-1">{story.subtitle}</p>
              {story.impact_metric && (
                <div className="mt-4 inline-flex items-center px-3.5 py-1.5 rounded-full bg-white/25 text-[13px] font-bold">
                  {story.impact_metric}
                </div>
              )}
            </div>

            <div className="p-5 space-y-4">
              <p className="text-[14px] text-[#334155] leading-5">{story.body_text}</p>

              {isCityBattle && cities.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-bold text-[#0F172A]">Рейтинг городов (на 1000 жит.)</span>
                    {userCity && (
                      <span className="font-semibold text-[#067A3C]">
                        {userCity.name}: {userCity.goal_progress_pct}% цели
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {cities.slice(0, 5).map((city) => {
                      const isUserCity = userCity?.code === city.code;
                      return (
                        <div
                          key={city.code}
                          className={`rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                            isUserCity
                              ? 'bg-[#EEFBF3] border border-[#10D876]/45'
                              : 'bg-[#F4F7F9]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`text-[13px] font-bold w-6 ${
                                city.rank === 1 ? 'text-[#08A652]' : 'text-[#64748B]'
                              }`}
                            >
                              #{city.rank}
                            </span>
                            <span className="text-[14px] font-semibold text-[#0F172A] truncate">
                              {city.name}
                              {isUserCity ? ' (вы)' : ''}
                            </span>
                          </div>
                          <span className="text-[13px] font-semibold text-[#475569] shrink-0">
                            {city.smiles_per_1000.toFixed(1)} / 1000
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <SberButton onClick={handleAction}>
                {isCityBattle ? 'Улыбнуться за свой город — на карту' : 'Перейти в раздел'}
              </SberButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
