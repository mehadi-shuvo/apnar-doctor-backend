import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AccountRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { successResponse } from '../../common/utils/api-response.util';
import { ChangeAdminPasswordDto } from '../dto/change-admin-password.dto';
import { UpdateAdminProfileDto } from '../dto/update-admin-profile.dto';
import { AdminProfileService } from '../services/admin-profile.service';

@Controller({ path: 'admin', version: '1' })
@ApiTags('Admin Profile')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
@ApiResponse({
  status: 403,
  description: 'An active Admin account is required.',
})
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.ADMIN)
export class AdminProfileController {
  constructor(private readonly adminProfileService: AdminProfileService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get the authenticated Admin profile' })
  @ApiResponse({ status: 200, description: 'Admin profile retrieved.' })
  @ApiResponse({ status: 404, description: 'Admin profile not found.' })
  async getOwnProfile(@CurrentUser('accountId') accountId: string) {
    const result = await this.adminProfileService.getOwnProfile(accountId);
    return successResponse(HttpStatus.OK, 'Admin profile retrieved', result);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update the authenticated Admin profile' })
  @ApiResponse({ status: 200, description: 'Admin profile updated.' })
  @ApiResponse({ status: 400, description: 'Invalid profile data.' })
  @ApiResponse({ status: 404, description: 'Admin profile not found.' })
  @ApiResponse({ status: 409, description: 'Email or mobile already exists.' })
  async updateOwnProfile(
    @CurrentUser('accountId') accountId: string,
    @Body() dto: UpdateAdminProfileDto,
  ) {
    const result = await this.adminProfileService.updateOwnProfile(
      accountId,
      dto,
    );
    return successResponse(HttpStatus.OK, 'Admin profile updated', result);
  }

  @Patch('change-password')
  @ApiOperation({
    summary: 'Change the authenticated Admin password',
    description:
      'Keeps the current session active and revokes every other active session.',
  })
  @ApiResponse({ status: 200, description: 'Password changed successfully.' })
  @ApiResponse({ status: 400, description: 'Weak or reused password.' })
  @ApiResponse({ status: 404, description: 'Admin profile not found.' })
  @ApiResponse({ status: 409, description: 'Password update conflict.' })
  async changePassword(
    @CurrentUser('accountId') accountId: string,
    @CurrentUser('sessionId') sessionId: string,
    @Body() dto: ChangeAdminPasswordDto,
  ) {
    const result = await this.adminProfileService.changePassword(
      accountId,
      sessionId,
      dto,
    );
    return successResponse(
      HttpStatus.OK,
      'Password changed successfully',
      result,
    );
  }
}
