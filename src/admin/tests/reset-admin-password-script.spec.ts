import bcrypt from 'bcrypt';
import { AccountRole, AccountStatus } from '@prisma/client';

// The recovery script is CommonJS so it can run before Nest application startup.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const recoveryScript = require('../../../scripts/reset-admin-password.cjs') as {
  assertLocalDevelopmentEnvironment: (environment: NodeJS.ProcessEnv) => void;
  resetAdminPassword: (input: {
    prisma: {
      $queryRawUnsafe: jest.Mock;
      account: { findUnique: jest.Mock; update: jest.Mock };
    };
    email: string;
    password: string;
    databaseName: string;
  }) => Promise<void>;
};
const { assertLocalDevelopmentEnvironment, resetAdminPassword } =
  recoveryScript;

type ResetAccount = {
  id: string;
  role: AccountRole;
  status: AccountStatus;
  deletedAt: Date | null;
  admin: { id: string; deletedAt: Date | null } | null;
};

const activeAdmin: ResetAccount = {
  id: 'admin-account-1',
  role: AccountRole.ADMIN,
  status: AccountStatus.ACTIVE,
  deletedAt: null,
  admin: { id: 'admin-profile-1', deletedAt: null },
};

describe('development Admin password reset script', () => {
  const originalArgv = process.argv;

  beforeEach(() => {
    process.argv = [...originalArgv, '--allow-local-development'];
  });

  afterEach(() => {
    process.argv = originalArgv;
  });

  it('updates only the password hash for an active Admin', async () => {
    const prisma = createPrisma(activeAdmin);

    await resetAdminPassword({
      prisma,
      email: 'admin@example.test',
      password: 'NewPassword123!',
      databaseName: 'reset_test_db',
    });

    expect(prisma.account.update).toHaveBeenCalledTimes(1);
    await expect(
      bcrypt.compare('NewPassword123!', prisma.state.passwordHash as string),
    ).resolves.toBe(true);
  });

  it('rejects unknown, non-Admin, and inactive targets without updating', async () => {
    await expect(
      resetAdminPassword({
        prisma: createPrisma(null),
        email: 'missing@example.test',
        password: 'NewPassword123!',
        databaseName: 'reset_test_db',
      }),
    ).rejects.toThrow('Admin account not found');

    const nonAdminPrisma = createPrisma({
      ...activeAdmin,
      role: AccountRole.DOCTOR,
    });
    await expect(
      resetAdminPassword({
        prisma: nonAdminPrisma,
        email: 'doctor@example.test',
        password: 'NewPassword123!',
        databaseName: 'reset_test_db',
      }),
    ).rejects.toThrow('not an Admin');
    expect(nonAdminPrisma.account.update).not.toHaveBeenCalled();

    const inactivePrisma = createPrisma({
      ...activeAdmin,
      status: AccountStatus.SUSPENDED,
    });
    await expect(
      resetAdminPassword({
        prisma: inactivePrisma,
        email: 'inactive@example.test',
        password: 'NewPassword123!',
        databaseName: 'reset_test_db',
      }),
    ).rejects.toThrow('not active');
    expect(inactivePrisma.account.update).not.toHaveBeenCalled();
  });

  it('rejects an inactive Admin profile without updating', async () => {
    const prisma = createPrisma({
      ...activeAdmin,
      admin: { id: 'admin-profile-1', deletedAt: new Date() },
    });

    await expect(
      resetAdminPassword({
        prisma,
        email: 'inactive-profile@example.test',
        password: 'NewPassword123!',
        databaseName: 'reset_test_db',
      }),
    ).rejects.toThrow('profile is not active');
    expect(prisma.account.update).not.toHaveBeenCalled();
  });

  it.each(['production', 'staging'])('rejects %s environments', (nodeEnv) => {
    expect(() =>
      assertLocalDevelopmentEnvironment({
        NODE_ENV: nodeEnv,
        DATABASE_URL: 'postgresql://localhost/reset_test_db',
        POSTGRES_DB: 'reset_test_db',
      }),
    ).toThrow('NODE_ENV=development');
  });
});

function createPrisma(account: ResetAccount | null) {
  const state: { passwordHash: string | null } = { passwordHash: null };
  return {
    state,
    $queryRawUnsafe: jest
      .fn()
      .mockResolvedValue([{ database_name: 'reset_test_db' }]),
    account: {
      findUnique: jest.fn().mockResolvedValue(account),
      update: jest.fn(({ data }: { data: { passwordHash: string } }) => {
        state.passwordHash = data.passwordHash;
      }),
    },
  };
}
