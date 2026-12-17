import { IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { OtpPurpose } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class VerifyOtpDto {
  @ApiProperty({ example: '+8801712345678' })
  @IsString()
  target!: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6 })
  @Length(6, 6)
  code!: string;

  @ApiProperty({ enum: OtpPurpose, example: OtpPurpose.REGISTRATION })
  @IsEnum(OtpPurpose)
  purpose!: OtpPurpose;

  @ApiPropertyOptional({ example: 'acc_123' })
  @IsOptional()
  @IsString()
  accountId?: string;
}
