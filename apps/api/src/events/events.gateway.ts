import { Injectable, Logger } from "@nestjs/common";
import fs from "node:fs";

/** Echoes gateway events to a file — CI cats it after the run. */
function fileLog(line: string): void {
  try {
    fs.appendFileSync(process.env.GATEWAY_LOG ?? "/tmp/gateway.log", `${new Date().toISOString()} ${line}\n`);
  } catch {
    /* ignore */
  }
}
import { Server } from "socket.io";
import IORedis from "ioredis";
import { SessionGuard } from "../auth/session.guard";

/**
 * Socket.IO gateway (docs/SPEC.md › Tech stack: live updates over Socket.IO).
 * The worker publishes progress on a redis pub/sub channel; this gateway
 * relays it to the signed-in user's workspace room.
 */
@Injectable()
export class EventsGateway {
  private readonly logger = new Logger(EventsGateway.name);
  private server: Server | null = null;
  private subscriber: IORedis | null = null;

  attach(server: Server, guard: SessionGuard): void {
    this.server = server;
    fileLog("gateway attached");
    this.logger.log("gateway attached — waiting for sockets");
    server.on("connection", async (socket) => {
      fileLog(`socket connecting ${socket.id}`);
      this.logger.log(`socket connecting (${socket.id})`);
      // The browser connects with credentials; the session cookie identifies it.
      const cookie = socket.handshake.headers.cookie ?? "";
      // Express URI-encodes the cookie value; the raw header needs decoding.
      const token = /sms_session=([^;]+)/.exec(cookie)?.[1];
      const user = await guard.canConnect(token ? decodeURIComponent(token) : undefined);
      if (!user) {
        fileLog(`socket auth FAILED ${socket.id}`);
        this.logger.warn(`socket auth failed — disconnecting (${socket.id})`);
        socket.disconnect(true);
        return;
      }
      if (user.workspaceId) socket.join(`ws:${user.workspaceId}`);
      fileLog(`socket joined ws:${user.workspaceId}`);
      this.logger.log(`socket ${socket.id} joined ws:${user.workspaceId}`);
      socket.on("disconnect", () => {});
    });

    // Relay worker-published events into the workspace rooms.
    const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
    this.subscriber = new IORedis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: null });
    this.subscriber.connect().catch(() => {});
    this.subscriber.subscribe("ws-events", (err) => {
      if (err) this.logger.error(`subscribe failed: ${String(err)}`);
      else this.logger.log("subscribed to ws-events");
    });
    this.subscriber.on("message", (_channel, message) => {
      try {
        const { workspaceId, event, data } = JSON.parse(message) as { workspaceId: string; event: string; data: unknown };
        fileLog(`relay ${event} → ws:${workspaceId}`);
        this.logger.log(`relay ${event} → ws:${workspaceId}`);
        this.server?.to(`ws:${workspaceId}`).emit(event, data);
      } catch {
        /* ignore malformed */
      }
    });
  }

  clientCount(): number {
    return this.server?.engine.clientsCount ?? 0;
  }

  async close() {
    await this.subscriber?.quit().catch(() => {});
  }
}
