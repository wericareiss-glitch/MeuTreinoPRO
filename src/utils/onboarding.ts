/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { safeStorage } from './storage';

const ONBOARDING_KEY_PREFIX = 'meutreino_onboarding_done_';

export function hasCompletedOnboarding(userId: string): boolean {
  if (!userId) return true;
  return Boolean(safeStorage.get<boolean>(`${ONBOARDING_KEY_PREFIX}${userId}`, false));
}

export function markOnboardingCompleted(userId: string): void {
  if (!userId) return;
  safeStorage.set(`${ONBOARDING_KEY_PREFIX}${userId}`, true);
}
