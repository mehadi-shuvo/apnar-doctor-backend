import { BloodGroup, Gender } from '@prisma/client';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class UpdatePatientDto {
  @ApiPropertyOptional({ example: 'Rahim Ahmed' })
  @IsOptional()
  @IsString()
  fullNameEn?: string;

  @ApiPropertyOptional({ example: 'Rahim Ahmed BN' })
  @IsOptional()
  @IsString()
  fullNameBn?: string;

  @ApiPropertyOptional({ example: '1990-01-20' })
  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: Gender, example: Gender.MALE })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiPropertyOptional({ enum: BloodGroup, example: BloodGroup.B_POSITIVE })
  @IsOptional()
  @IsEnum(BloodGroup)
  bloodGroup?: BloodGroup;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/patients/1.jpg' })
  @IsOptional()
  @IsString()
  image?: string;

  @ApiPropertyOptional({ example: 'House 12, Road 4' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: 'Dhaka' })
  @IsOptional()
  @IsString()
  cityEn?: string;

  @ApiPropertyOptional({ example: 'Dhaka BN' })
  @IsOptional()
  @IsString()
  cityBn?: string;

  @ApiPropertyOptional({ example: 'Dhanmondi BN' })
  @IsOptional()
  @IsString()
  areaBn?: string;
}
