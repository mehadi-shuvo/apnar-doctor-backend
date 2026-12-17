-- Normalize duplicated auth state into Account.

-- CreateEnum
CREATE TYPE "AccountRole" AS ENUM ('PATIENT', 'ADMIN', 'DOCTOR', 'DIAGNOSTIC_STAFF');

-- Guard against auth identifiers that cannot be unique in Account.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT lower("email") AS value FROM "Patient" WHERE "email" IS NOT NULL
      UNION ALL
      SELECT lower("email") AS value FROM "Admin" WHERE "email" IS NOT NULL
      UNION ALL
      SELECT lower("email") AS value FROM "Doctor" WHERE "email" IS NOT NULL
      UNION ALL
      SELECT lower("email") AS value FROM "DiagnosticStaff" WHERE "email" IS NOT NULL
    ) auth_email
    GROUP BY value
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot normalize auth: duplicate email exists across role tables';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT "mobileNumber" AS value FROM "Patient" WHERE "mobileNumber" IS NOT NULL
      UNION ALL
      SELECT "mobileNumber" AS value FROM "Admin" WHERE "mobileNumber" IS NOT NULL
      UNION ALL
      SELECT "mobileNumber" AS value FROM "Doctor" WHERE "mobileNumber" IS NOT NULL
      UNION ALL
      SELECT "mobileNumber" AS value FROM "DiagnosticStaff" WHERE "mobileNumber" IS NOT NULL
    ) auth_mobile
    GROUP BY value
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot normalize auth: duplicate mobileNumber exists across role tables';
  END IF;
END $$;

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "mobileNumber" TEXT,
    "passwordHash" TEXT,
    "role" "AccountRole" NOT NULL,
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "preferredLang" "Language" NOT NULL DEFAULT 'EN',
    "fcmTokens" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isMobileVerified" BOOLEAN NOT NULL DEFAULT false,
    "isEmailVerified" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "role" "AccountRole" NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "deviceInfo" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Patient" ADD COLUMN "accountId" TEXT;
ALTER TABLE "Admin" ADD COLUMN "accountId" TEXT;
ALTER TABLE "Doctor" ADD COLUMN "accountId" TEXT;
ALTER TABLE "DiagnosticStaff" ADD COLUMN "accountId" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "accountId" TEXT;
ALTER TABLE "SocialLogin" ADD COLUMN "accountId" TEXT;
ALTER TABLE "Otp" ADD COLUMN "accountId" TEXT;

INSERT INTO "Account" (
  "id",
  "email",
  "mobileNumber",
  "passwordHash",
  "role",
  "status",
  "preferredLang",
  "fcmTokens",
  "isMobileVerified",
  "isEmailVerified",
  "lastLoginAt",
  "createdAt",
  "updatedAt",
  "deletedAt"
)
SELECT
  'patient_' || "id",
  lower("email"),
  "mobileNumber",
  "passwordHash",
  'PATIENT'::"AccountRole",
  "status",
  "preferredLang",
  "fcmTokens",
  "isMobileVerified",
  "isEmailVerified",
  "lastLoginAt",
  "createdAt",
  "updatedAt",
  "deletedAt"
FROM "Patient";

INSERT INTO "Account" (
  "id",
  "email",
  "mobileNumber",
  "passwordHash",
  "role",
  "status",
  "preferredLang",
  "fcmTokens",
  "createdAt",
  "updatedAt",
  "deletedAt"
)
SELECT
  'admin_' || "id",
  lower("email"),
  "mobileNumber",
  "passwordHash",
  'ADMIN'::"AccountRole",
  "status",
  'EN'::"Language",
  ARRAY[]::TEXT[],
  "createdAt",
  "updatedAt",
  "deletedAt"
FROM "Admin";

