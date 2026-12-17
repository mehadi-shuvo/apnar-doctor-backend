import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';

export class CreateDoctorScheduleOverrideDto {
  @ApiPropertyOptional({
    description: 'Usually set from the authenticated admin user.',
    example: 'admin_account_123',
  })
  @IsOptional()
  @IsString()
  adminAccountId?: string;

  @ApiProperty({ example: '2026-07-15' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'overrideDate must be in YYYY-MM-DD format',
  })
  overrideDate!: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isUnavailable?: boolean;

  @ApiPropertyOptional({ example: '10:00' })
  @IsOptional()
  @IsString()
  customStartTime?: string;

  @ApiPropertyOptional({ example: '12:00' })
  @IsOptional()
  @IsString()
  customEndTime?: string;

  @ApiPropertyOptional({ example: 'Doctor on leave' })
  @IsOptional()
  @IsString()
  reason?: string;
}
