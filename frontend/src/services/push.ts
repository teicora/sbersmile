import { api } from './api';

const SERVICE_WORKER_URL = '/sw.js';

export type PushPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function pushSupport(): { supported: boolean; secure: boolean } {
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
  const secure = typeof window !== 'undefined' && window.isSecureContext;
  return { supported, secure };
}

export function notificationPermission(): PushPermission {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission as PushPermission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }
  return output;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: '/' });
  } catch (error) {
    console.warn('Service worker не зарегистрирован', error);
    return null;
  }
}

async function activeRegistration(): Promise<ServiceWorkerRegistration | null> {
  const registration = await registerServiceWorker();
  if (!registration) return null;
  await navigator.serviceWorker.ready;
  return registration;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await activeRegistration();
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  const { supported, secure } = pushSupport();
  if (!supported) {
    return { ok: false, message: 'Браузер не поддерживает push-уведомления' };
  }
  if (!secure) {
    return { ok: false, message: 'Push работает только по HTTPS или на localhost' };
  }

  const keyResponse = await api.getVapidKey();
  if (!keyResponse.enabled || !keyResponse.public_key) {
    return { ok: false, message: 'Push на сервере не настроен (нет VAPID-ключей)' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, message: 'Разрешение на уведомления не выдано' };
  }

  const registration = await activeRegistration();
  if (!registration) {
    return { ok: false, message: 'Service worker недоступен' };
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyResponse.public_key),
      });
    } catch (error) {
      console.warn('Подписка на push не создана', error);
      throw new Error(
        'Браузер не смог подключиться к push-сервису: проверьте интернет и разрешение на уведомления',
      );
    }
  }

  const json = subscription.toJSON();
  await api.subscribePush({
    endpoint: subscription.endpoint,
    keys: {
      p256dh: json.keys?.p256dh ?? '',
      auth: json.keys?.auth ?? '',
    },
  });

  return { ok: true, message: 'Push-уведомления включены на этом устройстве' };
}

export async function disablePush(): Promise<{ ok: boolean; message: string }> {
  const subscription = await currentSubscription();
  if (!subscription) return { ok: true, message: 'Подписка уже отключена' };
  const endpoint = subscription.endpoint;
  await api.unsubscribePush(endpoint);
  await subscription.unsubscribe();
  return { ok: true, message: 'Push-уведомления отключены' };
}

export async function sendLocalPreview(title: string, body: string): Promise<void> {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('sbersmile:local-push', {
        detail: { title, body, url: '/', sent_at: new Date().toISOString() },
      }),
    );
  }
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return;
  await registration.showNotification(title, {
    body,
    icon: '/icons/icon-192.svg',
    badge: '/icons/icon-192.svg',
    data: { url: '/' },
  });
}
