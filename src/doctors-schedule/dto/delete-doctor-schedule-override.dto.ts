import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class DeleteDoctorScheduleOverrideDto {
  @ApiPropertyOptional({
    description: 'Usually set from the authenticated admin user.',
    example: 'admin_account_123',
  })
  @IsOptional()
  @IsString()
  adminAccountId?: string;
}
