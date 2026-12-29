/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserProfile } from '../types/workout';
import { safeStorage } from './storage';
import {
  HASH_PREFIX_V2,
  generateSecureRandomHex,
  isHashedPassword,
  hashPassword,
  verifyPasswordHash,
  checkRateLimit,
  recordFailedAttempt,
  clearFailedAttempts,
  sanitizeUntrustedObject,
  sanitizeUserProfile,
} from './auth/authCrypto';
import {
  ALL_MUSCLE_GROUPS,
  calculateDefaultBudget,
  getPresetWeights,
  scaleWeightsToBudget,
  distributeLeftoverSetsByFocus,
  BUDGET_PRESETS,
  createDefaultBudgets,
} from './auth/volumePresets';
import {
  deleteUserStorageData,
  migrateUserDataImpl,
} from './auth/userDataMigration';

export {
  ALL_MUSCLE_GROUPS,
  hashPassword,
  verifyPasswordHash,
  calculateDefaultBudget,
  getPresetWeights,
  scaleWeightsToBudget,
  distributeLeftoverSetsByFocus,
  BUDGET_PRESETS,
  createDefaultBudgets,
};

const USERS_KEY = 'alex_all_users';
const ACTIVE_USER_KEY = 'alex_active_user_id';

export const authStorage = {
  /**
   * Internal reader that automatically upgrades any legacy plaintext passwords to salted hashes
   */
  _getRawUsers(): UserProfile[] {
    const users = safeStorage.get<UserProfile[]>(USERS_KEY, []);
    let upgraded = false;
    const normalized = users.map((u) => {
      if (u.password && !isHashedPassword(u.password)) {
        upgraded = true;
        return { ...u, password: hashPassword(u.password) };
      }
      return u;
    });
    if (upgraded) {
      safeStorage.set(USERS_KEY, normalized);
    }
    return normalized;
  },

  getUsers(): UserProfile[] {
    return this._getRawUsers().map(sanitizeUserProfile);
  },

  hasRegisteredUsers(): boolean {
    return this._getRawUsers().length > 0;
  },

  saveUsers(users: UserProfile[]): void {
    const secured = users.map((u) => ({
      ...u,
      password: u.password && !isHashedPassword(u.password) ? hashPassword(u.password) : u.password,
    }));
    safeStorage.set(USERS_KEY, secured);
  },

  getActiveUserId(): string | null {
    return safeStorage.get<string | null>(ACTIVE_USER_KEY, null);
  },

  setActiveUserId(id: string | null): void {
    if (id) {
      safeStorage.set(ACTIVE_USER_KEY, id);
    } else {
      safeStorage.remove(ACTIVE_USER_KEY);
    }
  },

  getActiveUser(): UserProfile | null {
    const id = this.getActiveUserId();
    if (!id) return null;
    const users = this._getRawUsers();
    const found = users.find((u) => u.id === id);
    return found ? sanitizeUserProfile(found) : null;
  },

  userHasPassword(userId: string): boolean {
    const users = this._getRawUsers();
    const user = users.find((u) => u.id === userId);
    return Boolean(user && !user.isVisitor && user.password);
  },

  updateUserPreservingPassword(
    updated: UserProfile,
    options?: { preserveUpdatedAt?: boolean }
  ): UserProfile {
    const users = this._getRawUsers();
    const nowIso = new Date().toISOString();
    const cleanUpdated = sanitizeUntrustedObject(updated);
    const resolvedUpdatedAt =
      options?.preserveUpdatedAt && typeof cleanUpdated.updatedAt === 'string' && cleanUpdated.updatedAt.trim()
        ? cleanUpdated.updatedAt
        : nowIso;
    const idx = users.findIndex((u) => u.id === updated.id);
    if (idx !== -1) {
      const existing = users[idx];
      const merged: UserProfile = {
        ...existing,
        ...cleanUpdated,
        password: cleanUpdated.password
          ? isHashedPassword(cleanUpdated.password)
            ? cleanUpdated.password
            : hashPassword(cleanUpdated.password)
          : existing.password,
        updatedAt: resolvedUpdatedAt,
      };
      users[idx] = merged;
      this.saveUsers(users);
      return sanitizeUserProfile(merged);
    }
    const created: UserProfile = {
      ...cleanUpdated,
      updatedAt: resolvedUpdatedAt,
    };
    users.push(created);
    this.saveUsers(users);
    return sanitizeUserProfile(created);
  },

  verifyUserPasswordWithStatus(
    userId: string,
    passwordAttempt: string
  ): { valid: boolean; blocked: boolean; remainingSec: number } {
    const rate = checkRateLimit(`uid:${userId}`);
    if (rate.blocked) {
      return { valid: false, blocked: true, remainingSec: rate.remainingSec };
    }

    const users = this._getRawUsers();
    const user = users.find((u) => u.id === userId);
    if (!user || user.isVisitor || !user.password) {
      return { valid: false, blocked: false, remainingSec: 0 };
    }
    const isValid = verifyPasswordHash(passwordAttempt, user.password);
    if (!isValid) {
      recordFailedAttempt(`uid:${userId}`);
      const updatedRate = checkRateLimit(`uid:${userId}`);
      return {
        valid: false,
        blocked: updatedRate.blocked,
        remainingSec: updatedRate.remainingSec,
      };
    }
    clearFailedAttempts(`uid:${userId}`);
    return { valid: true, blocked: false, remainingSec: 0 };
  },

  verifyUserPassword(userId: string, passwordAttempt: string): boolean {
    return this.verifyUserPasswordWithStatus(userId, passwordAttempt).valid;
  },

  getLoginAccountInfo(username: string): { user: UserProfile; hasPassword: boolean } | null {
    const clean = username.trim().toLowerCase();
    if (!clean) return null;
    const found = this._getRawUsers().find((u) => u.username.toLowerCase() === clean);
    if (!found) return null;
    return {
      user: sanitizeUserProfile(found),
      hasPassword: Boolean(found.password),
    };
  },

  createGuestUser(): UserProfile {
    const users = this._getRawUsers();
    const existingGuest = users.find((u) => u.username === 'visitante');
    if (existingGuest) {
      this.setActiveUserId(existingGuest.id);
      return sanitizeUserProfile(existingGuest);
    }

    const budget = calculateDefaultBudget('intermediate', 'male');
    const newGuest: UserProfile = {
      id: 'user_guest_' + Date.now(),
      name: 'Atleta Visitante',
      username: 'visitante',
      password: '',
      isVisitor: true,
      weightKg: 75,
      heightM: 175,
      gender: 'male',
      level: 'intermediate',
      focus: 'balanced',
      frequency: 4,
      preferredSplit: 'upper_lower',
      exercisesPerMuscle: 1,
      weeklyBudget: budget,
      muscleBudgets: createDefaultBudgets(budget, 'balanced'),
      createdAt: new Date().toISOString(),
    };

    users.push(newGuest);
    this.saveUsers(users);
    this.setActiveUserId(newGuest.id);
    return sanitizeUserProfile(newGuest);
  },

  convertVisitorToPermanent(
    userId: string,
    data: { name: string; username: string; password: string }
  ): { user?: UserProfile; error?: string } {
    const users = this._getRawUsers();
    const cleanUsername = data.username.trim().toLowerCase();

    if (!cleanUsername || !data.password || !data.name.trim()) {
      return { error: 'Preencha nome, usuário e senha para criar sua conta.' };
    }

    if (data.password.length < 6) {
      return { error: 'A senha deve ter pelo menos 6 caracteres para sua segurança.' };
    }

    if (users.some((u) => u.id !== userId && u.username.toLowerCase() === cleanUsername)) {
      return { error: 'Este nome de usuário já está em uso. Escolha outro.' };
    }

    const idx = users.findIndex((u) => u.id === userId);
    if (idx === -1) return { error: 'Usuário não encontrado.' };

    const oldUser = users[idx];
    const shouldGenerateNewId =
      oldUser.id.startsWith('user_guest_') || oldUser.id.startsWith('alex_guest_');
    const finalUserId = shouldGenerateNewId
      ? `user_${Date.now()}_${generateSecureRandomHex(6)}`
      : oldUser.id;

    users[idx] = {
      ...oldUser,
      id: finalUserId,
      name: data.name.trim().slice(0, 80),
      username: cleanUsername.slice(0, 40),
      password: hashPassword(data.password),
      isVisitor: false,
      updatedAt: new Date().toISOString(),
    };

    this.saveUsers(users);
    if (finalUserId !== userId) {
      this.migrateUserData(userId, finalUserId);
      if (this.getActiveUserId() === userId) {
        this.setActiveUserId(finalUserId);
      }
    }
    return { user: sanitizeUserProfile(users[idx]) };
  },

  register(
    data: Omit<UserProfile, 'id' | 'createdAt' | 'muscleBudgets'>
  ): { user?: UserProfile; error?: string } {
    const users = this._getRawUsers();
    const cleanUsername = data.username.trim().toLowerCase();

    if (!cleanUsername || !data.name.trim()) {
      return { error: 'Preencha seu nome e nome de usuário.' };
    }

    if (data.password && data.password.length < 6) {
      return { error: 'A senha deve ter pelo menos 6 caracteres para proteger seus dados.' };
    }

    if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      return { error: 'Este nome de usuário já está cadastrado.' };
    }

    const budget = data.weeklyBudget || calculateDefaultBudget(data.level, data.gender);
    const focus = data.focus || 'v_taper';
    const nowIso = new Date().toISOString();
    const newUser: UserProfile = {
      ...data,
      name: data.name.trim().slice(0, 80),
      username: cleanUsername.slice(0, 40),
      password: data.password ? hashPassword(data.password) : '',
      id: `user_${Date.now()}_${generateSecureRandomHex(6)}`,
      weeklyBudget: budget,
      muscleBudgets: createDefaultBudgets(budget, focus),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    users.push(newUser);
    this.saveUsers(users);
    this.setActiveUserId(newUser.id);
    return { user: sanitizeUserProfile(newUser) };
  },

  login(username: string, password: string): { user?: UserProfile; error?: string } {
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password) {
      return { error: 'Informe seu usuário e senha.' };
    }

    const rate = checkRateLimit(`user:${cleanUsername}`);
    if (rate.blocked) {
      return {
        error: `Muitas tentativas incorretas. Aguarde ${rate.remainingSec}s antes de tentar novamente.`,
      };
    }

    const users = this._getRawUsers();
    const foundIdx = users.findIndex(
      (u) => u.username.toLowerCase() === cleanUsername && verifyPasswordHash(password, u.password)
    );
    if (foundIdx === -1) {
      recordFailedAttempt(`user:${cleanUsername}`);
      return { error: 'Usuário ou senha incorretos.' };
    }

    clearFailedAttempts(`user:${cleanUsername}`);
    const found = users[foundIdx];

    if (found.password && !found.password.startsWith(HASH_PREFIX_V2)) {
      users[foundIdx] = { ...found, password: hashPassword(password) };
      this.saveUsers(users);
    }

    this.setActiveUserId(found.id);
    return { user: sanitizeUserProfile(found) };
  },

  loginWithBiometricUserId(userId: string): { user?: UserProfile; error?: string } {
    const users = this._getRawUsers();
    const found = users.find((u) => u.id === userId);
    if (!found) {
      return { error: 'Perfil vinculado à biometria não foi encontrado neste aparelho.' };
    }
    clearFailedAttempts(`user:${found.username.toLowerCase()}`);
    clearFailedAttempts(`uid:${found.id}`);
    this.setActiveUserId(found.id);
    return { user: sanitizeUserProfile(found) };
  },

  logout(): void {
    this.setActiveUserId(null);
  },

  deleteUser(userId: string): void {
    const users = this._getRawUsers().filter((u) => u.id !== userId);
    this.saveUsers(users);
    deleteUserStorageData(userId);
    if (this.getActiveUserId() === userId) {
      this.setActiveUserId(null);
    }
  },

  updateProfile(
    userId: string,
    updates: Partial<
      Pick<
        UserProfile,
        | 'name'
        | 'weightKg'
        | 'heightM'
        | 'age'
        | 'bodyFatPercent'
        | 'gender'
        | 'level'
        | 'focus'
        | 'frequency'
        | 'preferredSplit'
        | 'equip'
        | 'restSeconds'
        | 'exercisesPerMuscle'
        | 'weeklyBudget'
        | 'muscleBudgets'
        | 'nutritionPlan'
        | 'periodizationStrategy'
      >
    >
  ): UserProfile | null {
    const users = this._getRawUsers();
    const idx = users.findIndex((u) => u.id === userId);
    if (idx === -1) return null;

    const cleanUpdates = sanitizeUntrustedObject(updates);
    users[idx] = {
      ...users[idx],
      ...cleanUpdates,
      updatedAt: new Date().toISOString(),
    };
    this.saveUsers(users);
    return sanitizeUserProfile(users[idx]);
  },

  changePassword(userId: string, oldPass: string, newPass: string): { success: boolean; error?: string } {
    const rate = checkRateLimit(`uid:${userId}`);
    if (rate.blocked) {
      return {
        success: false,
        error: `Muitas tentativas incorretas. Aguarde ${rate.remainingSec}s antes de tentar novamente.`,
      };
    }

    const users = this._getRawUsers();
    const idx = users.findIndex((u) => u.id === userId);
    if (idx === -1) return { success: false, error: 'Usuário não encontrado.' };

    if (!verifyPasswordHash(oldPass, users[idx].password)) {
      recordFailedAttempt(`uid:${userId}`);
      return { success: false, error: 'A senha atual está incorreta.' };
    }
    clearFailedAttempts(`uid:${userId}`);

    if (!newPass || newPass.length < 6) {
      return { success: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
    }

    const updatedUsers = users.map((u, i) =>
      i === idx
        ? { ...u, password: hashPassword(newPass), updatedAt: new Date().toISOString() }
        : u
    );
    this.saveUsers(updatedUsers);
    return { success: true };
  },

  async importBackupFileAsync(backupData: unknown): Promise<{ user?: UserProfile; error?: string }> {
    const { importBackupFileImpl } = await import('./auth/backupImport');
    return importBackupFileImpl(this, backupData);
  },

  migrateUserData(oldUserId: string, newUserId: string, preserveExistingTarget = false): void {
    migrateUserDataImpl(oldUserId, newUserId, preserveExistingTarget);
  },

  linkGoogleAccount(
    currentUserId: string,
    firebaseUser: { uid: string; email?: string | null; displayName?: string | null }
  ): UserProfile {
    const users = this._getRawUsers();
    const newUid = firebaseUser.uid;
    const newEmail = firebaseUser.email || undefined;
    const nowIso = new Date().toISOString();

    const current = users.find((u) => u.id === currentUserId);
    const existingTarget = currentUserId !== newUid ? users.find((u) => u.id === newUid) : undefined;
    const remainingUsers = users.filter((u) => u.id !== newUid && u.id !== currentUserId);

    if (existingTarget && current?.isVisitor) {
      const merged: UserProfile = {
        ...existingTarget,
        email: newEmail || existingTarget.email,
        isVisitor: false,
        password: '',
        updatedAt: existingTarget.updatedAt || existingTarget.createdAt || nowIso,
      };
      remainingUsers.push(merged);
      this.saveUsers(remainingUsers);
      this.setActiveUserId(newUid);
      this.migrateUserData(currentUserId, newUid, true);
      return sanitizeUserProfile(merged);
    }

    if (current) {
      const preservedUpdatedAt = current.isVisitor
        ? existingTarget?.updatedAt || current.updatedAt || current.createdAt || nowIso
        : current.updatedAt || existingTarget?.updatedAt || current.createdAt || nowIso;
      const updated: UserProfile = {
        ...(existingTarget || {}),
        ...current,
        id: newUid,
        email: newEmail || existingTarget?.email,
        isVisitor: false,
        password: '',
        name:
          current.name === 'Atleta Visitante' && (existingTarget?.name || firebaseUser.displayName)
            ? existingTarget?.name || firebaseUser.displayName || current.name
            : current.name,
        updatedAt: preservedUpdatedAt,
      };
      remainingUsers.push(updated);
      this.saveUsers(remainingUsers);
      this.setActiveUserId(newUid);
      this.migrateUserData(currentUserId, newUid, Boolean(existingTarget));
      return sanitizeUserProfile(updated);
    } else if (existingTarget) {
      const preserved: UserProfile = {
        ...existingTarget,
        email: newEmail || existingTarget.email,
        isVisitor: false,
        password: '',
      };
      remainingUsers.push(preserved);
      this.saveUsers(remainingUsers);
      this.setActiveUserId(newUid);
      return sanitizeUserProfile(preserved);
    } else {
      const budget = calculateDefaultBudget('intermediate', 'male');
      const newUser: UserProfile = {
        id: newUid,
        name: firebaseUser.displayName || 'Atleta',
        username: (firebaseUser.email?.split('@')[0] || `user_${Date.now()}`)
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '')
          .slice(0, 30),
        email: newEmail,
        password: '',
        isVisitor: false,
        weightKg: 75,
        heightM: 175,
        gender: 'male',
        level: 'intermediate',
        focus: 'balanced',
        frequency: 4,
        preferredSplit: 'upper_lower',
        exercisesPerMuscle: 1,
        weeklyBudget: budget,
        muscleBudgets: createDefaultBudgets(budget, 'balanced'),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      remainingUsers.push(newUser);
      this.saveUsers(remainingUsers);
      this.setActiveUserId(newUid);
      return sanitizeUserProfile(newUser);
    }
  },
};
