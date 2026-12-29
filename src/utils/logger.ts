/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Centralized environment-aware logger.
 * Silences verbose/diagnostic console output in production builds while
 * preserving sanitized critical error reporting.
 */

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;

let forceProdOverride: boolean | null = null;

export function isProductionLogging(): boolean {
  if (forceProdOverride !== null) {
    return forceProdOverride;
  }
  try {
    const metaEnv = (import.meta as unknown as { env?: { PROD?: boolean; MODE?: string } }).env;
    if (metaEnv && typeof metaEnv.PROD === 'boolean') {
      return metaEnv.PROD;
    }
    if (metaEnv && typeof metaEnv.MODE === 'string') {
      return metaEnv.MODE === 'production';
    }
  } catch {
    // Fallback below
  }
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';
}

export function __setLoggerProductionForTests(value: boolean | null): void {
  forceProdOverride = value;
}

export function sanitizeLogMessage(input: unknown): string {
  const raw =
    input instanceof Error
      ? input.message
      : typeof input === 'string'
        ? input
        : (() => {
            try {
              return JSON.stringify(input);
            } catch {
              return String(input);
            }
          })();

  return raw
    .replace(EMAIL_PATTERN, '[redacted-email]')
    .replace(BEARER_PATTERN, 'Bearer [redacted]');
}

export const logger = {
  debug(...args: unknown[]): void {
    if (!isProductionLogging()) {
      console.log(...args);
    }
  },

  warn(message: string, ...details: unknown[]): void {
    if (!isProductionLogging()) {
      console.warn(message, ...details);
    }
  },

  error(message: string, ...details: unknown[]): void {
    if (!isProductionLogging()) {
      console.error(message, ...details);
      return;
    }
    const safeMsg = sanitizeLogMessage(message);
    if (details.length > 0) {
      const safeDetail = sanitizeLogMessage(details[0]);
      console.error(safeMsg, safeDetail);
    } else {
      console.error(safeMsg);
    }
  },
};
