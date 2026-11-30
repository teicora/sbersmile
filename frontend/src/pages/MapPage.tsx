import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import {
  CheckCircle2,
  List,
  Map as MapIcon,
  MapPin,
  Navigation,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type { TerminalPoint } from '../types/api';

const YAKUTSK_CENTER: [number, number] = [62.0305, 129.7345];

const CATEGORY_FILTERS = [
  { id: 'all', label: 'Все', emoji: '' },
  { id: 'coffee', label: 'Кофе', emoji: '☕' },
  { id: 'grocery', label: 'Продукты', emoji: '🛒' },
  { id: 'cafe', label: 'Кафе', emoji: '🍽' },
  { id: 'pharmacy', label: 'Аптеки', emoji: '💊' },
] as const;

const CATEGORY_META: Record<string, { label: string; emoji: string }> = {
  coffee: { label: 'Кофейня', emoji: '☕' },
  grocery: { label: 'Продукты', emoji: '🛒' },
  cafe: { label: 'Кафе', emoji: '🍽' },
  pharmacy: { label: 'Аптека', emoji: '💊' },
};

function createTerminalIcon(terminal: TerminalPoint, isSelected: boolean): L.DivIcon {
  const emoji = CATEGORY_META[terminal.category]?.emoji ?? '📍';
  const ringClass = isSelected
    ? 'ring-2 ring-[#38BDF8] scale-110 bg-[#2CE651] text-[#070B12]'
    : 'bg-[#101824]/95 text-white border border-[#2CE651]/70';

  return L.divIcon({
    className: 'sber-leaflet-marker',
    iconSize: [78, 34],
    iconAnchor: [39, 17],
    html: `
      <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold shadow-[0_0_16px_rgba(44,230,81,0.45)] transition-transform ${ringClass}">
        <span>${emoji}</span>
        <span>+${terminal.bonus_luchiki}</span>
      </div>
    `,
  });
}

function MapFlyTo({ target }: { target: TerminalPoint | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) {
      map.flyTo([target.lat, target.lng], 15, { duration: 0.5 });
    }
  }, [map, target]);
  return null;
}

export function MapPage() {
  const [searchParams] = useSearchParams();
  const [category, setCategory] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [terminals, setTerminals] = useState<TerminalPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selected, setSelected] = useState<TerminalPoint | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getTerminals(category === 'all' ? undefined : category)
      .then((data) => {
        if (cancelled) return;
        setTerminals(data);

        const paramId = Number(searchParams.get('terminal'));
        if (paramId && !Number.isNaN(paramId)) {
          const found = data.find((t) => t.id === paramId);
          if (found) setSelected(found);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [category, searchParams]);

  const markerIcons = useMemo(() => {
    const map = new Map<number, L.DivIcon>();
    for (const t of terminals) {
      map.set(t.id, createTerminalIcon(t, selected?.id === t.id));
    }
    return map;
  }, [selected?.id, terminals]);

  const routeUrl = selected
    ? `https://yandex.ru/maps/?rtext=~${selected.lat},${selected.lng}&rtt=pd`
    : '#';

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-extrabold text-white">Карта терминалов</h1>
            <p className="text-[11px] text-slate-400">
              Якутск · {terminals.length} точек с оплатой улыбкой
            </p>
          </div>

          <div className="inline-flex p-1 rounded-2xl bg-[#101824] border border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                viewMode === 'map'
                  ? 'bg-[#2CE651] text-[#070B12]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Карта
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                viewMode === 'list'
                  ? 'bg-[#38BDF8] text-[#070B12]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Список
            </button>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORY_FILTERS.map((f) => {
            const active = category === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setCategory(f.id);
                  setSelected(null);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                  active
                    ? 'bg-[#2CE651]/20 border-[#2CE651] text-[#2CE651]'
                    : 'bg-[#101824] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                {f.emoji ? `${f.emoji} ` : ''}
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {viewMode === 'map' ? (
        <div className="relative h-[58dvh] min-h-[380px] rounded-3xl overflow-hidden border border-white/10 shadow-2xl">
          <MapContainer
            center={YAKUTSK_CENTER}
            zoom={14}
            zoomControl={false}
            className="w-full h-full z-10"
          >
            <TileLayer
              attribution='&copy; <a href="https://carto.com/">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            />
            <MapFlyTo target={selected} />
            {terminals.map((t) => {
              const icon = markerIcons.get(t.id);
              if (!icon) return null;
              return (
                <Marker
                  key={t.id}
                  position={[t.lat, t.lng]}
                  icon={icon}
                  eventHandlers={{
                    click: () => setSelected(t),
                  }}
                />
              );
            })}
          </MapContainer>

          <AnimatePresence>
            {selected && (
              <motion.div
                key={`terminal-card-${selected.id}`}
                initial={{ y: 120, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 120, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                className="absolute bottom-3 left-3 right-3 z-20 rounded-3xl bg-[#101824]/95 backdrop-blur-xl border border-white/15 p-4 shadow-2xl space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                        {CATEGORY_META[selected.category]?.emoji}{' '}
                        {CATEGORY_META[selected.category]?.label ?? selected.category}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#2CE651]/15 border border-[#2CE651]/35 text-[#2CE651]">
                        <Sparkles className="w-3 h-3" />+{selected.bonus_luchiki} Лучиков за
                        биометрию
                      </span>
                    </div>
                    <h2 className="text-base font-extrabold text-white truncate">
                      {selected.name}
                    </h2>
                    <p className="text-xs text-slate-400 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      {selected.address}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    aria-label="Закрыть карточку точки"
                    className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-slate-300 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-[#2CE651] bg-[#21A038]/10 border border-[#2CE651]/25 rounded-2xl px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Терминал Сбера с биометрией работает
                  </span>
                </div>

                <a
                  href={routeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#21A038] to-[#2CE651] text-[#070B12] font-extrabold text-xs flex items-center justify-center gap-2 shadow-sber-glow"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Построить маршрут
                </a>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ) : (
        <div className="space-y-2.5">
          {loading ? (
            <div className="space-y-2.5 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 rounded-3xl bg-[#101824] border border-white/5" />
              ))}
            </div>
          ) : (
            terminals.map((t) => {
              const meta = CATEGORY_META[t.category] ?? { label: t.category, emoji: '📍' };
              return (
                <div
                  key={t.id}
                  className="dopamine-card p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-[11px] font-semibold text-[#38BDF8]">
                        {meta.emoji} {meta.label}
                      </span>
                      <h2 className="text-sm font-bold text-white truncate">{t.name}</h2>
                      <p className="text-xs text-slate-400">{t.address}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#2CE651]/15 border border-[#2CE651]/35 text-xs font-extrabold text-[#2CE651] shrink-0">
                      +{t.bonus_luchiki} Лучиков
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-300 truncate">{t.promo_text}</span>
                    <a
                      href={`https://yandex.ru/maps/?rtext=~${t.lat},${t.lng}&rtt=pd`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-[#38BDF8] shrink-0"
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
