import { afterEach, describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './secret-encryption.js';

const originalKey = process.env.SLIP_API_KEY_ENCRYPTION_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.SLIP_API_KEY_ENCRYPTION_KEY;
  else process.env.SLIP_API_KEY_ENCRYPTION_KEY = originalKey;
});

describe('Slip API key encryption', () => {
  it('encrypts and decrypts a key without storing plaintext', () => {
    process.env.SLIP_API_KEY_ENCRYPTION_KEY = 'test-slip-key-that-is-at-least-32-chars';
    const encrypted = encryptSecret('slip-test-key');
    expect(encrypted).not.toContain('slip-test-key');
    expect(decryptSecret(encrypted)).toBe('slip-test-key');
  });

  it('rejects ciphertext encrypted with a different key', () => {
    process.env.SLIP_API_KEY_ENCRYPTION_KEY = 'test-slip-key-that-is-at-least-32-chars';
    const encrypted = encryptSecret('slip-test-key');
    process.env.SLIP_API_KEY_ENCRYPTION_KEY = 'another-slip-key-with-at-least-32chars';
    expect(() => decryptSecret(encrypted)).toThrow();
  });
});
