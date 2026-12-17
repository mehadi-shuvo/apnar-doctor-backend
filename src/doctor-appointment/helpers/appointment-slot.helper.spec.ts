import { AppointmentSlotHelper } from './appointment-slot.helper';
import { DoctorScheduleForBooking } from '../types/doctor-appointment.type';

describe('AppointmentSlotHelper', () => {
  const helper = new AppointmentSlotHelper();
  const schedule: DoctorScheduleForBooking = {
    id: 'schedule-1',
    startTime: '09:00',
    endTime: '10:00',
    slotDurationMin: 15,
    maxPatientsPerSlot: 2,
    bufferMinutes: 5,
    locationRoomEn: '101',
    locationRoomBn: null,
    effectiveFrom: null,
    effectiveTo: null,
  };

  it('builds slots using duration and buffer without overflowing the window', () => {
    const slots = helper.buildSlots(
      [schedule],
      null,
      new Date('2099-01-01T00:00:00.000Z'),
    );

    expect(
      slots.map(({ startTime, endTime }) => ({ startTime, endTime })),
    ).toEqual([
      { startTime: '09:00', endTime: '09:15' },
      { startTime: '09:20', endTime: '09:35' },
      { startTime: '09:40', endTime: '09:55' },
    ]);
  });

  it('clips recurring schedules to custom override hours', () => {
    const slots = helper.buildSlots(
      [schedule],
      {
        isUnavailable: false,
        customStartTime: '09:20',
        customEndTime: '09:50',
        reason: null,
      },
      new Date('2099-01-01T00:00:00.000Z'),
    );

    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({
      startTime: '09:20',
      endTime: '09:35',
    });
  });

  it('calculates remaining capacity without returning negative values', () => {
    const slots = helper.buildSlots(
      [schedule],
      null,
      new Date('2099-01-01T00:00:00.000Z'),
    );
    const availability = helper.addAvailability(
      slots,
      new Map([
        ['09:00', 1],
        ['09:20', 3],
      ]),
    );

    expect(availability[0]).toMatchObject({
      bookedPatients: 1,
      remainingCapacity: 1,
    });
    expect(availability[1]).toMatchObject({
      bookedPatients: 3,
      remainingCapacity: 0,
    });
  });

  it('detects whether a slot has started using Bangladesh time', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-06-23T04:00:00.000Z'));

    expect(helper.hasSlotStarted(new Date('2026-06-23'), '10:00')).toBe(true);
    expect(helper.hasSlotStarted(new Date('2026-06-23'), '10:01')).toBe(false);
    expect(helper.hasSlotStarted(new Date('2026-06-22'), '23:59')).toBe(true);
    expect(helper.hasSlotStarted(new Date('2026-06-24'), '00:00')).toBe(false);

    jest.useRealTimers();
  });
});
