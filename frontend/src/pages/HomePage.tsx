import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ConnectionBanner } from '../components/home/ConnectionBanner';
import { HabitWidget } from '../components/home/HabitWidget';
import { NearbyTerminalsCard } from '../components/home/NearbyTerminalsCard';
import { StoriesModal } from '../components/home/StoriesModal';
import { StoriesRow } from '../components/home/StoriesRow';

export function HomePage() {
  const { dashboard, terminals, loading, error, refreshDashboard } = useApp();
  const [selectedStoryIdx, setSelectedStoryIdx] = useState<number | null>(null);

  if (loading && !dashboard) {
    return (
      <div className="space-y-4 animate-pulse pt-2">
        <div className="flex gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="w-16 h-16 rounded-full bg-white/10 shrink-0" />
          ))}
        </div>
        <div className="h-20 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="h-44 rounded-3xl bg-[#101824] border border-white/5" />
        <div className="h-36 rounded-3xl bg-[#101824] border border-white/5" />
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="dopamine-card p-6 text-center space-y-3 mt-4">
        <p className="text-sm font-semibold text-rose-300">
          {error ?? 'Не удалось загрузить главный экран'}
        </p>
        <p className="text-xs text-slate-400">
          Проверьте, что FastAPI backend запущен на порту 8000.
        </p>
        <button
          type="button"
          onClick={() => void refreshDashboard()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#2CE651] text-[#070B12] text-xs font-bold"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Повторить
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <StoriesRow
        stories={dashboard.stories}
        onSelectStory={(idx) => setSelectedStoryIdx(idx)}
      />

      <ConnectionBanner steps={dashboard.user.connection_steps} />

      <HabitWidget user={dashboard.user} />

      <NearbyTerminalsCard
        terminals={terminals}
        cityName={dashboard.user.city_name}
      />

      <StoriesModal
        stories={dashboard.stories}
        initialIndex={selectedStoryIdx}
        onClose={() => setSelectedStoryIdx(null)}
      />
    </div>
  );
}

