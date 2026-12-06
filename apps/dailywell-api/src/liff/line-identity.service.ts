import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface LineIdentity { userId: string; displayName?: string }

@Injectable()
export class LineIdentityService {
  constructor(private readonly config: ConfigService) {}

  async verify(idToken: unknown): Promise<LineIdentity> {
    if (typeof idToken !== 'string' || !idToken.trim()) throw new UnauthorizedException('LINE ID token is required');
    const channelId = this.config.get<string>('LINE_LOGIN_CHANNEL_ID')?.trim();
    if (!channelId) throw new ServiceUnavailableException('LINE Login is not configured');

    let response: Response;
    try {
      response = await fetch('https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ServiceUnavailableException('LINE verification is unavailable');
    }
    if (response.status >= 500 || response.status === 429) throw new ServiceUnavailableException('LINE verification is unavailable');
    if (!response.ok) throw new UnauthorizedException('Invalid LINE ID token');
    const claims = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!claims || claims.iss !== 'https://access.line.me' || claims.aud !== channelId ||
        typeof claims.sub !== 'string' || !/^U[0-9a-f]{32}$/i.test(claims.sub) ||
        typeof claims.exp !== 'number' || claims.exp <= Date.now() / 1000) {
      throw new UnauthorizedException('Invalid LINE ID token');
    }
    return { userId: claims.sub, displayName: typeof claims.name === 'string' ? claims.name : undefined };
  }
}