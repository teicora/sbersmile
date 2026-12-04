import { useEffect, useRef, useState } from 'react';
import { API_BASE, ApiError, api, keycloakAuth } from '../services/api';
import type { PaymentProcessedPayload, WSEvent } from '../types/api';

function resolveWsOrigin(): string {
  if (/^https?:\/\//i.test(API_BASE)) {
    const parsed = new URL(API_BASE);
    const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${parsed.host}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}

export type WSConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

interface UsePaymentWebSocketOptions {
  onPaymentProcessed?: (payload: PaymentProcessedPayload) => void;
  onStreakUpdated?: (payload?: Record<string, unknown>) => void;
  onAchievementUnlocked?: (payload?: Record<string, unknown>) => void;
  onRaffleWon?: (payload?: Record<string, unknown>) => void;
  onPushNotification?: (payload?: Record<string, unknown>) => void;
}

export function usePaymentWebSocket(
  userId = 1,
  options?: UsePaymentWebSocketOptions,
  enabled = true,
): { status: WSConnectionStatus } {
  const [status, setStatus] = useState<WSConnectionStatus>('connecting');
  const onPaymentRef = useRef(options?.onPaymentProcessed);
  const onStreakRef = useRef(options?.onStreakUpdated);
  const onAchievementRef = useRef(options?.onAchievementUnlocked);
  const onRaffleRef = useRef(options?.onRaffleWon);
  const onPushRef = useRef(options?.onPushNotification);

  useEffect(() => {
    onPaymentRef.current = options?.onPaymentProcessed;
    onStreakRef.current = options?.onStreakUpdated;
    onAchievementRef.current = options?.onAchievementUnlocked;
    onRaffleRef.current = options?.onRaffleWon;
    onPushRef.current = options?.onPushNotification;
  }, [
    options?.onPaymentProcessed,
    options?.onStreakUpdated,
    options?.onAchievementUnlocked,
    options?.onRaffleWon,
    options?.onPushNotification,
  ]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let heartbeatTimer: number | undefined;
    let attempt = 0;
    let disposed = false;

    if (!enabled) {
      return;
    }

    const connect = async () => {
      if (disposed) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        const ticket = await api.requestWsTicket();
        if (disposed) return;
        const wsUrl = `${resolveWsOrigin()}/ws/${userId}?ticket=${encodeURIComponent(ticket)}`;
        socket = new WebSocket(wsUrl);
      } catch (err) {
        if (!disposed) {
          if (err instanceof ApiError && err.status === 401 && !keycloakAuth.enabled()) {
            return;
          }
          const delay = Math.min(15000, 1000 * 2 ** attempt);
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        }
        return;
      }

      socket.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setStatus('connected');
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ event: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as WSEvent;
          if (data.event === 'payment_processed' && data.payload) {
            onPaymentRef.current?.(data.payload as unknown as PaymentProcessedPayload);
          } else if (data.event === 'streak_updated') {
            onStreakRef.current?.(data.payload);
          } else if (data.event === 'achievement_unlocked') {
            onAchievementRef.current?.(data.payload);
          } else if (data.event === 'raffle_won') {
            onRaffleRef.current?.(data.payload);
          } else if (data.event === 'push_notification') {
            onPushRef.current?.(data.payload);
          }
        } catch (err) {
          console.warn('Получен некорректный WS-кадр', event.data, err);
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = () => {
        window.clearInterval(heartbeatTimer);
        if (disposed) return;
        setStatus('reconnecting');
        const delay = Math.min(8000, 1000 * 2 ** attempt);
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(heartbeatTimer);
      socket?.close();
    };
  }, [userId, enabled]);

  return { status };
}
