/* eslint-disable @typescript-eslint/unbound-method */
import { BadRequestException, ConflictException } from '@nestjs/common';
import { AppointmentStatus, PaymentStatus, Prisma } from '@prisma/client';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import {
  AppointmentDatabaseClient,
  AppointmentRepository,
} from '../repositories/appointment.repository';
import { AppointmentValidator } from '../validators/appointment.validator';
import { DoctorAppointmentConsultationService } from './doctor-appointment-consultation.service';

describe('DoctorAppointmentConsultationService', () => {
  const tx = {} as AppointmentDatabaseClient;
  const anyDate = () => expect.any(Date) as unknown;
  const appointment = {
    id: 'appointment-1',
    doctorId: 'doctor-1',
    scheduledDate: new Date('2099-01-01T00:00:00.000Z'),
    slotStartTime: '09:00',
    slotEndTime: '09:15',
    status: AppointmentStatus.CONFIRMED,
    clinicalNotes: null,
    followUpRequired: false,
    followUpNotes: null,
    checkInAt: null,
    startedAt: null,
    completedAt: null,
    order: {
      id: 'order-1',
      paymentStatus: PaymentStatus.SUCCESS,
      netAmount: new Prisma.Decimal(500),
    },
  };

  let repository: jest.Mocked<AppointmentRepository>;
  let validator: jest.Mocked<AppointmentValidator>;
  let slotHelper: jest.Mocked<AppointmentSlotHelper>;
  let service: DoctorAppointmentConsultationService;

  beforeEach(() => {
    repository = {
      runSerializableTransaction: jest.fn(
        (
          operation: (database: AppointmentDatabaseClient) => Promise<unknown>,
        ) => operation(tx),
      ),
      findDoctorById: jest.fn().mockResolvedValue({ id: 'doctor-1' }),
      findDoctorAppointmentForManagement: jest
        .fn()
        .mockResolvedValue(appointment),
      updateDoctorAppointmentForDoctorView: jest.fn().mockResolvedValue({
        id: 'appointment-1',
        status: AppointmentStatus.IN_PROGRESS,
      }),
    } as unknown as jest.Mocked<AppointmentRepository>;

    validator = {
      normalizeRequiredString: jest.fn((value?: string) => value?.trim() ?? ''),
      normalizeOptionalString: jest.fn(
        (value?: string) => value?.trim() || null,
      ),
      assertDoctorCanAccessAppointments: jest.fn(),
    } as unknown as jest.Mocked<AppointmentValidator>;

    slotHelper = {
      hasSlotStarted: jest.fn().mockReturnValue(true),
    } as unknown as jest.Mocked<AppointmentSlotHelper>;

    service = new DoctorAppointmentConsultationService(
      repository,
      validator,
      slotHelper,
    );
  });

  it('marks a confirmed appointment as in progress after the slot starts', async () => {
    await service.markAppointmentInProgress('doctor-1', 'appointment-1');

    expect(repository.findDoctorById).toHaveBeenCalledWith(tx, 'doctor-1');
    expect(validator.assertDoctorCanAccessAppointments).toHaveBeenCalledWith({
      id: 'doctor-1',
    });
    expect(repository.findDoctorAppointmentForManagement).toHaveBeenCalledWith(
      tx,
      'appointment-1',
      'doctor-1',
    );
    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).toHaveBeenCalledWith(
      tx,
      'appointment-1',
      expect.objectContaining({
        status: AppointmentStatus.IN_PROGRESS,
        startedAt: anyDate(),
        completedAt: null,
      }),
    );
  });

  it('rejects starting a paid appointment while payment is pending', async () => {
    repository.findDoctorAppointmentForManagement.mockResolvedValue({
      ...appointment,
      status: AppointmentStatus.SCHEDULED,
      order: {
        ...appointment.order,
        paymentStatus: PaymentStatus.PENDING,
      },
    });

    await expect(
      service.markAppointmentInProgress('doctor-1', 'appointment-1'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).not.toHaveBeenCalled();
  });

  it('allows starting a waived appointment after the slot starts', async () => {
    repository.findDoctorAppointmentForManagement.mockResolvedValue({
      ...appointment,
      status: AppointmentStatus.SCHEDULED,
      order: {
        ...appointment.order,
        paymentStatus: PaymentStatus.WAIVED,
        netAmount: new Prisma.Decimal(0),
      },
    });

    await service.markAppointmentInProgress('doctor-1', 'appointment-1');

    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).toHaveBeenCalledWith(
      tx,
      'appointment-1',
      expect.objectContaining({
        status: AppointmentStatus.IN_PROGRESS,
      }),
    );
  });

  it('rejects starting an appointment before the slot starts', async () => {
    slotHelper.hasSlotStarted.mockReturnValue(false);

    await expect(
      service.markAppointmentInProgress('doctor-1', 'appointment-1'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).not.toHaveBeenCalled();
  });

  it('marks a confirmed appointment as completed and backfills startedAt', async () => {
    await service.markAppointmentCompleted('doctor-1', 'appointment-1');

    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).toHaveBeenCalledWith(
      tx,
      'appointment-1',
      expect.objectContaining({
        status: AppointmentStatus.COMPLETED,
        startedAt: anyDate(),
        completedAt: anyDate(),
      }),
    );
  });

  it('rejects completing a paid appointment while payment is pending', async () => {
    repository.findDoctorAppointmentForManagement.mockResolvedValue({
      ...appointment,
      status: AppointmentStatus.IN_PROGRESS,
      startedAt: new Date('2099-01-01T09:00:00.000Z'),
      order: {
        ...appointment.order,
        paymentStatus: PaymentStatus.PENDING,
      },
    });

    await expect(
      service.markAppointmentCompleted('doctor-1', 'appointment-1'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).not.toHaveBeenCalled();
  });

  it('rejects empty follow-up notes when follow-up is required', async () => {
    await expect(
      service.updateFollowUp('doctor-1', 'appointment-1', {
        followUpRequired: true,
        followUpNotes: '   ',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).not.toHaveBeenCalled();
  });

  it('rejects clinical notes updates before consultation starts', async () => {
    repository.findDoctorAppointmentForManagement.mockResolvedValue({
      ...appointment,
      status: AppointmentStatus.CONFIRMED,
    });

    await expect(
      service.updateClinicalNotes('doctor-1', 'appointment-1', {
        clinicalNotes: 'Patient reports symptom relief.',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      repository.updateDoctorAppointmentForDoctorView,
    ).not.toHaveBeenCalled();
  });
});
