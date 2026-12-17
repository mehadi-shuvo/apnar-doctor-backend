/* eslint-disable @typescript-eslint/no-require-imports */
const { PERMISSION_KEYS } =
  require('../../../../scripts/permission-keys.cjs') as {
    PERMISSION_KEYS: string[];
  };

const { seedPermissions } =
  require('../../../../scripts/seed-permissions.cjs') as {
    seedPermissions: (prisma: unknown) => Promise<void>;
  };
import { ALL_PERMISSIONS } from '../permissions.constants';

describe('permission seed', () => {
  it('stays synchronized with the type-safe application constants', () => {
    expect([...PERMISSION_KEYS].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it('is idempotent and never deletes existing permissions', async () => {
    const prisma = {
      permission: { upsert: jest.fn().mockResolvedValue({}) },
    };
    await seedPermissions(prisma);
    await seedPermissions(prisma);
    expect(prisma.permission.upsert).toHaveBeenCalledTimes(
      ALL_PERMISSIONS.length * 2,
    );
    expect(prisma).not.toHaveProperty('permission.deleteMany');
  });
});
