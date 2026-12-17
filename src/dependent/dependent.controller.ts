import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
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
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { DependentService } from './dependent.service';
import { CreateDependentDto } from './dto/create-dependent.dto';
import { UpdateDependentDto } from './dto/update-dependent.dto';
import { successResponse } from '../common/utils/api-response.util';
import { imageFileFilter } from '../common/utils/file-upload.utils';
import type { MulterUploadedFile } from '../common/types/uploaded-file.type';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthRequestUser } from '../auth/types/auth-request-user.type';

@Controller({
  path: 'dependent',
  version: '1',
})
@ApiTags('Dependent')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
@ApiResponse({ status: 403, description: 'Insufficient role permissions.' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class DependentController {
  constructor(private readonly dependentService: DependentService) {}

  @Post()
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create a patient dependent' })
  @ApiResponse({ status: 201, description: 'Dependent created successfully.' })
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
      fileFilter: imageFileFilter,
    }),
  )
  async addDependent(
    @Body() createDependentDto: CreateDependentDto,
    @CurrentUser() user: AuthRequestUser,
    @UploadedFile()
    file?: MulterUploadedFile,
  ) {
    const patientId = await this.resolvePatientId(
      createDependentDto.patientId,
      user,
    );
    const result = await this.dependentService.addDependent(
      {
        ...createDependentDto,
        patientId,
      },
      file,
    );

    return successResponse(
      HttpStatus.CREATED,
      'Dependent created successfully',
      result,
    );
  }

  @Get()
  @Roles(AccountRole.ADMIN)
  @ApiOperation({ summary: 'List all dependents' })
  @ApiResponse({ status: 200, description: 'Dependents retrieved.' })
  findAll() {
    const result = this.dependentService.findAll();
    return successResponse(HttpStatus.OK, 'Dependents retrieved.', result);
  }

  @Get('patient/:patientId')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiOperation({ summary: 'List dependents for a patient' })
  @ApiResponse({
    status: 200,
    description: 'Patient dependents found successfully.',
  })
  async findPatientDependents(
    @Param('patientId') patientId: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const resolvedPatientId = await this.resolvePatientId(patientId, user);
    const result =
      await this.dependentService.findPatientDependents(resolvedPatientId);

    return successResponse(
      HttpStatus.OK,
      'Patient dependents found successfully',
      result,
    );
  }

  @Get(':id')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Get a dependent by id' })
  @ApiResponse({ status: 200, description: 'Dependent retrieved.' })
  async findOne(@Param('id') id: string, @CurrentUser() user: AuthRequestUser) {
    const ownerPatientId =
      user.role === AccountRole.PATIENT
        ? await this.dependentService.resolvePatientIdForAccount(user.accountId)
        : undefined;
    const result = await this.dependentService.findOne(id, ownerPatientId);

    return successResponse(
      HttpStatus.OK,
      'Dependent retrieved successfully',
      result,
    );
  }

  @Patch(':id')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Update a patient dependent' })
  @ApiResponse({ status: 200, description: 'Dependent updated successfully.' })
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
      fileFilter: imageFileFilter,
    }),
  )
  async updateDependent(
    @Param('id') id: string,
    @Body() updateDependentDto: UpdateDependentDto,
    @CurrentUser() user: AuthRequestUser,
    @UploadedFile()
    file?: MulterUploadedFile,
  ) {
    const patientId = await this.resolvePatientId(
      updateDependentDto.patientId ?? '',
      user,
    );
    const result = await this.dependentService.updateDependent(
      id,
      user.role === AccountRole.PATIENT
        ? {
            ...updateDependentDto,
            patientId,
          }
        : updateDependentDto,
      file,
    );

    return successResponse(
      HttpStatus.OK,
      'Dependent updated successfully',
      result,
    );
  }

  @Delete(':id')
  @Roles(AccountRole.PATIENT, AccountRole.ADMIN)
  @ApiOperation({ summary: 'Delete a patient dependent' })
  @ApiResponse({ status: 200, description: 'Dependent deleted successfully.' })
  async removeDependent(
    @Param('id') id: string,
    @CurrentUser() user: AuthRequestUser,
  ) {
    const ownerPatientId =
      user.role === AccountRole.PATIENT
        ? await this.dependentService.resolvePatientIdForAccount(user.accountId)
        : undefined;
    const result = await this.dependentService.removeDependent(
      id,
      ownerPatientId,
    );

    return successResponse(
      HttpStatus.OK,
      'Dependent deleted successfully',
      result,
    );
  }

  private async resolvePatientId(patientId: string, user: AuthRequestUser) {
    if (user.role !== AccountRole.PATIENT) {
      return patientId;
    }

    return this.dependentService.resolvePatientIdForAccount(user.accountId);
  }
}
