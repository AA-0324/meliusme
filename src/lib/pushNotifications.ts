// Optional Web Push reminders. Nutrition and profile records never leave the
// device; enabling reminders sends only the browser subscription and time zone.
export const PUSH_SERVICE_WORKER_URL = '/push-sw.js';
export const PUSH_API_BASE_URL = 'https://meliusme-verify.arvindakshar.workers.dev/api/push';
export const VAPID_PUBLIC_KEY = 'BOKr81j_9sDvtsX2dnVwRH7HiTxChrIrH_dYQHUFeta86XGrEOY0TfpoX0sYDn7fRpXlyuruh4dcu_VHI2liyU8';

export const REMINDER_SCHEDULE = [
  { id: 'breakfast', label: 'Breakfast', hour: 8 },
  { id: 'lunch', label: 'Lunch', hour: 12 },
  { id: 'dinner', label: 'Dinner', hour: 18 },
  { id: 'streak', label: 'Streak saver', hour: 20 },
] as const;

export type PushSupportIssue = 'install-required' | 'unsupported' | null;
export type PushErrorCode = PushSupportIssue | 'permission-denied' | 'subscription-failed' | 'test-failed';

export class PushNotificationError extends Error {
  constructor(public code: PushErrorCode, message: string) {
    super(message);
    this.name = 'PushNotificationError';
  }
}

export function isInstalledApp(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: fullscreen)').matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

function isIOSDevice(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function getPushSupportIssue(): PushSupportIssue {
  if (isIOSDevice() && !isInstalledApp()) return 'install-required';
  if (!window.isSecureContext
    || !('serviceWorker' in navigator)
    || !('PushManager' in window)
    || !('Notification' in window)) return 'unsupported';
  return null;
}

export function applicationServerKey(): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (VAPID_PUBLIC_KEY.length % 4)) % 4);
  const base64 = (VAPID_PUBLIC_KEY + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index);
  return output;
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration(PUSH_SERVICE_WORKER_URL);
  return registration?.pushManager.getSubscription() ?? null;
}

export async function getDailyRemindersEnabled(): Promise<boolean> {
  if (getPushSupportIssue() || Notification.permission !== 'granted') return false;
  return Boolean(await getCurrentPushSubscription());
}

async function postToWorker(path: 'subscribe' | 'unsubscribe', body: object): Promise<void> {
  const response = await fetch(`${PUSH_API_BASE_URL}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Push ${path} failed (${response.status})`);
}

export async function syncDailyRemindersTimeZone(): Promise<void> {
  const subscription = await getCurrentPushSubscription();
  if (!subscription) return;
  await postToWorker('subscribe', {
    subscription: subscription.toJSON(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  });
}

export async function enableDailyReminders(): Promise<void> {
  const issue = getPushSupportIssue();
  if (issue) throw new PushNotificationError(issue, 'Push notifications are not available here');

  // Request permission before any other await so this remains tied to the tap.
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new PushNotificationError('permission-denied', 'Notification permission was not granted');
  }

  const registration = await navigator.serviceWorker.register(PUSH_SERVICE_WORKER_URL, { scope: '/' });
  const readyRegistration = await navigator.serviceWorker.ready;
  const activeRegistration = readyRegistration.active ? readyRegistration : registration;
  let subscription = await activeRegistration.pushManager.getSubscription();
  let createdSubscription = false;

  try {
    if (!subscription) {
      subscription = await activeRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(),
      });
      createdSubscription = true;
    }

    await postToWorker('subscribe', {
      subscription: subscription.toJSON(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
  } catch (error) {
    if (createdSubscription && subscription) await subscription.unsubscribe().catch(() => false);
    throw new PushNotificationError('subscription-failed', error instanceof Error ? error.message : 'Could not enable reminders');
  }
}

/** Returns false when local shutdown worked but remote deletion was not confirmed. */
export async function disableDailyReminders(): Promise<boolean> {
  const subscription = await getCurrentPushSubscription();
  if (!subscription) return true;

  let remoteRemoved = false;
  try {
    await postToWorker('unsubscribe', { endpoint: subscription.endpoint });
    remoteRemoved = true;
  } catch {
    // Still unsubscribe locally. The Worker removes stale records after a 404/410.
  }

  const removed = await subscription.unsubscribe();
  if (!removed) throw new PushNotificationError('subscription-failed', 'Could not disable reminders');
  return remoteRemoved;
}

export async function sendTestNotification(): Promise<void> {
  if (Notification.permission !== 'granted') {
    throw new PushNotificationError('permission-denied', 'Notification permission was not granted');
  }
  const registration = await navigator.serviceWorker.getRegistration(PUSH_SERVICE_WORKER_URL);
  if (!registration) throw new PushNotificationError('test-failed', 'Enable reminders first');

  try {
    await registration.showNotification('MeliusMe Test', {
      body: 'Daily reminders are enabled on this device.',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: 'meliusme-test',
      data: { url: '/' },
    });
  } catch (error) {
    throw new PushNotificationError('test-failed', error instanceof Error ? error.message : 'Test failed');
  }
}
