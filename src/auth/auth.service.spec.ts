import {
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  Account,
  AccountRole,
  AccountStatus,
  Platform,
  Session,
} from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { FirebaseAuthService } from '../common/services/firebase-auth.service';
import { JwtTokenService } from './jwt-token.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

type LoginAccount = Account & {
  patient?: { id: string } | null;
  doctor?: { id: string } | null;
  admin?: { id: string } | null;
  diagnosticStaff?: { id: string } | null;
};

type AuthServicePrivate = {
  verifyPassword(password: string, passwordHash: string): Promise<boolean>;
  assertAccountCanAuthenticate(
    account: Pick<Account, 'deletedAt' | 'status'>,
  ): void;
  assertPlatformAllowed(role: AccountRole, platform: Platform): void;
  buildLoginResponse(
    account: LoginAccount,
    options: {
      platform: Platform;
      deviceId?: string;
      userAgent?: string;
      ipAddress?: string;
    },
  ): Promise<unknown>;
};

type RefreshSession = Session & { account: LoginAccount };

const REAL_PASSWORD_HASH =
  '$2b$12$Mso0bgnjKQH2BMv7CgxodORiCxlXccAjbnWIJax1UrtEyLcOclmEm';
const OLD_REFRESH_TOKEN = 'old-refresh-token';

describe('AuthService login', () => {
  let accountFindFirst: jest.Mock;
  let accountUpdate: jest.Mock;
  let sessionFindFirst: jest.Mock;
  let sessionUpdateMany: jest.Mock;
  let jwtTokenService: Pick<JwtTokenService, 'signAccessToken'>;
  let configService: Pick<ConfigService, 'get'>;
  let service: AuthService;
  let servicePrivate: AuthServicePrivate;

  beforeEach(() => {
    accountFindFirst = jest.fn();
    accountUpdate = jest.fn();
    sessionFindFirst = jest.fn();
    sessionUpdateMany = jest.fn();
    jwtTokenService = {
      signAccessToken: jest.fn().mockReturnValue({
        accessToken: 'access-token',
        expiresInSeconds: 900,
      }),
    };
    configService = {
      get: jest.fn(),
    };

    const prisma = {
      account: {
        findFirst: accountFindFirst,
        update: accountUpdate,
      },
      session: {
        findFirst: sessionFindFirst,
        updateMany: sessionUpdateMany,
      },
    } as unknown as PrismaService;

    service = new AuthService(
      prisma,
      {} as FirebaseAuthService,
      configService as ConfigService,
      jwtTokenService as JwtTokenService,
    );
    servicePrivate = service as unknown as AuthServicePrivate;
  });

  it('verifies the password path for an unknown identifier before returning the generic 401', async () => {
    accountFindFirst.mockResolvedValue(null);
    const verifyPassword = jest
      .spyOn(servicePrivate, 'verifyPassword')
      .mockResolvedValue(false);
    const assertAccountCanAuthenticate = jest.spyOn(
      servicePrivate,
      'assertAccountCanAuthenticate',
    );
    const assertPlatformAllowed = jest.spyOn(
      servicePrivate,
      'assertPlatformAllowed',
    );

    await expect(service.login(createLoginDto())).rejects.toThrow(
      new UnauthorizedException('Invalid identifier or password'),
    );

    expect(verifyPassword).toHaveBeenCalledWith(
      'wrong-password',
      expect.stringMatching(/^\$2b\$12\$/),
    );
    expect(assertAccountCanAuthenticate).not.toHaveBeenCalled();
    expect(assertPlatformAllowed).not.toHaveBeenCalled();
  });

  it('verifies the password path for an account without passwordHash before returning the generic 401', async () => {
    accountFindFirst.mockResolvedValue(createAccount({ passwordHash: null }));
    const verifyPassword = jest
      .spyOn(servicePrivate, 'verifyPassword')
      .mockResolvedValue(true);

    await expect(service.login(createLoginDto())).rejects.toThrow(
      new UnauthorizedException('Invalid identifier or password'),
    );

    expect(verifyPassword).toHaveBeenCalledWith(
      'wrong-password',
      expect.stringMatching(/^\$2b\$12\$/),
    );
  });

  it('verifies a real password-backed account before returning the same generic 401 for a wrong password', async () => {
    accountFindFirst.mockResolvedValue(createAccount());
    const verifyPassword = jest
      .spyOn(servicePrivate, 'verifyPassword')
      .mockResolvedValue(false);
    const assertAccountCanAuthenticate = jest.spyOn(
      servicePrivate,
      'assertAccountCanAuthenticate',
    );
    const assertPlatformAllowed = jest.spyOn(
      servicePrivate,
      'assertPlatformAllowed',
    );

    await expect(service.login(createLoginDto())).rejects.toThrow(
      new UnauthorizedException('Invalid identifier or password'),
    );

    expect(verifyPassword).toHaveBeenCalledWith(
      'wrong-password',
      REAL_PASSWORD_HASH,
    );
    expect(assertAccountCanAuthenticate).not.toHaveBeenCalled();
    expect(assertPlatformAllowed).not.toHaveBeenCalled();
  });

  it('keeps status checks after successful password verification', async () => {
    accountFindFirst.mockResolvedValue(
      createAccount({ status: AccountStatus.SUSPENDED }),
    );
    jest.spyOn(servicePrivate, 'verifyPassword').mockResolvedValue(true);

    await expect(service.login(createLoginDto())).rejects.toThrow(
      new UnauthorizedException('This account is not active'),
    );
  });

  it('keeps platform checks after successful password verification', async () => {
    accountFindFirst.mockResolvedValue(
      createAccount({ role: AccountRole.PATIENT }),
    );
    jest.spyOn(servicePrivate, 'verifyPassword').mockResolvedValue(true);

    await expect(
      service.login(createLoginDto({ platform: Platform.WEB })),
    ).rejects.toThrow(
      new ForbiddenException('Patient accounts must use mobile login'),
    );
  });

  it('continues login for a valid account after successful password verification', async () => {
    const account = createAccount();
    const loginResponse = {
      account: { id: account.id },
      tokens: { accessToken: 'access-token' },
    };
    accountFindFirst.mockResolvedValue(account);
    accountUpdate.mockResolvedValue(account);
    jest.spyOn(servicePrivate, 'verifyPassword').mockResolvedValue(true);
    const buildLoginResponse = jest
      .spyOn(servicePrivate, 'buildLoginResponse')
      .mockResolvedValue(loginResponse);

    await expect(service.login(createLoginDto())).resolves.toBe(loginResponse);
    expect(accountUpdate).toHaveBeenCalledWith({
      where: { id: account.id },
      data: {
        lastLoginAt: expect.any(Date) as Date,
      },
    });
    expect(buildLoginResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        ...account,
        lastLoginAt: expect.any(Date) as Date,
      }),
      expect.objectContaining({ platform: Platform.WEB }),
    );
  });
});

