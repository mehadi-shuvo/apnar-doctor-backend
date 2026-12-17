import {
  Controller,
  Body,
  HttpStatus,
  Patch,
  UseInterceptors,
  UploadedFile,
  Param,
  Get,
  Delete,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AccountRole } from '@prisma/client';
import { PatientService } from './patient.service';
import { successResponse } from '../common/utils/api-response.util';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { imageFileFilter } from '../common/utils/file-upload.utils';
import type { MulterUploadedFile } from '../common/types/uploaded-file.type';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthRequestUser } from '../auth/types/auth-request-user.type';

@Controller({
  path: 'patient',
  version: '1',
})
@ApiTags('Patient')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
@ApiResponse({ status: 403, description: 'Insufficient role permissions.' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class PatientController {
  constructor(private readonly patientService: PatientService) {}

  @Patch('profile-update/:id')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Update a patient profile' })
  @ApiResponse({ status: 200, description: 'Profile updated successfully.' })
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),

      limits: {
        fileSize: 5 * 1024 * 1024,
      },

      fileFilter: imageFileFilter,
    }),
  )
  async patientProfileUpdate(
    @Body() payload: UpdatePatientDto,
    @Param('id') id: string,
    @CurrentUser() user: AuthRequestUser,
    @UploadedFile()
    file?: MulterUploadedFile,
  ) {
    const patientId = await this.resolvePatientId(id, user);
    const result = await this.patientService.patientProfileUpdate(
      patientId,
      payload,
      file,
    );

    return successResponse(
      HttpStatus.OK,
      'Profile Update successfully',
      result,
    );
  }

  @Get('profile/:id')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Get a patient profile' })
  @ApiResponse({
    status: 200,
    description: 'Patient profile found successfully.',
  })
  async getPatientProfile(
    @Param('id') id: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const patientId = await this.resolvePatientId(id, user);
    const result = await this.patientService.getPatientProfile(patientId);

    return successResponse(
      HttpStatus.OK,
      'Patient profile found successfully',
      result,
    );
  }

  @Delete(':id')
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'Soft delete a patient profile' })
  @ApiResponse({ status: 200, description: 'Patient deleted successfully.' })
  async softDeletePatient(@Param('id') id: string) {
    const result = await this.patientService.softDeletePatient(id);

    return successResponse(
      HttpStatus.OK,
      'Patient deleted successfully',
      result,
    );
  }

  private async resolvePatientId(id: string, user: AuthRequestUser) {
    if (user.role !== AccountRole.PATIENT) {
      return id;
    }

    return this.patientService.resolvePatientIdForAccount(user.accountId);
  }
}
