/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { logger, sanitizeLogMessage, __setLoggerProductionForTests } from '../logger';

const ROOT = path.resolve(__dirname, '../../..');

describe('Logger production safety & PII redaction', () => {
  afterEach(() => {
    __setLoggerProductionForTests(null);
    vi.restoreAllMocks();
  });

  it('redacts emails and Bearer tokens in sanitizeLogMessage', () => {
    const cleaned = sanitizeLogMessage('Auth failed for athlete@example.com with Bearer abc.def.ghi123');
    expect(cleaned).not.toContain('athlete@example.com');
    expect(cleaned).not.toContain('abc.def.ghi123');
    expect(cleaned).toContain('[redacted-email]');
    expect(cleaned).toContain('Bearer [redacted]');
  });

  it('silences debug and warn in production while emitting redacted error messages', () => {
    __setLoggerProductionForTests(true);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    logger.debug('debug info');
    logger.warn('diagnostic warning', { secret: 'x' });
    logger.error('Failure for user@domain.com', new Error('Token Bearer xyz_999 failed'));

    expect(logSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toBe('Failure for [redacted-email]');
    expect(errorSpy.mock.calls[0][1]).toBe('Token Bearer [redacted] failed');
  });

  it('emits debug and warn normally in development mode', () => {
    __setLoggerProductionForTests(false);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    logger.warn('dev warning');
    expect(warnSpy).toHaveBeenCalledWith('dev warning');
  });
});

describe('Security, Firestore rules, and PWA build invariants', () => {
  it('configures hardened HTTP security headers in vercel.json', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
    const config = JSON.parse(raw) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    const globalBlock = config.headers.find((h) => h.source === '/(.*)');
    expect(globalBlock).toBeDefined();

    const headerMap = new Map(globalBlock!.headers.map((h) => [h.key, h.value]));
    expect(headerMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headerMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('Strict-Transport-Security')).toContain('max-age=31536000');
    expect(headerMap.get('Cross-Origin-Opener-Policy')).toBe('same-origin-allow-popups');
    expect(headerMap.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(headerMap.get('Content-Security-Policy')).toContain("object-src 'none'");
  });

  it('restricts /test/connection in firestore.rules to authenticated users with default-deny catch-all', () => {
    const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
    expect(rules).toContain('allow read, write: if false;');
    expect(rules).not.toContain('allow get: if true;');
    expect(rules).toMatch(/match \/test\/connection\s*\{\s*allow get:\s*if isSignedIn\(\);/);
  });

  it('includes automatic build precache anchor in public/sw.js and preserves habit reminders cache', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
    expect(sw).toContain('__MTP_BUILD_PRECACHE__');
    expect(sw).toContain("const HABIT_REMINDERS_CACHE_NAME = 'meutreino-habit-reminders';");
  });
});
