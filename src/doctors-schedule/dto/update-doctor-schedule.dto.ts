import { DayOfWeek } from '@prisma/client';
import { ApiPropertyOptional } from '@nestjs/swagger';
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

export class UpdateDoctorScheduleDto {
  @ApiPropertyOptional({
    description: 'Usually set from the authenticated admin user.',
    example: 'admin_account_123',
  })
  @IsOptional()
  @IsString()
  adminAccountId?: string;

  @ApiPropertyOptional({ example: 'Room 305' })
  @IsOptional()
  @IsString()
  roomNumber?: string;

  @ApiPropertyOptional({ enum: DayOfWeek, example: DayOfWeek.MONDAY })
  @IsOptional()
  @IsEnum(DayOfWeek)
  dayOfWeek?: DayOfWeek;

  @ApiPropertyOptional({ example: '10:00' })
  @IsOptional()
  @IsString()
  startTime?: string;

  @ApiPropertyOptional({ example: '14:00' })
  @IsOptional()
  @IsString()
  endTime?: string;

  @ApiPropertyOptional({ example: 20, minimum: 5, maximum: 480 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(480)
  slotDurationMin?: number;

  @ApiPropertyOptional({ example: 2, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  maxPatientsPerSlot?: number;

  @ApiPropertyOptional({ example: 5, minimum: 0, maximum: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  bufferMinutes?: number;

  @ApiPropertyOptional({ example: 'Room 305' })
  @IsOptional()
  @IsString()
  locationRoomEn?: string;

  @ApiPropertyOptional({ example: 'Room 305 BN' })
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
