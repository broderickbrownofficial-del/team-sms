import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import { Server as HttpServer } from "node:http";
import { Server as IOServer } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { AppModule } from "./app.module";
import { EventsGateway } from "./events/events.gateway";
import { SessionGuard } from "./auth/session.guard";
import { initErrorTracking } from "./common/error-tracking";
import { TestErrorFilter } from "./common/test-error.filter";
import { CsrfGuard } from "./auth/csrf.guard";

initErrorTracking();
process.on("unhandledRejection", (e) => console.error("[unhandledRejection]", e));

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ["log", "warn", "error"],
    rawBody: true, // webhook signature verification reads the raw bytes
    bodyParser: false,
  });
  app.setGlobalPrefix("api");
  // The session lives in an httpOnly cookie, so the web origins must send it.
  const origins = (process.env.WEB_URL ?? "http://localhost:3000,http://localhost:3016").split(",").map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: true });
  app.use(cookieParser());
  app.useGlobalFilters(new TestErrorFilter());
  app.useGlobalGuards(new CsrfGuard());
  // Contact-import sheets ride in the JSON body (50k+ rows); Twilio webhooks
  // arrive form-encoded. Raw bodies stay available for signature checks.
  app.useBodyParser("json", { limit: "64mb" });
  app.useBodyParser("urlencoded", { limit: "64mb", extended: true });
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port, "0.0.0.0");
  // Socket.IO for live updates (SPEC › Tech stack): import progress, etc.
  const httpServer = app.getHttpServer() as HttpServer;
  const io = new IOServer(httpServer, { cors: { origin: origins, credentials: true } });
  // The Redis adapter: rooms and emits work across API instances.
  const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
  const pubClient = new (await import("ioredis")).default(redisUrl, { maxRetriesPerRequest: null });
  const subClient = pubClient.duplicate();
  io.adapter(createAdapter(pubClient, subClient));
  const guard = app.get(SessionGuard);
  app.get(EventsGateway).attach(io, guard);
  console.log(`API listening on 0.0.0.0:${port} (prefix /api)`);
}

void bootstrap();
