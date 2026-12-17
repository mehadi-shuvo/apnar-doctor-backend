#!/usr/bin/env node

require('dotenv/config');

const bcrypt = require('bcrypt');
const { PrismaPg } = require('@prisma/adapter-pg');
const {
  AccountRole,
  AccountStatus,
  AdminRole,
  PrismaClient,
} = require('@prisma/client');
const { PERMISSION_KEYS } = require('./permission-keys.cjs');

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;

function readOption(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((argument) => argument.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);

  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requireOption(name) {
  const value = readOption(name)?.trim();
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing required option: --${name}`);
  }
  return value;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  const email = requireOption('email').toLowerCase();
  const password = requireOption('password');
  const fullNameEn = requireOption('name');

  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Invalid email address');
  if (fullNameEn.length > 150)
    throw new Error('Name must be at most 150 characters');
  if (
    password.length < 8 ||
    password.length > 128 ||
    !PASSWORD_PATTERN.test(password)
  ) {
    throw new Error(
      'Password must be 8-128 characters and contain uppercase, lowercase, number, and special characters',
    );
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    const existingAdminCount = await prisma.account.count({
      where: { role: AccountRole.ADMIN },
    });
    if (existingAdminCount > 0) {
      throw new Error(
        'Bootstrap refused: an Admin account already exists. Create additional Admins through the protected Admin API.',
      );
    }

    const existingEmail = await prisma.account.findUnique({ where: { email } });
    if (existingEmail)
      throw new Error('An account with this email already exists');

    const passwordHash = await bcrypt.hash(password, 12);
    const account = await prisma.$transaction(async (tx) => {
      for (const key of PERMISSION_KEYS) {
        await tx.permission.upsert({
          where: { key },
          update: {},
          create: { key },
        });
      }

      const permissions = await tx.permission.findMany({
        where: { key: { in: PERMISSION_KEYS } },
        select: { id: true },
      });
      return tx.account.create({
        data: {
          email,
          passwordHash,
          role: AccountRole.ADMIN,
          status: AccountStatus.ACTIVE,
          isEmailVerified: true,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          admin: {
            create: {
              fullNameEn,
              role: AdminRole.SUPER_ADMIN,
            },
          },
          permissions: {
            create: permissions.map(({ id: permissionId }) => ({
              permissionId,
            })),
          },
        },
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          admin: { select: { id: true, fullNameEn: true, role: true } },
          permissions: { select: { permission: { select: { key: true } } } },
        },
      });
    });

    process.stdout.write(
      `Bootstrap Admin created successfully:\n${JSON.stringify(account, null, 2)}\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Failed to bootstrap Admin: ${message}\n`);
  process.exitCode = 1;
});
