import type { Story } from '../../types/api';

interface StoriesRowProps {
  stories: Story[];
  onSelectStory: (index: number) => void;
}

export function StoriesRow({ stories, onSelectStory }: StoriesRowProps) {
  if (stories.length === 0) return null;

  return (
    <section aria-label="Добрые итоги" className="space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Добрые итоги
        </h2>
        <span className="text-[11px] text-[#38BDF8] font-medium">Stories</span>
      </div>

      <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
        {stories.map((story, idx) => (
          <button
            key={story.id}
            type="button"
            onClick={() => onSelectStory(idx)}
            className="flex flex-col items-center gap-1.5 w-[74px] shrink-0 group focus:outline-none"
          >
            <div className="w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr from-[#2CE651] via-[#38BDF8] to-[#21A038] group-active:scale-95 transition">
              <div className="w-full h-full rounded-full bg-[#101824] border-2 border-[#070B12] flex items-center justify-center text-2xl">
                {story.cover_emoji}
              </div>
            </div>
            <span className="text-[11px] leading-tight text-slate-300 text-center line-clamp-2 font-medium">
              {story.title}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

