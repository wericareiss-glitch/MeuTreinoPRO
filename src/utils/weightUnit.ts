/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { WeightUnit } from '../types/workout';
import { safeStorage } from './storage';

export type { WeightUnit };

export const KG_TO_LB = 2.2046226218;
export const WEIGHT_UNIT_STORAGE_KEY = 'meutreino_weight_unit';
export const WEIGHT_UNIT_UPDATED_EVENT = 'meutreino:weight-unit-changed';

export function isValidWeightUnit(val: unknown): val is WeightUnit {
  return val === 'kg' || val === 'lb';
}

export function getWeightUnit(): WeightUnit {
  const stored = safeStorage.get<string | null>(WEIGHT_UNIT_STORAGE_KEY, null);
  return isValidWeightUnit(stored) ? stored : 'kg';
}

export function setWeightUnit(unit: WeightUnit): WeightUnit {
  const safeUnit: WeightUnit = isValidWeightUnit(unit) ? unit : 'kg';
  const prev = getWeightUnit();
  safeStorage.set(WEIGHT_UNIT_STORAGE_KEY, safeUnit);
  if (typeof window !== 'undefined' && prev !== safeUnit) {
    window.dispatchEvent(
      new CustomEvent(WEIGHT_UNIT_UPDATED_EVENT, { detail: { unit: safeUnit } })
    );
  }
  return safeUnit;
}

export function syncWeightUnitFromProfile(profileUnit?: WeightUnit | null): WeightUnit {
  if (isValidWeightUnit(profileUnit)) {
    return setWeightUnit(profileUnit);
  }
  return getWeightUnit();
}

export function useWeightUnit(): [WeightUnit, (unit: WeightUnit) => void] {
  const [unit, setUnitState] = useState<WeightUnit>(() => getWeightUnit());

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ unit?: WeightUnit }>)?.detail;
      if (isValidWeightUnit(detail?.unit)) {
        setUnitState(detail.unit);
      } else {
        setUnitState(getWeightUnit());
      }
    };
    window.addEventListener(WEIGHT_UNIT_UPDATED_EVENT, handleChange);
    return () => window.removeEventListener(WEIGHT_UNIT_UPDATED_EVENT, handleChange);
  }, []);

  const updateUnit = useCallback((next: WeightUnit) => {
    const applied = setWeightUnit(next);
    setUnitState(applied);
  }, []);

  return [unit, updateUnit];
}

export function kgToLb(kg: number): number {
  if (!Number.isFinite(kg)) return 0;
  return Math.round(kg * KG_TO_LB * 10) / 10;
}

export function lbToKg(lb: number): number {
  if (!Number.isFinite(lb)) return 0;
  return Math.round((lb / KG_TO_LB) * 100) / 100;
}

/**
 * Converte uma carga persistida internamente em kg para exibição na unidade ativa.
 */
export function kgToDisplay(kg: number, unit: WeightUnit = getWeightUnit()): number {
  if (!Number.isFinite(kg)) return 0;
  if (unit === 'lb') return kgToLb(kg);
  return Math.round(kg * 100) / 100;
}

/**
 * Converte uma carga digitada na unidade ativa de volta para kg (fonte única de verdade).
 */
export function displayToKg(value: number, unit: WeightUnit = getWeightUnit()): number {
  if (!Number.isFinite(value)) return 0;
  if (unit === 'lb') return lbToKg(value);
  return Math.round(value * 100) / 100;
}

/**
 * Formata apenas o número convertido sem sufixo de unidade, removendo ".0" desnecessário.
 */
export function formatWeightValue(
  kg: number,
  unit: WeightUnit = getWeightUnit(),
  decimals = 1
): string {
  const converted = kgToDisplay(kg, unit);
  const fixed = converted.toFixed(decimals);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}

/**
 * Formata uma carga em kg na unidade ativa com sufixo (ex: "80kg", "176.4lb" ou "80 kg").
 */
export function formatWeight(
  kg: number,
  unit: WeightUnit = getWeightUnit(),
  options?: { space?: boolean; decimals?: number }
): string {
  const numStr = formatWeightValue(kg, unit, options?.decimals ?? 1);
  return options?.space ? `${numStr} ${unit}` : `${numStr}${unit}`;
}

/**
 * Formata um delta assinado de carga (ex: "+2.5kg", "-5lb").
 */
export function formatWeightDelta(
  deltaKg: number,
  unit: WeightUnit = getWeightUnit(),
  options?: { space?: boolean }
): string {
  const converted = kgToDisplay(deltaKg, unit);
  const sign = converted > 0 ? '+' : '';
  const numStr = converted.toFixed(1).replace(/\.0+$/, '');
  return options?.space ? `${sign}${numStr} ${unit}` : `${sign}${numStr}${unit}`;
}

/**
 * Formata tonelagem / volume total de treino de forma compacta na unidade ativa.
 */
export function formatTonnage(totalKg: number, unit: WeightUnit = getWeightUnit()): string {
  const safeKg = Number.isFinite(totalKg) ? Math.max(0, totalKg) : 0;
  if (unit === 'lb') {
    const totalLb = safeKg * KG_TO_LB;
    if (totalLb >= 1000) {
      return `${(totalLb / 1000).toFixed(1)}k lb`;
    }
    return `${Math.round(totalLb)} lb`;
  }
  if (safeKg >= 1000) {
    return `${(safeKg / 1000).toFixed(1)}t`;
  }
  return `${Math.round(safeKg)}kg`;
}

/**
 * Opções de incremento rápido para botões +/- durante o treino.
 */
export function getWeightStepOptions(unit: WeightUnit = getWeightUnit()): number[] {
  return unit === 'lb' ? [2.5, 5, 10] : [1, 2.5, 5];
}

export function getDefaultWeightStep(unit: WeightUnit = getWeightUnit()): number {
  return unit === 'lb' ? 5 : 2.5;
}
