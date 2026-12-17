ALTER TABLE "DoctorSchedule"
ADD COLUMN "isDeleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "deletedAt" TIMESTAMP(3);

ALTER TABLE "DoctorScheduleOverride"
ADD COLUMN "isDeleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "deletedAt" TIMESTAMP(3);

DROP INDEX IF EXISTS "DoctorSchedule_doctorId_dayOfWeek_startTime_effectiveFrom_key";
DROP INDEX IF EXISTS "DoctorScheduleOverride_doctorId_overrideDate_key";

CREATE UNIQUE INDEX "DoctorSchedule_active_unique_key"
ON "DoctorSchedule" (
  "doctorId",
  "dayOfWeek",
  "startTime",
  COALESCE("effectiveFrom", TIMESTAMP '1970-01-01 00:00:00')
)
WHERE "isDeleted" = false AND "deletedAt" IS NULL;

CREATE UNIQUE INDEX "DoctorScheduleOverride_active_unique_key"
ON "DoctorScheduleOverride" ("doctorId", "overrideDate")
WHERE "isDeleted" = false AND "deletedAt" IS NULL;
