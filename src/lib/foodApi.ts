export interface FoodNutrients {
  calories: number;
  protein: number | null;
  fiber: number | null;
  sugar: number | null;
}
export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  source: 'USDA' | 'Open Food Facts';
  per100g: FoodNutrients;
  servingGrams?: number;
  servingLabel?: string;
}
export interface MealIngredient {
  id: string;
  name: string;
  grams: number;
  calories: number;
  protein: number;
  fiber: number;
  sugar: number;
}
const numberOrNull = (value: unknown): number | null => {
  if (value === '' || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};
export function parseProduct(product: any): FoodItem | null {
  const n = product?.nutriments;
  if (!n) return null;
  const kcal = numberOrNull(n['energy-kcal_100g']);
  const kj = numberOrNull(n['energy-kj_100g'] ?? n.energy_100g);
  const calories = kcal ?? (kj === null ? null : kj / 4.184);
  const name = product.product_name || product.product_name_en;
  if (calories === null || !name || !product.code) return null;
  // Only use a mass-based serving. A milliliter is not necessarily a gram.
  const label = String(product.serving_size || '');
  const match = label.match(/(?:^|[\s(])(\d+(?:\.\d+)?)\s*g\b/i);
  const servingGrams = match ? Number(match[1]) : undefined;
  return {
    id: `off-${product.code}`, name, brand: Array.isArray(product.brands) ? product.brands.join(', ') : product.brands,
    source: 'Open Food Facts', servingGrams: servingGrams > 0 ? servingGrams : undefined, servingLabel: servingGrams > 0 ? label : undefined,
    per100g: { calories, protein: numberOrNull(n.proteins_100g), fiber: numberOrNull(n.fiber_100g), sugar: numberOrNull(n.sugars_100g) },
  };
}
export function portionNutrients(nutrients: FoodNutrients, grams: number): FoodNutrients {
  if (!Number.isFinite(grams) || grams <= 0) throw new Error('Enter a positive portion.');
  return Object.fromEntries(Object.entries(nutrients).map(([key, value]) => [key, value === null ? null : Math.round(value * grams / 100 * 10) / 10])) as unknown as FoodNutrients;
}
export function totalIngredients(items: MealIngredient[]) {
  return items.reduce((total, item) => ({ calories: total.calories + item.calories, protein: total.protein + item.protein, fiber: total.fiber + item.fiber, sugar: total.sugar + item.sugar }), { calories: 0, protein: 0, fiber: 0, sugar: 0 });
}
async function readJSON(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(response.status === 429 ? 'Food lookup is busy. Try again later or use on-device foods.' : 'Food lookup is unavailable. Try on-device foods or enter the numbers manually.');
  return response.json();
}
export async function searchBrandedFoods(query: string, signal?: AbortSignal): Promise<FoodItem[]> {
  if (query.trim().length < 3) return [];
  const params = new URLSearchParams({ q: query.trim(), page_size: '20' });
  const data = await readJSON(`https://search.openfoodfacts.org/search?${params}`, signal);
  return (data.hits || []).map(parseProduct).filter(Boolean);
}
export async function lookupBarcode(barcode: string, signal?: AbortSignal): Promise<FoodItem> {
  if (!/^\d{8,14}$/.test(barcode)) throw new Error('Enter an 8–14 digit food barcode.');
  const params = new URLSearchParams({ fields: 'code,product_name,product_name_en,brands,serving_size,nutriments' });
  const data = await readJSON(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?${params}`, signal);
  const item = parseProduct(data.product);
  if (!item) throw new Error('No usable nutrition data found. Search foods or enter the label manually.');
  return item;
}