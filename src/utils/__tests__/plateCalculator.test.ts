import { describe, it, expect, beforeEach } from 'vitest';
import {
  calculatePlatesForWeight,
  formatPlateWeight,
  getEnabledPlateWeights,
  setEnabledPlateWeights,
  getExerciseBarWeight,
  setExerciseBarWeight,
  inferDefaultBarWeight,
  buildWarmupRampWithPlates,
} from '../plateCalculator';
import { displayToKg, kgToDisplay } from '../weightUnit';
import { safeStorage } from '../storage';

describe('plateCalculator', () => {
  beforeEach(() => {
    safeStorage.removeByPrefix('meutreino_');
  });

  it('persists custom gym plate inventory and restricts plate breakdown accordingly', () => {
    const saved = setEnabledPlateWeights('kg', [20, 10, 5]);
    expect(saved).toEqual([20, 10, 5]);
    expect(getEnabledPlateWeights('kg')).toEqual([20, 10, 5]);

    // 70kg with 20kg bar = 25kg/side -> with only [20, 10, 5], uses 1x20 + 1x5 (no 25kg plate)
    const calc = calculatePlatesForWeight(70, 20, saved, 'kg');
    expect(calc.isExact).toBe(true);
    expect(calc.platesPerSide.map((p) => `${p.count}x${p.plate.weightKg}`)).toEqual(['1x20', '1x5']);
  });

  it('infers sensible bar weights by exercise name and remembers per-exercise overrides', () => {
    expect(inferDefaultBarWeight('Leg Press 45°', 'kg')).toBe(0);
    expect(inferDefaultBarWeight('Rosca Direta Barra W', 'kg')).toBe(8);
    expect(inferDefaultBarWeight('Supino Reto com Barra', 'kg')).toBe(20);

    setExerciseBarWeight('Supino Reto com Barra', 'kg', 15);
    expect(getExerciseBarWeight('Supino Reto com Barra', 'kg')).toBe(15);
    // Other exercises unaffected by Supino's explicit override when machine is inferred
    expect(getExerciseBarWeight('Cadeira Extensora', 'kg')).toBe(0);
  });

  it('builds a 3-step warmup ramp snapped to available gym plates in kg and lb', () => {
    const rampKg = buildWarmupRampWithPlates(100, 20, 'kg', [20, 10, 5, 2.5]);
    expect(rampKg).toHaveLength(3);
    expect(rampKg.map((s) => s.percent)).toEqual([50, 70, 85]);
    expect(rampKg.map((s) => s.reps)).toEqual([5, 3, 1]);
    // 50% of 100 = 50kg (20 bar + 15/side = 1x10 + 1x5)
    expect(rampKg[0].weightDisplay).toBe(50);
    expect(rampKg[0].platesSummary).toBe('1×10 + 1×5');
    // 70% of 100 = 70kg (20 bar + 25/side = 1x20 + 1x5)
    expect(rampKg[1].weightDisplay).toBe(70);
    expect(rampKg[1].platesSummary).toBe('1×20 + 1×5');
    // 85% of 100 = 85kg (20 bar + 32.5/side = 1x20 + 1x10 + 1x2.5)
    expect(rampKg[2].weightDisplay).toBe(85);
    expect(rampKg[2].platesSummary).toBe('1×20 + 1×10 + 1×2.5');

    const rampLb = buildWarmupRampWithPlates(225, 45, 'lb', [45, 25, 10, 5]);
    expect(rampLb).toHaveLength(3);
    expect(rampLb[0].weightDisplay).toBeLessThan(rampLb[1].weightDisplay);
    expect(rampLb[1].weightDisplay).toBeLessThan(rampLb[2].weightDisplay);
  });

  it('formats non-finite and negative-zero weights safely and preserves 2-decimal lb->kg->lb round-trips', () => {
    expect(formatPlateWeight(NaN)).toBe('0');
    expect(formatPlateWeight(Infinity)).toBe('0');
    expect(formatPlateWeight(-0)).toBe('0');
    expect(formatPlateWeight(2.5)).toBe('2.5');

    // 135 lb -> 61.23 kg (2 decimals) -> 135 lb (avoids 61.2 kg -> 134.9 lb drift)
    const canonicalKg = Math.round(displayToKg(135, 'lb') * 100) / 100;
    expect(kgToDisplay(canonicalKg, 'lb')).toBe(135);
  });
});
