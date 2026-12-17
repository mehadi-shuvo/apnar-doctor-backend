import { Module } from '@nestjs/common';
import { DependentService } from './dependent.service';
import { DependentController } from './dependent.controller';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';
import { AuthModule } from '../auth/auth.module';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';

@Module({
  imports: [AuthModule, CloudinaryModule],
  controllers: [DependentController],
  providers: [DependentService, AccountProfileResolverService],
})
export class DependentModule {}
