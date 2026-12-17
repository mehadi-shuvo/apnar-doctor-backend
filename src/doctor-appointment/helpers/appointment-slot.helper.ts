import { BadRequestException, Injectable } from '@nestjs/common';
import { DayOfWeek } from '@prisma/client';
import {
  AppointmentSlot,
  AvailableAppointmentSlot,
  DoctorScheduleForBooking,
  DoctorScheduleOverrideForBooking,
} from '../types/doctor-appointment.type';

const BANGLADESH_UTC_OFFSET_MINUTES = 6 * 60;

@Injectable()
export class AppointmentSlotHelper {
  buildSlots(
    schedules: DoctorScheduleForBooking[],
    override: DoctorScheduleOverrideForBooking | null,
    scheduledDate: Date,
  ): AppointmentSlot[] {
    const slots: AppointmentSlot[] = [];
    const overrideStart = override?.customStartTime
      ? this.timeToMinutes(override.customStartTime)
      : null;
    const overrideEnd = override?.customEndTime
      ? this.timeToMinutes(override.customEndTime)
      : null;

    for (const schedule of schedules) {
      const scheduleStart = this.timeToMinutes(schedule.startTime);
      const scheduleEnd = this.timeToMinutes(schedule.endTime);
      const windowStart =
        overrideStart === null
          ? scheduleStart
          : Math.max(scheduleStart, overrideStart);
      const windowEnd =
        overrideEnd === null ? scheduleEnd : Math.min(scheduleEnd, overrideEnd);
      const stepMinutes = schedule.slotDurationMin + schedule.bufferMinutes;

      for (
        let slotStart = windowStart;
        slotStart + schedule.slotDurationMin <= windowEnd;
        slotStart += stepMinutes
      ) {
        if (this.isSlotInPast(scheduledDate, slotStart)) {
          continue;
        }

        slots.push({
          scheduleId: schedule.id,
          startTime: this.minutesToTime(slotStart),
          endTime: this.minutesToTime(slotStart + schedule.slotDurationMin),
          durationMinutes: schedule.slotDurationMin,
          maxPatients: schedule.maxPatientsPerSlot,
          roomLocationEn: schedule.locationRoomEn,
          roomLocationBn: schedule.locationRoomBn,
        });
      }
    }

    return slots.sort((left, right) =>
      left.startTime.localeCompare(right.startTime),
    );
  }

  addAvailability(
    slots: AppointmentSlot[],
    bookedByStartTime: ReadonlyMap<string, number>,
  ): AvailableAppointmentSlot[] {
    return slots.map((slot) => {
      const bookedPatients = bookedByStartTime.get(slot.startTime) ?? 0;

      return {
        ...slot,
        bookedPatients,
        remainingCapacity: Math.max(slot.maxPatients - bookedPatients, 0),
      };
    });
  }

  isScheduleEffectiveOnDate(
    schedule: DoctorScheduleForBooking,
    scheduledDate: Date,
  ): boolean {
    const date = this.toDateOnlyString(scheduledDate);
    const effectiveFrom = schedule.effectiveFrom
      ? this.toDateOnlyString(schedule.effectiveFrom)
      : null;
    const effectiveTo = schedule.effectiveTo
      ? this.toDateOnlyString(schedule.effectiveTo)
      : null;

    return (
      (!effectiveFrom || effectiveFrom <= date) &&
      (!effectiveTo || effectiveTo >= date)
    );
  }

  ensureDateIsNotPast(scheduledDate: Date): void {
    if (this.toDateOnlyString(scheduledDate) < this.getBangladeshDateOnly()) {
      throw new BadRequestException('Appointment date cannot be in the past');
    }
  }

  getBangladeshToday(): Date {
    return new Date(`${this.getBangladeshDateOnly()}T00:00:00.000Z`);
  }

  hasSlotStarted(scheduledDate: Date, slotStartTime: string): boolean {
    const bangladeshNow = this.getBangladeshNow();
    const appointmentDate = this.toDateOnlyString(scheduledDate);
    const currentDate = this.toDateOnlyString(bangladeshNow);

    if (appointmentDate !== currentDate) {
      return appointmentDate < currentDate;
    }

    const currentMinutes =
      bangladeshNow.getUTCHours() * 60 + bangladeshNow.getUTCMinutes();

    return this.timeToMinutes(slotStartTime) <= currentMinutes;
  }

  getDayOfWeek(date: Date): DayOfWeek {
    const days: DayOfWeek[] = [
      DayOfWeek.SUNDAY,
      DayOfWeek.MONDAY,
      DayOfWeek.TUESDAY,
      DayOfWeek.WEDNESDAY,
      DayOfWeek.THURSDAY,
      DayOfWeek.FRIDAY,
      DayOfWeek.SATURDAY,
    ];

    return days[date.getUTCDay()];
  }

  toDateOnlyString(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private isSlotInPast(scheduledDate: Date, slotStartMinutes: number): boolean {
    const bangladeshNow = this.getBangladeshNow();

    if (
      this.toDateOnlyString(scheduledDate) !==
      this.toDateOnlyString(bangladeshNow)
    ) {
      return false;
    }

    const currentMinutes =
      bangladeshNow.getUTCHours() * 60 + bangladeshNow.getUTCMinutes();

    return slotStartMinutes <= currentMinutes;
  }

  private getBangladeshNow(): Date {
    return new Date(Date.now() + BANGLADESH_UTC_OFFSET_MINUTES * 60 * 1000);
  }

  private getBangladeshDateOnly(): string {
    return this.toDateOnlyString(this.getBangladeshNow());
  }

  private timeToMinutes(time: string): number {
    const [hours, minutes] = time.split(':').map(Number);

    return hours * 60 + minutes;
  }

  private minutesToTime(totalMinutes: number): string {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    return `${hours.toString().padStart(2, '0')}:${minutes
      .toString()
      .padStart(2, '0')}`;
  }
}
