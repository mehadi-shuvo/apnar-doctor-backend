import { DayOfWeek } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateDoctorScheduleDto {
  @ApiPropertyOptional({
    description: 'Usually set from the authenticated admin user.',
    example: 'admin_account_123',
  })
  @IsOptional()
  @IsString()
  adminAccountId?: string;

  @ApiProperty({ example: 'doctor_123' })
  @IsString()
  doctorId!: string;

  @ApiPropertyOptional({ example: 'Room 302' })
  @IsOptional()
  @IsString()
  roomNumber?: string;

  @ApiProperty({ enum: DayOfWeek, example: DayOfWeek.SUNDAY })
  @IsEnum(DayOfWeek)
  dayOfWeek!: DayOfWeek;

  @ApiProperty({ example: '09:00' })
  @IsString()
  startTime!: string;

  @ApiProperty({ example: '13:00' })
  @IsString()
  endTime!: string;

  @ApiPropertyOptional({ example: 15, minimum: 5, maximum: 480 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(480)
  slotDurationMin?: number;

  @ApiPropertyOptional({ example: 1, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  maxPatientsPerSlot?: number;

  @ApiPropertyOptional({ example: 0, minimum: 0, maximum: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  bufferMinutes?: number;

  @ApiPropertyOptional({ example: 'Room 302' })
  @IsOptional()
  @IsString()
  locationRoomEn?: string;

  @ApiPropertyOptional({ example: 'Room 302 BN' })
  @IsOptional()
  @IsString()
  locationRoomBn?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: '2026-07-01' })
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  effectiveTo?: string;
}
