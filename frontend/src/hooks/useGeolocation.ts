import { useCallback, useEffect, useState } from 'react';
import type { Coords } from '../utils/geo';

export type GeoState = 'idle' | 'locating' | 'ready' | 'denied' | 'error' | 'unsupported';

interface GeolocationResult {
  coords: Coords | null;
  state: GeoState;
  error: string | null;
  request: () => void;
}

export function useGeolocation(): GeolocationResult {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [state, setState] = useState<GeoState>('idle');
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setState('unsupported');
      setError('Браузер не поддерживает геолокацию');
      return;
    }
    setState('locating');
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        setState('ready');
      },
      (positionError) => {
        setState(positionError.code === positionError.PERMISSION_DENIED ? 'denied' : 'error');
        setError(
          positionError.code === positionError.PERMISSION_DENIED
            ? 'Доступ к геолокации запрещён в браузере'
            : 'Не удалось определить местоположение',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, []);

  useEffect(() => {
    if (!('permissions' in navigator)) return;
    let cancelled = false;

    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (cancelled || status.state !== 'granted') return;
        request();
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [request]);

  return { coords, state, error, request };
}
