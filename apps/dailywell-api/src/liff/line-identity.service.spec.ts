import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { LineIdentityService } from './line-identity.service.js';

function service(channelId = '12345') {
  return new LineIdentityService({ get: () => channelId } as unknown as ConfigService);
}

describe('LineIdentityService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('verifies the token with LINE and uses the verified subject', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      iss: 'https://access.line.me', aud: '12345', sub: `U${'a'.repeat(32)}`, exp: Date.now() / 1000 + 60, name: 'Customer',
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(service().verify('line-token')).resolves.toEqual({ userId: `U${'a'.repeat(32)}`, displayName: 'Customer' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.line.me/oauth2/v2.1/verify');
    expect(options.body.get('client_id')).toBe('12345');
    expect(options.body.get('id_token')).toBe('line-token');
  });

  it('fails closed without configuration or with invalid LINE claims', async () => {
    await expect(service('').verify('token')).rejects.toMatchObject({ status: 503 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      iss: 'https://access.line.me', aud: 'other', sub: `U${'a'.repeat(32)}`, exp: Date.now() / 1000 + 60,
    }), { status: 200 })));
    await expect(service().verify('token')).rejects.toMatchObject({ status: 401 });
  });

  it('distinguishes invalid tokens from a LINE outage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{}', { status: 400 })).mockRejectedValueOnce(new Error('offline')));
    await expect(service().verify('invalid')).rejects.toMatchObject({ status: 401 });
    await expect(service().verify('token')).rejects.toMatchObject({ status: 503 });
  });
});