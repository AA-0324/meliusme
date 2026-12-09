import { useEffect, useState } from 'react';
import { Bell, BellOff, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Switch } from '@/components/ui/switch';
import {
  disableDailyReminders,
  enableDailyReminders,
  getDailyRemindersEnabled,
  getPushSupportIssue,
  PushNotificationError,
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
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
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

  return (
    <section className="bg-card rounded-2xl p-5 border border-border/50" aria-label="Notification settings">
      <div className="flex items-center gap-3">
        {enabled ? <Bell className="w-5 h-5 text-primary shrink-0" /> : <BellOff className="w-5 h-5 text-muted-foreground shrink-0" />}
        <label htmlFor="daily-reminders" className="flex-1 font-semibold">Notifications</label>
        <Switch
          id="daily-reminders"
          checked={enabled}
          disabled={loading || busy}
          onCheckedChange={updateReminders}
          aria-label="Notifications"
        />
      </div>

      {issue === 'install-required' && (
        <div role="status" className="flex items-start gap-2 mt-4 rounded-xl bg-primary/10 p-3 text-xs text-muted-foreground">
          <Smartphone className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <p>On iPhone, open MeliusMe in Safari and choose Share, then Add to Home Screen. Open the installed app to enable notifications.</p>
        </div>
      )}
      {(issue === 'unsupported' || issue === 'permission-denied') && (
        <p role="status" className="text-xs text-muted-foreground mt-3">{errorMessage(new PushNotificationError(issue, ''))}</p>
      )}
    </section>
  );
}
