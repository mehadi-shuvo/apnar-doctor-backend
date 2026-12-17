/* eslint-disable @typescript-eslint/unbound-method */
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  AppointmentStatus,
  OrderStatus,
  PaymentStatus,
  Prisma,
  RefundStatus,
} from '@prisma/client';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import {
  AppointmentDatabaseClient,
  AppointmentRepository,
} from '../repositories/appointment.repository';
import { AppointmentValidator } from '../validators/appointment.validator';
import { AppointmentQueryService } from './appointment-query.service';
import { PatientAppointmentManagementService } from './patient-appointment-management.service';

describe('PatientAppointmentManagementService', () => {
  const tx = {} as AppointmentDatabaseClient;
  const futureDate = new Date('2099-01-01T00:00:00.000Z');
  const appointment = {
    id: 'appointment-1',
    doctorId: 'doctor-1',
    patientId: 'patient-1',
    dependentId: null,
    scheduledDate: futureDate,
    slotStartTime: '09:00',
    slotEndTime: '09:15',
    status: AppointmentStatus.CONFIRMED,
    checkInAt: null,
    startedAt: null,
    order: {
      id: 'order-1',
      status: OrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.SUCCESS,
      netAmount: new Prisma.Decimal(500),
      refunds: [],
    },
    doctor: {
      fullNameEn: 'Example Doctor',
    },
  };

  let repository: jest.Mocked<AppointmentRepository>;
  let validator: jest.Mocked<AppointmentValidator>;
  let queryService: jest.Mocked<AppointmentQueryService>;
  let service: PatientAppointmentManagementService;

  beforeEach(() => {
    repository = {
      runSerializableTransaction: jest.fn(
        (
          operation: (database: AppointmentDatabaseClient) => Promise<unknown>,
        ) => operation(tx),
      ),
      findPatientById: jest.fn().mockResolvedValue({ id: 'patient-1' }),
      findPatientAppointmentForMutation: jest
        .fn()
        .mockResolvedValue(appointment),
      cancelOrder: jest.fn().mockResolvedValue({}),
      cancelAppointment: jest.fn().mockResolvedValue({ id: 'appointment-1' }),
      createRefundRequest: jest.fn().mockResolvedValue({
        id: 'refund-1',
        amount: new Prisma.Decimal(500),
        reason: 'Appointment cancellation: Plans changed',
        status: RefundStatus.REQUESTED,
        requestedAt: new Date(),
      }),
      createNotification: jest.fn().mockResolvedValue({}),
      findDuplicateActiveAppointment: jest.fn().mockResolvedValue(null),
      countActiveAppointmentsInSlot: jest.fn().mockResolvedValue(0),
      rescheduleAppointment: jest
        .fn()
        .mockResolvedValue({ id: 'appointment-1' }),
    } as unknown as jest.Mocked<AppointmentRepository>;

    validator = {
      normalizeRequiredString: jest.fn((value?: string) => value?.trim() ?? ''),
      normalizeOptionalString: jest.fn(
        (value?: string) => value?.trim() || null,
      ),
      parseDateOnly: jest.fn(
        (value?: string) => new Date(`${value ?? '2099-01-02'}T00:00:00.000Z`),
      ),
      assertActivePatient: jest.fn(),
    } as unknown as jest.Mocked<AppointmentValidator>;

    queryService = {
      getSlotContext: jest.fn().mockResolvedValue({
        doctor: {},
        override: null,
        slots: [
          {
            scheduleId: 'schedule-1',
            startTime: '10:00',
            endTime: '10:15',
            durationMinutes: 15,
            maxPatients: 2,
            roomLocationEn: '101',
            roomLocationBn: null,
          },
        ],
      }),
    } as unknown as jest.Mocked<AppointmentQueryService>;

    service = new PatientAppointmentManagementService(
      repository,
      validator,
      new AppointmentSlotHelper(),
      queryService,
    );
  });

  it('cancels the appointment and creates a refund request for a paid order', async () => {
    const result = await service.cancelAppointment('appointment-1', {
      patientId: 'patient-1',
      reason: 'Plans changed',
    });

    expect(repository.cancelOrder).toHaveBeenCalledWith(
      tx,
      'order-1',
      'Plans changed',
      expect.any(Date),
    );
    expect(repository.cancelAppointment).toHaveBeenCalledWith(
      tx,
      'appointment-1',
      'Plans changed',
    );
    expect(repository.createRefundRequest).toHaveBeenCalledWith(tx, {
      orderId: 'order-1',
      patientId: 'patient-1',
      amount: appointment.order.netAmount,
      reason: 'Appointment cancellation: Plans changed',
    });
    expect(repository.createNotification).toHaveBeenCalled();
    expect(result.refund).toMatchObject({ id: 'refund-1' });
  });

  it('rejects rescheduling to the current date and slot', async () => {
    validator.parseDateOnly.mockReturnValue(futureDate);

    await expect(
      service.rescheduleAppointment('appointment-1', {
        patientId: 'patient-1',
        scheduledDate: '2099-01-01',
        slotStartTime: '09:00',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(repository.rescheduleAppointment).not.toHaveBeenCalled();
  });

  it('rejects rescheduling when the requested slot is full', async () => {
    repository.countActiveAppointmentsInSlot.mockResolvedValue(2);

    await expect(
      service.rescheduleAppointment('appointment-1', {
        patientId: 'patient-1',
        scheduledDate: '2099-01-02',
        slotStartTime: '10:00',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(repository.countActiveAppointmentsInSlot).toHaveBeenCalledWith(
      tx,
      'doctor-1',
      new Date('2099-01-02T00:00:00.000Z'),
      '10:00',
      'appointment-1',
    );
    expect(repository.rescheduleAppointment).not.toHaveBeenCalled();
  });
});
