import { Heart, PawPrint, Sparkles, Ticket, Trees, Trophy } from 'lucide-react';
import type { Story } from '../../types/api';

interface StoriesRowProps {
  stories: Story[];
  seenIds: Set<number>;
  onOpenStory: (story: Story) => void;
}

function getStoryStyle(story: Story, index: number) {
  const t = story.title.toLowerCase();
  if (t.includes('битв') || t.includes('город')) {
    return {
      Icon: Trophy,
      bg: 'bg-[#FEF6E6]',
      iconBg: 'bg-[#F59E0B]/15 text-[#B45309]',
      titleColor: 'text-[#451A03]',
    };
  }
  if (t.includes('приют') || t.includes('живот')) {
    return {
      Icon: PawPrint,
      bg: 'bg-[#EAF7EF]',
      iconBg: 'bg-[#159E4C]/15 text-[#0E6E36]',
      titleColor: 'text-[#0D351E]',
    };
  }
  if (t.includes('дет') || t.includes('рюкзак') || t.includes('добр')) {
    return {
      Icon: Heart,
      bg: 'bg-[#FEF2F2]',
      iconBg: 'bg-[#EF4444]/15 text-[#B91C1C]',
      titleColor: 'text-[#450A0A]',
    };
  }
  if (t.includes('лес') || t.includes('кедр')) {
    return {
      Icon: Trees,
      bg: 'bg-[#ECFDF5]',
      iconBg: 'bg-[#059669]/15 text-[#065F46]',
      titleColor: 'text-[#064E3B]',
    };
  }
  if (t.includes('сезон') || t.includes('путь') || index === 2) {
    return {
      Icon: Sparkles,
      bg: 'bg-[#EFF6FF]',
      iconBg: 'bg-[#2563EB]/15 text-[#1D4ED8]',
      titleColor: 'text-[#172554]',
    };
  }
  return {
    Icon: Ticket,
    bg: 'bg-[#F5F3FF]',
    iconBg: 'bg-[#7C3AED]/15 text-[#6D28D9]',
    titleColor: 'text-[#2E1065]',
  };
}

export function StoriesRow({ stories, seenIds, onOpenStory }: StoriesRowProps) {
  const displayStories = stories.slice(0, 4);

  if (displayStories.length === 0) return null;

  return (
    <div className="grid grid-cols-4 gap-2 pt-0.5">
      {displayStories.map((story, idx) => {
        const { Icon, bg, iconBg, titleColor } = getStoryStyle(story, idx);
        const isSeen = seenIds.has(story.id);

        return (
          <button
            key={story.id}
            type="button"
            onClick={() => onOpenStory(story)}
            className={`rounded-[18px] p-[2px] text-left transition-transform active:scale-[0.97] ${
              isSeen
                ? 'bg-[#DCE2EA]'
                : 'bg-[#159E4C]'
            }`}
          >
            <span
              className={`flex flex-col justify-between h-[92px] rounded-[16px] p-2.5 border-2 border-white ${bg}`}
            >
              <span
                className={`w-7 h-7 rounded-[10px] flex items-center justify-center ${iconBg}`}
              >
                <Icon className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
              </span>
              <span
                className={`text-[11px] font-semibold leading-[1.2] line-clamp-2 ${titleColor}`}
              >
                {story.title}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
