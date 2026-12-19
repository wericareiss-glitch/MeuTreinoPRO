/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  UserProfile,
  MuscleGroup,
  GenderOption,
  LevelOption,
  FocusOption,
  SplitOption,
  EquipmentRequirement,
  PeriodizationStrategy,
  WorkoutSessionSummary,
  GeneratedWorkoutRoutine,
} from '../types/workout';
import { safeStorage } from './storage';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from './sessionRebuilder';

const USERS_KEY = 'alex_all_users';
const ACTIVE_USER_KEY = 'alex_active_user_id';
const LOGIN_RATE_LIMIT_KEY = 'mtp_auth_rate_limit_v1';
const HASH_PREFIX_V1 = 'mtp_hash_v1$';
const HASH_PREFIX_V2 = 'mtp_hash_v2$';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60 * 1000; // 60 segundos de bloqueio após 5 tentativas inválidas

interface LoginAttemptRecord {
  count: number;
  lockedUntil: number;
}

export const ALL_MUSCLE_GROUPS: MuscleGroup[] = [
  'chest',
  'back',
  'quadriceps',
  'hamstrings',
  'shoulders',
  'rear_delts',
  'biceps',
  'triceps',
  'glutes',
  'calves',
  'abs',
];

function generateSecureRandomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Comparação em tempo constante para mitigar ataques de canal lateral por tempo (Timing Attacks)
 */
