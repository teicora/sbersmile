import { Link } from 'react-router-dom';
import { ArrowRight, Coffee, MapPin, Pill, ShoppingBag, Utensils } from 'lucide-react';
import type { TerminalPoint } from '../../types/api';

function CategoryIcon({ category }: { category: string }) {
  switch (category) {
    case 'coffee':
      return <Coffee className="w-4 h-4 text-amber-300" />;
    case 'grocery':
      return <ShoppingBag className="w-4 h-4 text-[#2CE651]" />;
    case 'pharmacy':
      return <Pill className="w-4 h-4 text-[#38BDF8]" />;
    default:
      return <Utensils className="w-4 h-4 text-emerald-300" />;
  }
}

interface NearbyTerminalsCardProps {
  terminals: TerminalPoint[];
  cityName?: string;
}

export function NearbyTerminalsCard({
  terminals,
  cityName = 'Якутск',
}: NearbyTerminalsCardProps) {
  const topSpots = [...terminals]
    .sort((a, b) => b.bonus_luchiki - a.bonus_luchiki)
    .slice(0, 2);

  return (
    <section className="dopamine-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#38BDF8]" />
          <h2 className="text-sm font-bold text-white">Рядом с тобой</h2>
        </div>
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/5 text-slate-400">
          {cityName}
        </span>
      </div>

      {topSpots.length > 0 ? (
        <div className="space-y-2">
          {topSpots.map((spot) => (
            <Link
              key={spot.id}
              to={`/map?terminal=${spot.id}`}
              className="flex items-center justify-between gap-3 rounded-2xl bg-[#0B121D] border border-white/5 hover:border-[#38BDF8]/35 p-3 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                  <CategoryIcon category={spot.category} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{spot.name}</p>
                  <p className="text-xs text-slate-400 truncate">{spot.address}</p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#2CE651]/15 border border-[#2CE651]/30 text-xs font-bold text-[#2CE651] shrink-0">
                +{spot.bonus_luchiki} Лучиков
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">Загружаем точки оплаты улыбкой...</p>
      )}

      <Link
        to="/map"
        className="w-full py-2.5 px-3 rounded-2xl bg-white/5 hover:bg-white/10 text-xs font-bold text-[#38BDF8] flex items-center justify-center gap-1.5 transition"
      >
        <span>Открыть всю карту</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </section>
  );
}

