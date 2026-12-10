import { describe, it, expect } from 'vitest';
import { cupsToVolume, volumeToCups, addWater } from '../water';
describe('volume-based water tracking', () => {
  it('preserves the old eight-cup goal as two liters', () => expect(cupsToVolume(8, 'liters')).toBe(2));
  it('converts one US gallon without altering recorded cups', () => {
    expect(volumeToCups(1, 'gallons')).toBeCloseTo(15.141647, 5);
    expect(cupsToVolume(volumeToCups(1, 'gallons'), 'gallons')).toBeCloseTo(1, 5);
  });
  it('adds fractional positive increments, including beyond the goal', () => {
    expect(addWater(8, volumeToCups(0.5, 'liters'))).toBe(10);
    expect(addWater(1, 0.5)).toBe(1.5);
  });
  it('rejects subtraction, zero and invalid increments', () => {
    for (const value of [-1, 0, NaN, Infinity]) expect(() => addWater(2, value)).toThrow();
  });
});