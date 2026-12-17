import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AccountRole } from '@prisma/client';
import { successResponse } from '../common/utils/api-response.util';
import { DoctorAppointmentService } from './doctor-appointment.service';
import { BookDoctorAppointmentDto } from './dto/book-doctor-appointment.dto';
import { CancelDoctorAppointmentDto } from './dto/cancel-doctor-appointment.dto';
import { DoctorAvailableSlotsQueryDto } from './dto/doctor-available-slots-query.dto';
import { PatientAppointmentsQueryDto } from './dto/patient-appointments-query.dto';
import { RescheduleDoctorAppointmentDto } from './dto/reschedule-doctor-appointment.dto';
import { UpdateDoctorAppointmentClinicalNotesDto } from './dto/update-doctor-appointment-clinical-notes.dto';
import { UpdateDoctorAppointmentFollowUpDto } from './dto/update-doctor-appointment-follow-up.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthRequestUser } from '../auth/types/auth-request-user.type';

@Controller({
  path: 'doctor-appointments',
  version: '1',
})
@ApiTags('Doctor Appointments')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
@ApiResponse({ status: 403, description: 'Insufficient role permissions.' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class DoctorAppointmentController {
  constructor(
    private readonly doctorAppointmentService: DoctorAppointmentService,
  ) {}

  @Get('available-slots/:doctorId')
  @Roles(AccountRole.PATIENT, AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Get available appointment slots for a doctor' })
  @ApiParam({
    name: 'doctorId',
    description: 'Doctor entity id (doctor.id), not an Account id',
  })
  @ApiResponse({ status: 400, description: 'Invalid doctor id or date.' })
  @ApiResponse({ status: 404, description: 'Doctor profile not found.' })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment slots retrieved successfully.',
  })
  async getAvailableSlots(
    @Param('doctorId') doctorId: string,
    @Query() query: DoctorAvailableSlotsQueryDto,
  ) {
    const result = await this.doctorAppointmentService.getAvailableSlots(
      doctorId,
      query.date,
    );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment slots retrieved successfully',
      result,
    );
  }

  @Post('book')
  @Roles(AccountRole.PATIENT)
  @ApiOperation({ summary: 'Book a doctor appointment' })
  @ApiResponse({
    status: 201,
    description: 'Doctor appointment booked successfully.',
  })
  async bookAppointment(
    @Body() payload: BookDoctorAppointmentDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const patientId = await this.resolvePatientId(payload.patientId, user);
    const result = await this.doctorAppointmentService.bookAppointment({
      ...payload,
      patientId,
    });

    return successResponse(
      HttpStatus.CREATED,
      'Doctor appointment booked successfully',
      result,
    );
  }

  @Get('patient/:patientId')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Get patient appointments' })
  @ApiResponse({
    status: 200,
    description: 'Patient appointments retrieved successfully.',
  })
  async getPatientAppointments(
    @Param('patientId') patientId: string,
    @Query() query: PatientAppointmentsQueryDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedPatientId = await this.resolvePatientId(patientId, user);
    const result = await this.doctorAppointmentService.getPatientAppointments(
      resolvedPatientId,
      query,
    );

    return successResponse(
      HttpStatus.OK,
      'Patient appointments retrieved successfully',
      result,
    );
  }

  @Get('doctor/:doctorId/today')
  @Roles(AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({ summary: "Get a doctor's appointments for today" })
  @ApiResponse({
    status: 200,
    description: "Doctor's today appointments retrieved successfully.",
  })
  async getDoctorTodayAppointments(
    @Param('doctorId') doctorId: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedDoctorId = await this.resolveDoctorId(doctorId, user);
    const result =
      await this.doctorAppointmentService.getDoctorTodayAppointments(
        resolvedDoctorId,
      );

    return successResponse(
      HttpStatus.OK,
      "Doctor's today appointments retrieved successfully",
      result,
    );
  }

  @Get('doctor/:doctorId/appointments/:appointmentId')
  @Roles(AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Get doctor appointment details' })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment details retrieved successfully.',
  })
  async getDoctorAppointmentDetails(
    @Param('doctorId') doctorId: string,
    @Param('appointmentId') appointmentId: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedDoctorId = await this.resolveDoctorId(doctorId, user);
    const result =
      await this.doctorAppointmentService.getDoctorAppointmentDetails(
        resolvedDoctorId,
        appointmentId,
      );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment details retrieved successfully',
      result,
    );
  }

  @Patch(':appointmentId/cancel')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Cancel a doctor appointment' })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment cancelled successfully.',
  })
  async cancelAppointment(
    @Param('appointmentId') appointmentId: string,
    @Body() payload: CancelDoctorAppointmentDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const patientPayload = await this.resolvePatientPayload(payload, user);
    await this.doctorAppointmentService.cancelAppointment(
      appointmentId,
      patientPayload,
    );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment cancelled successfully',
      null,
    );
  }

  @Patch(':appointmentId/reschedule')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Reschedule a doctor appointment' })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment rescheduled successfully.',
  })
  async rescheduleAppointment(
    @Param('appointmentId') appointmentId: string,
    @Body() payload: RescheduleDoctorAppointmentDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const patientPayload = await this.resolvePatientPayload(payload, user);
    await this.doctorAppointmentService.rescheduleAppointment(
      appointmentId,
      patientPayload,
    );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment rescheduled successfully',
      null,
    );
  }

  @Patch('doctor/:doctorId/appointments/:appointmentId/in-progress')
  @Roles(AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Mark a doctor appointment as in progress' })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment marked in progress successfully.',
  })
  async markAppointmentInProgress(
    @Param('doctorId') doctorId: string,
    @Param('appointmentId') appointmentId: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedDoctorId = await this.resolveDoctorId(doctorId, user);
    const result =
      await this.doctorAppointmentService.markAppointmentInProgress(
        resolvedDoctorId,
        appointmentId,
      );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment marked in progress successfully',
      result,
    );
  }

  @Patch('doctor/:doctorId/appointments/:appointmentId/completed')
  @Roles(AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Mark a doctor appointment as completed' })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment marked completed successfully.',
  })
  async markAppointmentCompleted(
    @Param('doctorId') doctorId: string,
    @Param('appointmentId') appointmentId: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedDoctorId = await this.resolveDoctorId(doctorId, user);
    const result = await this.doctorAppointmentService.markAppointmentCompleted(
      resolvedDoctorId,
      appointmentId,
    );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment marked completed successfully',
      result,
    );
  }

  @Patch('doctor/:doctorId/appointments/:appointmentId/clinical-notes')
  @Roles(AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Update clinical notes for a doctor appointment' })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment clinical notes updated successfully.',
  })
  async updateAppointmentClinicalNotes(
    @Param('doctorId') doctorId: string,
    @Param('appointmentId') appointmentId: string,
    @Body() payload: UpdateDoctorAppointmentClinicalNotesDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedDoctorId = await this.resolveDoctorId(doctorId, user);
    const result =
      await this.doctorAppointmentService.updateAppointmentClinicalNotes(
        resolvedDoctorId,
        appointmentId,
        payload,
      );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment clinical notes updated successfully',
      result,
    );
  }

  @Patch('doctor/:doctorId/appointments/:appointmentId/follow-up')
  @Roles(AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({
    summary: 'Update follow-up details for a doctor appointment',
  })
  @ApiResponse({
    status: 200,
    description: 'Doctor appointment follow-up updated successfully.',
  })
  async updateAppointmentFollowUp(
    @Param('doctorId') doctorId: string,
    @Param('appointmentId') appointmentId: string,
    @Body() payload: UpdateDoctorAppointmentFollowUpDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedDoctorId = await this.resolveDoctorId(doctorId, user);
    const result =
      await this.doctorAppointmentService.updateAppointmentFollowUp(
        resolvedDoctorId,
        appointmentId,
        payload,
      );

    return successResponse(
      HttpStatus.OK,
      'Doctor appointment follow-up updated successfully',
      result,
    );
  }

  private async resolvePatientId(patientId: string, user: AuthRequestUser) {
    if (user.role !== AccountRole.PATIENT) {
      return patientId;
    }

    return this.doctorAppointmentService.resolvePatientIdForAccount(
      user.accountId,
    );
  }

  private async resolveDoctorId(doctorId: string, user: AuthRequestUser) {
    if (user.role !== AccountRole.DOCTOR) {
      return doctorId;
    }

    return this.doctorAppointmentService.resolveDoctorIdForAccount(
      user.accountId,
    );
  }

  private async resolvePatientPayload<
    TPayload extends
      | CancelDoctorAppointmentDto
      | RescheduleDoctorAppointmentDto,
  >(payload: TPayload, user: AuthRequestUser): Promise<TPayload> {
    if (user.role !== AccountRole.PATIENT) {
      return payload;
    }

    const patientId =
      await this.doctorAppointmentService.resolvePatientIdForAccount(
        user.accountId,
      );

    return {
      ...payload,
      patientId,
    };
  }
}
