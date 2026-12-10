import { describe, it, expect } from 'vitest';
import { parseProduct, portionNutrients, totalIngredients } from '../foodApi';
describe('food portions and combined meals', () => {
  it('scales a 100g food to two 38g slices', () => {
    expect(portionNutrients({ calories: 250, protein: 10, fiber: 5, sugar: 2 }, 76)).toEqual({ calories: 190, protein: 7.6, fiber: 3.8, sugar: 1.5 });
  });
  it('adds food nutrients and removes them when an item is removed', () => {
    const items = [{ id: 'bread', name: 'Bread', grams: 76, calories: 190, protein: 7.6, fiber: 3.8, sugar: 1.5 }, { id: 'egg', name: 'Egg', grams: 50, calories: 70, protein: 6, fiber: 0, sugar: 0 }];
    expect(totalIngredients(items)).toEqual({ calories: 260, protein: 13.6, fiber: 3.8, sugar: 1.5 });
    expect(totalIngredients(items.slice(0, 1)).calories).toBe(190);
  });
  it('keeps unknown nutrients unknown instead of silently logging zero', () => {
    const food = parseProduct({ code: '0012345678901', product_name: 'Food', nutriments: { 'energy-kcal_100g': 100, proteins_100g: 0 } })!;
    expect(food.id).toBe('off-0012345678901');
    expect(food.per100g).toEqual({ calories: 100, protein: 0, fiber: null, sugar: null });
    expect(portionNutrients(food.per100g, 50).fiber).toBeNull();
  });
  it('converts kJ to kcal and does not treat liquid portions as grams', () => {
    const food = parseProduct({ code: '12345678', product_name: 'Milk', serving_size: '250 ml', nutriments: { 'energy-kj_100g': 418.4 } })!;
    expect(food.per100g.calories).toBeCloseTo(100);
    expect(food.servingGrams).toBeUndefined();
  });
  it('rejects unusable calorie data and invalid portions', () => {
    expect(parseProduct({ code: '12345678', product_name: 'Unknown', nutriments: {} })).toBeNull();
    expect(() => portionNutrients({ calories: 100, protein: 0, fiber: 0, sugar: 0 }, 0)).toThrow();
  });
});