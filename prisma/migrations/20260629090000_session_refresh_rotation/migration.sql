-- Session refresh-token rotation and platform-aware sessions.

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('WEB', 'MOBILE');

-- Drop old Session constraints/indexes that referenced raw refresh tokens or role.
ALTER TABLE "Session" DROP CONSTRAINT IF EXISTS "Session_refreshToken_key";
ALTER TABLE "Session" DROP CONSTRAINT IF EXISTS "Session_accountId_role_refreshToken_key";
DROP INDEX IF EXISTS "Session_accountId_role_idx";

-- Existing raw refresh tokens cannot be safely reused once the application
-- expects hashes. Revoke old sessions during the shape migration.
UPDATE "Session"
SET "revokedAt" = COALESCE("revokedAt", CURRENT_TIMESTAMP);

ALTER TABLE "Session"
  RENAME COLUMN "refreshToken" TO "refreshTokenHash";

UPDATE "Session"
SET "refreshTokenHash" = 'legacy-revoked-' || "id";

ALTER TABLE "Session"
  ADD COLUMN "platform" "Platform" NOT NULL DEFAULT 'WEB',
  ADD COLUMN "deviceId" TEXT,
  ADD COLUMN "userAgent" TEXT,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Session"
SET "userAgent" = "deviceInfo"
WHERE "deviceInfo" IS NOT NULL;

ALTER TABLE "Session" DROP COLUMN IF EXISTS "deviceInfo";
ALTER TABLE "Session" DROP COLUMN IF EXISTS "role";
ALTER TABLE "Session" ALTER COLUMN "platform" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "Session_accountId_idx" ON "Session"("accountId");
CREATE INDEX "Session_refreshTokenHash_idx" ON "Session"("refreshTokenHash");
