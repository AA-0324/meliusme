import { useEffect, useRef, useState, Suspense, type ReactNode } from 'react';

/** Mount expensive content once near the viewport, preserving its space while loading. */
export function DeferredRender({ children, fallback, className }: {
  children: ReactNode; fallback: ReactNode; className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setReady(true);
        observer.disconnect();
      }
    }, { rootMargin: '200px' });
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  return <div ref={container} className={className}>
    {ready ? <Suspense fallback={fallback}>{children}</Suspense> : fallback}
  </div>;
}
