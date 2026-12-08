import { afterEach, describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './secret-encryption.js';

const originalKey = process.env.CLOUDINARY_CREDENTIALS_ENCRYPTION_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.CLOUDINARY_CREDENTIALS_ENCRYPTION_KEY;
  else process.env.CLOUDINARY_CREDENTIALS_ENCRYPTION_KEY = originalKey;
});

describe('secret encryption', () => {
  it('encrypts and decrypts a secret without storing it as plaintext', () => {
    process.env.CLOUDINARY_CREDENTIALS_ENCRYPTION_KEY = 'test-key-that-is-at-least-32-characters-long';
    const secret = 'cloudinary-test-secret';
    const encrypted = encryptSecret(secret);

    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it('rejects ciphertext encrypted with a different key', () => {
    process.env.CLOUDINARY_CREDENTIALS_ENCRYPTION_KEY = 'test-key-that-is-at-least-32-characters-long';
    const encrypted = encryptSecret('cloudinary-test-secret');
    process.env.CLOUDINARY_CREDENTIALS_ENCRYPTION_KEY = 'another-key-that-is-at-least-32-characters';

    expect(() => decryptSecret(encrypted)).toThrow();
  });
});
