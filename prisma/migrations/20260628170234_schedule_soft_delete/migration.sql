-- CreateIndex
CREATE INDEX "DoctorSchedule_doctorId_dayOfWeek_isDeleted_idx" ON "DoctorSchedule"("doctorId", "dayOfWeek", "isDeleted");

-- CreateIndex
CREATE INDEX "DoctorScheduleOverride_doctorId_overrideDate_isDeleted_idx" ON "DoctorScheduleOverride"("doctorId", "overrideDate", "isDeleted");
