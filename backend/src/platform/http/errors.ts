import { ArgumentsHost, Catch, HttpException, Logger, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { ZodError, type ZodType } from "zod";

/** A business-rule failure with a stable code the frontend can react to. */
export class AppError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export const notFound = (what: string) => new AppError(404, "NOT_FOUND", `${what} not found`);

/** Parse untrusted input; a failure becomes a 400 with field-level messages. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  return schema.parse(input);
}

/** Maps every error to one JSON shape: { code, message, details? }. Never leaks SQL or stack traces. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger("HTTP");

  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (error instanceof ZodError) {
      res.status(400).json({
        code: "VALIDATION_FAILED",
        message: "Some fields are missing or invalid",
        details: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
      return;
    }
    if (error instanceof HttpException) {
      const body = error.getResponse();
      const status = error.getStatus();
      if (typeof body === "object" && body && "code" in body) {
        res.status(status).json(body);
      } else {
        res.status(status).json({ code: status === 404 ? "NOT_FOUND" : status === 403 ? "FORBIDDEN" : status === 401 ? "UNAUTHENTICATED" : "HTTP_ERROR", message: error.message });
      }
      return;
    }
    // PostgreSQL integrity rules (constraints and triggers) are the last line of defence.
    const pgCode = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    const pgMessage = (error as { message?: string })?.message ?? (error as { cause?: { message?: string } })?.cause?.message;
    if (pgCode === "23505") {
      res.status(409).json({ code: "DUPLICATE", message: "This record already exists" });
      return;
    }
    if (pgCode === "23514" || pgCode === "42501" || pgCode === "23503") {
      this.log.warn(`Integrity rule stopped a write: ${pgMessage}`);
      res.status(409).json({ code: "INTEGRITY_RULE", message: "The database refused this change because it would break a bookkeeping rule" });
      return;
    }
    this.log.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    res.status(500).json({ code: "INTERNAL_ERROR", message: "Something went wrong. Nothing was saved." });
  }
}
