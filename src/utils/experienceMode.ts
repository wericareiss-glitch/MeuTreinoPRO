/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from './storage';

export type ExperienceMode = 'essential' | 'advanced';

export const EXPERIENCE_MODE_STORAGE_KEY = 'meutreino_experience_mode';
export const EXPERIENCE_MODE_EVENT = 'meutreino:experience-mode-changed';

export function getExperienceMode(): ExperienceMode {
  const saved = safeStorage.get<string>(EXPERIENCE_MODE_STORAGE_KEY, 'advanced');
  return saved === 'essential' ? 'essential' : 'advanced';
}

export function setExperienceMode(mode: ExperienceMode): void {
  const normalized: ExperienceMode = mode === 'essential' ? 'essential' : 'advanced';
  safeStorage.set(EXPERIENCE_MODE_STORAGE_KEY, normalized);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<ExperienceMode>(EXPERIENCE_MODE_EVENT, { detail: normalized })
    );
  }
}

export function useExperienceMode() {
  const [mode, setModeState] = useState<ExperienceMode>(() => getExperienceMode());

  useEffect(() => {
    const handleEvent = (event: Event) => {
      const detail = (event as CustomEvent<ExperienceMode>).detail;
      if (detail === 'essential' || detail === 'advanced') {
        setModeState(detail);
      } else {
        setModeState(getExperienceMode());
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === EXPERIENCE_MODE_STORAGE_KEY) {
        setModeState(getExperienceMode());
      }
    };

    window.addEventListener(EXPERIENCE_MODE_EVENT, handleEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(EXPERIENCE_MODE_EVENT, handleEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setMode = useCallback((nextMode: ExperienceMode) => {
    setModeState(nextMode);
    setExperienceMode(nextMode);
  }, []);

  return {
    mode,
    isEssential: mode === 'essential',
    isAdvanced: mode === 'advanced',
    setMode,
  };
}
