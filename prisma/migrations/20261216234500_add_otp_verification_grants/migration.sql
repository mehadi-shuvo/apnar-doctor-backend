-- Preserve existing challenge hashes as explicitly unsupported legacy values.
ALTER TABLE "Otp"
ADD COLUMN "hashAlgorithm" TEXT NOT NULL DEFAULT 'LEGACY_SHA256';

-- Opaque proof emitted after a challenge is successfully consumed.
CREATE TABLE "OtpVerificationGrant" (
    "id" TEXT NOT NULL,
    "otpId" TEXT NOT NULL,
    "accountId" TEXT,
    "target" TEXT NOT NULL,
    "purpose" "OtpPurpose" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OtpVerificationGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OtpVerificationGrant_otpId_key" ON "OtpVerificationGrant"("otpId");
CREATE UNIQUE INDEX "OtpVerificationGrant_tokenHash_key" ON "OtpVerificationGrant"("tokenHash");
CREATE INDEX "OtpVerificationGrant_accountId_purpose_idx" ON "OtpVerificationGrant"("accountId", "purpose");
CREATE INDEX "OtpVerificationGrant_target_purpose_idx" ON "OtpVerificationGrant"("target", "purpose");
CREATE INDEX "OtpVerificationGrant_expiresAt_idx" ON "OtpVerificationGrant"("expiresAt");

ALTER TABLE "OtpVerificationGrant"
ADD CONSTRAINT "OtpVerificationGrant_otpId_fkey"
FOREIGN KEY ("otpId") REFERENCES "Otp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OtpVerificationGrant"
ADD CONSTRAINT "OtpVerificationGrant_accountId_fkey"
FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
