import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';

export class UpdateDoctorScheduleOverrideDto {
  @ApiPropertyOptional({
    description: 'Usually set from the authenticated admin user.',
    example: 'admin_account_123',
  })
  @IsOptional()
  @IsString()
  adminAccountId?: string;

  @ApiPropertyOptional({ example: '2026-07-16' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'overrideDate must be in YYYY-MM-DD format',
  })
  overrideDate?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isUnavailable?: boolean;

  @ApiPropertyOptional({ example: '11:00' })
  @IsOptional()
  @IsString()
  customStartTime?: string;

  @ApiPropertyOptional({ example: '13:00' })
  @IsOptional()
  @IsString()
  customEndTime?: string;

  @ApiPropertyOptional({ example: 'Adjusted clinic hours' })
  @IsOptional()
  @IsString()
  reason?: string;
}
