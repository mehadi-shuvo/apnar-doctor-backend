import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountRole, OtpPurpose } from '@prisma/client';
import { createHmac } from 'crypto';
import { FirebaseAuthService } from '../common/services/firebase-auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { JwtTokenService } from './jwt-token.service';

const OTP_SECRET = 'test-otp-hmac-secret-with-at-least-thirty-two-characters';
const target = '+8801712345678';
const accountId = 'patient-account-1';

const hashOtp = (code: string) =>
  createHmac('sha256', OTP_SECRET)
    .update(
      `otp:v1\u0000PASSWORD_RESET\u0000${accountId}\u0000${target}\u0000${code}`,
    )
    .digest('base64url');

describe('AuthService OTP verification grants', () => {
  let otpFindFirst: jest.Mock;
  let otpUpdateMany: jest.Mock;
  let transactionOtpUpdateMany: jest.Mock;
  let transactionGrantCreate: jest.Mock;
  let grantUpdateMany: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    otpFindFirst = jest.fn();
    otpUpdateMany = jest.fn();
    transactionOtpUpdateMany = jest.fn();
    transactionGrantCreate = jest.fn().mockResolvedValue({ id: 'grant-1' });
    grantUpdateMany = jest.fn();

    const prisma = {
      account: {
        findFirst: jest.fn().mockResolvedValue({
          id: accountId,
          email: null,
          mobileNumber: target,
          role: AccountRole.PATIENT,
        }),
      },
      otp: { findFirst: otpFindFirst, updateMany: otpUpdateMany },
      otpVerificationGrant: { updateMany: grantUpdateMany },
      $transaction: jest.fn(
        async (
          callback: (tx: {
            otp: { updateMany: jest.Mock };
            otpVerificationGrant: { create: jest.Mock };
            account: { update: jest.Mock };
          }) => Promise<unknown>,
        ) =>
          callback({
            otp: { updateMany: transactionOtpUpdateMany },
            otpVerificationGrant: { create: transactionGrantCreate },
            account: { update: jest.fn().mockResolvedValue({}) },
          }),
      ),
    } as unknown as PrismaService;

    service = new AuthService(
      prisma,
      {} as FirebaseAuthService,
      {
        get: jest.fn((key: string) =>
          key === 'OTP_HMAC_SECRET' ? OTP_SECRET : undefined,
        ),
      } as unknown as ConfigService,
      {} as JwtTokenService,
    );
  });

  it.each([
    ['expired', { expiresAt: new Date(Date.now() - 1), attempts: 0 }],
    ['exhausted', { expiresAt: new Date(Date.now() + 60_000), attempts: 5 }],
  ])(
    'rejects a $name challenge without creating a grant',
    async (_name, state) => {
      otpFindFirst.mockResolvedValue(challenge(state));

      await expect(verify()).rejects.toBeInstanceOf(BadRequestException);
      expect(transactionGrantCreate).not.toHaveBeenCalled();
    },
  );

  it('increments an invalid challenge attempt atomically and issues no grant', async () => {
    otpFindFirst.mockResolvedValue(challenge({ codeHash: hashOtp('000000') }));
    otpUpdateMany.mockResolvedValue({ count: 1 });

    await expect(verify()).rejects.toBeInstanceOf(BadRequestException);
    expect(otpUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { attempts: { increment: 1 } } }),
    );
    expect(transactionGrantCreate).not.toHaveBeenCalled();
  });

  it('rejects a challenge when the requested identity does not match its account', async () => {
    const prismaAccountFindFirst = (
      service as unknown as {
        PrismaClient: { account: { findFirst: jest.Mock } };
      }
    ).PrismaClient.account.findFirst;
    prismaAccountFindFirst.mockResolvedValueOnce({
      id: accountId,
      email: null,
      mobileNumber: '+8801812345678',
      role: AccountRole.PATIENT,
    });

    await expect(verify()).rejects.toBeInstanceOf(BadRequestException);
    expect(transactionGrantCreate).not.toHaveBeenCalled();
  });

  it('allows only one concurrent verification to consume the same challenge', async () => {
    otpFindFirst.mockResolvedValue(challenge());
    transactionOtpUpdateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const results = await Promise.allSettled([verify(), verify()]);

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(transactionGrantCreate).toHaveBeenCalledTimes(1);
  });

  it('consumes an opaque grant once with bound identity and purpose', async () => {
    grantUpdateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const transaction = {
      otpVerificationGrant: { updateMany: grantUpdateMany },
    } as never;

    await expect(
      service.consumeOtpVerificationGrant(transaction, {
        verificationGrant: 'opaque-grant-token',
        target,
        purpose: OtpPurpose.PASSWORD_RESET,
        accountId,
      }),
    ).resolves.toBe(true);
    await expect(
      service.consumeOtpVerificationGrant(transaction, {
        verificationGrant: 'opaque-grant-token',
        target,
        purpose: OtpPurpose.PASSWORD_RESET,
        accountId,
      }),
    ).resolves.toBe(false);
  });

  function verify() {
    return service.verifyOtp({
      target,
      code: '123456',
      purpose: OtpPurpose.PASSWORD_RESET,
      accountId,
    });
  }
});

function challenge(
  overrides: Partial<{
    codeHash: string;
    expiresAt: Date;
    attempts: number;
  }> = {},
) {
  return {
    id: 'otp-1',
    codeHash: hashOtp('123456'),
    expiresAt: new Date(Date.now() + 60_000),
    attempts: 0,
    maxAttempts: 5,
    ...overrides,
  };
}
