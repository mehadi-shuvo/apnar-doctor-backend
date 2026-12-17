import { Injectable } from '@nestjs/common';
import { BookDoctorAppointmentDto } from './dto/book-doctor-appointment.dto';
import { CancelDoctorAppointmentDto } from './dto/cancel-doctor-appointment.dto';
import { PatientAppointmentsQueryDto } from './dto/patient-appointments-query.dto';
import { RescheduleDoctorAppointmentDto } from './dto/reschedule-doctor-appointment.dto';
import { AppointmentBookingService } from './services/appointment-booking.service';
import { DoctorAppointmentConsultationService } from './services/doctor-appointment-consultation.service';
import { PatientAppointmentManagementService } from './services/patient-appointment-management.service';
import { AppointmentQueryService } from './services/appointment-query.service';
import { UpdateDoctorAppointmentClinicalNotesDto } from './dto/update-doctor-appointment-clinical-notes.dto';
import { UpdateDoctorAppointmentFollowUpDto } from './dto/update-doctor-appointment-follow-up.dto';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';

/**
 * Backward-compatible facade for the doctor appointment module.
 * Business rules live in focused application services under ./services.
 */
@Injectable()
export class DoctorAppointmentService {
  constructor(
    private readonly bookingService: AppointmentBookingService,
    private readonly queryService: AppointmentQueryService,
    private readonly managementService: PatientAppointmentManagementService,
    private readonly consultationService: DoctorAppointmentConsultationService,
    private readonly accountProfileResolver: AccountProfileResolverService,
  ) {}

  async resolvePatientIdForAccount(accountId: string) {
    return this.accountProfileResolver.resolvePatientIdForAccount(accountId);
  }

  async resolveDoctorIdForAccount(accountId: string) {
    return this.accountProfileResolver.resolveDoctorIdForAccount(accountId);
  }

  getAvailableSlots(doctorId: string, date: string) {
    return this.queryService.getAvailableSlots(doctorId, date);
  }

  bookAppointment(payload: BookDoctorAppointmentDto) {
    return this.bookingService.bookAppointment(payload);
  }

  getPatientAppointments(
    patientId: string,
    query: PatientAppointmentsQueryDto,
  ) {
    return this.queryService.getPatientAppointments(patientId, query);
  }

  getDoctorTodayAppointments(doctorId: string) {
    return this.queryService.getDoctorTodayAppointments(doctorId);
  }

  getDoctorAppointmentDetails(doctorId: string, appointmentId: string) {
    return this.queryService.getDoctorAppointmentDetails(
      doctorId,
      appointmentId,
    );
  }

  cancelAppointment(
    appointmentId: string,
    payload: CancelDoctorAppointmentDto,
  ) {
    return this.managementService.cancelAppointment(appointmentId, payload);
  }

  rescheduleAppointment(
    appointmentId: string,
    payload: RescheduleDoctorAppointmentDto,
  ) {
    return this.managementService.rescheduleAppointment(appointmentId, payload);
  }

  markAppointmentInProgress(doctorId: string, appointmentId: string) {
    return this.consultationService.markAppointmentInProgress(
      doctorId,
      appointmentId,
    );
  }

  markAppointmentCompleted(doctorId: string, appointmentId: string) {
    return this.consultationService.markAppointmentCompleted(
      doctorId,
      appointmentId,
    );
  }

  updateAppointmentClinicalNotes(
    doctorId: string,
    appointmentId: string,
    payload: UpdateDoctorAppointmentClinicalNotesDto,
  ) {
    return this.consultationService.updateClinicalNotes(
      doctorId,
      appointmentId,
      payload,
    );
  }

  updateAppointmentFollowUp(
    doctorId: string,
    appointmentId: string,
    payload: UpdateDoctorAppointmentFollowUpDto,
  ) {
    return this.consultationService.updateFollowUp(
      doctorId,
      appointmentId,
      payload,
    );
  }
}