INSERT INTO "Account" (
  "id",
  "email",
  "mobileNumber",
  "passwordHash",
  "role",
  "status",
  "preferredLang",
  "fcmTokens",
  "createdAt",
  "updatedAt",
  "deletedAt"
)
SELECT
  'doctor_' || "id",
  lower("email"),
  "mobileNumber",
  "passwordHash",
  'DOCTOR'::"AccountRole",
  CASE WHEN "status" = 'ACTIVE' THEN 'ACTIVE'::"AccountStatus" ELSE 'SUSPENDED'::"AccountStatus" END,
  "preferredLang",
  "fcmTokens",
  "createdAt",
  "updatedAt",
  "deletedAt"
FROM "Doctor";

INSERT INTO "Account" (
  "id",
  "email",
  "mobileNumber",
  "passwordHash",
  "role",
  "status",
  "preferredLang",
  "fcmTokens",
  "createdAt",
  "updatedAt",
  "deletedAt"
)
SELECT
  'diagnostic_staff_' || "id",
  lower("email"),
  "mobileNumber",
  "passwordHash",
  'DIAGNOSTIC_STAFF'::"AccountRole",
  "status",
  'EN'::"Language",
  "fcmTokens",
  "createdAt",
  "updatedAt",
  "deletedAt"
FROM "DiagnosticStaff";

UPDATE "Patient" SET "accountId" = 'patient_' || "id";
UPDATE "Admin" SET "accountId" = 'admin_' || "id";
UPDATE "Doctor" SET "accountId" = 'doctor_' || "id";
UPDATE "DiagnosticStaff" SET "accountId" = 'diagnostic_staff_' || "id";

INSERT INTO "Session" (
  "id",
  "accountId",
  "role",
  "refreshToken",
  "deviceInfo",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
)
SELECT
  'patient_session_' || "id",
  'patient_' || "patientId",
  'PATIENT'::"AccountRole",
  "refreshToken",
  "deviceInfo",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
FROM "PatientSession";

INSERT INTO "Session" (
  "id",
  "accountId",
  "role",
  "refreshToken",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
)
SELECT
  'admin_session_' || "id",
  'admin_' || "adminId",
  'ADMIN'::"AccountRole",
  "refreshToken",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
FROM "AdminSession";

INSERT INTO "Session" (
  "id",
  "accountId",
  "role",
  "refreshToken",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
)
SELECT
  'doctor_session_' || "id",
  'doctor_' || "doctorId",
  'DOCTOR'::"AccountRole",
  "refreshToken",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
FROM "DoctorSession";

INSERT INTO "Session" (
  "id",
  "accountId",
  "role",
  "refreshToken",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
)
SELECT
  'diagnostic_staff_session_' || "id",
  'diagnostic_staff_' || "staffId",
  'DIAGNOSTIC_STAFF'::"AccountRole",
  "refreshToken",
  "ipAddress",
  "expiresAt",
  "createdAt",
  "revokedAt"
FROM "DiagnosticStaffSession";

UPDATE "SocialLogin"
SET "accountId" = 'patient_' || "patientId";

UPDATE "Otp"
SET "accountId" = CASE WHEN "patientId" IS NULL THEN NULL ELSE 'patient_' || "patientId" END;

UPDATE "AuditLog"
SET "accountId" = CASE
  WHEN "actorType" = 'PATIENT' THEN 'patient_' || "actorId"
  WHEN "actorType" = 'ADMIN' THEN 'admin_' || "actorId"
  WHEN "actorType" = 'DOCTOR' THEN 'doctor_' || "actorId"
  WHEN "actorType" = 'DIAGNOSTIC_STAFF' THEN 'diagnostic_staff_' || "actorId"
  ELSE NULL
END;

ALTER TABLE "Patient" ALTER COLUMN "accountId" SET NOT NULL;
ALTER TABLE "Admin" ALTER COLUMN "accountId" SET NOT NULL;
ALTER TABLE "Doctor" ALTER COLUMN "accountId" SET NOT NULL;
ALTER TABLE "DiagnosticStaff" ALTER COLUMN "accountId" SET NOT NULL;
ALTER TABLE "SocialLogin" ALTER COLUMN "accountId" SET NOT NULL;

