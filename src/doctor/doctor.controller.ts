import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpStatus,
  Param,
  Patch,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AccountRole } from '@prisma/client';
import { DoctorService } from './doctor.service';
import { CompleteDoctorProfileDto } from './dto/completeDoctorProfile.dto';
import {
  DeleteDoctorProfessionalInfoDto,
  UpdateDoctorProfessionalInfoDto,
} from './dto/update-doctor-professional-info.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { imageFileFilter } from '../common/utils/file-upload.utils';
import type { MulterUploadedFile } from '../common/types/uploaded-file.type';
import { successResponse } from '../common/utils/api-response.util';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthRequestUser } from '../auth/types/auth-request-user.type';
import { DoctorCatalogQueryDto } from './dto/doctor-catalog-query.dto';

@Controller({
  path: 'doctor',
  version: '1',
})
@ApiTags('Doctor')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
@ApiResponse({ status: 403, description: 'Insufficient role permissions.' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class DoctorController {
  constructor(private readonly doctorService: DoctorService) {}

  @Get()
  @Roles(AccountRole.PATIENT, AccountRole.DOCTOR, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Browse active doctors' })
  @ApiResponse({
    status: 200,
    description: 'Active doctor catalog retrieved successfully.',
  })
  @ApiResponse({ status: 400, description: 'Invalid catalog query.' })
  async getDoctorCatalog(@Query() query: DoctorCatalogQueryDto) {
    const result = await this.doctorService.getDoctorCatalog(query);

    return successResponse(
      HttpStatus.OK,
      'Doctor catalog retrieved successfully',
      result,
    );
  }

  @Patch('profile-update/:id')
  @Roles(AccountRole.ADMIN, AccountRole.DOCTOR)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Update a doctor profile by doctor profile id' })
  @ApiParam({ name: 'id', description: 'Doctor profile id (doctor.id)' })
  @ApiResponse({
    status: 202,
    description: 'Doctor profile updated successfully.',
  })
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),

      limits: {
        fileSize: 5 * 1024 * 1024,
      },

      fileFilter: imageFileFilter,
    }),
  )
  async updateProfile(
    @Body() payload: CompleteDoctorProfileDto,
    @Param('id') id: string,
    @CurrentUser() user: AuthRequestUser,
    @UploadedFile()
    file?: MulterUploadedFile,
  ) {
    const doctorId = await this.resolveDoctorProfileId(id, user);
    const result = await this.doctorService.updateProfile(
      doctorId,
      payload,
      file,
    );

    return successResponse(
      HttpStatus.ACCEPTED,
      'Doctor profile updated successfully',
      result,
    );
  }

  @Get('profile/:id')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN, AccountRole.DOCTOR)
  @ApiOperation({ summary: 'Get a doctor profile by Doctor entity id' })
  @ApiParam({
    name: 'id',
    description: 'Doctor entity id (doctor.id), not an Account id',
  })
  @ApiResponse({
    status: 200,
    description: 'Doctor profile retrieved successfully.',
  })
  async getDoctorById(
    @Param('id') id: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const doctorId = await this.resolveDoctorProfileId(id, user);
    const result =
      user.role === AccountRole.PATIENT
        ? await this.doctorService.getPublicDoctorById(doctorId)
        : await this.doctorService.getDoctorById(doctorId);

    return successResponse(
      HttpStatus.OK,
      'Doctor profile retrieved successfully',
      result,
    );
  }

  @Delete('profile-delete/:id')
  @Roles(AccountRole.ADMIN)
  @ApiOperation({
    summary: 'Soft delete a doctor profile by doctor profile id',
  })
  @ApiParam({ name: 'id', description: 'Doctor profile id (doctor.id)' })
  @ApiResponse({
    status: 200,
    description: 'Doctor profile deleted successfully.',
  })
  async deleteProfile(@Param('id') doctorId: string) {
    const result = await this.doctorService.deleteProfile(doctorId);

    return successResponse(
      HttpStatus.OK,
      'Doctor profile deleted successfully',
      result,
    );
  }

  @Patch('professional-info-update/:id')
  @Roles(AccountRole.ADMIN, AccountRole.DOCTOR)
  @ApiOperation({
    summary:
      'Update doctor specializations and qualifications by doctor profile id',
  })
  @ApiParam({ name: 'id', description: 'Doctor profile id (doctor.id)' })
  @ApiResponse({
    status: 202,
    description: 'Doctor professional info updated successfully.',
  })
  async updateProfessionalInfo(
    @Body() payload: UpdateDoctorProfessionalInfoDto,
    @Param('id') id: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const doctorId = await this.resolveDoctorProfileId(id, user);
    const result = await this.doctorService.updateProfessionalInfo(
      doctorId,
      payload,
    );

    return successResponse(
      HttpStatus.ACCEPTED,
      'Doctor professional info updated successfully',
      result,
    );
  }

  @Delete('professional-info-delete/:id')
  @Roles(AccountRole.ADMIN, AccountRole.DOCTOR)
  @ApiOperation({
    summary: 'Delete doctor professional info entries by doctor profile id',
  })
  @ApiParam({ name: 'id', description: 'Doctor profile id (doctor.id)' })
  @ApiResponse({
    status: 200,
    description: 'Doctor professional info deleted successfully.',
  })
  async deleteProfessionalInfo(
    @Body() payload: DeleteDoctorProfessionalInfoDto,
    @Param('id') id: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const doctorId = await this.resolveDoctorProfileId(id, user);
    const result = await this.doctorService.deleteProfessionalInfo(
      doctorId,
      payload.specializationIds ?? [],
      payload.qualificationIds ?? [],
    );

    return successResponse(
      HttpStatus.OK,
      'Doctor professional info deleted successfully',
      result,
    );
  }

  private async resolveDoctorProfileId(id: string, user: AuthRequestUser) {
    if (user.role !== AccountRole.DOCTOR) {
      return id;
    }

    const routeDoctorId = id?.trim();
    const ownDoctorId = await this.doctorService.getDoctorIdForAccount(
      user.accountId,
    );

    if (routeDoctorId !== ownDoctorId) {
      throw new ForbiddenException('Doctors can only access their own profile');
    }

    return ownDoctorId;
  }
}