describe('AuthService refresh', () => {
  let sessionFindFirst: jest.Mock;
  let sessionUpdateMany: jest.Mock;
  let jwtTokenService: Pick<JwtTokenService, 'signAccessToken'>;
  let service: AuthService;

  beforeEach(() => {
    sessionFindFirst = jest.fn();
    sessionUpdateMany = jest.fn();
    jwtTokenService = {
      signAccessToken: jest.fn().mockReturnValue({
        accessToken: 'access-token',
        expiresInSeconds: 900,
      }),
    };

    const prisma = {
      session: {
        findFirst: sessionFindFirst,
        updateMany: sessionUpdateMany,
      },
    } as unknown as PrismaService;
    const configService = {
      get: jest.fn(),
    } as unknown as ConfigService;

    service = new AuthService(
      prisma,
      {} as FirebaseAuthService,
      configService,
      jwtTokenService as JwtTokenService,
    );
  });

  it('allows only one concurrent refresh rotation for the same old token', async () => {
    const oldRefreshTokenHash = hashRefreshToken(OLD_REFRESH_TOKEN);
    const refreshSession = createRefreshSession({
      refreshTokenHash: oldRefreshTokenHash,
    });
    let storedRefreshTokenHash = oldRefreshTokenHash;
    let findFirstCalls = 0;
    let releaseFindFirst: () => void = () => undefined;
    const bothRequestsReadSession = new Promise<void>((resolve) => {
      releaseFindFirst = resolve;
    });

    sessionFindFirst.mockImplementation(() => {
      findFirstCalls += 1;

      if (findFirstCalls === 2) {
        releaseFindFirst();
      }

      return bothRequestsReadSession.then(() => ({
        ...refreshSession,
        refreshTokenHash: oldRefreshTokenHash,
      }));
    });

    sessionUpdateMany.mockImplementation(
      ({
        where,
        data,
      }: {
        where: { id: string; refreshTokenHash: string };
        data: { refreshTokenHash: string };
      }) => {
        if (
          where.id === refreshSession.id &&
          where.refreshTokenHash === storedRefreshTokenHash
        ) {
          storedRefreshTokenHash = data.refreshTokenHash;

          return Promise.resolve({ count: 1 });
        }

        return Promise.resolve({ count: 0 });
      },
    );

    const [firstResult, secondResult] = await Promise.allSettled([
      service.refresh(OLD_REFRESH_TOKEN),
      service.refresh(OLD_REFRESH_TOKEN),
    ]);
    const fulfilled = [firstResult, secondResult].filter(
      (
        result,
      ): result is PromiseFulfilledResult<
        Awaited<ReturnType<AuthService['refresh']>>
      > => result.status === 'fulfilled',
    );
    const rejected = [firstResult, secondResult].filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toEqual(
      new UnauthorizedException('Invalid or expired refresh token'),
    );
    expect(sessionUpdateMany).toHaveBeenCalledTimes(2);
    expect(sessionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: refreshSession.id,
          refreshTokenHash: oldRefreshTokenHash,
        },
      }),
    );

    const winningRefreshToken = fulfilled[0].value.tokens.refreshToken;

    expect(storedRefreshTokenHash).toBe(hashRefreshToken(winningRefreshToken));
  });
});

