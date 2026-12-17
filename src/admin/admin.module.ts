import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminProfileController } from './controllers/admin-profile.controller';
import { AdminProfileService } from './services/admin-profile.service';
import { AdminAccountController } from './controllers/admin-account.controller';
import { AdminAccountService } from './services/admin-account.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminProfileController, AdminAccountController],
  providers: [AdminProfileService, AdminAccountService],
})
export class AdminModule {}
