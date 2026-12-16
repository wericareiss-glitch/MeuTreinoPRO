/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export interface ToastNotification {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}
