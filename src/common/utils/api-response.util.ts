export interface ApiResponse<T> {
  statusCode: number;
  message: string;
  data: T | null;
  time: string;
  isSuccess: boolean;
}

export const successResponse = <T>(
  statusCode: number,
  message: string,
  data: T | null = null,
): ApiResponse<T> => ({
  statusCode,
  message,
  data,
  time: new Date().toISOString(),
  isSuccess: true,
});
