import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { Server as HttpServer } from "node:http";
import { Server as IOServer } from "socket.io";
import { AppModule } from "./app.module";
import { EventsGateway } from "./events/events.gateway";
import { SessionGuard } from "./auth/session.guard";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ["log", "warn", "error"], rawBody: true });
  app.setGlobalPrefix("api");
  // The session lives in an httpOnly cookie, so the web origins must send it.
  const origins = (process.env.WEB_URL ?? "http://localhost:3000,http://localhost:3016").split(",").map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: true });
  app.use(cookieParser());
  // Contact-import sheets ride in the request body (50k+ rows).
  const json = await import("express").then((m) => m.json);
  app.use(json({ limit: "64mb" }));
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port, "0.0.0.0");
  // Socket.IO for live updates (SPEC › Tech stack): import progress, etc.
  const httpServer = app.getHttpServer() as HttpServer;
  const io = new IOServer(httpServer, { cors: { origin: origins, credentials: true } });
  const guard = app.get(SessionGuard);
  app.get(EventsGateway).attach(io, guard);
  console.log(`API listening on 0.0.0.0:${port} (prefix /api)`);
}

void bootstrap();
