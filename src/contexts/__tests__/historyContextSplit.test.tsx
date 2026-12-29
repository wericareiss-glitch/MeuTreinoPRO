// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('../AuthContext', () => ({
  useAuth: () => ({
    currentUser: {
      id: 'user_test_split',
      name: 'Atleta Teste',
      isVisitor: true,
    },
  }),
}));

import {
  HistoryProvider,
  useHistoryData,
  useHistoryUI,
  useHistoryActions,
} from '../HistoryContext';

describe('HistoryContext Data / UI / Actions split', () => {
  afterEach(() => {
    cleanup();
  });

  it('does NOT re-render useHistoryData consumers when HistoryUI modal states toggle', () => {
    let dataRenderCount = 0;
    let uiRenderCount = 0;

    const DataConsumer: React.FC = () => {
      const { sessions, measurements } = useHistoryData();
      dataRenderCount += 1;
      return <div data-testid="data-count">{sessions.length + measurements.length}</div>;
    };

    const UIConsumer: React.FC = () => {
      const { isHistoryOpen, isAnalyticsOpen, isMeasurementsOpen } = useHistoryUI();
      uiRenderCount += 1;
      return (
        <div data-testid="ui-state">
          {String(isHistoryOpen)}-{String(isAnalyticsOpen)}-{String(isMeasurementsOpen)}
        </div>
      );
    };

    const Controls: React.FC = () => {
      const { setIsHistoryOpen, setIsAnalyticsOpen, setIsMeasurementsOpen } = useHistoryActions();
      return (
        <div>
          <button type="button" onClick={() => setIsHistoryOpen(true)}>
            Open History
          </button>
          <button type="button" onClick={() => setIsAnalyticsOpen(true)}>
            Open Analytics
          </button>
          <button type="button" onClick={() => setIsMeasurementsOpen(true)}>
            Open Measurements
          </button>
        </div>
      );
    };

    render(
      <HistoryProvider onShowToast={vi.fn()}>
        <DataConsumer />
        <UIConsumer />
        <Controls />
      </HistoryProvider>
    );

    const initialDataRenders = dataRenderCount;
    const initialUiRenders = uiRenderCount;

    fireEvent.click(screen.getByText('Open History'));
    fireEvent.click(screen.getByText('Open Analytics'));
    fireEvent.click(screen.getByText('Open Measurements'));

    expect(screen.getByTestId('ui-state').textContent).toBe('true-true-true');
    expect(uiRenderCount).toBeGreaterThan(initialUiRenders);
    // Critical performance guarantee: Data consumers stay completely untouched by modal toggles
    expect(dataRenderCount).toBe(initialDataRenders);
  });
});
