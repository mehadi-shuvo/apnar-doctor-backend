import { NotFoundException } from '@nestjs/common';
import { AppointmentBookingService } from './appointment-booking.service';
import { AppointmentRepository } from '../repositories/appointment.repository';
import { AppointmentValidator } from '../validators/appointment.validator';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import { AppointmentQueryService } from './appointment-query.service';

describe('AppointmentBookingService identity integrity', () => {
  let repository: Record<string, jest.Mock>;
  let validator: Record<string, jest.Mock>;
  let slotHelper: Record<string, jest.Mock>;
  let queryService: Record<string, jest.Mock>;
  let service: AppointmentBookingService;

  const booking = {
    patientId: 'patient-1',
    doctorId: 'doctor-1',
    dependentId: 'dependent-1',
    scheduledDate: new Date('2099-01-15T00:00:00.000Z'),
    slotStartTime: '10:00',
    chiefComplaint: null,
  };

  beforeEach(() => {
    repository = {
      runSerializableTransaction: jest.fn(async (operation) => operation({})),
      findPatientById: jest.fn().mockResolvedValue({ id: booking.patientId }),
      dependentBelongsToPatient: jest.fn().mockResolvedValue(true),
      findDuplicateActiveAppointment: jest.fn().mockResolvedValue(null),
      countActiveAppointmentsInSlot: jest.fn().mockResolvedValue(0),
      createAppointmentOrder: jest.fn().mockResolvedValue({ id: 'order-1' }),
    };
    validator = {
      normalizeBookingPayload: jest.fn().mockReturnValue(booking),
      assertActivePatient: jest.fn(),
      assertDependentExists: jest.fn(),
    };
    slotHelper = {
      ensureDateIsNotPast: jest.fn(),
      toDateOnlyString: jest.fn().mockReturnValue('2099-01-15'),
    };
    queryService = {
      getSlotContext: jest.fn().mockResolvedValue({
        doctor: { consultationFee: { isZero: () => false } },
        slots: [
          {
            startTime: '10:00',
            endTime: '10:15',
            durationMinutes: 15,
            maxPatients: 1,
            roomLocationEn: null,
          },
        ],
      }),
    };

    service = new AppointmentBookingService(
      repository as unknown as AppointmentRepository,
      validator as unknown as AppointmentValidator,
      slotHelper as unknown as AppointmentSlotHelper,
      queryService as unknown as AppointmentQueryService,
    );
  });

  it('writes matching primary-patient and dependent identities to the order/appointment transaction', async () => {
    await service.bookAppointment({
      patientId: booking.patientId,
      doctorId: booking.doctorId,
      dependentId: booking.dependentId,
      scheduledDate: '2099-01-15',
      slotStartTime: booking.slotStartTime,
    });

    expect(repository.dependentBelongsToPatient).toHaveBeenCalledWith(
      expect.anything(),
      booking.patientId,
      booking.dependentId,
    );
    expect(repository.createAppointmentOrder).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        patientId: booking.patientId,
        dependentId: booking.dependentId,
      }),
    );
  });

  it('rejects a missing patient before creating an appointment order', async () => {
    validator.assertActivePatient.mockImplementation(() => {
      throw new NotFoundException('Patient profile not found');
    });

    await expect(service.bookAppointment({} as never)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.createAppointmentOrder).not.toHaveBeenCalled();
  });

  it('rejects a dependent that does not belong to the primary patient', async () => {
    repository.dependentBelongsToPatient.mockResolvedValue(false);
    validator.assertDependentExists.mockImplementation(() => {
      throw new NotFoundException('Dependent not found for the selected patient');
    });

    await expect(service.bookAppointment({} as never)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.createAppointmentOrder).not.toHaveBeenCalled();
  });
});
