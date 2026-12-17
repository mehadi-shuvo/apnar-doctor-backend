import { Module } from '@nestjs/common';
import { DoctorsScheduleService } from './doctors-schedule.service';
import { DoctorsScheduleController } from './doctors-schedule.controller';
import { AuthModule } from '../auth/auth.module';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';

@Module({
  imports: [AuthModule],
  controllers: [DoctorsScheduleController],
  providers: [DoctorsScheduleService, AccountProfileResolverService],
})
export class DoctorsScheduleModule {}
