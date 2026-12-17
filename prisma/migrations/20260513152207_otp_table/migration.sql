-- Backfill existing OTP rows before enforcing NOT NULL constraints.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- AlterTable
ALTER TABLE "Otp"
ADD COLUMN     "codeHash" TEXT,
ADD COLUMN     "ipAddress" TEXT,
ADD COLUMN     "maxAttempts" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "resendAfter" TIMESTAMP(3),
ADD COLUMN     "userAgent" TEXT;

UPDATE "Otp"
SET
  "codeHash" = encode(digest("code", 'sha256'), 'hex'),
  "resendAfter" = "createdAt" + interval '60 seconds'
WHERE "codeHash" IS NULL
   OR "resendAfter" IS NULL;

ALTER TABLE "Otp"
ALTER COLUMN "codeHash" SET NOT NULL,
ALTER COLUMN "resendAfter" SET NOT NULL,
DROP COLUMN "code";
