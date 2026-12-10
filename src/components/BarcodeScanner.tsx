import { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function BarcodeScanner({ onDetected, onBack }: { onDetected: (barcode: string) => void; onBack: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const callbackRef = useRef(onDetected);
  callbackRef.current = onDetected;
  const [error, setError] = useState('');
  const [barcode, setBarcode] = useState('');
  useEffect(() => {
    let cancelled = false;
    let found = false;
    let stream: MediaStream | undefined;
    let controls: { stop: () => void } | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { controls?.stop(); stream?.getTracks().forEach(track => track.stop()); if (timer) clearTimeout(timer); };
    const accept = (value: string) => {
      if (cancelled || found || !/^\d{8,14}$/.test(value)) return;
      found = true;
      stop();
      callbackRef.current(value);
    };
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (cancelled) { stop(); return; }
        const video = videoRef.current;
        if (!video) { stop(); return; }
        const NativeDetector = (window as any).BarcodeDetector;
        const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
        const supported: string[] = NativeDetector ? await NativeDetector.getSupportedFormats() : [];
        if (cancelled) { stop(); return; }
        if (NativeDetector && formats.every(format => supported.includes(format))) {
          video.srcObject = stream;
          await video.play();
          if (cancelled) { stop(); return; }
          const detector = new NativeDetector({ formats });
          const scan = async () => {
            if (cancelled || found) return;
            try { const results = await detector.detect(video); if (results[0]) accept(results[0].rawValue); } catch { /* Frame not ready; try the next frame. */ }
            if (!cancelled && !found) timer = setTimeout(scan, 180);
          };
          scan();
        } else {
          const { BrowserMultiFormatOneDReader } = await import('@zxing/browser');
          if (cancelled) { stop(); return; }
          controls = await new BrowserMultiFormatOneDReader().decodeFromStream(stream, video, result => { if (result) accept(result.getText()); });
          if (cancelled || found) stop();
        }
      } catch {
        stop();
        if (!cancelled) setError('Camera unavailable or blocked. Enter the barcode below, or search foods.');
      }
    };
    start();
    return () => { cancelled = true; stop(); if (videoRef.current) videoRef.current.srcObject = null; };
  }, []);
  return <div className="space-y-4">
    <div className="relative aspect-[4/3] bg-secondary rounded-2xl overflow-hidden">
      <video ref={videoRef} autoPlay playsInline muted aria-label="Barcode camera" className="w-full h-full object-cover" />
      <div className="absolute inset-8 border-2 border-primary rounded-xl flex items-end justify-center pb-3"><span className="text-xs rounded-lg px-3 py-2 bg-background/90 text-foreground">Center the barcode in the frame</span></div>
      {error && <div className="absolute inset-0 bg-background/95 flex flex-col items-center justify-center p-5 text-center gap-3"><Camera className="text-muted-foreground" /><p className="text-sm">{error}</p></div>}
    </div>
    <form onSubmit={e => { e.preventDefault(); if (/^\d{8,14}$/.test(barcode)) onDetected(barcode); }} className="space-y-3">
      <label htmlFor="manual-barcode" className="flex items-center gap-2 text-sm font-semibold"><Keyboard className="w-4 h-4" />Or enter the barcode</label>
      <Input id="manual-barcode" inputMode="numeric" value={barcode} onChange={e => setBarcode(e.target.value.replace(/\D/g, ''))} maxLength={14} />
      <Button className="w-full rounded-xl" disabled={!/^\d{8,14}$/.test(barcode)}>Look Up Barcode</Button>
    </form>
    <Button variant="outline" className="w-full rounded-xl" onClick={onBack}>Search Foods Instead</Button>
  </div>;
}