ALTER TABLE "Account"
ADD COLUMN "passwordChangedAt" TIMESTAMP(3),
ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
