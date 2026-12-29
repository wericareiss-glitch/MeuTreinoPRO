// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { I18nProvider } from '../../utils/i18n';
import { SetRow } from '../exerciseCard/SetRow';

const basePR = {
  maxWeight: 0,
  maxWeightReps: 0,
  best1RM: 0,
};

describe('SetRow interactive & accessibility integration', () => {
  afterEach(() => {
    cleanup();
  });

  it('allows adjusting weight/reps, completing a set, and triggering accessible delete without swipe', () => {
    const onInputChange = vi.fn();
    const onCompleteSet = vi.fn();
    const onDeleteSet = vi.fn();
    const onChangeSetType = vi.fn();

    render(
      <I18nProvider>
        <SetRow
          setNum={1}
          sIdx={0}
          exerciseId="ex_bench"
          exerciseName="Supino Reto"
          logKey="ex_bench_1"
          setLog={{ weight: '80', reps: '10', done: false }}
          localLog={{ weight: '80', reps: '10' }}
          isExpanded={false}
          onToggleExpand={vi.fn()}
          prevSetRecord={null}
          setAutoProgression={null}
          historicalPR={basePR}
          targetMaxReps={10}
          prevSessionSet={null}
          onInputChange={onInputChange}
          onChangeSetType={onChangeSetType}
          onCompleteSet={onCompleteSet}
          onDeleteSet={onDeleteSet}
        />
      </I18nProvider>
    );

    // Weight input change propagates
    const weightInput = screen.getByLabelText(/Carga em kg da série 1|Weight in kg for set 1/i) as HTMLInputElement;
    fireEvent.change(weightInput, { target: { value: '82.5' } });
    expect(onInputChange).toHaveBeenCalledWith('ex_bench_1', 'weight', '82.5');

    // Reps input change propagates
    const repsInput = screen.getByLabelText(/Repetições da série 1|Reps for set 1/i) as HTMLInputElement;
    fireEvent.change(repsInput, { target: { value: '12' } });
    expect(onInputChange).toHaveBeenCalledWith('ex_bench_1', 'reps', '12');

    // Complete set button triggers callback
    const completeBtn = screen.getByRole('button', { name: /Concluir série|Complete set/i });
    fireEvent.click(completeBtn);
    expect(onCompleteSet).toHaveBeenCalledWith('ex_bench_1', '80', '10');

    // Accessible delete button is keyboard-reachable (focus-visible elevation) and invokes onDeleteSet
    const deleteBtn = screen.getByRole('button', { name: /Excluir série 1|Delete set 1/i });
    expect(deleteBtn.className).toContain('focus-visible:z-20');
    fireEvent.click(deleteBtn);
    expect(onDeleteSet).toHaveBeenCalledWith(1);
  });

  it('omits delete button when onDeleteSet is not provided', () => {
    render(
      <I18nProvider>
        <SetRow
          setNum={2}
          sIdx={1}
          exerciseId="ex_squat"
          exerciseName="Agachamento"
          logKey="ex_squat_2"
          setLog={{ weight: '100', reps: '8', done: false }}
          localLog={{ weight: '100', reps: '8' }}
          isExpanded={false}
          onToggleExpand={vi.fn()}
          prevSetRecord={null}
          setAutoProgression={null}
          historicalPR={basePR}
          targetMaxReps={8}
          prevSessionSet={null}
          onInputChange={vi.fn()}
          onCompleteSet={vi.fn()}
        />
      </I18nProvider>
    );

    expect(screen.queryByRole('button', { name: /Excluir série 2|Delete set 2/i })).toBeNull();
  });
});
