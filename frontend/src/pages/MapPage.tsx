import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import {
  Crosshair,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  X,
} from 'lucide-react';
import { Chip } from '../components/ui/Chip';
import { SberButton } from '../components/ui/SberButton';
import { useApp } from '../context/AppContext';
import { DEMO_TERMINALS } from '../data/demoFallback';
import { useGeolocation } from '../hooks/useGeolocation';
import { api } from '../services/api';
import type { TerminalPoint } from '../types/api';
import type { Coords } from '../utils/geo';
import { distanceMeters, formatDistance, walkingMinutes } from '../utils/geo';

const YAKUTSK_CENTER: [number, number] = [62.0308, 129.7345];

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

function createTerminalIcon(terminal: TerminalPoint, isSelected: boolean): L.DivIcon {
  const shortName = terminal.name.replace(/Кофейня |Аптека |Продукты |«|»/g, '').trim();
  const label = `${shortName.slice(0, 10)} +${terminal.bonus_luchiki}`;
  const cls = isSelected
    ? 'bg-[#08A652] text-white ring-4 ring-[#10D876]/35 scale-105'
    : 'bg-white text-[#0A2E1A] border border-[#08A652]/35';

  return L.divIcon({
    className: 'sber-leaflet-marker',
    iconSize: [112, 32],
    iconAnchor: [56, 16],
    html: `<div class="inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md whitespace-nowrap transition-transform ${cls}">${label}</div>`,
  });
}

function createUserIcon(): L.DivIcon {
  return L.divIcon({
    className: 'sber-leaflet-user',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    html: `<span class="relative flex w-5 h-5"><span class="absolute inline-flex w-full h-full rounded-full bg-[#0284C7] opacity-50 animate-ping"></span><span class="relative inline-flex w-5 h-5 rounded-full bg-[#0284C7] border-2 border-white shadow"></span></span>`,
  });
}

function MapFlyTo({ target }: { target: TerminalPoint | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], 15, { duration: 0.45 });
  }, [map, target]);
  return null;
}

function MapFollowUser({ coords }: { coords: Coords | null }) {
  const map = useMap();
  useEffect(() => {
    if (coords) map.flyTo([coords.lat, coords.lng], 15, { duration: 0.5 });
  }, [map, coords]);
  return null;
}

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
        setSelected((prev) => prev ?? data[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setTerminals(DEMO_TERMINALS);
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

  const markerIcons = useMemo(() => {
    const map = new Map<number, L.DivIcon>();
    for (const t of terminals) {
      map.set(t.id, createTerminalIcon(t, selected?.id === t.id));
    }
    return map;
  }, [selected?.id, terminals]);

  const userIcon = useMemo(() => createUserIcon(), []);

  const routeUrl = selected
    ? `https://yandex.ru/maps/?rtext=~${selected.lat},${selected.lng}&rtt=pd`
    : '#';

  const selectedDist = selected ? distances.get(selected.id) ?? null : null;

  return (
    <div className="space-y-3 pt-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-[18px] font-bold text-[#0F172A] truncate">
            Карта улыбок · {dashboard?.user.city_name ?? 'Якутск'}
          </h1>
          <span className="px-2 py-0.5 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[11px] font-semibold shrink-0">
            {terminals.length} точек
          </span>
        </div>

        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'map' ? 'list' : 'map'))}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E6EDF3] text-[12px] font-semibold text-[#0F172A] shrink-0 active:scale-[0.97] transition"
        >
          {viewMode === 'map' ? (
            <>
              <List className="w-3.5 h-3.5 text-[#08A652]" />
              <span>Список</span>
            </>
          ) : (
            <>
              <MapIcon className="w-3.5 h-3.5 text-[#08A652]" />
              <span>Карта</span>
            </>
          )}
        </button>
      </div>

      {/* Category Chips */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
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
        <div className="relative h-[64dvh] min-h-[430px] rounded-[24px] overflow-hidden border border-[#E6EDF3] shadow-card-soft">
          <MapContainer
            center={coords ? [coords.lat, coords.lng] : YAKUTSK_CENTER}
            zoom={14}
            zoomControl={false}
            className="w-full h-full z-10"
          >
            <TileLayer
              attribution='&copy; <a href="https://carto.com/">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            />
            <MapFlyTo target={selected} />
            <MapFollowUser coords={coords} />
            {coords && (
              <>
                <Circle
                  center={[coords.lat, coords.lng]}
                  radius={Math.min(coords.accuracy || 40, 200)}
                  pathOptions={{
                    color: '#0284C7',
                    fillColor: '#0284C7',
                    fillOpacity: 0.12,
                    weight: 1,
                  }}
                />
                <Marker position={[coords.lat, coords.lng]} icon={userIcon} />
              </>
            )}
            {terminals.map((t) => {
              const icon = markerIcons.get(t.id);
              if (!icon) return null;
              return (
                <Marker
                  key={t.id}
                  position={[t.lat, t.lng]}
                  icon={icon}
                  eventHandlers={{ click: () => setSelected(t) }}
                />
              );
            })}
          </MapContainer>

          {/* Floating "Я здесь" button */}
          <button
            type="button"
            onClick={locate}
            disabled={geoState === 'locating'}
            className="absolute right-3 z-20 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white text-[#0F172A] text-[12px] font-semibold shadow-floating border border-[#E6EDF3] active:scale-[0.96] transition"
            style={{ bottom: selected ? '186px' : '16px' }}
          >
            {geoState === 'locating' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#08A652]" />
            ) : (
              <Crosshair className="w-3.5 h-3.5 text-[#08A652]" />
            )}
            <span>Я здесь</span>
          </button>

          {/* Selected Terminal Bottom Sheet */}
          <AnimatePresence>
            {selected && (
              <motion.div
                key={selected.id}
                initial={{ y: 100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 100, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                className="absolute bottom-3 left-3 right-3 z-20 rounded-[22px] bg-white border border-[#E6EDF3] p-4 shadow-floating space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-[16px] font-bold text-[#0F172A] truncate">
                        {selected.name}
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-[#E6F9EE] text-[#067A3C] text-[11px] font-bold shrink-0">
                        +{selected.bonus_luchiki} Лучиков
                      </span>
                    </div>
                    <p className="text-[12px] text-[#64748B] mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#08A652] shrink-0" />
                      <span className="truncate">
                        {CATEGORY_LABEL[selected.category] ?? selected.category} · {selected.address}
                        {selectedDist !== null
                          ? ` · ${formatDistance(selectedDist)} (${walkingMinutes(selectedDist)} мин)`
                          : ' · 2 мин пешком'}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    aria-label="Закрыть карточку"
                    className="w-7 h-7 rounded-full bg-[#F4F7F9] flex items-center justify-center text-[#64748B] shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {selected.promo_text && (
                  <p className="text-[12px] font-medium text-[#067A3C] bg-[#E6F9EE]/70 rounded-xl px-3 py-1.5">
                    {selected.promo_text}
                  </p>
                )}

                <a href={routeUrl} target="_blank" rel="noopener noreferrer" className="block">
                  <SberButton>
                    <Navigation className="w-4 h-4" />
                    Построить маршрут
                  </SberButton>
                </a>
              </motion.div>
            )}
          </AnimatePresence>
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
