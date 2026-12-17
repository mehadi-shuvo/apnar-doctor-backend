import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AccountRole,
  AccountStatus,
  AdminRole,
  Language,
  Prisma,
} from '@prisma/client';
import bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminProfileService } from '../services/admin-profile.service';

describe('AdminProfileService', () => {
  let accountFindUnique: jest.Mock;
  let accountUpdate: jest.Mock;
  let adminUpdate: jest.Mock;
  let sessionUpdateMany: jest.Mock;
  let transaction: jest.Mock;
  let capturedAccountUpdate: unknown;
  let service: AdminProfileService;

  beforeEach(() => {
    accountFindUnique = jest.fn();
    capturedAccountUpdate = undefined;
    accountUpdate = jest.fn((input: unknown) => {
      capturedAccountUpdate = input;
      return Promise.resolve({});
    });
    adminUpdate = jest.fn();
    sessionUpdateMany = jest.fn();
    const tx = {
      account: { findUnique: accountFindUnique, update: accountUpdate },
      admin: { update: adminUpdate },
      session: { updateMany: sessionUpdateMany },
    };
    transaction = jest.fn((operation: (client: typeof tx) => unknown) =>
      operation(tx),
    );
    service = new AdminProfileService({
      account: { findUnique: accountFindUnique },
      $transaction: transaction,
    } as unknown as PrismaService);
  });

  it('returns the authenticated Admin profile without sensitive fields', async () => {
    accountFindUnique.mockResolvedValue(createProfile());

    const result = await service.getOwnProfile('account-1');

    expect(result.id).toBe('account-1');
    expect(result.admin.fullNameEn).toBe('Admin User');
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('deletedAt');
    expect(result.admin).not.toHaveProperty('deletedAt');
  });

  it('updates only allowed Account and Admin profile fields', async () => {
    accountFindUnique
      .mockResolvedValueOnce(createProfile())
      .mockResolvedValueOnce(
        createProfile({
          email: 'updated@example.com',
          admin: { ...createProfile().admin, fullNameEn: 'Updated Admin' },
        }),
      );

    const result = await service.updateOwnProfile('account-1', {
      email: ' Updated@Example.com ',
      mobileNumber: '01712345678',
      preferredLang: Language.BN,
      fullNameEn: ' Updated Admin ',
    });

    expect(accountUpdate).toHaveBeenCalledWith({
      where: { id: 'account-1' },
      data: {
        email: 'updated@example.com',
        mobileNumber: '+8801712345678',
        preferredLang: Language.BN,
      },
    });
    expect(adminUpdate).toHaveBeenCalledWith({
      where: { accountId: 'account-1' },
      data: { fullNameEn: 'Updated Admin' },
    });
    expect(result).not.toHaveProperty('passwordHash');
  });

  it.each([
    ['email', 'Email is already registered'],
    ['mobileNumber', 'Mobile number is already registered'],
  ])('maps duplicate %s to conflict', async (field, message) => {
    accountFindUnique.mockResolvedValue(createProfile());
    transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '7.8.0',
        meta: { target: [field] },
      }),
    );

    await expect(
      service.updateOwnProfile('account-1', {
        [field]: field === 'email' ? 'used@example.com' : '+8801712345678',
      }),
    ).rejects.toThrow(new ConflictException(message));
  });

  it('changes the password, clears mustChangePassword, and revokes other sessions', async () => {
    const oldHash = await bcrypt.hash('CurrentPassword123!', 4);
    accountFindUnique.mockResolvedValue(
      createAccount({ passwordHash: oldHash }),
    );
    sessionUpdateMany.mockResolvedValue({ count: 2 });

    const result = await service.changePassword(
      'account-1',
      'session-current',
      {
        currentPassword: 'CurrentPassword123!',
        newPassword: 'DifferentPassword456!',
      },
    );

    const update = capturedAccountUpdate as {
      data: {
        passwordHash: string;
        mustChangePassword: boolean;
        passwordChangedAt: Date;
      };
    };
    expect(
      await bcrypt.compare('DifferentPassword456!', update.data.passwordHash),
    ).toBe(true);
    expect(update.data.mustChangePassword).toBe(false);
    expect(update.data.passwordChangedAt).toBeInstanceOf(Date);
    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: {
        accountId: 'account-1',
        id: { not: 'session-current' },
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) as Date },
    });
    expect(result).toEqual(
      expect.objectContaining({
        currentSessionRetained: true,
        revokedOtherSessions: 2,
      }),
    );
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('rejects an invalid current password with a generic unauthorized response', async () => {
    const oldHash = await bcrypt.hash('CurrentPassword123!', 4);
    accountFindUnique.mockResolvedValue(
      createAccount({ passwordHash: oldHash }),
    );

    await expect(
      service.changePassword('account-1', 'session-current', {
        currentPassword: 'WrongPassword123!',
        newPassword: 'DifferentPassword456!',
      }),
    ).rejects.toThrow(
      new UnauthorizedException('Current credentials are invalid'),
    );
  });

  it('rejects reuse of the current password', async () => {
    const oldHash = await bcrypt.hash('CurrentPassword123!', 4);
    accountFindUnique.mockResolvedValue(
      createAccount({ passwordHash: oldHash }),
    );

    await expect(
      service.changePassword('account-1', 'session-current', {
        currentPassword: 'CurrentPassword123!',
        newPassword: 'CurrentPassword123!',
      }),
    ).rejects.toThrow(
      new BadRequestException(
        'New password must be different from the current password',
      ),
    );
  });
});

function createProfile(overrides: Record<string, unknown> = {}) {
  return {
    id: 'account-1',
    email: 'admin@example.com',
    mobileNumber: '+8801712345678',
    role: AccountRole.ADMIN,
    status: AccountStatus.ACTIVE,
    preferredLang: Language.EN,
    isMobileVerified: true,
    isEmailVerified: true,
    lastLoginAt: null,
    passwordChangedAt: null,
    mustChangePassword: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    admin: {
      id: 'admin-1',
      employeeId: 'EMP-1',
      fullNameEn: 'Admin User',
      fullNameBn: null,
      role: AdminRole.OPERATIONS_ADMIN,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      deletedAt: null,
    },
    ...overrides,
  };
}

function createAccount(overrides: Record<string, unknown> = {}) {
  return {
    ...createProfile(),
    passwordHash: null,
    ...overrides,
  };
}
