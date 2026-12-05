import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ["log", "warn", "error"], rawBody: true });
  app.setGlobalPrefix("api");
  // The session lives in an httpOnly cookie, so the web origins must send it.
  const origins = (process.env.WEB_URL ?? "http://localhost:3000,http://localhost:3016").split(",").map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: true });
  app.use(cookieParser());
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port, "0.0.0.0");
  console.log(`API listening on 0.0.0.0:${port} (prefix /api)`);
}

void bootstrap();