function constantTimeEqual(a: string, b: string): boolean {
  const lenA = a.length;
  const lenB = b.length;
  const maxLen = Math.max(lenA, lenB);
  let diff = lenA ^ lenB;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < lenA ? a.charCodeAt(i) : 0;
    const codeB = i < lenB ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

function computeSaltedDigestV1(password: string, salt: string): string {
  const input = `${salt}::${password}`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let round = 0; round < 64; round++) {
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i) + round;
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const part3 = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}${part3}`;
}

/**
 * Key stretching V2 com 10.000 iterações com CSPRNG salt para credenciais locais
 */
function computeSaltedDigestV2(password: string, salt: string): string {
  const input = `${salt}::${password}`;
  let s0 = 0x6a09e667 ^ input.length;
  let s1 = 0xbb67ae85 ^ input.length;
  let s2 = 0x3c6ef372 ^ input.length;
  let s3 = 0xa54ff53a ^ input.length;

  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    s0 = Math.imul(s0 ^ ch, 0x85ebca6b);
    s1 = Math.imul(s1 ^ (ch + i), 0xc2b2ae35);
    s2 = Math.imul(s2 ^ (ch * 31), 0x27d4eb2f);
    s3 = Math.imul(s3 ^ (ch ^ (i * 17)), 0x165667b1);
  }

  for (let round = 0; round < 10000; round++) {
    s0 = Math.imul(s0 ^ (s0 >>> 16) ^ round, 0x85ebca6b) ^ s1;
    s1 = Math.imul(s1 ^ (s1 >>> 13), 0xc2b2ae35) ^ s2;
    s2 = Math.imul(s2 ^ (s2 >>> 15) ^ round, 0x27d4eb2f) ^ s3;
    s3 = Math.imul(s3 ^ (s3 >>> 14), 0x165667b1) ^ s0;
  }

  const p0 = (s0 >>> 0).toString(16).padStart(8, '0');
  const p1 = (s1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (s2 >>> 0).toString(16).padStart(8, '0');
  const p3 = (s3 >>> 0).toString(16).padStart(8, '0');
  return `${p0}${p1}${p2}${p3}`;
}

function isHashedPassword(value?: string): boolean {
  if (!value) return false;
  return value.startsWith(HASH_PREFIX_V2) || value.startsWith(HASH_PREFIX_V1);
}

export function hashPassword(plainPassword: string, existingSalt?: string): string {
  if (!plainPassword) return '';
  if (plainPassword.startsWith(HASH_PREFIX_V2)) return plainPassword;
  const salt = existingSalt || generateSecureRandomHex(16);
  const digest = computeSaltedDigestV2(plainPassword, salt);
  return `${HASH_PREFIX_V2}${salt}$${digest}`;
}

export function verifyPasswordHash(inputPassword: string, storedPassword: string): boolean {
  if (!storedPassword || !inputPassword) return false;
  if (storedPassword.startsWith(HASH_PREFIX_V2)) {
    const parts = storedPassword.split('$');
    const salt = parts[1] || '';
    const expected = parts[2] || '';
    if (!salt || !expected) return false;
    const actual = computeSaltedDigestV2(inputPassword, salt);
    return constantTimeEqual(actual, expected);
  }
  if (storedPassword.startsWith(HASH_PREFIX_V1)) {
    const parts = storedPassword.split('$');
    const salt = parts[1] || '';
    const expected = parts[2] || '';
    if (!salt || !expected) return false;
    const actual = computeSaltedDigestV1(inputPassword, salt);
    return constantTimeEqual(actual, expected);
  }
  return false;
}

function checkRateLimit(identifier: string): { blocked: boolean; remainingSec: number } {
  const key = identifier.trim().toLowerCase();
  const map = safeStorage.get<Record<string, LoginAttemptRecord>>(LOGIN_RATE_LIMIT_KEY, {});
  const rec = map[key];
  if (!rec) return { blocked: false, remainingSec: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { blocked: true, remainingSec: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  return { blocked: false, remainingSec: 0 };
}

function recordFailedAttempt(identifier: string): void {
  const key = identifier.trim().toLowerCase();
  const map = safeStorage.get<Record<string, LoginAttemptRecord>>(LOGIN_RATE_LIMIT_KEY, {});
  const now = Date.now();
  const prev = map[key];
  // Se já passou por um bloqueio que expirou (lockedUntil > 0 && lockedUntil <= now), reseta o contador para 1
  const wasExpiredLockout = Boolean(prev && prev.lockedUntil > 0 && prev.lockedUntil <= now);
  const nextCount = prev && !wasExpiredLockout ? prev.count + 1 : 1;
  map[key] = {
    count: nextCount,
    lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_DURATION_MS : 0,
  };
  safeStorage.set(LOGIN_RATE_LIMIT_KEY, map);
}

function clearFailedAttempts(identifier: string): void {
  const key = identifier.trim().toLowerCase();
  const map = safeStorage.get<Record<string, LoginAttemptRecord>>(LOGIN_RATE_LIMIT_KEY, {});
  if (map[key]) {
    delete map[key];
    safeStorage.set(LOGIN_RATE_LIMIT_KEY, map);
  }
}

function sanitizeSafeId(rawId: unknown): string {
  if (typeof rawId !== 'string' || !rawId.trim()) {
    return `user_${Date.now()}_${generateSecureRandomHex(6)}`;
  }
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || `user_${Date.now()}_${generateSecureRandomHex(6)}`;
}

function sanitizeUntrustedObject<T>(input: T): T {
  if (input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeUntrustedObject(item)) as unknown as T;
  }
  const cleanObj: Record<string, any> = {};
  for (const [k, v] of Object.entries(input as Record<string, any>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    cleanObj[k] = sanitizeUntrustedObject(v);
  }
  return cleanObj as T;
}

function sanitizeUserProfile(user: UserProfile): UserProfile {
  return {
    ...user,
    password: '', // Never expose password or hash in runtime memory or exports
  };
}

/**
 * Calcula as séries semanais totais recomendadas com base no nível e sexo
 */
export function calculateDefaultBudget(level: LevelOption = 'beginner', _gender: GenderOption = 'male'): number {
  const baseByLevel: Record<LevelOption, number> = {
    beginner: 60,
    intermediate: 90,
    advanced: 120,
  };
  return baseByLevel[level] || 90;
}

/**
 * Pesos proporcionais de distribuição conforme o foco escolhido pelo atleta
 */
export function getPresetWeights(focus: FocusOption = 'v_taper'): Record<MuscleGroup, number> {
  if (focus === 'glutes') {
    return {
      glutes: 20,
      hamstrings: 14,
      quadriceps: 15,
      back: 9,
      shoulders: 8,
      chest: 5,
      rear_delts: 6,
      biceps: 5,
      triceps: 5,
      calves: 7,
      abs: 6,
    };
  }
  if (focus === 'strength') {
    return {
      chest: 13,
      back: 14,
      quadriceps: 14,
      hamstrings: 11,
      shoulders: 10,
      triceps: 9,
      biceps: 8,
      glutes: 8,
      rear_delts: 5,
      calves: 4,
      abs: 4,
    };
  }
  if (focus === 'v_taper') {
    return {
      back: 15,
      shoulders: 14,
      chest: 13,
      quadriceps: 10,
      rear_delts: 9,
      biceps: 9,
      triceps: 9,
      hamstrings: 7,
      glutes: 5,
      calves: 5,
      abs: 4,
    };
  }
  return {
    chest: 10,
    back: 11,
    quadriceps: 11,
    hamstrings: 9,
    shoulders: 10,
    rear_delts: 7,
    biceps: 8,
    triceps: 8,
    glutes: 10,
    calves: 8,
    abs: 8,
  };
}

/**
 * Converte pesos proporcionais em número inteiro exato de séries somando totalBudget
 * Preserva estritamente músculos excluídos (com 0 séries)
 */
export function scaleWeightsToBudget(
  weights: Record<MuscleGroup, number>,
  totalBudget: number
): Record<MuscleGroup, number> {
  const result = {} as Record<MuscleGroup, number>;
  const activeMuscles = ALL_MUSCLE_GROUPS.filter((m) => (weights[m] || 0) > 0);
  
  // Se todos os músculos estiverem zerados ou não houver ativos
  if (activeMuscles.length === 0) {
    ALL_MUSCLE_GROUPS.forEach((m) => {
      result[m] = 0;
    });
    return result;
  }

  const sumWeights = activeMuscles.reduce((acc, m) => acc + (weights[m] || 0), 0);
  let currentSum = 0;

  ALL_MUSCLE_GROUPS.forEach((m) => {
    const raw = weights[m] || 0;
    if (raw <= 0) {
      result[m] = 0;
    } else {
      const val = Math.max(1, Math.round((raw / (sumWeights || 1)) * totalBudget));
      result[m] = val;
      currentSum += val;
    }
  });

  const diff = totalBudget - currentSum;
  if (diff !== 0 && activeMuscles.length > 0) {
    const topMuscle = activeMuscles.reduce((a, b) => ((weights[a] || 0) >= (weights[b] || 0) ? a : b));
    result[topMuscle] = Math.max(1, result[topMuscle] + diff);
  }

  return result;
}

/**
 * Redistribui as séries sobrando entre os músculos ativos com base no foco estético/biomecânico do atleta.
 * Músculos excluídos (0 séries ou alvo de exclusão) são estritamente preservados em 0.
 */
export function distributeLeftoverSetsByFocus(
  currentBudgets: Record<MuscleGroup, number>,
  totalBudget: number,
  focus: FocusOption = 'balanced',
  muscleToExclude?: MuscleGroup
): Record<MuscleGroup, number> {
  const result: Record<MuscleGroup, number> = { ...currentBudgets };

  if (muscleToExclude) {
    result[muscleToExclude] = 0;
  }

  const activeMuscles = ALL_MUSCLE_GROUPS.filter(
    (m) => m !== muscleToExclude && (result[m] || 0) > 0
  );

  // Se não houver nenhum outro músculo ativo, nada a redistribuir
  if (activeMuscles.length === 0) {
    return result;
  }

  const allocatedSum = activeMuscles.reduce((sum, m) => sum + (result[m] || 0), 0);
  const leftover = totalBudget - allocatedSum;

  if (leftover <= 0) {
    return result;
  }

  const weights = getPresetWeights(focus);
  const sumWeights = activeMuscles.reduce((acc, m) => acc + (weights[m] || 8), 0);

  // Ordena os músculos ativos pela prioridade decrescente do foco
  const sortedActive = [...activeMuscles].sort(
    (a, b) => (weights[b] || 8) - (weights[a] || 8)
  );

  // 1ª passada: distribuição proporcional do volume sobrando
  let distributed = 0;
  const additions: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;
  activeMuscles.forEach((m) => {
    const w = weights[m] || 8;
    const share = Math.floor((w / (sumWeights || 1)) * leftover);
    additions[m] = share;
    distributed += share;
  });

  // 2ª passada: aloca qualquer resíduo restante 1 a 1 para o topo da prioridade do foco
  let residue = leftover - distributed;
  let pIdx = 0;
  while (residue > 0 && sortedActive.length > 0) {
    const target = sortedActive[pIdx % sortedActive.length];
    additions[target] = (additions[target] || 0) + 1;
    residue -= 1;
    pIdx++;
  }

  // Aplica as séries adicionais nos músculos ativos
  activeMuscles.forEach((m) => {
    result[m] = (result[m] || 0) + (additions[m] || 0);
  });

  return result;
}

export const BUDGET_PRESETS: Record<
  string,
  { name: string; icon: string; desc: string; weights: Record<MuscleGroup, number> }
> = {
  v_taper: {
    name: 'Shape em V (Estética Clássica)',
    icon: '🔱',
    desc: 'Ênfase em dorsais largos, deltóides laterais e peitoral superior.',
    weights: getPresetWeights('v_taper'),
  },
  glutes: {
    name: 'Foco em Glúteos & Inferiores',
    icon: '🍑',
    desc: 'Prioridade máxima para glúteos, posteriores e quadríceps.',
    weights: getPresetWeights('glutes'),
  },
  strength: {
    name: 'Força & Densidade (Powerbuilding)',
    icon: '🏋️',
    desc: 'Distribuição focada nos grandes levantamentos compostos.',
    weights: getPresetWeights('strength'),
  },
  balanced: {
    name: 'Equilíbrio Total (Simetria)',
    icon: '⚖️',
    desc: 'Volume harmônico entre membros superiores e inferiores.',
    weights: getPresetWeights('balanced'),
  },
};

export function createDefaultBudgets(
  totalBudget = 88,
  focus: FocusOption = 'v_taper'
): Record<MuscleGroup, number> {
  const weights = getPresetWeights(focus);
  return scaleWeightsToBudget(weights, totalBudget);
}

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

  /**
   * Returns sanitized user profiles (passwords stripped)
   */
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

  updateUserPreservingPassword(updated: UserProfile): UserProfile {
    const users = this._getRawUsers();
    const nowIso = new Date().toISOString();
    const cleanUpdated = sanitizeUntrustedObject(updated);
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
        updatedAt: nowIso,
      };
      users[idx] = merged;
      this.saveUsers(users);
      return sanitizeUserProfile(merged);
    }
    const created: UserProfile = {
      ...cleanUpdated,
      updatedAt: nowIso,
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

  register(data: Omit<UserProfile, 'id' | 'createdAt' | 'muscleBudgets'>): { user?: UserProfile; error?: string } {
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

    // Transparently upgrade v1 hash to v2 (10,000 rounds + CSPRNG salt) upon login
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

    const userRoutines = safeStorage.get<any[]>(`alex_u_${userId}_routines`, []);
    if (Array.isArray(userRoutines)) {
      userRoutines.forEach((r) => {
        if (r && r.id) {
          safeStorage.remove(`meutreino_periodization_${userId}_${r.id}`);
          safeStorage.remove(`meutreino_periodization_${r.id}`);
        }
      });
    }

    const keysToRemove = [
      `alex_u_${userId}_split`,
      `alex_u_${userId}_strategy`,
      `alex_u_${userId}_ex_per_muscle`,
      `alex_u_${userId}_weekly_budget`,
      `alex_u_${userId}_level`,
      `alex_u_${userId}_equip`,
      `alex_u_${userId}_routines`,
      `alex_u_${userId}_active_routine_id`,
      `alex_u_${userId}_active_routine_started_at`,
      `alex_u_${userId}_active_tab`,
      `alex_u_${userId}_workout`,
      `alex_u_${userId}_workout_items`,
      `alex_u_${userId}_current_logs`,
      `alex_u_${userId}_history_logs`,
      `alex_u_${userId}_sessions`,
      `alex_u_${userId}_weekly_volume`,
      `alex_u_${userId}_workout_notes`,
      `alex_u_${userId}_measurements`,
      `alex_u_${userId}_has_init_routines`,
      `alex_u_${userId}_periodization_strategy`,
      `alex_u_${userId}_rest_seconds`,
      `alex_u_${userId}_deleted_tombstones`,
      `alex_u_${userId}_dirty_sync_queue`,
      `alex_u_${userId}_custom_exercises`,
      `alex_reminder_cfg_${userId}`,
      `alex_quick_reminder_${userId}`,
      `mtp_reminder_${userId}`,
      `mtp_feedback_history_${userId}`,
      `mtp_cardio_active_${userId}`,
      `mtp_cardio_logs_${userId}`,
      `mtp_water_tracker_${userId}`,
      `mtp_deload_${userId}`,
      `meutreino_local_only_photos_${userId}`,
      `firebase_last_sync_${userId}`,
      `firebase_last_incremental_sync_${userId}`,
      `firebase_last_integrity_check_${userId}`,
      `firebase_last_integrity_report_${userId}`,
    ];
    keysToRemove.forEach((k) => safeStorage.remove(k));

    // Limpa metas de 1RM, periodizações escopadas e aba ativa em sessionStorage, localStorage e IndexedDB
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(`alex_u_${userId}_active_tab`);
      }
      safeStorage.removeByPrefix(`meutreino_1rm_goal_${userId}_`);
      safeStorage.removeByPrefix(`meutreino_periodization_${userId}_`);
    } catch {
      // Ignore storage access errors
    }

    // Remove credenciais biométricas, PIN local, tentativas e timeout de bloqueio vinculados ao usuário excluído
    const bioCreds = safeStorage.get<any[]>('mtp_webauthn_credentials_v1', []);
    if (Array.isArray(bioCreds) && bioCreds.length > 0) {
      safeStorage.set(
        'mtp_webauthn_credentials_v1',
        bioCreds.filter((c) => c && c.userId !== userId)
      );
    }
    const bioLockMap = safeStorage.get<Record<string, boolean>>('mtp_webauthn_app_lock_v1', {});
    if (bioLockMap && typeof bioLockMap === 'object' && userId in bioLockMap) {
      delete bioLockMap[userId];
      safeStorage.set('mtp_webauthn_app_lock_v1', bioLockMap);
    }
    const localPinMap = safeStorage.get<Record<string, unknown>>('mtp_local_pin_v1', {});
    if (localPinMap && typeof localPinMap === 'object' && userId in localPinMap) {
      delete localPinMap[userId];
      safeStorage.set('mtp_local_pin_v1', localPinMap);
    }
    const lockTimeoutMap = safeStorage.get<Record<string, number>>('mtp_app_lock_timeout_v1', {});
    if (lockTimeoutMap && typeof lockTimeoutMap === 'object' && userId in lockTimeoutMap) {
      delete lockTimeoutMap[userId];
      safeStorage.set('mtp_app_lock_timeout_v1', lockTimeoutMap);
    }
    const pinAttemptsMap = safeStorage.get<Record<string, unknown>>('mtp_pin_attempts_v1', {});
    if (pinAttemptsMap && typeof pinAttemptsMap === 'object' && userId in pinAttemptsMap) {
      delete pinAttemptsMap[userId];
      safeStorage.set('mtp_pin_attempts_v1', pinAttemptsMap);
    }

    // Security fix: NEVER auto-login into another user's profile after deletion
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

  importBackupFile(backupData: unknown): { user?: UserProfile; error?: string } {
    try {
      const isPlainObj = (v: unknown): v is Record<string, unknown> =>
        Boolean(v && typeof v === 'object' && !Array.isArray(v));

      const sanitizedBackup = sanitizeUntrustedObject(backupData);
      if (
        !isPlainObj(sanitizedBackup) ||
        !isPlainObj(sanitizedBackup.user) ||
        typeof sanitizedBackup.user.username !== 'string' ||
        !sanitizedBackup.user.username.trim()
      ) {
        return { error: 'Arquivo JSON inválido ou não contém um perfil do MeuTreino Pro.' };
      }

      const rawUser = sanitizedBackup.user;
      const cleanUsername = String(rawUser.username).trim().toLowerCase().slice(0, 40);
      const cleanName = String(rawUser.name || cleanUsername).trim().slice(0, 80);
      const safeId = sanitizeSafeId(rawUser.id);
      const nowIso = new Date().toISOString();

      const clampNum = (v: unknown, min: number, max: number, fallback: number): number => {
        if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) {
          return fallback;
        }
        const n = Number(v);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
      };
      const VALID_GENDERS: GenderOption[] = ['male', 'female'];
      const VALID_LEVELS: LevelOption[] = ['beginner', 'intermediate', 'advanced'];
      const VALID_FOCUSES: FocusOption[] = ['glutes', 'strength', 'v_taper', 'balanced'];
      const VALID_SPLITS = new Set<SplitOption>(['fullbody', 'upper_lower', 'ppl', 'abcde', 'upper', 'lower', 'push', 'pull', 'legs']);
      const VALID_EQUIPS = new Set<EquipmentRequirement>(['full_gym', 'cables_free', 'dumbbells_only']);

      const safeGender: GenderOption =
        typeof rawUser.gender === 'string' && VALID_GENDERS.includes(rawUser.gender as GenderOption)
          ? (rawUser.gender as GenderOption)
          : 'male';
      const safeLevel: LevelOption =
        typeof rawUser.level === 'string' && VALID_LEVELS.includes(rawUser.level as LevelOption)
          ? (rawUser.level as LevelOption)
          : 'intermediate';
      const safeFocus: FocusOption =
        typeof rawUser.focus === 'string' && VALID_FOCUSES.includes(rawUser.focus as FocusOption)
          ? (rawUser.focus as FocusOption)
          : 'balanced';
      const safePreferredSplit: SplitOption =
        typeof rawUser.preferredSplit === 'string' && VALID_SPLITS.has(rawUser.preferredSplit as SplitOption)
          ? (rawUser.preferredSplit as SplitOption)
          : 'upper_lower';

      const clampedWeeklyBudget = Math.round(clampNum(rawUser.weeklyBudget, 20, 300, 88));
      const sanitizedMuscleBudgets = (() => {
        const base = createDefaultBudgets(clampedWeeklyBudget, safeFocus);
        if (isPlainObj(rawUser.muscleBudgets)) {
          ALL_MUSCLE_GROUPS.forEach((m) => {
            if (rawUser.muscleBudgets && (rawUser.muscleBudgets as Record<string, unknown>)[m] !== undefined) {
              base[m] = Math.round(clampNum((rawUser.muscleBudgets as Record<string, unknown>)[m], 0, 60, base[m]));
            }
          });
        }
        return base;
      })();

      const rawHeightNum = Number(rawUser.heightM);
      const normalizedHeightInput =
        Number.isFinite(rawHeightNum) && rawHeightNum > 0 && rawHeightNum <= 3
          ? Math.round(rawHeightNum * 100)
          : rawUser.heightM;

      const VALID_PERIODIZATIONS = new Set<PeriodizationStrategy>(['hypertrophy', 'strength', 'metabolic']);
      const backupSettings = isPlainObj(sanitizedBackup.settings) ? sanitizedBackup.settings : null;
      const rawEquip = rawUser.equip ?? backupSettings?.equip;
      const safeEquip: EquipmentRequirement | undefined =
        typeof rawEquip === 'string' && VALID_EQUIPS.has(rawEquip as EquipmentRequirement)
          ? (rawEquip as EquipmentRequirement)
          : undefined;
      const rawRest = rawUser.restSeconds ?? backupSettings?.restSeconds;
      const safeRestSeconds =
        rawRest !== undefined && rawRest !== null && String(rawRest).trim() !== ''
          ? Math.round(clampNum(rawRest, 15, 600, 60))
          : undefined;
      const rawPeriodization = rawUser.periodizationStrategy ?? backupSettings?.periodizationStrategy;
      const safePeriodization: PeriodizationStrategy | undefined =
        typeof rawPeriodization === 'string' && VALID_PERIODIZATIONS.has(rawPeriodization as PeriodizationStrategy)
          ? (rawPeriodization as PeriodizationStrategy)
          : undefined;

      const importedUser: UserProfile = {
        id: safeId,
        name: cleanName,
        username: cleanUsername,
        email: typeof rawUser.email === 'string' ? rawUser.email.trim().slice(0, 120) : undefined,
        isVisitor: Boolean(rawUser.isVisitor),
        password: rawUser.password ? hashPassword(String(rawUser.password)) : '',
        weightKg: clampNum(rawUser.weightKg, 20, 300, 75),
        heightM: clampNum(normalizedHeightInput, 100, 250, 175),
        age:
          rawUser.age !== undefined && rawUser.age !== null && String(rawUser.age).trim() !== ''
            ? Math.round(clampNum(rawUser.age, 12, 100, 28))
            : undefined,
        bodyFatPercent:
          rawUser.bodyFatPercent !== undefined &&
          rawUser.bodyFatPercent !== null &&
          String(rawUser.bodyFatPercent).trim() !== ''
            ? clampNum(rawUser.bodyFatPercent, 2, 70, 15)
            : undefined,
        gender: safeGender,
        level: safeLevel,
        focus: safeFocus,
        preferredSplit: safePreferredSplit,
        equip: safeEquip,
        restSeconds: safeRestSeconds,
        periodizationStrategy: safePeriodization,
        nutritionPlan: isPlainObj(rawUser.nutritionPlan)
          ? (rawUser.nutritionPlan as unknown as UserProfile['nutritionPlan'])
          : undefined,
        frequency: Math.round(clampNum(rawUser.frequency, 1, 7, 4)),
        exercisesPerMuscle: (rawUser.exercisesPerMuscle === 2 ? 2 : 1) as 1 | 2,
        weeklyBudget: clampedWeeklyBudget,
        muscleBudgets: sanitizedMuscleBudgets,
        createdAt: typeof rawUser.createdAt === 'string' ? rawUser.createdAt : nowIso,
        updatedAt: nowIso,
      };

      const users = this._getRawUsers();
      const activeUserId = this.getActiveUserId();
      const existingIdx = users.findIndex(
        (u) => u.id === importedUser.id || u.username.toLowerCase() === cleanUsername
      );

      if (existingIdx >= 0) {
        const existingUser = users[existingIdx];
        const isAlreadyAuthenticatedAsOwner = activeUserId === existingUser.id;
        const hasValidBackupPassword =
          Boolean(rawUser.password) &&
          (verifyPasswordHash(String(rawUser.password), existingUser.password) ||
            constantTimeEqual(String(rawUser.password), existingUser.password));
        const isExistingGoogleAccount =
          !existingUser.isVisitor &&
          !existingUser.id.startsWith('user_') &&
          !existingUser.id.startsWith('alex_') &&
          Boolean(existingUser.email);

        // Previne Account Takeover: contas protegidas por senha ou vinculadas ao Google não podem
        // ser sobrescritas por um arquivo de backup sem o proprietário já estar autenticado.
        if (
          !isAlreadyAuthenticatedAsOwner &&
          ((existingUser.password && !hasValidBackupPassword) || isExistingGoogleAccount)
        ) {
          return {
            error: isExistingGoogleAccount
              ? 'Já existe uma conta vinculada ao Google com este usuário neste dispositivo. Entre com o Google antes de restaurar o backup.'
              : 'Já existe uma conta protegida por senha com este usuário neste dispositivo. Faça login com sua senha antes de restaurar o backup.',
          };
        }

        const preservedPassword = existingUser.password || importedUser.password;
        users[existingIdx] = {
          ...importedUser,
          id: existingUser.id,
          email: isExistingGoogleAccount ? existingUser.email : (importedUser.email || existingUser.email),
          isVisitor: isExistingGoogleAccount ? false : Boolean(importedUser.isVisitor),
          password: preservedPassword,
          updatedAt: nowIso,
        };
        importedUser.id = existingUser.id;
        importedUser.email = users[existingIdx].email;
        importedUser.isVisitor = users[existingIdx].isVisitor;
      } else {
        users.push(importedUser);
      }

      this.saveUsers(users);
      const uid = importedUser.id;
      this.setActiveUserId(uid);

      // Reconcilia tombstones: limpa tombstones de itens restaurados e marca removidos se a coleção foi explicitamente restaurada
      const prevRoutineIds = safeStorage.get<Array<{ id?: string }>>(`alex_u_${uid}_routines`, []).map((r) => r?.id).filter((id): id is string => Boolean(id));
      const prevSessionIds = safeStorage.get<Array<{ id?: string }>>(`alex_u_${uid}_sessions`, []).map((s) => s?.id).filter((id): id is string => Boolean(id));
      const prevMeasurementIds = safeStorage.get<Array<{ id?: string }>>(`alex_u_${uid}_measurements`, []).map((m) => m?.id).filter((id): id is string => Boolean(id));
      const existingTombstonesRaw = safeStorage.get<Record<string, Record<string, string>>>(`alex_u_${uid}_deleted_tombstones`, {});
      const nextTombstones = {
        routines: isPlainObj(existingTombstonesRaw?.routines) ? { ...(existingTombstonesRaw.routines as Record<string, string>) } : {},
        sessions: isPlainObj(existingTombstonesRaw?.sessions) ? { ...(existingTombstonesRaw.sessions as Record<string, string>) } : {},
        measurements: isPlainObj(existingTombstonesRaw?.measurements) ? { ...(existingTombstonesRaw.measurements as Record<string, string>) } : {},
      };

      if (isPlainObj(sanitizedBackup.settings)) {
        const s = sanitizedBackup.settings;
        if (typeof s.split === 'string' && VALID_SPLITS.has(s.split as SplitOption)) safeStorage.set(`alex_u_${uid}_split`, s.split);
        if (typeof s.strategy === 'string' && s.strategy.trim()) {
          safeStorage.set(`alex_u_${uid}_strategy`, s.strategy);
        }
        if (typeof s.level === 'string' && VALID_LEVELS.includes(s.level as LevelOption)) safeStorage.set(`alex_u_${uid}_level`, s.level);
        if (typeof s.equip === 'string' && VALID_EQUIPS.has(s.equip as EquipmentRequirement)) safeStorage.set(`alex_u_${uid}_equip`, s.equip);
        if (typeof s.weeklyBudget === 'number' && s.weeklyBudget > 0) {
          safeStorage.set(`alex_u_${uid}_weekly_budget`, Math.round(clampNum(s.weeklyBudget, 20, 300, 90)));
        }
        if (typeof s.exercisesPerMuscle === 'number' && s.exercisesPerMuscle > 0) {
          safeStorage.set(`alex_u_${uid}_ex_per_muscle`, s.exercisesPerMuscle === 2 ? 2 : 1);
        }
        if (typeof s.restSeconds === 'number' && s.restSeconds > 0) {
          safeStorage.set(`alex_u_${uid}_rest_seconds`, Math.round(clampNum(s.restSeconds, 15, 600, 60)));
        }
        if (typeof s.periodizationStrategy === 'string' && s.periodizationStrategy.trim()) {
          safeStorage.set(`alex_u_${uid}_periodization_strategy`, s.periodizationStrategy);
        }
      }

      if (Array.isArray(sanitizedBackup.customExercises)) {
        const validCustom = sanitizedBackup.customExercises.filter(
          (ex: unknown): ex is Record<string, unknown> => isPlainObj(ex) && typeof ex.id === 'string' && typeof ex.name === 'string'
        );
        safeStorage.set(`alex_u_${uid}_custom_exercises`, validCustom);
      }

      let restoredRoutines: GeneratedWorkoutRoutine[] = [];
      if (Array.isArray(sanitizedBackup.routines)) {
        restoredRoutines = sanitizedBackup.routines
          .filter((r: unknown): r is Record<string, unknown> => isPlainObj(r) && typeof r.id === 'string' && Array.isArray(r.items))
          .map((r) => ({ ...(r as unknown as GeneratedWorkoutRoutine), updatedAt: nowIso }));
        safeStorage.set(`alex_u_${uid}_routines`, restoredRoutines);
        if (restoredRoutines.length > 0) {
          safeStorage.set(`alex_u_${uid}_has_init_routines`, true);
        }
        const restoredRoutineIds = new Set(restoredRoutines.map((r) => r.id));
        restoredRoutineIds.forEach((id) => { delete nextTombstones.routines[id]; });
        prevRoutineIds.forEach((id) => {
          if (!restoredRoutineIds.has(id)) nextTombstones.routines[id] = nowIso;
        });
      }

      if (Array.isArray(sanitizedBackup.measurements)) {
        const stampedMeasurements = sanitizedBackup.measurements
          .filter((m: unknown): m is Record<string, unknown> => isPlainObj(m) && typeof m.id === 'string')
          .map((m): Record<string, unknown> & { id: string; updatedAt: string } => ({ ...m, id: String(m.id), updatedAt: nowIso }))
          .sort((a, b) => {
            const ta = new Date(typeof a.date === 'string' ? a.date : 0).getTime();
            const tb = new Date(typeof b.date === 'string' ? b.date : 0).getTime();
            return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
          });
        safeStorage.set(`alex_u_${uid}_measurements`, stampedMeasurements);
        const restoredMeasurementIds = new Set<string>(stampedMeasurements.map((m) => m.id));
        restoredMeasurementIds.forEach((id) => { delete nextTombstones.measurements[id]; });
        prevMeasurementIds.forEach((id) => {
          if (!restoredMeasurementIds.has(id)) nextTombstones.measurements[id] = nowIso;
        });
      }

      const VALID_SET_TYPES = new Set(['working', 'warmup', 'drop', 'failure']);
      const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
      const sanitizeLogsObj = (
        raw: unknown
      ): Record<string, { weight: string; reps: string; done: boolean; timestamp?: number; setType?: 'working' | 'warmup' | 'drop' | 'failure' }> | null => {
        if (!isPlainObj(raw)) return null;
        const clean: Record<string, { weight: string; reps: string; done: boolean; timestamp?: number; setType?: 'working' | 'warmup' | 'drop' | 'failure' }> = {};
        for (const [k, v] of Object.entries(raw)) {
          if (DANGEROUS_KEYS.has(k) || !isPlainObj(v)) continue;
          const ts = typeof v.timestamp === 'number' && Number.isFinite(v.timestamp) ? v.timestamp : undefined;
          const setType =
            typeof v.setType === 'string' && VALID_SET_TYPES.has(v.setType)
              ? (v.setType as 'working' | 'warmup' | 'drop' | 'failure')
              : undefined;
          clean[k] = {
            weight: v.weight !== undefined && v.weight !== null ? String(v.weight).slice(0, 20) : '',
            reps: v.reps !== undefined && v.reps !== null ? String(v.reps).slice(0, 20) : '',
            done: Boolean(v.done),
            ...(ts !== undefined ? { timestamp: ts } : {}),
            ...(setType ? { setType } : {}),
          };
        }
        return clean;
      };

      const validWorkoutItems = Array.isArray(sanitizedBackup.workoutItems)
        ? sanitizedBackup.workoutItems.filter(
            (it: unknown): it is { exercise: { id?: string } } & Record<string, unknown> =>
              isPlainObj(it) && isPlainObj(it.exercise)
          )
        : null;
      if (validWorkoutItems) safeStorage.set(`alex_u_${uid}_workout`, validWorkoutItems);

      const cleanCurrentLogs = sanitizeLogsObj(sanitizedBackup.currentLogs);
      if (cleanCurrentLogs) {
        safeStorage.set(`alex_u_${uid}_current_logs`, cleanCurrentLogs);
      }

      let stampedSessions: WorkoutSessionSummary[] = [];
      if (Array.isArray(sanitizedBackup.sessions)) {
        stampedSessions = sanitizedBackup.sessions
          .filter((s: unknown): s is Record<string, unknown> => isPlainObj(s) && typeof s.id === 'string')
          .map((s) => ({ ...(s as unknown as WorkoutSessionSummary), updatedAt: nowIso }))
          .sort((a, b) => {
            const ta = new Date(a.date || 0).getTime();
            const tb = new Date(b.date || 0).getTime();
            return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
          });
        safeStorage.set(`alex_u_${uid}_sessions`, stampedSessions);
        const restoredSessionIds = new Set<string>(stampedSessions.map((s) => String(s.id)));
        restoredSessionIds.forEach((id) => { delete nextTombstones.sessions[id]; });
        prevSessionIds.forEach((id) => {
          if (!restoredSessionIds.has(id)) nextTombstones.sessions[id] = nowIso;
        });
      }

      const cleanHistoryLogs = sanitizeLogsObj(sanitizedBackup.historyLogs);
      if (cleanHistoryLogs && (Object.keys(cleanHistoryLogs).length > 0 || stampedSessions.length === 0)) {
        safeStorage.set(`alex_u_${uid}_history_logs`, cleanHistoryLogs);
      } else if (stampedSessions.length > 0) {
        const rebuiltHistory = rebuildHistoryLogsFromSessions(
          stampedSessions,
          restoredRoutines as GeneratedWorkoutRoutine[],
          uid
        );
        safeStorage.set(`alex_u_${uid}_history_logs`, rebuiltHistory);
      }

      if (isPlainObj(sanitizedBackup.weeklyVolume) && (Object.keys(sanitizedBackup.weeklyVolume).length > 0 || stampedSessions.length === 0)) {
        const validMuscles = new Set<string>(ALL_MUSCLE_GROUPS);
        const cleanWeekly: Record<string, number> = {};
        for (const [k, v] of Object.entries(sanitizedBackup.weeklyVolume)) {
          if (!validMuscles.has(k)) continue;
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) {
            cleanWeekly[k] = Math.min(200, Math.round(n));
          }
        }
        safeStorage.set(`alex_u_${uid}_weekly_volume`, cleanWeekly);
      } else if (stampedSessions.length > 0) {
        const rebuiltWeekly = recalculateWeeklyVolumeFromSessions(stampedSessions);
        safeStorage.set(`alex_u_${uid}_weekly_volume`, rebuiltWeekly);
      }

      safeStorage.set(`alex_u_${uid}_deleted_tombstones`, nextTombstones);

      if (typeof sanitizedBackup.workoutNotes === 'string') {
        safeStorage.set(`alex_u_${uid}_workout_notes`, sanitizedBackup.workoutNotes);
      }

      if (typeof sanitizedBackup.activeRoutineId === 'string' && sanitizedBackup.activeRoutineId.trim()) {
        safeStorage.set(`alex_u_${uid}_active_routine_id`, sanitizedBackup.activeRoutineId);
        const startedAt =
          typeof sanitizedBackup.activeRoutineStartedAt === 'number' && Number.isFinite(sanitizedBackup.activeRoutineStartedAt)
            ? sanitizedBackup.activeRoutineStartedAt
            : Date.now();
        safeStorage.set(`alex_u_${uid}_active_routine_started_at`, startedAt);
      } else if (
        validWorkoutItems &&
        validWorkoutItems.length > 0 &&
        restoredRoutines.length > 0
      ) {
        const itemExIds = new Set(
          validWorkoutItems
            .map((it) => it.exercise?.id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
        );
        const matchedRoutine =
          restoredRoutines.find((r) =>
            Array.isArray(r.items) && r.items.some((it) => Boolean(it.exercise?.id && itemExIds.has(it.exercise.id)))
          ) || restoredRoutines[0];
        if (matchedRoutine?.id) {
          safeStorage.set(`alex_u_${uid}_active_routine_id`, matchedRoutine.id);
          safeStorage.set(`alex_u_${uid}_active_routine_started_at`, Date.now());
        }
      } else {
        // Evita treino ativo órfão quando o backup restaurado não possui treino em andamento
        safeStorage.remove(`alex_u_${uid}_active_routine_id`);
        safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
        if (!validWorkoutItems || validWorkoutItems.length === 0) {
          safeStorage.set(`alex_u_${uid}_workout`, []);
          if (!cleanCurrentLogs) safeStorage.set(`alex_u_${uid}_current_logs`, {});
        }
      }

      return { user: sanitizeUserProfile(importedUser) };
    } catch {
      return { error: 'Falha ao processar o arquivo de backup.' };
    }
  },

  migrateUserData(oldUserId: string, newUserId: string, preserveExistingTarget = false): void {
    if (!oldUserId || !newUserId || oldUserId === newUserId) return;
    interface IdentifiableDatedRecord {
      id?: string;
      date?: string;
    }
    const suffixes = [
      '_split',
      '_strategy',
      '_ex_per_muscle',
      '_weekly_budget',
      '_level',
      '_equip',
      '_routines',
      '_active_routine_id',
      '_active_routine_started_at',
      '_active_tab',
      '_workout',
      '_workout_items',
      '_current_logs',
      '_history_logs',
      '_sessions',
      '_weekly_volume',
      '_workout_notes',
      '_measurements',
      '_has_init_routines',
      '_periodization_strategy',
      '_rest_seconds',
      '_deleted_tombstones',
      '_custom_exercises',
    ];
    const mergeByIdSuffixes = new Set(['_routines', '_sessions', '_measurements', '_custom_exercises']);
    let sessionsMergedOnTarget = false;
    suffixes.forEach((suffix) => {
      const oldKey = `alex_u_${oldUserId}${suffix}`;
      const newKey = `alex_u_${newUserId}${suffix}`;
      const oldVal = safeStorage.get<unknown>(oldKey, null);
      if (oldVal !== null) {
        const existingTarget = preserveExistingTarget ? safeStorage.get<unknown>(newKey, null) : null;
        if (
          preserveExistingTarget &&
          mergeByIdSuffixes.has(suffix) &&
          Array.isArray(existingTarget) &&
          Array.isArray(oldVal)
        ) {
          const targetItems = existingTarget as IdentifiableDatedRecord[];
          const sourceItems = oldVal as IdentifiableDatedRecord[];
          const seenIds = new Set(targetItems.map((item) => item?.id).filter((id): id is string => Boolean(id)));
          const merged = [
            ...targetItems,
            ...sourceItems.filter((item) => !item?.id || !seenIds.has(item.id)),
          ];
          if (suffix === '_sessions' || suffix === '_measurements') {
            merged.sort((a, b) => {
              const ta = new Date(a?.date || 0).getTime();
              const tb = new Date(b?.date || 0).getTime();
              return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
            });
          }
          if (suffix === '_sessions' && merged.length > existingTarget.length) {
            sessionsMergedOnTarget = true;
          }
          safeStorage.set(newKey, merged);
        } else if (!preserveExistingTarget || existingTarget === null) {
          safeStorage.set(newKey, oldVal);
        }
        safeStorage.remove(oldKey);
      }
    });

    if (sessionsMergedOnTarget) {
      const mergedSessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${newUserId}_sessions`, []);
      const mergedRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${newUserId}_routines`, []);
      const rebuiltHistory = rebuildHistoryLogsFromSessions(mergedSessions, mergedRoutines, newUserId);
      const existingHistory = safeStorage.get<Record<string, any>>(`alex_u_${newUserId}_history_logs`, {});
      safeStorage.set(`alex_u_${newUserId}_history_logs`, { ...existingHistory, ...rebuiltHistory });
      safeStorage.set(
        `alex_u_${newUserId}_weekly_volume`,
        recalculateWeeklyVolumeFromSessions(mergedSessions)
      );
    }

    // Migra fila offline de itens pendentes (mesclando listas se o destino já possuir itens)
    const oldDirtyKey = `alex_u_${oldUserId}_dirty_sync_queue`;
    const newDirtyKey = `alex_u_${newUserId}_dirty_sync_queue`;
    const oldDirty = safeStorage.get<Partial<Record<'routines' | 'sessions' | 'measurements', string[]>> | null>(oldDirtyKey, null);
    if (oldDirty && typeof oldDirty === 'object') {
      const existingDirty = preserveExistingTarget
        ? safeStorage.get<Partial<Record<'routines' | 'sessions' | 'measurements', string[]>> | null>(newDirtyKey, null)
        : null;
      const mergeBucket = (bucket: 'routines' | 'sessions' | 'measurements') => {
        const a = Array.isArray(existingDirty?.[bucket]) ? existingDirty[bucket] : [];
        const b = Array.isArray(oldDirty[bucket]) ? oldDirty[bucket] : [];
        return Array.from(new Set([...a, ...b].filter((v): v is string => typeof v === 'string' && v.length > 0)));
      };
      safeStorage.set(newDirtyKey, {
        routines: mergeBucket('routines'),
        sessions: mergeBucket('sessions'),
        measurements: mergeBucket('measurements'),
      });
      safeStorage.remove(oldDirtyKey);
    }

    const singleKeys = [
      'alex_reminder_cfg_',
      'alex_quick_reminder_',
      'mtp_reminder_',
      'mtp_feedback_history_',
      'mtp_cardio_active_',
      'mtp_cardio_logs_',
      'mtp_water_tracker_',
      'mtp_deload_',
      'meutreino_local_only_photos_',
      'firebase_last_sync_',
      'firebase_last_integrity_check_',
      'firebase_last_integrity_report_',
    ];
    singleKeys.forEach((prefix) => {
      const oldVal = safeStorage.get(`${prefix}${oldUserId}`, null);
      if (oldVal !== null) {
        const existingTarget = preserveExistingTarget ? safeStorage.get(`${prefix}${newUserId}`, null) : null;
        if (!preserveExistingTarget || existingTarget === null) {
          safeStorage.set(`${prefix}${newUserId}`, oldVal);
        }
        safeStorage.remove(`${prefix}${oldUserId}`);
      }
    });

    // Remove cursores incrementais após migração para garantir reconciliação completa na próxima sincronização
    safeStorage.remove(`firebase_last_incremental_sync_${oldUserId}`);
    safeStorage.remove(`firebase_last_incremental_sync_${newUserId}`);

    // Migra metas de 1RM, periodizações escopadas e aba ativa no sessionStorage
    try {
      if (typeof sessionStorage !== 'undefined') {
        const oldTab = sessionStorage.getItem(`alex_u_${oldUserId}_active_tab`);
        if (oldTab) {
          if (!preserveExistingTarget || !sessionStorage.getItem(`alex_u_${newUserId}_active_tab`)) {
            sessionStorage.setItem(`alex_u_${newUserId}_active_tab`, oldTab);
          }
          sessionStorage.removeItem(`alex_u_${oldUserId}_active_tab`);
        }
      }
      const prefixPairs: Array<[string, string]> = [
        [`meutreino_1rm_goal_${oldUserId}_`, `meutreino_1rm_goal_${newUserId}_`],
        [`meutreino_periodization_${oldUserId}_`, `meutreino_periodization_${newUserId}_`],
      ];
      for (const [oldPrefix, newPrefix] of prefixPairs) {
        const keysToMigrate = safeStorage.keys(oldPrefix);
        keysToMigrate.forEach((oldKey) => {
          const val = safeStorage.get(oldKey, null);
          const targetKey = newPrefix + oldKey.slice(oldPrefix.length);
          if (val !== null && (!preserveExistingTarget || safeStorage.get(targetKey, null) === null)) {
            safeStorage.set(targetKey, val);
          }
          safeStorage.remove(oldKey);
        });
      }
    } catch {
      // Ignore storage access errors
    }

    // Migra credenciais biométricas, PIN local, timeout e preferência de bloqueio para o novo ID
    const bioCreds = safeStorage.get<any[]>('mtp_webauthn_credentials_v1', []);
    if (Array.isArray(bioCreds) && bioCreds.some((c) => c && c.userId === oldUserId)) {
      safeStorage.set(
        'mtp_webauthn_credentials_v1',
        bioCreds.map((c) => (c && c.userId === oldUserId ? { ...c, userId: newUserId } : c))
      );
    }
    const bioLockMap = safeStorage.get<Record<string, boolean>>('mtp_webauthn_app_lock_v1', {});
    if (bioLockMap && typeof bioLockMap === 'object' && oldUserId in bioLockMap) {
      if (!preserveExistingTarget || !(newUserId in bioLockMap)) {
        bioLockMap[newUserId] = bioLockMap[oldUserId];
      }
      delete bioLockMap[oldUserId];
      safeStorage.set('mtp_webauthn_app_lock_v1', bioLockMap);
    }
    const localPinMap = safeStorage.get<Record<string, unknown>>('mtp_local_pin_v1', {});
    if (localPinMap && typeof localPinMap === 'object' && oldUserId in localPinMap) {
      if (!preserveExistingTarget || !(newUserId in localPinMap)) {
        localPinMap[newUserId] = localPinMap[oldUserId];
      }
      delete localPinMap[oldUserId];
      safeStorage.set('mtp_local_pin_v1', localPinMap);
    }
    const lockTimeoutMap = safeStorage.get<Record<string, number>>('mtp_app_lock_timeout_v1', {});
    if (lockTimeoutMap && typeof lockTimeoutMap === 'object' && oldUserId in lockTimeoutMap) {
      if (!preserveExistingTarget || !(newUserId in lockTimeoutMap)) {
        lockTimeoutMap[newUserId] = lockTimeoutMap[oldUserId];
      }
      delete lockTimeoutMap[oldUserId];
      safeStorage.set('mtp_app_lock_timeout_v1', lockTimeoutMap);
    }
    const pinAttemptsMap = safeStorage.get<Record<string, unknown>>('mtp_pin_attempts_v1', {});
    if (pinAttemptsMap && typeof pinAttemptsMap === 'object' && oldUserId in pinAttemptsMap) {
      delete pinAttemptsMap[oldUserId];
      safeStorage.set('mtp_pin_attempts_v1', pinAttemptsMap);
    }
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

    // Se já existe um perfil local com o UID do Google e o atual é apenas visitante, preserva o perfil existente do Google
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
      // Preserva o timestamp anterior ao vínculo para não vencer indevidamente o perfil real salvo na nuvem
      const preservedUpdatedAt = current.isVisitor
        ? existingTarget?.updatedAt || current.updatedAt || current.createdAt || nowIso
        : current.updatedAt || existingTarget?.updatedAt || current.createdAt || nowIso;
      const updated: UserProfile = {
        ...(existingTarget || {}),
        ...current,
        id: newUid,
        email: newEmail || existingTarget?.email,
        isVisitor: false,
        password: '', // Platform auth delegated to Google / Firebase Auth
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
        username: (firebaseUser.email?.split('@')[0] || `user_${Date.now()}`).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30),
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

