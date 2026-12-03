import { Heart, PawPrint, Sparkles, Ticket, Trees, Trophy } from 'lucide-react';
import type { Story } from '../../types/api';

interface StoriesRowProps {
  stories: Story[];
  seenIds: Set<number>;
  onOpenStory: (story: Story) => void;
}

function getStoryIcon(story: Story, index: number) {
  const t = story.title.toLowerCase();
  if (t.includes('битв') || t.includes('город')) {
    return { Icon: Trophy, color: 'text-[#FF8A00]' };
  }
  if (t.includes('приют') || t.includes('живот')) {
    return { Icon: PawPrint, color: 'text-[#08A652]' };
  }
  if (t.includes('дет') || t.includes('рюкзак') || t.includes('добр')) {
    return { Icon: Heart, color: 'text-[#EF4444]' };
  }
  if (t.includes('лес') || t.includes('кедр')) {
    return { Icon: Trees, color: 'text-[#08A652]' };
  }
  if (t.includes('сезон') || t.includes('путь') || index === 2) {
    return { Icon: Sparkles, color: 'text-[#FF8A00]' };
  }
  return { Icon: Ticket, color: 'text-[#08A652]' };
}

export function StoriesRow({ stories, seenIds, onOpenStory }: StoriesRowProps) {
  const displayStories = stories.slice(0, 4);

  if (displayStories.length === 0) return null;

  return (
    <div className="grid grid-cols-4 gap-2.5 pt-1">
      {displayStories.map((story, idx) => {
        const { Icon, color } = getStoryIcon(story, idx);
        const isSeen = seenIds.has(story.id);

        return (
          <button
            key={story.id}
            type="button"
            onClick={() => onOpenStory(story)}
            className="flex flex-col items-center gap-1.5 group active:scale-[0.95] transition-transform"
          >
            <span
              className={`w-[60px] h-[60px] rounded-full p-[2.5px] flex items-center justify-center transition-colors ${
                isSeen
                  ? 'bg-[#CBD5E1]'
                  : 'bg-gradient-to-br from-[#08A652] to-[#10D876]'
              }`}
            >
              <span className="w-full h-full rounded-full bg-white flex items-center justify-center shadow-sm">
                <Icon className={`w-6 h-6 ${color}`} strokeWidth={1.9} />
              </span>
            </span>
            <span className="text-[11px] font-medium text-[#0F172A] leading-tight text-center line-clamp-1 w-full">
              {story.title}
            </span>
          </button>
        );
      })}
    </div>
  );
}
