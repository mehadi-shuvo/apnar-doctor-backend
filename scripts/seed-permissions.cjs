#!/usr/bin/env node

require('dotenv/config');

const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');
const { PERMISSION_KEYS } = require('./permission-keys.cjs');

async function seedPermissions(prisma) {
  for (const key of PERMISSION_KEYS) {
    await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { key },
    });
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    await seedPermissions(prisma);
    process.stdout.write(`Seeded ${PERMISSION_KEYS.length} permissions.\n`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Failed to seed permissions: ${message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { seedPermissions };
