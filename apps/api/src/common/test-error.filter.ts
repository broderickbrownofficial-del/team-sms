import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from "@nestjs/common";
import fs from "node:fs";

/** Surfaces the real error message in 500s while NODE_ENV=test (CI debugging). */
@Catch()
export class TestErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const message = exception instanceof Error ? exception.message : String(exception);
    if (status >= 500 && process.env.NODE_ENV === "test") {
      try {
        fs.appendFileSync("/tmp/api-errors.log", `${new Date().toISOString()} ${message}\n${exception instanceof Error && exception.stack ? exception.stack : ""}\n`);
      } catch {
        /* ignore */
      }
    }
    res.status(status).json(status >= 500 ? { statusCode: status, message: process.env.NODE_ENV === "test" ? message : "Internal server error" } : exception instanceof HttpException ? exception.getResponse() : { statusCode: status, message });
  }
}
