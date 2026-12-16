import { describe, it, expect } from 'vitest';
import {
  encryptBackupJson,
  decryptBackupEnvelope,
  isEncryptedBackupEnvelope,
  EncryptedBackupEnvelope,
} from '../backupCrypto';

describe('backupCrypto (AES-256-GCM + PBKDF2)', () => {
  it('encrypts and decrypts backup JSON roundtrip cleanly', async () => {
    const original = JSON.stringify({
      app: 'MeuTreinoPro',
      version: '4.3',
      user: { name: 'Atleta Teste', weightKg: 82 },
      routines: [{ id: 'r1', name: 'Upper A', items: [] }],
    });

    const encryptedStr = await encryptBackupJson(original, 'minhaSenhaForte2026');
    const parsed = JSON.parse(encryptedStr);
    expect(isEncryptedBackupEnvelope(parsed)).toBe(true);
    expect(parsed.ciphertext).toBeTypeOf('string');
    expect(encryptedStr).not.toContain('Atleta Teste');

    const decrypted = await decryptBackupEnvelope(parsed as EncryptedBackupEnvelope, 'minhaSenhaForte2026');
    expect(decrypted).toBe(original);
  });

  it('rejects wrong password during decryption', async () => {
    const encryptedStr = await encryptBackupJson('{"app":"MeuTreinoPro"}', 'correta123');
    const parsed = JSON.parse(encryptedStr) as EncryptedBackupEnvelope;

    await expect(decryptBackupEnvelope(parsed, 'errada456')).rejects.toThrow();
  });

  it('rejects tampered ciphertext', async () => {
    const encryptedStr = await encryptBackupJson('{"app":"MeuTreinoPro","data":42}', 'segredo99');
    const parsed = JSON.parse(encryptedStr) as EncryptedBackupEnvelope;
    const tampered: EncryptedBackupEnvelope = {
      ...parsed,
      ciphertext: 'AAAA' + parsed.ciphertext.slice(4),
    };

    await expect(decryptBackupEnvelope(tampered, 'segredo99')).rejects.toThrow();
  });

  it('rejects passwords shorter than 4 characters', async () => {
    await expect(encryptBackupJson('{}', '123')).rejects.toThrow();
  });
});
