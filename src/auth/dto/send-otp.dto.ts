import { IsEnum, IsOptional, IsString } from 'class-validator';
import { OtpPurpose } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SendOtpDto {
  @ApiProperty({ example: '+8801712345678' })
  @IsString()
  target!: string;

  @ApiProperty({ enum: OtpPurpose, example: OtpPurpose.REGISTRATION })
  @IsEnum(OtpPurpose)
  purpose!: OtpPurpose;

  @ApiPropertyOptional({ example: 'acc_123' })
  @IsOptional()
  @IsString()
  accountId?: string;
}
