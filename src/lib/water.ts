// Historical water values are 250 mL cup-equivalents; retain that storage unit.
export type WaterUnit = 'liters' | 'gallons';
export const CUP_ML = 250;
export const US_GALLON_ML = 3785.411784;
export const roundWater = (value: number) => Math.round(value * 1e6) / 1e6;
export function cupsToVolume(cups: number, unit: WaterUnit): number {
  return cups * CUP_ML / (unit === 'gallons' ? US_GALLON_ML : 1000);
}
export function volumeToCups(volume: number, unit: WaterUnit): number {
  return roundWater(volume * (unit === 'gallons' ? US_GALLON_ML : 1000) / CUP_ML);
}
export function addWater(current: number, increment: number): number {
  if (!Number.isFinite(increment) || increment <= 0) throw new Error('Enter a positive water amount.');
  return roundWater(current + increment);
}
export const waterUnitLabel = (unit: WaterUnit) => unit === 'gallons' ? 'US gal' : 'L';
export const formatWater = (cups: number, unit: WaterUnit) => cupsToVolume(cups, unit).toLocaleString('en-US', { maximumFractionDigits: 2 });