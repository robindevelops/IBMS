import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module.js";

/** Builds the HTTP application (used by main.ts and by the tests). */
export async function createApp(options: { logger?: boolean } = {}): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: options.logger === false ? false : ["error", "warn", "log"] });
  app.setGlobalPrefix("api");
  app.set("trust proxy", "loopback"); // behind Caddy/Nginx on the same machine
  app.disable("x-powered-by");
  app.useBodyParser("json", { limit: "1mb" });
  app.use(cookieParser());
  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    req.requestId = randomUUID();
    res.setHeader("X-Request-Id", req.requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Cache-Control", "no-store");
    // CSRF defence alongside SameSite=Lax cookies: state-changing calls must be JSON,
    // which a cross-site HTML form cannot send.
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !req.is("application/json") && req.headers["content-length"] !== "0" && req.headers["content-length"] !== undefined) {
      res.status(415).json({ code: "JSON_REQUIRED", message: "Send JSON" });
      return;
    }
    next();
  });
  const origin = process.env.FRONTEND_ORIGIN;
  if (origin) app.enableCors({ origin, credentials: true });
  app.enableShutdownHooks();
  return app;
}
