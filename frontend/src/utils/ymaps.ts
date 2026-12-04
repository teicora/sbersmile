export type LatLngTuple = [number, number];

export interface YMap2GeoObject {
  events: {
    add(event: string, handler: () => void): void;
  };
}

export interface YMap2GeoObjectCollection {
  add(child: YMap2GeoObject | YMap2GeoObjectCollection): void;
  remove(child: YMap2GeoObject | YMap2GeoObjectCollection): void;
  removeAll(): void;
}

export interface YMap2Instance {
  geoObjects: YMap2GeoObjectCollection;
  behaviors?: {
    enable(behavior: string | string[]): void;
  };
  container?: {
    fitToViewport(): void;
  };
  setCenter(
    center: LatLngTuple,
    zoom?: number,
    options?: { duration?: number; checkZoomRange?: boolean },
  ): void;
  destroy(): void;
}

export interface YMaps2Namespace {
  ready(onSuccess: () => void, onError?: (err: unknown) => void): void;
  Map: new (
    container: HTMLElement,
    state: { center: LatLngTuple; zoom: number; controls?: string[]; behaviors?: string[] },
    options?: Record<string, unknown>,
  ) => YMap2Instance;
  Placemark: new (
    geometry: LatLngTuple,
    properties?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => YMap2GeoObject;
  Circle: new (
    geometry: [LatLngTuple, number],
    properties?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => YMap2GeoObject;
  GeoObjectCollection: new () => YMap2GeoObjectCollection;
  templateLayoutFactory: {
    createClass(template: string): unknown;
  };
}

const SCRIPT_ID = 'sbersmile-ymaps2-script';
const LOAD_TIMEOUT_MS = 12000;

let loaderPromise: Promise<YMaps2Namespace> | null = null;
let loadedApiKey: string | null = null;

export function getYandexMapsApiKey(): string {
  const runtimeKey = typeof window !== 'undefined' ? window.__ENV__?.VITE_YANDEX_MAPS_API_KEY : '';
  const buildKey = import.meta.env.VITE_YANDEX_MAPS_API_KEY;
  return (runtimeKey || buildKey || '').trim();
}

export function loadYandexMaps(apiKey: string): Promise<YMaps2Namespace> {
  const key = apiKey.trim();
  if (!key) {
    return Promise.reject(new Error('empty'));
  }

  if (typeof window !== 'undefined' && window.ymaps) {
    return new Promise<YMaps2Namespace>((resolve, reject) => {
      window.ymaps?.ready(
        () => resolve(window.ymaps as YMaps2Namespace),
        (err) => reject(err),
      );
    });
  }

  if (loaderPromise && loadedApiKey === key) {
    return loaderPromise;
  }

  loadedApiKey = key;
  loaderPromise = new Promise<YMaps2Namespace>((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID);
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(key)}&lang=ru_RU`;

    let settled = false;
    const fail = (reason: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      loaderPromise = null;
      loadedApiKey = null;
      script.remove();
      reject(new Error(reason));
    };

    const timer = window.setTimeout(() => {
      fail('timeout');
    }, LOAD_TIMEOUT_MS);

    script.onload = () => {
      if (!window.ymaps) {
        fail('unavailable');
        return;
      }
      window.ymaps.ready(
        () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(window.ymaps as YMaps2Namespace);
        },
        () => {
          fail('init_error');
        },
      );
    };

    script.onerror = () => {
      fail('load_error');
    };

    document.head.appendChild(script);
  });

  return loaderPromise;
}
