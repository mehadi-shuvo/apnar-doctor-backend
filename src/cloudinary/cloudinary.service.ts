import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import type { UploadApiErrorResponse, UploadApiResponse } from 'cloudinary';
import type { MulterUploadedFile } from '../common/types/uploaded-file.type';

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);

  constructor(private readonly configService: ConfigService) {}

  async uploadImage(
    file: MulterUploadedFile,
    folder = 'apnar-doctor/doctors',
  ): Promise<UploadApiResponse> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Image file is required');
    }

    const cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET');

    if (!cloudName || !apiKey || !apiSecret) {
      this.logger.error('Cloudinary credentials are not configured');

      throw new InternalServerErrorException(
        'Image upload service is not configured',
      );
    }

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    return new Promise<UploadApiResponse>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            folder,
            resource_type: 'image',
          },
          (error, result) => {
            if (error || !result) {
              reject(this.toUploadException(error));

              return;
            }

            resolve(result);
          },
        )
        .end(file.buffer);
    });
  }

  private toUploadException(error?: UploadApiErrorResponse) {
    const errorMessage = error?.message ?? 'Unknown Cloudinary error';
    const httpCode = error?.http_code;

    this.logger.error(
      `Cloudinary image upload failed${httpCode ? ` (${httpCode})` : ''}: ${errorMessage}`,
    );

    if (
      errorMessage.includes('ENOTFOUND') ||
      errorMessage.includes('EAI_AGAIN') ||
      errorMessage.includes('ETIMEDOUT') ||
      errorMessage.includes('ECONNRESET') ||
      errorMessage.includes('ECONNREFUSED') ||
      httpCode === 499 ||
      httpCode === 500 ||
      httpCode === 502 ||
      httpCode === 503 ||
      httpCode === 504
    ) {
      return new ServiceUnavailableException(
        'Image upload service is temporarily unavailable',
      );
    }

    if (httpCode === 400 || httpCode === 401 || httpCode === 403) {
      return new BadRequestException('Image upload request was rejected');
    }

    return new InternalServerErrorException('Image upload failed');
  }
}
