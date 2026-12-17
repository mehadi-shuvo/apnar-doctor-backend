import {
  Body,
  Controller,
  Delete,
  HttpStatus,
  Param,
  Post,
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
import { Permissions } from '../../auth/permissions/permissions.constants';
import { PermissionsGuard } from '../../auth/permissions/permissions.guard';
import { PermissionsService } from '../../auth/permissions/permissions.service';
import { RequirePermissions } from '../../auth/permissions/require-permissions.decorator';
import { successResponse } from '../../common/utils/api-response.util';
import { CreateAdminDto } from '../dto/create-admin.dto';
import { ManagePermissionsDto } from '../dto/manage-permissions.dto';
import { AdminAccountService } from '../services/admin-account.service';

@Controller({ path: 'admin/accounts', version: '1' })
@ApiTags('Admin Accounts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRole.ADMIN)
export class AdminAccountController {
  constructor(
    private readonly adminAccountService: AdminAccountService,
    private readonly permissionsService: PermissionsService,
  ) {}

  @Post()
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permissions.SYSTEM_USER_CREATE)
  @ApiOperation({ summary: 'Create an Admin account' })
  @ApiResponse({ status: 201, description: 'Admin account created.' })
  @ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
  @ApiResponse({ status: 403, description: 'system_user.create is required.' })
  async create(
    @CurrentUser('accountId') creatorAccountId: string,
    @Body() dto: CreateAdminDto,
  ) {
    const result = await this.adminAccountService.createAdmin(
      creatorAccountId,
      dto,
    );
    return successResponse(HttpStatus.CREATED, 'Admin account created', result);
  }

  @Post(':accountId/permissions')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permissions.SYSTEM_USER_PERMISSION_MANAGE)
  @ApiOperation({ summary: 'Assign permissions to an Admin account' })
  @ApiResponse({ status: 200, description: 'Permissions assigned.' })
  async assignPermissions(
    @CurrentUser('accountId') actorAccountId: string,
    @Param('accountId') targetAccountId: string,
    @Body() dto: ManagePermissionsDto,
  ) {
    const permissions = await this.permissionsService.assignPermissions(
      actorAccountId,
      targetAccountId,
      dto.permissions,
    );
    return successResponse(HttpStatus.OK, 'Permissions assigned', {
      accountId: targetAccountId,
      permissions,
    });
  }

  @Delete(':accountId/permissions')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permissions.SYSTEM_USER_PERMISSION_MANAGE)
  @ApiOperation({ summary: 'Revoke permissions from an Admin account' })
  @ApiResponse({ status: 200, description: 'Permissions revoked.' })
  async revokePermissions(
    @CurrentUser('accountId') actorAccountId: string,
    @Param('accountId') targetAccountId: string,
    @Body() dto: ManagePermissionsDto,
  ) {
    const permissions = await this.permissionsService.revokePermissions(
      actorAccountId,
      targetAccountId,
      dto.permissions,
    );
    return successResponse(HttpStatus.OK, 'Permissions revoked', {
      accountId: targetAccountId,
      permissions,
    });
  }
}
