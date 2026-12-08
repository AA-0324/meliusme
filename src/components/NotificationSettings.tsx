import { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2, Send, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useApp } from '@/contexts/AppContext';
import {
  disableDailyReminders,
  enableDailyReminders,
  getDailyRemindersEnabled,
  getPushSupportIssue,
  PushNotificationError,
  REMINDER_SCHEDULE,
  sendTestNotification,
  syncDailyRemindersTimeZone,
  type PushErrorCode,
} from '@/lib/pushNotifications';

function errorMessage(error: unknown): string {
  if (error instanceof PushNotificationError) {
    if (error.code === 'permission-denied') return 'Notifications are blocked. Allow them in your browser settings, then try again.';
    if (error.code === 'install-required') return 'On iPhone, add MeliusMe to your Home Screen before enabling reminders.';
    if (error.code === 'unsupported') return 'This browser does not support push reminders.';
  }
  return 'Could not update reminders. Check your connection and try again.';
}

export function NotificationSettings() {
  const { settings } = useApp();
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [issue, setIssue] = useState<PushErrorCode>(null);

  useEffect(() => {
    let current = true;
    setIssue(getPushSupportIssue());
    getDailyRemindersEnabled()
      .then((value) => {
        if (!current) return;
        setEnabled(value);
        if (value) void syncDailyRemindersTimeZone().catch(() => {});
      })
      .catch(() => { if (current) setEnabled(false); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  const updateReminders = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    setIssue(null);
    try {
      if (next) {
        await enableDailyReminders();
        setEnabled(true);
        toast.success('Daily reminders enabled');
      } else {
        const remoteRemoved = await disableDailyReminders();
        setEnabled(false);
        if (remoteRemoved) toast.success('Daily reminders disabled');
        else toast.info('Reminders are off on this device. Server cleanup could not be confirmed.');
      }
    } catch (error) {
      const code = error instanceof PushNotificationError ? error.code : null;
      if (code === 'permission-denied' || code === 'install-required' || code === 'unsupported') setIssue(code);
      setEnabled(false);
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const testReminder = async () => {
    if (testing) return;
    setTesting(true);
    try {
      await sendTestNotification();
      toast.success('Test notification sent');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const formatHour = (hour: number) => {
    if (settings.use24Hour) return `${hour.toString().padStart(2, '0')}:00`;
    const suffix = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 || 12;
    return `${displayHour}:00 ${suffix}`;
  };

  return (
    <section className="bg-card rounded-2xl p-5 border border-border/50" aria-labelledby="reminders-heading">
      <h2 id="reminders-heading" className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-4">Notifications</h2>
      <div className="flex items-start gap-3">
        {enabled ? <Bell className="w-5 h-5 text-primary mt-0.5 shrink-0" /> : <BellOff className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" />}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="daily-reminders" className="font-semibold">Daily reminders</label>
            <Switch
              id="daily-reminders"
              checked={enabled}
              disabled={loading || busy}
              onCheckedChange={updateReminders}
              aria-label="Daily reminders"
            />
          </div>
          <p className="text-xs text-muted-foreground mt-1">Breakfast, lunch, dinner, and a streak saver at fixed times in your time zone.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-4">
        {REMINDER_SCHEDULE.map((reminder) => (
          <div key={reminder.id} className="rounded-xl bg-secondary/40 border border-border/40 px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{reminder.label}</p>
            <p className="text-sm font-semibold mt-0.5">{formatHour(reminder.hour)}</p>
          </div>
        ))}
      </div>

      {issue === 'install-required' && (
        <div role="status" className="flex items-start gap-2 mt-4 rounded-xl bg-primary/10 p-3 text-xs text-muted-foreground">
          <Smartphone className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <p>On iPhone, open MeliusMe in Safari and choose Share, then Add to Home Screen. Open the installed app to enable reminders.</p>
        </div>
      )}
      {(issue === 'unsupported' || issue === 'permission-denied') && (
        <p role="status" className="text-xs text-muted-foreground mt-4">{errorMessage(new PushNotificationError(issue, ''))}</p>
      )}

      {enabled && (
        <Button variant="outline" className="w-full h-11 rounded-xl mt-4" onClick={testReminder} disabled={testing}>
          {testing ? <Loader2 className="animate-spin" /> : <Send />}
          {testing ? 'Sending…' : 'Send test notification'}
        </Button>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground mt-4">
        Enabling reminders stores a browser push subscription and time zone with Cloudflare. No meals, photos, profile details, or nutrition data are sent.
      </p>
    </section>
  );
}
