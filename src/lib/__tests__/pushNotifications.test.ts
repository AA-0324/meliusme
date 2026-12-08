import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applicationServerKey,
  disableDailyReminders,
  enableDailyReminders,
  getPushSupportIssue,
  PUSH_API_BASE_URL,
  REMINDER_SCHEDULE,
  syncDailyRemindersTimeZone,
} from '../pushNotifications';

function subscriptionMock(endpoint = 'https://push.example/device-1') {
  return {
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'public', auth: 'secret' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}

function browserMocks(subscription: ReturnType<typeof subscriptionMock> | null) {
  const registration = {
    active: {},
    pushManager: {
      getSubscription: vi.fn().mockResolvedValue(subscription),
      subscribe: vi.fn(),
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
      getRegistration: vi.fn().mockResolvedValue(registration),
    },
  });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', {
    permission: 'default',
    requestPermission: vi.fn().mockResolvedValue('granted'),
  });
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  return { registration };
}

describe('push reminder scheduling', () => {
  it('uses the four fixed local-time reminders', () => {
    expect(REMINDER_SCHEDULE.map(({ id, hour }) => ({ id, hour }))).toEqual([
      { id: 'breakfast', hour: 8 },
      { id: 'lunch', hour: 12 },
      { id: 'dinner', hour: 18 },
      { id: 'streak', hour: 20 },
    ]);
  });
});

describe('push subscriptions', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android Chrome');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('requires an installed Home Screen app on iOS', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone Safari');
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
    expect(getPushSupportIssue()).toBe('install-required');
  });

  it('allows push in an installed iOS Home Screen app with browser support', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone Safari');
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query === '(display-mode: standalone)' } as MediaQueryList));
    browserMocks(null);
    expect(getPushSupportIssue()).toBeNull();
  });

  it('converts the public VAPID key into a 65-byte application server key', () => {
    const key = applicationServerKey();
    expect(key).toHaveLength(65);
    expect(key[0]).toBe(4);
  });

  it('stores only the subscription and local time zone when enabled', async () => {
    const subscription = subscriptionMock();
    const { registration } = browserMocks(null);
    registration.pushManager.subscribe.mockResolvedValue(subscription);

    await enableDailyReminders();

    expect(fetch).toHaveBeenCalledWith(`${PUSH_API_BASE_URL}/subscribe`, expect.objectContaining({ method: 'POST' }));
    const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string);
    expect(body).toEqual({
      subscription: subscription.toJSON(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
    expect(body).not.toHaveProperty('meals');
    expect(body).not.toHaveProperty('profile');
  });

  it('does not register a worker when permission is denied', async () => {
    const { registration } = browserMocks(null);
    vi.mocked(Notification.requestPermission).mockResolvedValue('denied');

    await expect(enableDailyReminders()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
    expect(registration.pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('removes a newly created browser subscription if server storage fails', async () => {
    const subscription = subscriptionMock();
    const { registration } = browserMocks(null);
    registration.pushManager.subscribe.mockResolvedValue(subscription);
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 500 } as Response);

    await expect(enableDailyReminders()).rejects.toMatchObject({ code: 'subscription-failed' });
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('refreshes the stored time zone for an existing opt-in subscription', async () => {
    const subscription = subscriptionMock();
    browserMocks(subscription);

    await syncDailyRemindersTimeZone();

    const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string);
    expect(body.timezone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    expect(body.subscription).toEqual(subscription.toJSON());
  });

  it('deletes the server record and unsubscribes the same endpoint when disabled', async () => {
    const subscription = subscriptionMock();
    browserMocks(subscription);

    await expect(disableDailyReminders()).resolves.toBe(true);

    expect(fetch).toHaveBeenCalledWith(`${PUSH_API_BASE_URL}/unsubscribe`, expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual({ endpoint: subscription.endpoint });
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('still disables locally when server deletion cannot be confirmed', async () => {
    const subscription = subscriptionMock();
    browserMocks(subscription);
    vi.mocked(fetch).mockRejectedValue(new Error('Offline'));

    await expect(disableDailyReminders()).resolves.toBe(false);
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
