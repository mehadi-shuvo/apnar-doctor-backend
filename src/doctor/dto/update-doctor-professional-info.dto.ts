import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

const parseJsonArray = (value: unknown): unknown => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value !== 'string') {
    return value;
  }

  try {
    const parsedValue: unknown = JSON.parse(value);

    return parsedValue;
  } catch {
    return value;
  }
};

const parseBoolean = (value: unknown): unknown => {
  if (typeof value !== 'string') {
    return value;
  }

  if (value.toLowerCase() === 'true') {
    return true;
  }

  if (value.toLowerCase() === 'false') {
    return false;
  }

  return value;
};

export class DoctorSpecializationInputDto {
  @ApiPropertyOptional({ example: 'spec_123' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ example: 'Cardiology' })
  @IsString()
  specializationEn!: string;

  @ApiPropertyOptional({ example: 'Cardiology BN' })
  @IsOptional()
  @IsString()
  specializationBn?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseBoolean(value))
  @IsBoolean()
  isPrimary?: boolean;
}

export class DoctorQualificationInputDto {
  @ApiPropertyOptional({ example: 'qual_123' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ example: 'MBBS' })
  @IsString()
  degreeEn!: string;

  @ApiPropertyOptional({ example: 'MBBS BN' })
  @IsOptional()
  @IsString()
  degreeBn?: string;

  @ApiPropertyOptional({ example: 'Dhaka Medical College' })
  @IsOptional()
  @IsString()
  institution?: string;

  @ApiPropertyOptional({ example: 2015, minimum: 1900 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  year?: number;
}

export class UpdateDoctorProfessionalInfoDto {
  @ApiPropertyOptional({ type: [DoctorSpecializationInputDto] })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseJsonArray(value))
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DoctorSpecializationInputDto)
  specializations?: DoctorSpecializationInputDto[];

  @ApiPropertyOptional({ type: [DoctorQualificationInputDto] })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseJsonArray(value))
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DoctorQualificationInputDto)
  qualifications?: DoctorQualificationInputDto[];
}

export class DeleteDoctorProfessionalInfoDto {
  @ApiPropertyOptional({ type: [String], example: ['spec_123'] })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseJsonArray(value))
  @IsArray()
  @IsString({ each: true })
  specializationIds?: string[];

  @ApiPropertyOptional({ type: [String], example: ['qual_123'] })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseJsonArray(value))
  @IsArray()
  @IsString({ each: true })
  qualificationIds?: string[];
}