-- Drop old foreign keys before removing duplicated auth columns/tables.
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "audit_patient_actor";
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "audit_admin_actor";
ALTER TABLE "SocialLogin" DROP CONSTRAINT IF EXISTS "SocialLogin_patientId_fkey";
ALTER TABLE "Otp" DROP CONSTRAINT IF EXISTS "Otp_patientId_fkey";

DROP TABLE "PatientSession";
DROP TABLE "AdminSession";
DROP TABLE "DoctorSession";
DROP TABLE "DiagnosticStaffSession";

ALTER TABLE "SocialLogin" DROP COLUMN "patientId";
ALTER TABLE "Otp" DROP COLUMN "patientId";

ALTER TABLE "Patient"
  DROP COLUMN "mobileNumber",
  DROP COLUMN "email",
  DROP COLUMN "passwordHash",
  DROP COLUMN "status",
  DROP COLUMN "isMobileVerified",
  DROP COLUMN "isEmailVerified",
  DROP COLUMN "preferredLang",
  DROP COLUMN "fcmTokens",
  DROP COLUMN "lastLoginAt";

ALTER TABLE "Admin"
  DROP COLUMN "email",
  DROP COLUMN "mobileNumber",
  DROP COLUMN "passwordHash",
  DROP COLUMN "status";

ALTER TABLE "Doctor"
  RENAME COLUMN "status" TO "availabilityStatus";

ALTER TABLE "Doctor"
  DROP COLUMN "email",
  DROP COLUMN "mobileNumber",
  DROP COLUMN "passwordHash",
  DROP COLUMN "preferredLang",
  DROP COLUMN "fcmTokens";

ALTER TABLE "DiagnosticStaff"
  DROP COLUMN "email",
  DROP COLUMN "mobileNumber",
  DROP COLUMN "passwordHash",
  DROP COLUMN "status",
  DROP COLUMN "fcmTokens";

-- CreateIndex
CREATE UNIQUE INDEX "Account_email_key" ON "Account"("email");
CREATE UNIQUE INDEX "Account_mobileNumber_key" ON "Account"("mobileNumber");
CREATE INDEX "Account_email_idx" ON "Account"("email");
CREATE INDEX "Account_mobileNumber_idx" ON "Account"("mobileNumber");
CREATE INDEX "Account_role_status_idx" ON "Account"("role", "status");

CREATE UNIQUE INDEX "Session_refreshToken_key" ON "Session"("refreshToken");
CREATE UNIQUE INDEX "Session_accountId_role_refreshToken_key" ON "Session"("accountId", "role", "refreshToken");
CREATE INDEX "Session_accountId_role_idx" ON "Session"("accountId", "role");

CREATE UNIQUE INDEX "Patient_accountId_key" ON "Patient"("accountId");
CREATE INDEX "Patient_accountId_idx" ON "Patient"("accountId");

CREATE UNIQUE INDEX "Admin_accountId_key" ON "Admin"("accountId");
CREATE INDEX "Admin_accountId_idx" ON "Admin"("accountId");

CREATE UNIQUE INDEX "Doctor_accountId_key" ON "Doctor"("accountId");
CREATE INDEX "Doctor_accountId_idx" ON "Doctor"("accountId");
CREATE INDEX "Doctor_availabilityStatus_idx" ON "Doctor"("availabilityStatus");

CREATE UNIQUE INDEX "DiagnosticStaff_accountId_key" ON "DiagnosticStaff"("accountId");
CREATE INDEX "DiagnosticStaff_accountId_idx" ON "DiagnosticStaff"("accountId");

CREATE INDEX "SocialLogin_accountId_idx" ON "SocialLogin"("accountId");
CREATE INDEX "Otp_accountId_idx" ON "Otp"("accountId");
CREATE INDEX "AuditLog_accountId_idx" ON "AuditLog"("accountId");

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Admin" ADD CONSTRAINT "Admin_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiagnosticStaff" ADD CONSTRAINT "DiagnosticStaff_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialLogin" ADD CONSTRAINT "SocialLogin_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Otp" ADD CONSTRAINT "Otp_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
