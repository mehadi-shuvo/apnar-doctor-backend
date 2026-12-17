import { Platform } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'doctor@example.com' })
  @IsString()
  identifier!: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  password!: string;

  @ApiProperty({ enum: Platform, example: Platform.WEB })
  @IsEnum(Platform)
  platform!: Platform;

  @ApiPropertyOptional({ example: 'web-chrome-01' })
  @IsString()
  @IsOptional()
  deviceId?: string;
}
