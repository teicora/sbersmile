import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  X,
} from 'lucide-react';
import { YandexTerminalsMap } from '../components/map/YandexTerminalsMap';
import { Chip } from '../components/ui/Chip';
import { useApp } from '../context/AppContext';
import { DEMO_TERMINALS } from '../data/demoFallback';
import { useGeolocation } from '../hooks/useGeolocation';
import { api } from '../services/api';
import type { TerminalPoint } from '../types/api';
import { distanceMeters, formatDistance, walkingMinutes } from '../utils/geo';

const CATEGORY_FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'coffee', label: 'Кофе' },
  { id: 'grocery', label: 'Продукты' },
  { id: 'cafe', label: 'Кафе' },
  { id: 'pharmacy', label: 'Аптеки' },
] as const;

const CATEGORY_LABEL: Record<string, string> = {
  coffee: 'Кофейня',
  grocery: 'Продукты',
  cafe: 'Кафе',
  pharmacy: 'Аптека',
};

export function MapPage() {
  const { dashboard, offlineDemo } = useApp();
  const [searchParams] = useSearchParams();
  const [category, setCategory] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selected, setSelected] = useState<TerminalPoint | null>(null);
  const { coords, state: geoState, request: locate } = useGeolocation();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    if (offlineDemo) {
      const filtered =
        category === 'all'
          ? DEMO_TERMINALS
          : DEMO_TERMINALS.filter((t) => t.category === category);
      setTerminals(filtered);
      setSelected(filtered[0] ?? null);
      setLoading(false);
      return;
    }

    api
      .getTerminals(category === 'all' ? undefined : category)
      .then((data) => {
        if (cancelled) return;
        setTerminals(data);
        const paramId = Number(searchParams.get('terminal'));
        if (paramId && !Number.isNaN(paramId)) {
          const found = data.find((t) => t.id === paramId);
          if (found) {
            setSelected(found);
            return;
          }
        }
        setSelected((prev) => (prev && data.some((t) => t.id === prev.id) ? prev : data[0] ?? null));
      })
      .catch(() => {
        if (!cancelled) {
          const fallback =
            category === 'all'
              ? DEMO_TERMINALS
              : DEMO_TERMINALS.filter((t) => t.category === category);
          setTerminals(fallback);
          setSelected((prev) =>
            prev && fallback.some((t) => t.id === prev.id) ? prev : fallback[0] ?? null,
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [category, searchParams, offlineDemo]);

  const distances = useMemo(() => {
    const map = new Map<number, number>();
    if (!coords) return map;
    for (const t of terminals) map.set(t.id, distanceMeters(coords, t));
    return map;
  }, [coords, terminals]);

  const orderedTerminals = useMemo(() => {
    if (!coords) return terminals;
    return [...terminals].sort(
      (a, b) => (distances.get(a.id) ?? 0) - (distances.get(b.id) ?? 0),
    );
  }, [coords, distances, terminals]);

  const routeUrl = selected
    ? `https://yandex.ru/maps/?rtext=~${selected.lat},${selected.lng}&rtt=pd`
    : '#';

  const selectedDist = selected ? distances.get(selected.id) ?? null : null;

  return (
    <div
      className={
        viewMode === 'map'
          ? 'h-[calc(100dvh-4.75rem-env(safe-area-inset-bottom))] flex flex-col gap-2.5 pt-3 pb-2'
          : 'space-y-3 pt-3 pb-2'
      }
    >
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold text-[#101828] tracking-tight truncate">
            Терминалы рядом
          </h1>
          <p className="text-[12px] text-[#526071] mt-0.5 tabular-nums">
            {dashboard?.user.city_name ?? 'Якутск'}, {terminals.length} точек
          </p>
        </div>

        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'map' ? 'list' : 'map'))}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-black/[0.07] text-[12.5px] font-semibold text-[#101828] shadow-sm shrink-0 active:scale-[0.97] transition"
        >
          {viewMode === 'map' ? (
            <>
              <List className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />
              <span>Список</span>
            </>
          ) : (
            <>
              <MapIcon className="w-4 h-4 text-[#159E4C]" aria-hidden="true" />
              <span>Карта</span>
            </>
          )}
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
        {CATEGORY_FILTERS.map((f) => (
          <Chip
            key={f.id}
            variant={category === f.id ? 'active' : 'default'}
            onClick={() => setCategory(f.id)}
          >
            {f.label}
          </Chip>
        ))}
      </div>

      {viewMode === 'map' ? (
        <div className="relative flex-1 min-h-0 rounded-[22px] overflow-hidden border border-black/[0.06] shadow-card-soft">
          <YandexTerminalsMap
            terminals={terminals}
            selected={selected}
            coords={coords}
            onSelect={setSelected}
          />

          <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col items-end gap-3 pointer-events-none">
            <button
              type="button"
              onClick={locate}
              disabled={geoState === 'locating'}
              aria-label="Моё местоположение"
              title="Моё местоположение"
              className="pointer-events-auto w-11 h-11 rounded-full bg-white text-[#101828] shadow-floating border border-black/[0.08] flex items-center justify-center hover:bg-[#F8FAFC] active:scale-[0.95] transition"
            >
              {geoState === 'locating' ? (
                <Loader2 className="w-5 h-5 animate-spin text-[#159E4C]" aria-hidden="true" />
              ) : (
                <Navigation className="w-[19px] h-[19px] text-[#159E4C]" aria-hidden="true" />
              )}
            </button>

            <AnimatePresence>
              {selected && (
                <motion.div
                  key={selected.id}
                  initial={{ y: 100, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 100, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                  className="pointer-events-auto w-full rounded-[22px] bg-white border border-black/[0.06] p-4 shadow-floating space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-[16px] font-bold text-[#101828] truncate">
                          {selected.name}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-[#EAF7EF] text-[#0E6E36] text-[11px] font-bold shrink-0">
                          +{selected.bonus_luchiki} Лучиков
                        </span>
                      </div>
                      <p className="text-[12px] text-[#526071] mt-0.5 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#159E4C] shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {CATEGORY_LABEL[selected.category] ?? selected.category}, {selected.address}
                          {selectedDist !== null
                            ? ` — ${formatDistance(selectedDist)} (${walkingMinutes(selectedDist)} мин)`
                            : ' — 2 мин пешком'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      aria-label="Закрыть карточку"
                      className="w-7 h-7 rounded-full bg-[#F2F4F7] flex items-center justify-center text-[#526071] shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {selected.promo_text && (
                    <p className="text-[12px] font-medium text-[#0E6E36] bg-[#EAF7EF] rounded-xl px-3 py-1.5">
                      {selected.promo_text}
                    </p>
                  )}

                  <a
                    href={routeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[48px] px-5 py-3 rounded-[14px] font-semibold text-[15px] leading-5 bg-[#159E4C] hover:bg-[#118A42] text-white active:scale-[0.985] transition inline-flex items-center justify-center gap-2"
                  >
                    <Navigation className="w-4 h-4" aria-hidden="true" />
                    <span>Построить маршрут</span>
                  </a>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {loading ? (
            [1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-[20px] bg-white animate-pulse" />
            ))
          ) : (
            orderedTerminals.map((t) => {
              const dist = distances.get(t.id) ?? null;
              return (
                <div key={t.id} className="sber-card p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-[#08A652]">
                        {CATEGORY_LABEL[t.category] ?? t.category}
                      </span>
                      <h2 className="text-[15px] font-bold text-[#0F172A] truncate">{t.name}</h2>
                      <p className="text-[12px] text-[#64748B]">{t.address}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2.5 py-1 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[12px] font-bold">
                        +{t.bonus_luchiki} Лучиков
                      </span>
                      {dist !== null && (
                        <p className="text-[11px] text-[#64748B] mt-1">
                          {formatDistance(dist)} · {walkingMinutes(dist)} мин
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[12px] text-[#475569] truncate">{t.promo_text}</span>
                    <a
                      href={`https://yandex.ru/maps/?rtext=~${t.lat},${t.lng}&rtt=pd`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[12px] font-semibold shrink-0"
                    >
                      <Navigation className="w-3 h-3" />
                      Маршрут
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
