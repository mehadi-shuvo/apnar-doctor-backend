import { Language } from '@prisma/client';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateAdminProfileDto {
  @ApiPropertyOptional({ example: 'Admin Rahman', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fullNameEn?: string;

  @ApiPropertyOptional({ example: 'অ্যাডমিন রহমান', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fullNameBn?: string;

  @ApiPropertyOptional({ example: 'admin@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+8801712345678' })
  @IsOptional()
  @IsString()
  mobileNumber?: string;

  @ApiPropertyOptional({ enum: Language, example: Language.EN })
  @IsOptional()
  @IsEnum(Language)
  preferredLang?: Language;
}
