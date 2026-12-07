import { useEffect, useState } from 'react';
import { Download, Share, SquarePlus, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallAppPrompt({ enabled }: { enabled: boolean }) {
  const [platform, setPlatform] = useState<'ios' | 'android' | null>(null);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  // Listen from startup, even while onboarding hides the banner.
  useEffect(() => {
    const ua = navigator.userAgent;
    setPlatform(/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      ? 'ios' : /Android/i.test(ua) ? 'android' : null);
    const display = window.matchMedia('(display-mode: standalone)');
    const fullscreen = window.matchMedia('(display-mode: fullscreen)');
    const syncInstalled = () => setInstalled(display.matches || fullscreen.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone);
    const capture = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    const complete = () => {
      setInstalled(true);
      setInstallEvent(null);
      setOpen(false);
    };
    syncInstalled();
    display.addEventListener('change', syncInstalled);
    fullscreen.addEventListener('change', syncInstalled);
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', complete);
    return () => {
      display.removeEventListener('change', syncInstalled);
      fullscreen.removeEventListener('change', syncInstalled);
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', complete);
    };
  }, []);

  const install = async () => {
    if (!installEvent) {
      setOpen(true);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === 'accepted') setDismissed(true);
    } catch {
      setError(true);
      setOpen(true);
    } finally {
      // Browser install events are single-use, including after cancellation.
      setInstallEvent(null);
      setBusy(false);
    }
  };

  if (!enabled || !platform || installed || dismissed) return null;
  const ios = platform === 'ios';

  return (
    <>
      <aside aria-label="App installation" className="fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-primary/20 bg-card p-3 text-card-foreground shadow-lg">
        <Smartphone aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">MeliusMe, one tap away</p>
          <p className="text-xs text-muted-foreground">Add it to your home screen.</p>
        </div>
        <Button className="h-11 rounded-xl px-3" onClick={install} disabled={busy} aria-label="Install MeliusMe">
          {busy ? 'Opening…' : 'Install'}
        </Button>
        <Button variant="ghost" size="icon" className="h-11 w-9 shrink-0" aria-label="Dismiss install suggestion" onClick={() => setDismissed(true)}>
          <X aria-hidden="true" className="h-4 w-4" />
        </Button>
      </aside>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%_-_2rem)] max-w-sm max-h-[85dvh] overflow-y-auto overscroll-contain rounded-3xl p-6">
          <DialogHeader className="text-left">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Smartphone aria-hidden="true" /></div>
            <DialogTitle>Install MeliusMe</DialogTitle>
            <DialogDescription>Add an app icon to your home screen. You can also keep using MeliusMe in your browser.</DialogDescription>
          </DialogHeader>
          {error && <p role="status" className="text-sm text-muted-foreground">The install prompt couldn’t open. Use your browser’s menu instead.</p>}
          <ol className="space-y-4 text-sm">
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary font-semibold">1</span>
              <div>{ios ? <>Open this page in <strong>Safari</strong>, then tap <strong>Share</strong> <Share aria-hidden="true" className="inline h-4 w-4 text-primary" />. It may be inside Safari’s menu.</> : <>Open this page in <strong>Chrome</strong>, then open the <strong>three-dot menu</strong>.</>}</div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary font-semibold">2</span>
              <div>Choose <strong>Add to Home Screen</strong> <SquarePlus aria-hidden="true" className="inline h-4 w-4 text-primary" />{ios ? ', turn on Open as Web App if shown, then tap Add.' : ' or Install app, then confirm.'}</div>
            </li>
          </ol>
          <p className="text-xs leading-relaxed text-muted-foreground">If you scanned a QR code inside another app, open the link in {ios ? 'Safari' : 'Chrome'} first. Installation is optional and doesn’t unlock Pro.</p>
          <Button className="h-12 rounded-xl" onClick={() => setOpen(false)}><Download aria-hidden="true" />Got it</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}