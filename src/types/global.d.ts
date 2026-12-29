/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredPWAInstallPrompt?: BeforeInstallPromptEvent | null;
    __meutreinoHasActiveWorkout?: boolean;
    webkitAudioContext?: typeof AudioContext;
  }

  interface Navigator {
    standalone?: boolean;
  }
}
