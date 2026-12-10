import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Barcode, Search, ChevronLeft, Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BarcodeScanner } from './BarcodeScanner';
import { lookupBarcode, searchBrandedFoods, portionNutrients, type FoodItem, type FoodNutrients, type MealIngredient } from '@/lib/foodApi';

async function loadCatalog(): Promise<FoodItem[]> {
  const { default: rows } = await import('@/data/usda-foods.json');
  return rows.map(row => ({ id: `usda-${row[0]}`, name: String(row[1]), source: 'USDA' as const, per100g: { calories: Number(row[2]), protein: row[3] as number | null, fiber: row[4] as number | null, sugar: row[5] as number | null }, servingGrams: row[6] as number | undefined, servingLabel: row[7] as string | undefined }));
}
export default function FoodPicker({ initialMode, onClose, onAdd }: { initialMode: 'search' | 'scan'; onClose: () => void; onAdd: (item: MealIngredient) => void }) {
  const [scan, setScan] = useState(initialMode === 'scan');
  const [search, setSearch] = useState('');
  const [onlineQuery, setOnlineQuery] = useState('');
  const [barcode, setBarcode] = useState('');
  const [selected, setSelected] = useState<FoodItem | null>(null);
  const catalog = useQuery({ queryKey: ['usda-catalog'], queryFn: loadCatalog, staleTime: Infinity });
  const online = useQuery({ queryKey: ['food-brands', onlineQuery], queryFn: ({ signal }) => searchBrandedFoods(onlineQuery, signal), enabled: onlineQuery.length >= 3, staleTime: 300_000, retry: false });
  const product = useQuery({ queryKey: ['food-barcode', barcode], queryFn: ({ signal }) => lookupBarcode(barcode, signal), enabled: !!barcode, staleTime: 300_000, retry: false });
  useEffect(() => { if (product.data && barcode) setSelected(product.data); }, [product.data, barcode]);
  const local = useMemo(() => {
    const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    return (catalog.data || []).filter(food => terms.every(term => food.name.toLowerCase().includes(term))).slice(0, 40);
  }, [catalog.data, search]);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent overlayClassName="z-[210]" className="z-[211] w-[calc(100%-24px)] rounded-2xl max-h-[90dvh] overflow-y-auto overscroll-contain p-5 gap-4">
      <DialogTitle>{selected ? 'Choose Portion' : scan ? 'Scan Barcode' : 'Search Foods'}</DialogTitle>
      <DialogDescription className="text-xs">{selected ? 'Check the portion and nutrition against the label.' : scan ? 'Scan a food package or type its barcode.' : 'Combine foods to calculate your meal.'}</DialogDescription>
      {selected ? <PortionSelector key={selected.id} food={selected} onBack={() => { setSelected(null); setBarcode(''); }} onAdd={item => { onAdd(item); onClose(); }} /> : scan ? <BarcodeScanner onDetected={code => { setBarcode(code); setScan(false); }} onBack={() => setScan(false)} /> : <>
        <form onSubmit={e => { e.preventDefault(); if (search.trim().length >= 3) setOnlineQuery(search.trim()); }} className="space-y-3">
          <div className="flex gap-2"><Input aria-label="Search foods" placeholder="Wheat bread, eggs, chicken…" value={search} onChange={e => { setSearch(e.target.value); setOnlineQuery(''); setBarcode(''); }} /><Button type="button" aria-label="Scan Barcode" size="icon" variant="outline" onClick={() => setScan(true)}><Barcode className="w-5 h-5" /></Button></div>
          <Button type="submit" variant="outline" className="w-full rounded-xl gap-2" disabled={search.trim().length < 3 || online.isFetching}><Search className="w-4 h-4" />{online.isFetching ? 'Searching Brands…' : 'Search Brands Online'}</Button>
          <p className="text-xs text-muted-foreground">Online lookup sends your search or barcode to Open Food Facts, not your meal or profile.</p>
        </form>
        {product.isFetching && <p role="status" className="text-sm">Looking up barcode…</p>}
        {(product.error || online.error) && <p role="alert" className="text-sm text-destructive">{(product.error || online.error)?.message}</p>}
        {onlineQuery && <FoodResults title="Branded foods" items={online.data || []} empty={!online.isFetching ? 'No matching brands with nutrition data. Try another name or on-device foods.' : undefined} onSelect={setSelected} />}
        {catalog.isPending ? <p role="status">Loading food catalog…</p> : catalog.error ? <p role="alert">Could not load on-device foods. Try again when connected.</p> : <FoodResults title={`On-device foods · ${catalog.data?.length.toLocaleString()} USDA entries`} items={local} empty={search.trim() ? 'No matching on-device foods. Try a simpler name or search brands.' : 'Type a food name to search the catalog.'} onSelect={setSelected} />}
        <div className="text-xs text-muted-foreground border-t border-border pt-3 space-y-1"><p>Generic foods: <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noreferrer" className="underline">USDA FoodData Central</a> (SR Legacy).</p><p>Branded data: <a href="https://world.openfoodfacts.org/" target="_blank" rel="noreferrer" className="underline">Open Food Facts</a>, ODbL. Contributor data may be incomplete.</p></div>
      </>}
    </DialogContent>
  </Dialog>;
}
function FoodResults({ title, items, empty, onSelect }: { title: string; items: FoodItem[]; empty?: string; onSelect: (item: FoodItem) => void }) {
  return <section className="space-y-2"><h3 className="text-xs font-bold uppercase text-muted-foreground">{title}</h3>{items.length ? items.map(item => <button key={item.id} onClick={() => onSelect(item)} className="w-full rounded-xl bg-secondary/60 p-3 text-left border border-border hover:border-primary/50"><p className="font-semibold text-sm">{item.name}</p>{item.brand && <p className="text-xs text-muted-foreground">{item.brand}</p>}<p className="text-xs text-muted-foreground mt-1">{Math.round(item.per100g.calories)} cal · {item.per100g.protein === null ? 'Protein unknown' : `${item.per100g.protein}g protein`} / 100g</p></button>) : empty && <p className="text-sm text-muted-foreground py-3">{empty}</p>}</section>;
}
function PortionSelector({ food, onBack, onAdd }: { food: FoodItem; onBack: () => void; onAdd: (item: MealIngredient) => void }) {
  const [basis, setBasis] = useState<'grams' | 'servings'>(food.servingGrams ? 'servings' : 'grams');
  const [quantity, setQuantity] = useState(food.servingGrams ? '1' : '100');
  const [missing, setMissing] = useState<Record<string, string>>({});
  const grams = Number(quantity) * (basis === 'servings' ? food.servingGrams || 100 : 1);
  const validPortion = quantity.trim() !== '' && Number.isFinite(grams) && grams > 0 && grams <= 10000;
  const nutrients = Object.fromEntries(Object.entries(food.per100g).map(([key, value]) => [key, value ?? (missing[key]?.trim() !== '' && missing[key] !== undefined && Number.isFinite(Number(missing[key])) && Number(missing[key]) >= 0 ? Number(missing[key]) : null)])) as unknown as FoodNutrients;
  const values = validPortion ? portionNutrients(nutrients, grams) : null;
  const complete = values && Object.values(values).every(value => value !== null);
  return <div className="space-y-4">
    <button onClick={onBack} className="flex items-center gap-1 text-sm text-primary"><ChevronLeft className="w-4 h-4" />Back to Foods</button>
    <div><h3 className="font-bold">{food.name}</h3><p className="text-xs text-muted-foreground">{food.source}{food.brand ? ` · ${food.brand}` : ''}</p></div>
    {food.servingGrams && <div className="flex gap-2">{(['servings', 'grams'] as const).map(unit => <Button key={unit} variant={basis === unit ? 'default' : 'outline'} className="flex-1 rounded-xl" onClick={() => { setBasis(unit); setQuantity(unit === 'servings' ? '1' : String(food.servingGrams)); }}>{unit === 'servings' ? 'Servings' : 'Grams'}</Button>)}</div>}
    <label htmlFor="food-quantity" className="block text-sm font-semibold">{basis === 'servings' ? `Servings · ${food.servingLabel || `${food.servingGrams}g`}` : 'Portion (grams)'}</label>
    <Input id="food-quantity" type="number" inputMode="decimal" step="any" min="0" value={quantity} onChange={e => setQuantity(e.target.value)} />
    {Object.entries(food.per100g).filter(([, value]) => value === null).map(([key]) => <div key={key} className="space-y-1"><label htmlFor={`missing-${key}`} className="text-sm capitalize">{key} missing — enter grams per 100g</label><Input id={`missing-${key}`} type="number" inputMode="decimal" min="0" step="any" value={missing[key] || ''} onChange={e => setMissing(previous => ({ ...previous, [key]: e.target.value }))} /></div>)}
    <div className="grid grid-cols-2 gap-2 rounded-xl bg-primary/10 p-3">{['calories', 'protein', 'fiber', 'sugar'].map(key => <div key={key}><p className="text-xs capitalize text-muted-foreground">{key}</p><p className="font-bold">{values?.[key as keyof FoodNutrients] ?? '—'}{key === 'calories' ? ' cal' : 'g'}</p></div>)}</div>
    <Button className="w-full rounded-xl gap-2" disabled={!complete} onClick={() => { if (complete && values) onAdd({ id: crypto.randomUUID(), name: food.name, grams, ...values } as MealIngredient); }}><Plus className="w-4 h-4" />Add to Meal</Button>
  </div>;
}