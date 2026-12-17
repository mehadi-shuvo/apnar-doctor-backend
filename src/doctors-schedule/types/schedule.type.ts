import { DayOfWeek } from '@prisma/client';

export type NormalizedSchedule = {
  id?: string;
  adminAccountId: string;
  doctorId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  slotDurationMin: number;
  maxPatientsPerSlot: number;
  bufferMinutes: number;
  locationRoomEn: string | null;
  locationRoomBn: string | null;
  isActive: boolean;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
};

export type DoctorScheduleRecord = {
  id: string;
  doctorId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  slotDurationMin: number;
  maxPatientsPerSlot: number;
  bufferMinutes: number;
  locationRoomEn: string | null;
  locationRoomBn: string | null;
  isActive: boolean;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
};

export type ScheduleAppointment = {
  id: string;
  scheduledDate: Date;
  slotStartTime: string;
  slotEndTime: string;
};

export type NormalizedScheduleOverride = {
  adminAccountId: string;
  doctorId: string;
  overrideDate: Date;
  isUnavailable: boolean;
  customStartTime: string | null;
  customEndTime: string | null;
  customStartMinutes: number | null;
  customEndMinutes: number | null;
  reason: string | null;
};

export type DoctorScheduleOverrideRecord = {
  id: string;
  doctorId: string;
  overrideDate: Date;
  isUnavailable: boolean;
  customStartTime: string | null;
  customEndTime: string | null;
  reason: string | null;
};
