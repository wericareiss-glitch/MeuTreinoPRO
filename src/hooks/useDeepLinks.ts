/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { GeneratedWorkoutRoutine } from '../types/workout';
import { TabType } from '../types/navigation';
import { getTabFromUrlQuery, persistActiveTab } from '../utils/navigationState';

interface UseDeepLinksParams {
  currentUserIdRef: React.MutableRefObject<string | undefined>;
  activeRoutineIdRef: React.MutableRefObject<string | null>;
  setActiveTabState: (tab: TabType) => void;
  setActiveTab: (tab: TabType) => void;
  onDecodedSharedRoutine: (routine: GeneratedWorkoutRoutine) => void;
}

/**
 * Trata query params iniciais (?action=start-workout, ?tab=..., ?importRoutine=...)
 * e cliques em notificações Push enviadas pelo Service Worker.
 */
export function useDeepLinks({
  currentUserIdRef,
  activeRoutineIdRef,
  setActiveTabState,
  setActiveTab,
  onDecodedSharedRoutine,
}: UseDeepLinksParams): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const urlAction = url.searchParams.get('action');
    const urlTab = getTabFromUrlQuery();
    let shouldReplace = false;

    if (urlAction === 'start-workout') {
      const targetTab: TabType = activeRoutineIdRef.current ? 'treino_ativo' : 'treino';
      setActiveTabState(targetTab);
      persistActiveTab(targetTab, currentUserIdRef.current);
      url.searchParams.delete('action');
      shouldReplace = true;
    } else if (urlTab) {
      persistActiveTab(
        urlTab === 'treino_ativo' && !activeRoutineIdRef.current ? 'treino' : urlTab,
        currentUserIdRef.current
      );
      url.searchParams.delete('tab');
      shouldReplace = true;
    }

    const sharedRoutineParam = url.searchParams.get('importRoutine');
    if (sharedRoutineParam) {
      url.searchParams.delete('importRoutine');
      shouldReplace = true;
      void import('../utils/routineShare').then(({ decodeRoutineShareToken }) => {
        const decoded = decodeRoutineShareToken(sharedRoutineParam);
        if (decoded) {
          onDecodedSharedRoutine(decoded);
        }
      });
    }

    if (shouldReplace && window.history?.replaceState) {
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }, [activeRoutineIdRef, currentUserIdRef, onDecodedSharedRoutine, setActiveTabState]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NOTIFICATION_CLICK_ACTION') {
        const targetTab: TabType = activeRoutineIdRef.current ? 'treino_ativo' : 'treino';
        setActiveTab(targetTab);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [activeRoutineIdRef, setActiveTab]);
}
