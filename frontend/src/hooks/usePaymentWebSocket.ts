import { useEffect, useRef, useState } from 'react';
import type { PaymentProcessedPayload, WSEvent } from '../types/api';

export type WSConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

interface UsePaymentWebSocketOptions {
  onPaymentProcessed?: (payload: PaymentProcessedPayload) => void;
  onStreakUpdated?: () => void;
}

export function usePaymentWebSocket(
  userId = 1,
  options?: UsePaymentWebSocketOptions,
): { status: WSConnectionStatus } {
  const [status, setStatus] = useState<WSConnectionStatus>('connecting');
  const onPaymentRef = useRef(options?.onPaymentProcessed);
  const onStreakRef = useRef(options?.onStreakUpdated);

  useEffect(() => {
    onPaymentRef.current = options?.onPaymentProcessed;
    onStreakRef.current = options?.onStreakUpdated;
  }, [options?.onPaymentProcessed, options?.onStreakUpdated]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let heartbeatTimer: number | undefined;
    let attempt = 0;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/${userId}`;
      socket = new WebSocket(wsUrl);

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
            onStreakRef.current?.();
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
  }, [userId]);

  return { status };
}
