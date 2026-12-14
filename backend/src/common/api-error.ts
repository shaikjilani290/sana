import { HttpException, HttpStatus } from '@nestjs/common';

export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
}

/**
 * All business errors use a stable machine readable `code` so the frontend can
 * branch on the reason (for example MATRIX_FULL or INSUFFICIENT_BALANCE).
 */
export class ApiError extends HttpException {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super({ statusCode, error: code, message, details } satisfies ApiErrorBody, statusCode);
  }
}

export const badRequest = (code: string, message: string, details?: unknown): ApiError =>
  new ApiError(HttpStatus.BAD_REQUEST, code, message, details);

export const unauthorized = (code: string, message: string): ApiError =>
  new ApiError(HttpStatus.UNAUTHORIZED, code, message);

export const forbidden = (code: string, message: string): ApiError =>
  new ApiError(HttpStatus.FORBIDDEN, code, message);

export const notFound = (code: string, message: string): ApiError =>
  new ApiError(HttpStatus.NOT_FOUND, code, message);

export const conflict = (code: string, message: string): ApiError =>
  new ApiError(HttpStatus.CONFLICT, code, message);

export const unprocessable = (code: string, message: string, details?: unknown): ApiError =>
  new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, code, message, details);

export const tooManyRequests = (code: string, message: string): ApiError =>
  new ApiError(HttpStatus.TOO_MANY_REQUESTS, code, message);
