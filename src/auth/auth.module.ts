import { Module } from '@nestjs/common';
import { FirebaseAuthService } from '../common/services/firebase-auth.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { JwtTokenService } from './jwt-token.service';
import { PermissionsGuard } from './permissions/permissions.guard';
import { PermissionsService } from './permissions/permissions.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    FirebaseAuthService,
    JwtTokenService,
    JwtAuthGuard,
    RolesGuard,
    PermissionsService,
    PermissionsGuard,
  ],
  exports: [
    JwtAuthGuard,
    RolesGuard,
    JwtTokenService,
    PermissionsService,
    PermissionsGuard,
  ],
})
export class AuthModule {}