describe('AuthService authentication containment', () => {
  let accountFindUnique: jest.Mock;
  let accountUpdate: jest.Mock;
  let otpFindFirst: jest.Mock;
  let otpDeleteMany: jest.Mock;
  let otpCreate: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    accountFindUnique = jest.fn();
    accountUpdate = jest.fn();
    otpFindFirst = jest.fn();
    otpDeleteMany = jest.fn();
    otpCreate = jest.fn();

    const prisma = {
      account: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'patient-account-1',
          email: null,
          mobileNumber: '+8801712345678',
          role: AccountRole.PATIENT,
        }),
        findUnique: accountFindUnique,
        update: accountUpdate,
      },
      otp: {
        findFirst: otpFindFirst,
        deleteMany: otpDeleteMany,
        create: otpCreate,
      },
    } as unknown as PrismaService;

    service = new AuthService(
      prisma,
      {} as FirebaseAuthService,
      {
        get: jest.fn((key: string) =>
          key === 'OTP_HMAC_SECRET'
            ? 'test-otp-hmac-secret-with-at-least-thirty-two-characters'
            : undefined,
        ),
      } as unknown as ConfigService,
      {} as JwtTokenService,
    );
  });

  it('fails closed without reading or mutating an account for public password reset', async () => {
    await expect(
      service.patientPasswordReset({
        accountId: 'victim-account-id',
        accountRole: AccountRole.PATIENT,
        mobileNumber: '+8801712345678',
        NewPassword: 'AttackerControlledPassword123!',
      }),
    ).rejects.toEqual(
      new ServiceUnavailableException(
        'Password reset is temporarily unavailable. Please contact support.',
      ),
    );

    expect(accountFindUnique).not.toHaveBeenCalled();
    expect(accountUpdate).not.toHaveBeenCalled();
  });

  it('does not log or return a generated OTP', async () => {
    otpFindFirst.mockResolvedValue(null);
    otpDeleteMany.mockResolvedValue({ count: 0 });
    otpCreate.mockResolvedValue({ id: 'otp-1' });
    const log = jest.spyOn(console, 'log').mockImplementation();

    const result = await service.sendOtp({
      target: '+8801712345678',
      purpose: 'PASSWORD_RESET',
    });

    expect(log).not.toHaveBeenCalled();
    expect(result.data).not.toHaveProperty('otp');
    expect(result.data).toEqual({
      target: '+88017******78',
      expiresInSeconds: 300,
      resendAfterSeconds: 60,
    });
    expect(otpCreate).toHaveBeenCalledTimes(1);

    log.mockRestore();
  });
});

function createLoginDto(overrides: Partial<LoginDto> = {}): LoginDto {
  return {
    identifier: 'doctor@example.com',
    password: 'wrong-password',
    platform: Platform.WEB,
    ...overrides,
  };
}

function createAccount(overrides: Partial<LoginAccount> = {}): LoginAccount {
  return {
    id: 'account-1',
    email: 'doctor@example.com',
    mobileNumber: null,
    passwordHash: REAL_PASSWORD_HASH,
    passwordChangedAt: null,
    mustChangePassword: false,
    role: AccountRole.DOCTOR,
    status: AccountStatus.ACTIVE,
    preferredLang: 'EN',
    fcmTokens: [],
    isMobileVerified: false,
    isEmailVerified: true,
    lastLoginAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    patient: null,
    doctor: { id: 'doctor-1' },
    admin: null,
    diagnosticStaff: null,
    ...overrides,
  };
}

function createRefreshSession(
  overrides: Partial<RefreshSession> = {},
): RefreshSession {
  const account = createAccount();

  return {
    id: 'session-1',
    accountId: account.id,
    refreshTokenHash: hashRefreshToken(OLD_REFRESH_TOKEN),
    platform: Platform.WEB,
    deviceId: null,
    userAgent: null,
    ipAddress: null,
    expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    revokedAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    account,
    ...overrides,
  };
}

function hashRefreshToken(refreshToken: string): string {
  return createHash('sha256').update(refreshToken).digest('hex');
}
