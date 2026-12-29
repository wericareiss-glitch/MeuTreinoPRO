/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { EXERCISE_DATABASE } from '../../data/exerciseDatabase';
import { localizeExerciseName } from '../exerciseLocalization';

describe('exerciseLocalization — full PT/EN/ES catalog coverage', () => {
  const allCatalogExercises = Object.values(EXERCISE_DATABASE).flat();

  it('translates 100% of official catalog exercises to non-empty English and Spanish names', () => {
    expect(allCatalogExercises.length).toBeGreaterThanOrEqual(120);

    const missingEn: string[] = [];
    const missingEs: string[] = [];

    for (const ex of allCatalogExercises) {
      const en = localizeExerciseName(ex.name, 'en');
      const es = localizeExerciseName(ex.name, 'es');
      if (!en || en === ex.name) {
        missingEn.push(ex.name);
      }
      if (!es || es === ex.name) {
        missingEs.push(ex.name);
      }
    }

    expect(missingEn).toEqual([]);
    expect(missingEs).toEqual([]);
  });

  it('returns canonical PT name untouched and falls back gracefully for custom exercises', () => {
    expect(localizeExerciseName('Supino Reto com Barra Olímpica', 'pt')).toBe(
      'Supino Reto com Barra Olímpica'
    );
    expect(localizeExerciseName('Supino Reto com Barra Olímpica', 'en')).toBe(
      'Barbell Flat Bench Press'
    );
    expect(localizeExerciseName('Supino Reto com Barra Olímpica', 'es')).toBe(
      'Press de Banca Plano con Barra'
    );
    expect(localizeExerciseName('Meu Exercício Customizado', 'en')).toBe(
      'Meu Exercício Customizado'
    );
  });
});
