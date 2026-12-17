import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsDate,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BloodGroup, DependentRelation, Gender } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDependentDto {
  @ApiProperty({ example: 'patient_123' })
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @ApiProperty({ example: 'Karim Ahmed' })
  @IsString()
  @IsNotEmpty()
  fullNameEn!: string;

  @ApiPropertyOptional({ example: 'Karim Ahmed BN' })
  @IsString()
  @IsOptional()
  fullNameBn?: string;

  @ApiPropertyOptional({ example: '2015-04-15' })
  @IsDate()
  @Type(() => Date)
  @IsOptional()
  dateOfBirth?: Date;

  @ApiProperty({ enum: Gender, example: Gender.MALE })
  @IsEnum(Gender)
  @IsNotEmpty()
  gender!: Gender;

  @ApiPropertyOptional({
    enum: BloodGroup,
    example: BloodGroup.UNKNOWN,
  })
  @IsEnum(BloodGroup)
  @IsOptional()
  bloodGroup?: BloodGroup;

  @ApiProperty({ enum: DependentRelation, example: DependentRelation.CHILD })
  @IsEnum(DependentRelation)
  @IsNotEmpty()
  relationEn!: DependentRelation;

  @ApiPropertyOptional({ example: 'Child BN' })
  @IsString()
  @IsOptional()
  relationBn?: string;

  // Note: If the photo is uploaded via Multer as a file, you do not strictly
  // need this in the DTO unless you also allow users to submit a direct image URL.
  @ApiPropertyOptional({
    example: 'https://cdn.example.com/dependents/1.jpg',
  })
  @IsString()
  @IsOptional()
  photoUrl?: string;
}
