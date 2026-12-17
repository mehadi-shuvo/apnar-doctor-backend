declare module 'cloudinary' {
  import type { Transform } from 'node:stream';

  export interface UploadApiResponse {
    secure_url: string;
    [key: string]: unknown;
  }

  export interface UploadApiErrorResponse {
    message?: string;
    [key: string]: unknown;
  }

  export interface UploadApiOptions {
    folder?: string;
    resource_type?: string;
    [key: string]: unknown;
  }

  export interface ConfigOptions {
    cloud_name?: string;
    api_key?: string;
    api_secret?: string;
    [key: string]: unknown;
  }

  export type UploadResponseCallback = (
    error?: UploadApiErrorResponse,
    result?: UploadApiResponse,
  ) => void;

  export const v2: {
    config(options: ConfigOptions): ConfigOptions;
    uploader: {
      upload_stream(
        options: UploadApiOptions,
        callback: UploadResponseCallback,
      ): Transform;
    };
  };
}
