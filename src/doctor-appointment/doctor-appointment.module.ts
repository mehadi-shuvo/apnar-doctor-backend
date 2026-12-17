import { Module } from '@nestjs/common';
import { DoctorAppointmentController } from './doctor-appointment.controller';
import { DoctorAppointmentService } from './doctor-appointment.service';
import { AppointmentSlotHelper } from './helpers/appointment-slot.helper';
import { AppointmentRepository } from './repositories/appointment.repository';
import { AppointmentBookingService } from './services/appointment-booking.service';
import { AppointmentQueryService } from './services/appointment-query.service';
import { DoctorAppointmentConsultationService } from './services/doctor-appointment-consultation.service';
import { PatientAppointmentManagementService } from './services/patient-appointment-management.service';
import { AppointmentValidator } from './validators/appointment.validator';
import { AuthModule } from '../auth/auth.module';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';

@Module({
  imports: [AuthModule],
  controllers: [DoctorAppointmentController],
  providers: [
    DoctorAppointmentService,
    AppointmentBookingService,
    AppointmentQueryService,
    DoctorAppointmentConsultationService,
    PatientAppointmentManagementService,
    AppointmentRepository,
    AppointmentValidator,
    AppointmentSlotHelper,
    AccountProfileResolverService,
  ],
  exports: [DoctorAppointmentService],
})
export class DoctorAppointmentModule {}
