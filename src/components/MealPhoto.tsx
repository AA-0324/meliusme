import { UtensilsCrossed } from 'lucide-react';

/** A saved meal may intentionally have no photo. */
export function MealPhoto({ photo, alt, className }: { photo: string; alt: string; className?: string }) {
  return photo ? <img src={photo} alt={alt} loading="lazy" decoding="async" className={className} /> : <div role="img" aria-label={`${alt} logged without photo`} className={`${className || ''} flex items-center justify-center bg-primary/10 text-primary`}><UtensilsCrossed className="w-10 h-10" /></div>;
}
