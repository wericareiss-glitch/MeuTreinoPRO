// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { I18nProvider } from '../../utils/i18n';
import { EXERCISE_DATABASE } from '../../data/exerciseDatabase';
import { AnatomicalMuscleMap } from '../common/AnatomicalMuscleMap';
import { ExerciseGuideModal } from '../ExerciseGuideModal';

afterEach(() => {
  cleanup();
});

describe('AnatomicalMuscleMap & ExerciseGuideModal', () => {
  it('renders both front and back anatomical SVGs with primary and secondary activation states', () => {
    const { container } = render(
      <I18nProvider>
        <AnatomicalMuscleMap
          primaryMuscle="chest"
          secondaryMuscles={['triceps', 'shoulders']}
          mode="dual"
          showLabels
          showLegend
        />
      </I18nProvider>
    );

    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(2);

    const chestGroup = container.querySelector('[data-muscle="chest"]');
    expect(chestGroup?.getAttribute('data-activation')).toBe('primary');

    const tricepsGroup = container.querySelector('[data-muscle="triceps"]');
    expect(tricepsGroup?.getAttribute('data-activation')).toBe('secondary');

    const quadsGroup = container.querySelector('[data-muscle="quadriceps"]');
    expect(quadsGroup?.getAttribute('data-activation')).toBe('idle');
  });

  it('opens ExerciseGuideModal with anatomy diagram, tempo, and numbered steps, and closes cleanly', () => {
    const benchPress = EXERCISE_DATABASE.chest[0];
    const onClose = vi.fn();

    render(
      <I18nProvider>
        <ExerciseGuideModal
          exercise={benchPress}
          isOpen={true}
          onClose={onClose}
        />
      </I18nProvider>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    expect(screen.getByText(benchPress.name)).toBeTruthy();
    expect(screen.getByText(benchPress.target)).toBeTruthy();
    expect(screen.getByText('01.')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
