import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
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
import { DoctorsScheduleService } from './doctors-schedule.service';
import { CreateDoctorScheduleDto } from './dto/create-doctor-schedule.dto';
import { successResponse } from '../common/utils/api-response.util';
import { CreateDoctorScheduleOverrideDto } from './dto/create-doctor-schedule-override.dto';
import { UpdateDoctorScheduleDto } from './dto/update-doctor-schedule.dto';
import { DeleteDoctorScheduleDto } from './dto/delete-doctor-schedule.dto';
import { UpdateDoctorScheduleOverrideDto } from './dto/update-doctor-schedule-override.dto';
import { DeleteDoctorScheduleOverrideDto } from './dto/delete-doctor-schedule-override.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthRequestUser } from '../auth/types/auth-request-user.type';

@Controller({
  path: 'doctors-schedule',
  version: '1',
})
@ApiTags('Doctors Schedule')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
@ApiResponse({ status: 403, description: 'Insufficient role permissions.' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class DoctorsScheduleController {
  constructor(
    private readonly doctorsScheduleService: DoctorsScheduleService,
  ) {}

  @Post()
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'Create a recurring doctor schedule' })
  @ApiResponse({
    status: 201,
    description: 'Doctor schedule created successfully.',
  })
  async createSchedule(
    @Body() payload: CreateDoctorScheduleDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const result = await this.doctorsScheduleService.createSchedule({
      ...payload,
      adminAccountId: user.accountId,
    });

    return successResponse(
      HttpStatus.CREATED,
      'Doctor schedule created successfully',
      result,
    );
  }

  @Get('doctor/:doctorId')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN, AccountRole.DOCTOR)
  @ApiOperation({ summary: 'Get public schedules and overrides for a doctor' })
  @ApiParam({
    name: 'doctorId',
    description: 'Doctor entity id (doctor.id), not an Account id',
  })
  @ApiResponse({
    status: 200,
    description: 'Doctor schedules retrieved successfully.',
  })
  async getDoctorSchedules(
    @Param('doctorId') doctorId: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedDoctorId = await this.resolveDoctorId(doctorId, user);
    const result =
      user.role === AccountRole.PATIENT
        ? await this.doctorsScheduleService.getPublicDoctorSchedules(
            resolvedDoctorId,
          )
        : await this.doctorsScheduleService.getDoctorSchedules(
            resolvedDoctorId,
          );

    return successResponse(
      HttpStatus.OK,
      'Doctor schedules retrieved successfully',
      result,
    );
  }

  @Patch(':scheduleId')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'Update a recurring doctor schedule' })
  @ApiResponse({
    status: 202,
    description: 'Doctor schedule updated successfully.',
  })
  async updateSchedule(
    @Param('scheduleId') scheduleId: string,
    @Body() payload: UpdateDoctorScheduleDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const result = await this.doctorsScheduleService.updateSchedule(
      scheduleId,
      {
        ...payload,
        adminAccountId: user.accountId,
      },
    );

    return successResponse(
      HttpStatus.ACCEPTED,
      'Doctor schedule updated successfully',
      result,
    );
  }

  @Delete(':scheduleId')
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'Delete a recurring doctor schedule' })
  @ApiResponse({
    status: 200,
    description: 'Doctor schedule deleted successfully.',
  })
  async deleteSchedule(
    @Param('scheduleId') scheduleId: string,
    @Body() payload: DeleteDoctorScheduleDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const result = await this.doctorsScheduleService.deleteSchedule(
      scheduleId,
      {
        ...payload,
        adminAccountId: user.accountId,
      },
    );

    return successResponse(
      HttpStatus.OK,
      'Doctor schedule deleted successfully',
      result,
    );
  }

  @Patch('schedule-overrides/:overrideId')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'Update a doctor schedule override' })
  @ApiResponse({
    status: 202,
    description: 'Doctor schedule override updated successfully.',
  })
  async updateScheduleOverride(
    @Param('overrideId') overrideId: string,
    @Body() payload: UpdateDoctorScheduleOverrideDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const result = await this.doctorsScheduleService.updateScheduleOverride(
      overrideId,
      {
        ...payload,
        adminAccountId: user.accountId,
      },
    );

    return successResponse(
      HttpStatus.ACCEPTED,
      'Doctor schedule override updated successfully',
      result,
    );
  }

  @Delete('schedule-overrides/:overrideId')
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'Delete a doctor schedule override' })
  @ApiResponse({
    status: 200,
    description: 'Doctor schedule override deleted successfully.',
  })
  async deleteScheduleOverride(
    @Param('overrideId') overrideId: string,
    @Body() payload: DeleteDoctorScheduleOverrideDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const result = await this.doctorsScheduleService.deleteScheduleOverride(
      overrideId,
      {
        ...payload,
        adminAccountId: user.accountId,
      },
    );

    return successResponse(
      HttpStatus.OK,
      'Doctor schedule override deleted successfully',
      result,
    );
  }

  @Post(':doctorId/schedule-overrides')
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'Create a doctor schedule override or leave day' })
  @ApiResponse({
    status: 201,
    description: 'Doctor schedule override created successfully.',
  })
  async createScheduleOverride(
    @Param('doctorId') doctorId: string,
    @Body() payload: CreateDoctorScheduleOverrideDto,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const result = await this.doctorsScheduleService.createScheduleOverride(
      doctorId,
      {
        ...payload,
        adminAccountId: user.accountId,
      },
    );

    return successResponse(
      HttpStatus.CREATED,
      'Doctor schedule override created successfully',
      result,
    );
  }

  private async resolveDoctorId(doctorId: string, user: AuthRequestUser) {
    if (user.role !== AccountRole.DOCTOR) {
      return doctorId;
    }

    return this.doctorsScheduleService.resolveDoctorIdForAccount(
      user.accountId,
    );
  }
}
