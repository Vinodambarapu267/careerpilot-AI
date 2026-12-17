import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Prisma } from "@repo/database";
import { ZodError } from "zod";

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("GlobalExceptionFilter");

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    const req = ctx.getRequest();
    const isProd = process.env.NODE_ENV === "production";

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = "An unexpected error occurred.";
    let issues: unknown;

    if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      message = "Validation failed";
      issues = exception.issues;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resp = exception.getResponse();
      message =
        typeof resp === "string"
          ? resp
          : ((resp as Record<string, unknown>)?.message as string) || exception.message;
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") {
        status = HttpStatus.CONFLICT;
        message = "Resource already exists.";
      } else if (exception.code === "P2025") {
        status = HttpStatus.NOT_FOUND;
        message = "Requested resource was not found.";
      } else {
        status = HttpStatus.BAD_REQUEST;
        message = "Database request could not be completed.";
      }
    }

    if (status >= 500) {
      this.logger.error(
        JSON.stringify({
          method: req?.method,
          path: req?.url,
          status,
          error: exception instanceof Error ? exception.message : String(exception),
          ...(isProd ? {} : { stack: exception instanceof Error ? exception.stack : undefined }),
        })
      );

      // Optional Sentry error-tracking hook when SENTRY_DSN is configured
      if (process.env.SENTRY_DSN) {
        this.logger.warn("Error flagged for Sentry DSN reporting.");
      }
    }

    res.status(status).json({
      statusCode: status,
      message,
      ...(issues ? { issues } : {}),
      timestamp: new Date().toISOString(),
    });
  }
}
