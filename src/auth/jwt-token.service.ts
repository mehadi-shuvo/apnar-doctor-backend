import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { Account, AccountRole } from '@prisma/client';
import { AccessTokenPayload } from './types/jwt-payload.type';

@Injectable()
export class JwtTokenService {
  constructor(private readonly configService: ConfigService) {}

  signAccessToken(account: Pick<Account, 'id' | 'role'>, sessionId: string) {
    const secret = this.getAccessTokenSecret();
    const now = Math.floor(Date.now() / 1000);
    const expiresInSeconds = this.getAccessTokenTtlSeconds();
    const header = this.base64UrlEncode({
      alg: 'HS256',
      typ: 'JWT',
    });
    const payload = this.base64UrlEncode({
      sub: account.id,
      role: account.role,
      sessionId,
      iat: now,
      exp: now + expiresInSeconds,
    });
    const signature = this.sign(`${header}.${payload}`, secret);

    return {
      accessToken: `${header}.${payload}.${signature}`,
      expiresInSeconds,
    };
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    const secret = this.getAccessTokenSecret();
    const [header, payload, signature] = token.split('.');

    if (!header || !payload || !signature) {
      throw new Error('Malformed token');
    }

    const expectedSignature = this.sign(`${header}.${payload}`, secret);
    const expectedBuffer = Buffer.from(expectedSignature);
    const signatureBuffer = Buffer.from(signature);

    if (
      expectedBuffer.length !== signatureBuffer.length ||
      !timingSafeEqual(expectedBuffer, signatureBuffer)
    ) {
      throw new Error('Invalid token signature');
    }

    const decoded = this.decodePayload(payload);
    const now = Math.floor(Date.now() / 1000);

    if (decoded.exp <= now) {
      throw new Error('Token expired');
    }

    return decoded;
  }

  getAccessTokenTtlSeconds(): number {
    return this.getNumberConfig('JWT_ACCESS_EXPIRES_IN_SECONDS', 15 * 60);
  }

  private getAccessTokenSecret(): string {
    const secret = this.configService.get<string>('JWT_ACCESS_SECRET');

    if (!secret) {
      throw new InternalServerErrorException(
        'JWT access token secret is not configured',
      );
    }

    return secret;
  }

  private decodePayload(payload: string): AccessTokenPayload {
    const decoded: unknown = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    );

    if (!this.isAccessTokenPayload(decoded)) {
      throw new Error('Invalid token payload');
    }

    return decoded;
  }

  private isAccessTokenPayload(value: unknown): value is AccessTokenPayload {
    if (!value || typeof value !== 'object') {
      return false;
    }

    const payload = value as Record<string, unknown>;

    return (
      typeof payload.sub === 'string' &&
      this.isAccountRole(payload.role) &&
      typeof payload.sessionId === 'string' &&
      typeof payload.iat === 'number' &&
      typeof payload.exp === 'number'
    );
  }

  private isAccountRole(value: unknown): value is AccountRole {
    return (
      value === AccountRole.PATIENT ||
      value === AccountRole.ADMIN ||
      value === AccountRole.DOCTOR ||
      value === AccountRole.DIAGNOSTIC_STAFF
    );
  }

  private getNumberConfig(key: string, fallback: number): number {
    const value = this.configService.get<string | number>(key);
    const parsed =
      typeof value === 'number' ? value : value ? Number(value) : fallback;

    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  private sign(value: string, secret: string): string {
    return createHmac('sha256', secret).update(value).digest('base64url');
  }

  private base64UrlEncode(payload: Record<string, unknown>): string {
    return Buffer.from(JSON.stringify(payload)).toString('base64url');
  }
}
