/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockCurrentUser = {
  uid: 'uid_privacy_test_123',
  email: 'athlete.secret@example.com',
  emailVerified: true,
  isAnonymous: false,
  tenantId: null,
  providerData: [
    {
      providerId: 'google.com',
      email: 'athlete.secret@example.com',
    },
  ],
};

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  initializeFirestore: vi.fn(() => ({})),
  persistentLocalCache: vi.fn(() => ({})),
  persistentMultipleTabManager: vi.fn(() => ({})),
  doc: vi.fn(),
  setDoc: vi.fn(),
  getDoc: vi.fn(),
  collection: vi.fn(),
  getDocFromServer: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../firebaseAuth', () => ({
  app: {},
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
  resolvedDatabaseId: 'test-db',
  loginWithGoogle: vi.fn(),
  logoutFirebase: vi.fn(),
}));

import { handleFirestoreError, OperationType, FirestoreErrorInfo } from '../firebase';

describe('handleFirestoreError PII privacy redaction', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('redacts user email and provider emails while preserving valid FirestoreErrorInfo JSON structure', () => {
    let thrownMessage = '';
    try {
      handleFirestoreError(new Error('Missing or insufficient permissions'), OperationType.WRITE, 'users/uid_privacy_test_123/sessions/s1');
    } catch (err) {
      thrownMessage = err instanceof Error ? err.message : String(err);
    }

    expect(thrownMessage).toBeTruthy();
    expect(thrownMessage).not.toContain('athlete.secret@example.com');

    const parsed = JSON.parse(thrownMessage) as FirestoreErrorInfo;
    expect(parsed.error).toBe('Missing or insufficient permissions');
    expect(parsed.operationType).toBe(OperationType.WRITE);
    expect(parsed.path).toBe('users/uid_privacy_test_123/sessions/s1');
    expect(parsed.authInfo.userId).toBe('uid_privacy_test_123');
    expect(parsed.authInfo.email).toBe('[redacted]');
    expect(parsed.authInfo.providerInfo).toEqual([
      {
        providerId: 'google.com',
        email: '[redacted]',
      },
    ]);

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    const loggedPayload = String(consoleErrorSpy.mock.calls[0]?.[1] || '');
    expect(loggedPayload).not.toContain('athlete.secret@example.com');
    expect(loggedPayload).toContain('[redacted]');
  });
});
