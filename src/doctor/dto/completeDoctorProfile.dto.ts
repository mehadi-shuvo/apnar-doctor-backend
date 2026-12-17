// dto/complete-doctor-profile.dto.ts

import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

const toTrimmedStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
};

export class CompleteDoctorProfileDto {
  @ApiPropertyOptional({ example: 'Dr. Rahim Ahmed' })
  @IsOptional()
  @IsString()
  fullNameEn?: string;

  @ApiPropertyOptional({ example: 'Dr. Rahim Ahmed BN' })
  @IsOptional()
  @IsString()
  fullNameBn?: string;

  @ApiPropertyOptional({ example: 'BMDC-12345' })
  @IsOptional()
  @IsString()
  registrationNo?: string;

  @ApiPropertyOptional({ example: 'Cardiology specialist.' })
  @IsOptional()
  @IsString()
  bioEn?: string;

  @ApiPropertyOptional({ example: 'Cardiology specialist BN.' })
  @IsOptional()
  @IsString()
  bioBn?: string;

  @ApiPropertyOptional({ example: 8, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  yearsOfExperience?: number;

  @ApiPropertyOptional({ example: 800, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  consultationFee?: number;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/doctors/1.jpg' })
  @IsOptional()
  @IsString()
  photoUrl?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['Bangla', 'English'],
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (Array.isArray(value)) {
      return toTrimmedStringArray(value);
    }

    if (typeof value === 'string') {
      const parsedValue = value.trim();

      if (!parsedValue) {
        return [];
      }

      try {
        const jsonValue: unknown = JSON.parse(parsedValue);

        if (Array.isArray(jsonValue)) {
          return toTrimmedStringArray(jsonValue);
        }
      } catch {
        return parsedValue.split(',').map((language) => language.trim());
      }

      return parsedValue.split(',').map((language) => language.trim());
    }

    return [];
  })
  @IsArray()
  @IsString({ each: true })
  languagesSpoken?: string[];
}
