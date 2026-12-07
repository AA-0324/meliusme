import { useState, useRef, useCallback, useEffect } from 'react';
import { useApp } from '@/contexts/AppContext';
import { getRevenueCatInstance, validateOffering } from '@/lib/revenuecat';
import { PRO_ENTITLEMENT_ID as ENTITLEMENT_ID } from '@/lib/entitlement';
import { toast } from 'sonner';
import { getPlayBillingService, purchaseProWithPlay, restorePlayPurchase } from '@/lib/playBilling';
import { EARLY_ACCESS_ENABLED } from '@/lib/earlyAccess';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Check, Sparkles } from 'lucide-react';

interface ProUpgradeModalProps {
  open: boolean;
  onClose: () => void;
}



// Theme classes that the app applies to <html> and that can leak into the paywall
const THEME_CLASSES = ['dark', 'theme-ocean', 'theme-sunset', 'theme-berry', 'theme-midnight', 'theme-cyber'];

export function ProUpgradeModal(props: ProUpgradeModalProps) {
  return EARLY_ACCESS_ENABLED ? <EarlyAccessModal {...props} /> : <PaidProUpgradeModal {...props} />;
}

function EarlyAccessModal({ open, onClose }: ProUpgradeModalProps) {
  const { claimEarlyAccess, earlyAccessPass } = useApp();
  const [claiming, setClaiming] = useState(false);
  const claimingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!open) setError(null); }, [open]);

  const claim = async () => {
    if (claimingRef.current) return;
    claimingRef.current = true;
    setClaiming(true);
    setError(null);
    try {
      await claimEarlyAccess();
      toast.success('Early access unlocked. Welcome to MeliusMe Pro!');
      onClose();
    } catch {
      setError('Could not save your pass on this device. Please try again.');
    } finally {
      claimingRef.current = false;
      setClaiming(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next && !claimingRef.current) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain">
        <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
          <Sparkles className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">Early Access Supporter</p>
          <DialogTitle className="text-2xl font-extrabold">Your early access pass</DialogTitle>
          <DialogDescription>Enjoy all MeliusMe Pro features for free during our early launch. No card, payment, or subscription.</DialogDescription>
        </div>
        <ul className="space-y-3 text-sm font-medium">
          {['Personalized nutrition goals', 'Meal templates and data exports', 'Advanced charts and themes'].map(feature => (
            <li key={feature} className="flex items-center gap-2"><Check className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />{feature}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground leading-relaxed">Your pass stays unlocked on this browser, including offline. It is not a purchase or an account: clearing app data or switching browsers or devices removes access here. You can claim again while early access is available.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="w-full h-12 rounded-xl font-bold" disabled={claiming} onClick={earlyAccessPass ? onClose : claim}>
          {earlyAccessPass ? 'Continue with Pro' : claiming ? 'Saving your pass…' : 'Unlock free early access'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function PaidProUpgradeModal({ open, onClose }: ProUpgradeModalProps) {
  const { setPro } = useApp();
  const [error, setError] = useState<string | null>(null);
  const paywallContainerRef = useRef<HTMLDivElement>(null);
  const paywallActiveRef = useRef(false);
  const savedClassesRef = useRef<string[]>([]);

  // Strip app theme classes from <html> while paywall is open so they don't cascade
  useEffect(() => {
    const root = document.documentElement;
    if (open) {
      // Save and remove theme classes
      savedClassesRef.current = THEME_CLASSES.filter(cls => root.classList.contains(cls));
      savedClassesRef.current.forEach(cls => root.classList.remove(cls));
    } else {
      // Restore theme classes
      savedClassesRef.current.forEach(cls => root.classList.add(cls));
      savedClassesRef.current = [];
    }
    return () => {
      // Cleanup on unmount
      savedClassesRef.current.forEach(cls => root.classList.add(cls));
      savedClassesRef.current = [];
    };
  }, [open]);

  const presentPaywall = useCallback(async () => {
    if (!paywallContainerRef.current || paywallActiveRef.current) return;

    setError(null);
    paywallActiveRef.current = true;

    try {
      // Android app from Google Play: must use Play Billing.
      const playService = await getPlayBillingService();
      if (playService) {
        if (await restorePlayPurchase().catch(() => false)) {
          setPro(true);
          toast.success('Pro restored.');
          onClose();
          return;
        }
        const outcome = await purchaseProWithPlay();
        if (outcome === 'purchased') {
          setPro(true);
          toast.success('Welcome to MeliusMe Pro!');
        } else if (outcome === 'not_granted') {
          toast.error('Purchase could not be verified. Please try again.');
        }
        onClose();
        return;
      }

      const validationError = await validateOffering();
      if (validationError) {
        setError(validationError);
        paywallActiveRef.current = false;
        return;
      }

      const rc = await getRevenueCatInstance();
      if (!rc) {
        setError('Purchases are unavailable right now. Please try again later.');
        paywallActiveRef.current = false;
        return;
      }
      const result = await rc.presentPaywall({
        htmlTarget: paywallContainerRef.current!,
        onBack: (closePaywall) => {
          closePaywall();
          onClose();
        },
      });

      const hasPro = ENTITLEMENT_ID in result.customerInfo.entitlements.active;
      if (hasPro) {
        setPro(true);
        toast.success('Welcome to MeliusMe Pro!');
      } else {
        toast.error('Purchase was not completed.');
      }
      // Always close the paywall regardless of outcome
      onClose();
    } catch (e: unknown) {
      console.error('[ProUpgrade] Paywall error:', e);
      const message = (e as Error)?.message || 'Something went wrong';
      if (!message.includes('cancel') && !message.includes('close')) {
        toast.error('Purchase failed. Please try again.');
      }
      // Always close on error/cancel
      onClose();
    } finally {
      paywallActiveRef.current = false;
    }
  }, [setPro, onClose]);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => {
        presentPaywall();
      }, 100);
      return () => clearTimeout(timer);
    } else {
      paywallActiveRef.current = false;
      setError(null);
    }
  }, [open, presentPaywall]);

  useEffect(() => {
    if (!open && paywallContainerRef.current) {
      paywallContainerRef.current.innerHTML = '';
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200]"
      style={{
        // Reset all inherited styles so app theme CSS doesn't cascade into paywall
        colorScheme: 'light',
      }}
    >
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-white z-[201]">
          <div className="text-center px-6">
            <p className="text-gray-500 text-sm mb-4">Unable to load paywall</p>
            <p className="text-gray-400 text-xs mb-6">{error}</p>
            <button
              onClick={() => {
                setError(null);
                presentPaywall();
              }}
              className="px-6 py-2 rounded-xl bg-[#1ebc73] text-white text-sm font-semibold hover:bg-[#19a564] transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* RevenueCat Paywall Container - fully isolated from app styles */}
      <div
        ref={paywallContainerRef}
        className="w-full h-full"
        style={{ all: 'initial', width: '100%', height: '100%' }}
      />
    </div>
  );
}
