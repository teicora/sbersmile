import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { TerminalPoint } from '../../types/api';
import type { Coords } from '../../utils/geo';
import {
  getYandexMapsApiKey,
  loadYandexMaps,
  type LatLngTuple,
  type YMap2GeoObjectCollection,
  type YMap2Instance,
  type YMaps2Namespace,
} from '../../utils/ymaps';

const YAKUTSK_CENTER: LatLngTuple = [62.0308, 129.7345];

interface YandexTerminalsMapProps {
  terminals: TerminalPoint[];
  selected: TerminalPoint | null;
  coords: Coords | null;
  onSelect: (terminal: TerminalPoint) => void;
}

type MapStatus = 'loading' | 'ready' | 'fallback';

interface ProjectedPoint {
  terminal: TerminalPoint;
  x: number;
  y: number;
}

function formatTerminalLabel(terminal: TerminalPoint): string {
  const shortName = terminal.name.replace(/Кофейня |Аптека |Продукты |«|»/g, '').trim();
  return `${shortName.slice(0, 10)} +${terminal.bonus_luchiki}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function projectFallbackField(
  terminals: TerminalPoint[],
  coords: Coords | null,
): { points: ProjectedPoint[]; userPos: { x: number; y: number } | null } {
  if (terminals.length === 0) {
    return {
      points: [],
      userPos: coords ? { x: 50, y: 38 } : null,
    };
  }

  const avgLat = terminals.reduce((sum, t) => sum + t.lat, 0) / terminals.length;
  const lngScale = Math.max(Math.cos((avgLat * Math.PI) / 180), 0.15);

  const xs = terminals.map((t) => t.lng * lngScale);
  const ys = terminals.map((t) => t.lat);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX;
  const spanY = maxY - minY;

  const toX = (lng: number) =>
    spanX < 1e-6 ? 50 : 16 + ((lng * lngScale - minX) / spanX) * 68;
  const toY = (lat: number) =>
    spanY < 1e-6 ? 36 : 56 - ((lat - minY) / spanY) * 38;

  const points: ProjectedPoint[] = terminals.map((terminal) => ({
    terminal,
    x: toX(terminal.lng),
    y: toY(terminal.lat),
  }));

  for (let pass = 0; pass < 4; pass += 1) {
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const dx = points[j].x - points[i].x;
        const dy = points[j].y - points[i].y;
        if (Math.abs(dx) < 20 && Math.abs(dy) < 9) {
          const pushY = dy >= 0 ? 4.5 : -4.5;
          points[i].y = clamp(points[i].y - pushY, 14, 58);
          points[j].y = clamp(points[j].y + pushY, 14, 58);
          if (Math.abs(dx) < 10) {
            const pushX = dx >= 0 ? 6 : -6;
            points[i].x = clamp(points[i].x - pushX, 14, 86);
            points[j].x = clamp(points[j].x + pushX, 14, 86);
          }
        }
      }
    }
  }

  const userPos = coords
    ? {
        x: clamp(toX(coords.lng), 10, 90),
        y: clamp(toY(coords.lat), 14, 60),
      }
    : null;

  return { points, userPos };
}

export function YandexTerminalsMap({
  terminals,
  selected,
  coords,
  onSelect,
}: YandexTerminalsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<YMap2Instance | null>(null);
  const ymapsRef = useRef<YMaps2Namespace | null>(null);
  const terminalCollectionRef = useRef<YMap2GeoObjectCollection | null>(null);
  const userCollectionRef = useRef<YMap2GeoObjectCollection | null>(null);
  const layoutsRef = useRef<{
    unselected: unknown;
    selected: unknown;
    user: unknown;
  } | null>(null);
  const onSelectRef = useRef(onSelect);
  const initialCoordsRef = useRef(coords);
  const initialSelectedRef = useRef(selected);

  const [status, setStatus] = useState<MapStatus>('loading');

  onSelectRef.current = onSelect;
  initialCoordsRef.current = coords;
  initialSelectedRef.current = selected;

  useEffect(() => {
    const apiKey = getYandexMapsApiKey();
    if (!apiKey) {
      setStatus('fallback');
      return;
    }

    let cancelled = false;
    setStatus('loading');

    loadYandexMaps(apiKey)
      .then((ymaps) => {
        if (cancelled || !containerRef.current) return;

        try {
          const initSelected = initialSelectedRef.current;
          const initCoords = initialCoordsRef.current;
          const center: LatLngTuple = initCoords
            ? [initCoords.lat, initCoords.lng]
            : initSelected
              ? [initSelected.lat, initSelected.lng]
              : YAKUTSK_CENTER;

          const map = new ymaps.Map(
            containerRef.current,
            {
              center,
              zoom: initCoords || initSelected ? 15 : 14,
              controls: [],
              behaviors: ['drag', 'scrollZoom', 'dblClickZoom', 'multiTouch'],
            },
            {
              suppressMapOpenBlock: true,
              autoFitToViewport: 'always',
              minZoom: 3,
              maxZoom: 19,
            },
          );
          map.behaviors?.enable('scrollZoom');
          map.container?.fitToViewport();

          const userCollection = new ymaps.GeoObjectCollection();
          const terminalCollection = new ymaps.GeoObjectCollection();
          map.geoObjects.add(userCollection);
          map.geoObjects.add(terminalCollection);

          layoutsRef.current = {
            unselected: ymaps.templateLayoutFactory.createClass(
              '<div style="transform:translate(-50%,-50%);position:relative;"><div class="inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md whitespace-nowrap cursor-pointer select-none transition-transform bg-white text-[#0A2E1A] border border-[#08A652]/35">$[properties.label]</div></div>',
            ),
            selected: ymaps.templateLayoutFactory.createClass(
              '<div style="transform:translate(-50%,-50%);position:relative;"><div class="inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md whitespace-nowrap cursor-pointer select-none transition-transform bg-[#08A652] text-white ring-4 ring-[#10D876]/35 scale-105">$[properties.label]</div></div>',
            ),
            user: ymaps.templateLayoutFactory.createClass(
              '<div style="transform:translate(-50%,-50%);pointer-events:none;"><span class="relative flex w-5 h-5"><span class="absolute inline-flex w-full h-full rounded-full bg-[#0284C7] opacity-50 animate-ping"></span><span class="relative inline-flex w-5 h-5 rounded-full bg-[#0284C7] border-2 border-white shadow"></span></span></div>',
            ),
          };

          ymapsRef.current = ymaps;
          mapRef.current = map;
          userCollectionRef.current = userCollection;
          terminalCollectionRef.current = terminalCollection;
          setStatus('ready');
        } catch {
          setStatus('fallback');
        }
      })
      .catch(() => {
        if (!cancelled) setStatus('fallback');
      });

    return () => {
      cancelled = true;
      terminalCollectionRef.current = null;
      userCollectionRef.current = null;
      layoutsRef.current = null;
      if (mapRef.current) {
        mapRef.current.destroy();
        mapRef.current = null;
      }
      ymapsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ymaps = ymapsRef.current;
    const collection = terminalCollectionRef.current;
    const layouts = layoutsRef.current;
    if (status !== 'ready' || !ymaps || !collection || !layouts) return;

    collection.removeAll();

    for (const terminal of terminals) {
      const isSelected = selected?.id === terminal.id;
      const placemark = new ymaps.Placemark(
        [terminal.lat, terminal.lng],
        {
          label: escapeHtml(formatTerminalLabel(terminal)),
        },
        {
          iconLayout: isSelected ? layouts.selected : layouts.unselected,
          iconShape: {
            type: 'Rectangle',
            coordinates: [
              [-60, -18],
              [60, 18],
            ],
          },
          zIndex: isSelected ? 200 : 100,
          hasBalloon: false,
          hasHint: false,
        },
      );
      placemark.events.add('click', () => onSelectRef.current(terminal));
      collection.add(placemark);
    }
  }, [status, terminals, selected?.id]);

  useEffect(() => {
    const map = mapRef.current;
    const ymaps = ymapsRef.current;
    const collection = userCollectionRef.current;
    const layouts = layoutsRef.current;
    if (status !== 'ready' || !map || !ymaps || !collection || !layouts) return;

    collection.removeAll();
    if (!coords) return;

    const radius = Math.min(coords.accuracy || 40, 200);
    const circle = new ymaps.Circle(
      [[coords.lat, coords.lng], radius],
      {},
      {
        fillColor: 'rgba(2, 132, 199, 0.12)',
        strokeColor: '#0284C7',
        strokeWidth: 1,
        interactivityModel: 'default#silent',
      },
    );
    const dot = new ymaps.Placemark(
      [coords.lat, coords.lng],
      {},
      {
        iconLayout: layouts.user,
        zIndex: 150,
        interactivityModel: 'default#silent',
        hasBalloon: false,
        hasHint: false,
      },
    );

    collection.add(circle);
    collection.add(dot);

    map.setCenter([coords.lat, coords.lng], 15, {
      duration: 500,
      checkZoomRange: true,
    });
  }, [status, coords]);

  useEffect(() => {
    const map = mapRef.current;
    if (status !== 'ready' || !map || !selected) return;

    map.setCenter([selected.lat, selected.lng], 15, {
      duration: 450,
      checkZoomRange: true,
    });
  }, [status, selected]);

  const fallbackLayout = useMemo(
    () => (status === 'fallback' ? projectFallbackField(terminals, coords) : null),
    [status, terminals, coords],
  );

  return (
    <div className="relative w-full h-full bg-[#eaf1f6]">
      <div
        ref={containerRef}
        className={`absolute inset-0 z-10 touch-none ${status === 'fallback' ? 'hidden' : ''}`}
      />

      {status === 'loading' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#eaf1f6]">
          <Loader2 className="w-6 h-6 animate-spin text-[#08A652]" />
        </div>
      )}

      {status === 'fallback' && fallbackLayout && (
        <div
          className="absolute inset-0 z-10 overflow-hidden bg-[#eaf1f6]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148, 163, 184, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        >
          <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-white/85 backdrop-blur-sm border border-[#E6EDF3] text-[11px] font-medium text-[#64748B]">
            Карта временно недоступна
          </div>

          {fallbackLayout.userPos && (
            <div
              className="absolute pointer-events-none z-10"
              style={{
                left: `${fallbackLayout.userPos.x}%`,
                top: `${fallbackLayout.userPos.y}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full bg-[#0284C7]/12 border border-[#0284C7]/50" />
              <span className="relative flex w-5 h-5">
                <span className="absolute inline-flex w-full h-full rounded-full bg-[#0284C7] opacity-50 animate-ping" />
                <span className="relative inline-flex w-5 h-5 rounded-full bg-[#0284C7] border-2 border-white shadow" />
              </span>
            </div>
          )}

          {fallbackLayout.points.map(({ terminal, x, y }) => {
            const isSelected = selected?.id === terminal.id;
            const tone = isSelected
              ? 'bg-[#08A652] text-white ring-4 ring-[#10D876]/35 scale-105'
              : 'bg-white text-[#0A2E1A] border border-[#08A652]/35';
            return (
              <div
                key={terminal.id}
                className="absolute"
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: isSelected ? 20 : 10,
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelect(terminal)}
                  className={`inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md whitespace-nowrap cursor-pointer select-none transition-transform ${tone}`}
                >
                  {formatTerminalLabel(terminal)}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
