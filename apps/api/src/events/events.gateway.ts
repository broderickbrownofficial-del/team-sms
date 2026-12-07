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
      // Presence (SPEC › Admin dashboard): online while a socket is live,
      // away after 5 idle minutes, offline when the last socket closes.
      this.trackPresence(user.id, 1);
      const beat = setInterval(() => void this.trackPresence(user.id, 0), 60_000);
      socket.on("disconnect", () => {
        clearInterval(beat);
        this.trackPresence(user.id, -1);
      });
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

  private userSockets = new Map<string, number>();

  /** delta = +1 (connected), -1 (disconnected), 0 (heartbeat). */
  private async trackPresence(userId: string, delta: number): Promise<void> {
    try {
      const count = Math.max(0, (this.userSockets.get(userId) ?? 0) + delta);
      this.userSockets.set(userId, count);
      const redis = this.presenceRedis();
      if (count > 0) await redis.set(`presence:${userId}`, String(Date.now()));
      else await redis.set(`presence:${userId}`, String(Date.now() - 16 * 60_000));
    } catch {
      /* presence is best-effort */
    }
  }

  private presenceRedis(): IORedis {
    if (!this.presenceClient) {
      this.presenceClient = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null, lazyConnect: true });
      this.presenceClient.connect().catch(() => {});
    }
    return this.presenceClient;
  }

  private presenceClient: IORedis | null = null;

  clientCount(): number {
    return this.server?.engine.clientsCount ?? 0;
  }

  async close() {
    await this.subscriber?.quit().catch(() => {});
  }
}
