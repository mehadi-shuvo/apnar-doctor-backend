#!/usr/bin/env node

require('dotenv/config');

const bcrypt = require('bcrypt');
const { PrismaPg } = require('@prisma/adapter-pg');
const { AccountRole, AccountStatus, PrismaClient } = require('@prisma/client');
const { PERMISSION_KEYS } = require('./permission-keys.cjs');

function requireOption(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((argument) => argument.startsWith(prefix));
  const index = process.argv.indexOf(`--${name}`);
  const value = inline
    ? inline.slice(prefix.length)
    : index >= 0
      ? process.argv[index + 1]
      : undefined;
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing required option: --${name}`);
  }
  return value.trim();
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const email = requireOption('email').toLowerCase();
  const password = requireOption('password');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    await prisma.$transaction(async (tx) => {
      const existingManager = await tx.accountPermission.findFirst({
        where: {
          permission: { key: 'system_user.permission.manage' },
          account: {
            role: AccountRole.ADMIN,
            status: AccountStatus.ACTIVE,
            deletedAt: null,
            admin: { is: { deletedAt: null } },
          },
        },
        select: { id: true },
      });
      if (existingManager) {
        throw new Error(
          'Recovery refused: an active permission manager already exists',
        );
      }

      const account = await tx.account.findUnique({
        where: { email },
        include: { admin: true },
      });
      if (
        !account ||
        account.role !== AccountRole.ADMIN ||
        account.status !== AccountStatus.ACTIVE ||
        account.deletedAt ||
        !account.admin ||
        account.admin.deletedAt ||
        !account.passwordHash ||
        !(await bcrypt.compare(password, account.passwordHash))
      ) {
        throw new Error(
          'Valid active bootstrap Admin credentials are required',
        );
      }

      for (const key of PERMISSION_KEYS) {
        const permission = await tx.permission.upsert({
          where: { key },
          update: {},
          create: { key },
          select: { id: true },
        });
        await tx.accountPermission.upsert({
          where: {
            accountId_permissionId: {
              accountId: account.id,
              permissionId: permission.id,
            },
          },
          update: {},
          create: { accountId: account.id, permissionId: permission.id },
        });
      }
    });
    process.stdout.write('Bootstrap Admin permissions granted successfully.\n');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Failed to grant bootstrap permissions: ${message}\n`);
  process.exitCode = 1;
});
