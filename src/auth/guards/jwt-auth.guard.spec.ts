import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import {
  Account,
  AccountRole,
  AccountStatus,
  Platform,
  Session,
} from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtTokenService } from '../jwt-token.service';
import { AuthRequestUser } from '../types/auth-request-user.type';
import { JwtAuthGuard } from './jwt-auth.guard';

type RequestWithOptionalUser = Request & {
  user?: AuthRequestUser;
};

const activeAccount: Account = {
  id: 'account-1',
  email: 'admin@example.com',
  mobileNumber: null,
  passwordHash: null,
  passwordChangedAt: null,
  mustChangePassword: false,
  role: AccountRole.ADMIN,
  status: AccountStatus.ACTIVE,
  preferredLang: 'EN',
  fcmTokens: [],
  isMobileVerified: false,
  isEmailVerified: true,
  lastLoginAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  deletedAt: null,
};

const activeSession: Session & { account: Account } = {
  id: 'session-1',
  accountId: activeAccount.id,
  refreshTokenHash: 'refresh-token-hash',
  platform: Platform.WEB,
  deviceId: null,
  userAgent: null,
  ipAddress: null,
  expiresAt: new Date('2099-01-01T00:00:00.000Z'),
  revokedAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  account: activeAccount,
};

describe('JwtAuthGuard', () => {
  let findUnique: jest.Mock;
  let verifyAccessToken: jest.Mock;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    findUnique = jest.fn();
    verifyAccessToken = jest.fn().mockReturnValue({
      sub: activeAccount.id,
      role: activeAccount.role,
      sessionId: activeSession.id,
      iat: 1,
      exp: 9999999999,
    });

    const prisma = {
      session: {
        findUnique,
      },
    } as unknown as PrismaService;
    const jwtTokenService = {
      verifyAccessToken,
    } as unknown as JwtTokenService;

    guard = new JwtAuthGuard(prisma, jwtTokenService);
  });

  it('returns 401 when bearer token is missing', async () => {
    const request = createRequest();

    await expect(
      guard.canActivate(createContext(request)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns 401 when the access token is invalid', async () => {
    verifyAccessToken.mockImplementation(() => {
      throw new Error('invalid token');
    });
    const request = createRequest('Bearer invalid-token');

    await expect(
      guard.canActivate(createContext(request)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rethrows unexpected session lookup errors instead of converting them to 401', async () => {
    const databaseError = new Error('database temporarily unavailable');
    findUnique.mockRejectedValue(databaseError);
    const request = createRequest('Bearer valid-token');

    await expect(guard.canActivate(createContext(request))).rejects.toBe(
      databaseError,
    );
  });

  it('returns 401 when the session is revoked', async () => {
    findUnique.mockResolvedValue({
      ...activeSession,
      revokedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const request = createRequest('Bearer valid-token');

    await expect(
      guard.canActivate(createContext(request)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the validated user to the request', async () => {
    findUnique.mockResolvedValue(activeSession);
    const request = createRequest('Bearer valid-token');

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(request.user).toEqual({
      accountId: activeAccount.id,
      role: AccountRole.ADMIN,
      sessionId: activeSession.id,
      platform: Platform.WEB,
    });
  });
});

function createRequest(authorization?: string): RequestWithOptionalUser {
  return {
    headers: authorization ? { authorization } : {},
  } as RequestWithOptionalUser;
}

function createContext(request: RequestWithOptionalUser): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as ExecutionContext;
}
