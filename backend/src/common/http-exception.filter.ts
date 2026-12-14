import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

interface ErrorPayload {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
  path?: string;
  timestamp?: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        code = exception.name;
      } else {
        const obj = body as Record<string, unknown>;
        code = (obj.error as string) ?? exception.name;
        const rawMessage = obj.message;
        if (Array.isArray(rawMessage)) {
          message = 'Validation failed';
          details = rawMessage;
          code = 'VALIDATION_ERROR';
        } else if (typeof rawMessage === 'string') {
          message = rawMessage;
        }
        if (obj.details !== undefined) details = obj.details;
      }
    } else if (exception instanceof Error) {
      const errObj = exception as Error & { code?: string; errno?: number };
      if (errObj.code === 'ER_DUP_ENTRY') {
        status = HttpStatus.CONFLICT;
        code = 'DUPLICATE_ENTRY';
        message = 'A record with the same unique value already exists';
      } else if (errObj.code === 'ER_LOCK_DEADLOCK' || errObj.code === 'ER_LOCK_WAIT_TIMEOUT') {
        status = HttpStatus.CONFLICT;
        code = 'CONCURRENT_UPDATE';
        message = 'The record was changed by another request. Please retry.';
      } else {
        message = exception.message;
        this.logger.error(`${request.method} ${request.url} -> ${exception.message}`, exception.stack);
      }
    }

    const payload: ErrorPayload = {
      statusCode: status,
      error: code,
      message,
      ...(details !== undefined ? { details } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    };
    response.status(status).json(payload);
  }
}
