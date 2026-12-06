import { describe, expect, it } from 'vitest';
import { envSchema } from './env.validation.js';

describe('LINE channel configuration', () => {
  it('accepts a numeric channel ID or an unset value', () => {
    expect(envSchema.safeParse({ LINE_LOGIN_CHANNEL_ID: '2013006466' }).success).toBe(true);
    expect(envSchema.safeParse({ LINE_LOGIN_CHANNEL_ID: '' }).success).toBe(true);
    expect(envSchema.safeParse({}).success).toBe(true);
  });

  it('rejects a non-numeric channel ID', () => {
    const result = envSchema.safeParse({ LINE_LOGIN_CHANNEL_ID: 'not-a-channel-id' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('LINE Login channel ID must contain only digits');
  });
});