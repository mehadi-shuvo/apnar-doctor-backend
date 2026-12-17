#!/usr/bin/env node

require('dotenv/config');

const bcrypt = require('bcrypt');
const readline = require('readline');
const { Writable } = require('stream');
const { PrismaPg } = require('@prisma/adapter-pg');
const {
  AccountRole,
  AccountStatus,
  PrismaClient,
} = require('@prisma/client');

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;
const PASSWORD_HASH_ROUNDS = 12;
const LOCAL_DATABASE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);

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

function assertLocalDevelopmentEnvironment(environment = process.env) {
  if (environment.NODE_ENV !== 'development') {
    throw new Error('Password reset is allowed only when NODE_ENV=development');
  }

  if (!process.argv.includes('--allow-local-development')) {
    throw new Error('Missing required safety flag: --allow-local-development');
  }

  const connectionString = environment.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  let databaseUrl;
  try {
    databaseUrl = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL is invalid');
  }

  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
    throw new Error('DATABASE_URL must use a PostgreSQL protocol');
  }

  if (!LOCAL_DATABASE_HOSTS.has(databaseUrl.hostname)) {
    throw new Error('Database host is not an approved local development host');
  }

  const databaseName = databaseUrl.pathname.replace(/^\//, '');
  const approvedDatabaseName = environment.POSTGRES_DB || 'nest_db';
  if (!databaseName || databaseName !== approvedDatabaseName) {
    throw new Error('Database name is not the approved local development database');
  }

  return { connectionString, databaseName };
}

function assertPasswordPolicy(password) {
  if (
    password.length < 8 ||
    password.length > 128 ||
    !PASSWORD_PATTERN.test(password)
  ) {
    throw new Error(
      'Password must be 8-128 characters and contain uppercase, lowercase, number, and special characters',
    );
  }
}

function promptHidden(label) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return Promise.reject(
      new Error('Password reset requires an interactive terminal'),
    );
  }

  return new Promise((resolve, reject) => {
    const output = new Writable({
      write(chunk, _encoding, callback) {
        if (!output.muted) process.stdout.write(chunk);
        callback();
      },
    });
    output.muted = false;
    const terminal = readline.createInterface({
      input: process.stdin,
      output,
      terminal: true,
    });

    terminal.question(label, (answer) => {
      output.muted = false;
      process.stdout.write('\n');
      terminal.close();
      resolve(answer);
    });
    output.muted = true;
    terminal.on('SIGINT', () => {
      terminal.close();
      reject(new Error('Password reset cancelled'));
    });
  });
}

async function assertConnectedDatabase(prisma, expectedDatabaseName) {
  const rows = await prisma.$queryRawUnsafe(
    'SELECT current_database() AS database_name',
  );
  const actualDatabaseName = rows?.[0]?.database_name;
  if (actualDatabaseName !== expectedDatabaseName) {
    throw new Error('Connected database is not the approved local development database');
  }
}

async function resetAdminPassword({ prisma, email, password, databaseName }) {
  assertPasswordPolicy(password);
  await assertConnectedDatabase(prisma, databaseName);

  const account = await prisma.account.findUnique({
    where: { email },
    include: { admin: true },
  });

  if (!account) throw new Error('Admin account not found');
  if (account.role !== AccountRole.ADMIN) {
    throw new Error('Target account is not an Admin account');
  }
  if (account.status !== AccountStatus.ACTIVE || account.deletedAt) {
    throw new Error('Target Admin account is not active');
  }
  if (!account.admin || account.admin.deletedAt) {
    throw new Error('Target Admin profile is not active');
  }

  const passwordHash = await bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
  await prisma.account.update({
    where: { id: account.id },
    data: { passwordHash },
  });
}

async function main() {
  if (process.argv.some((argument) => argument === '--password' || argument.startsWith('--password='))) {
    throw new Error('Passwords must not be supplied through command-line arguments');
  }

  const { connectionString, databaseName } = assertLocalDevelopmentEnvironment();
  const email = requireOption('email').toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Invalid email address');

  const password = await promptHidden('New password: ');
  const confirmation = await promptHidden('Confirm new password: ');
  if (password !== confirmation) throw new Error('Password confirmation does not match');

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    await resetAdminPassword({ prisma, email, password, databaseName });
    process.stdout.write('Admin password reset completed successfully.\n');
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Admin password reset failed: ${message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  assertLocalDevelopmentEnvironment,
  assertPasswordPolicy,
  resetAdminPassword,
};
