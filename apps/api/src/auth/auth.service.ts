import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "./audit.service";

/** 6-digit codes expire after 10 minutes (docs/SPEC.md › Access). */
export const CODE_TTL_MS = 10 * 60_000;
/** 5 wrong codes burn the clock — the sign-in starts over. */
export const MAX_ATTEMPTS = 5;
/** 5 wrong passwords lock sign-in for 60 s (docs/API.md › Access). */
export const LOCK_MS = 60_000;
export const SESSION_COOKIE = "sms_session";
export const SESSION_TTL_MS = 30 * 86_400_000;

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  role: string;
  status: string;
  workspaceId: string | null;
  signature: string | null;
}

@Injectable()
export class AuthService {
  /** Per-email failure counts + lock timestamps (this API process). */
  private readonly failures = new Map<string, { count: number; lockedUntil: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- errors ----------

  /** Unknown email and wrong password get the SAME generic 401 — no probing. */
  generic(): never {
    const err = new Error("Not authorised. Check your email and password.");
    (err as Error & { status?: number }).status = 401;
    throw err;
  }

  private locked(seconds: number): never {
    const err = new Error(`Too many attempts. Try again in ${seconds}s.`);
    (err as Error & { status?: number }).status = 423;
    throw err;
  }

  // ---------- rate limiting (per email, per API process) ----------

  private checkLock(email: string): void {
    const entry = this.failures.get(email);
    if (entry && entry.lockedUntil > Date.now()) {
      this.locked(Math.ceil((entry.lockedUntil - Date.now()) / 1000));
    }
  }

  registerPasswordFail(email: string): void {
    this.checkLock(email);
    const entry = this.failures.get(email) ?? { count: 0, lockedUntil: 0 };
    entry.count += 1;
    if (entry.count >= MAX_ATTEMPTS) {
      entry.count = 0;
      entry.lockedUntil = Date.now() + LOCK_MS;
    }
    this.failures.set(email, entry);
  }

  // ---------- sign-in: password or Google, then the 6-digit code ----------

  async beginSignIn(email: string, via: "PASSWORD" | "GOOGLE", meta: { ip?: string } = {}): Promise<{ sent: boolean; codeHint?: string }> {
    const clean = email.trim().toLowerCase();
    this.checkLock(clean);
    const user = await this.prisma.user.findUnique({ where: { email: clean } });
    // Uninvited, disabled or deleted accounts: the SAME generic 401.
    if (!user || user.status !== "ACTIVE") {
      this.registerPasswordFail(clean);
      this.generic();
    }
    await this.audit.write(user.workspaceId, user.id, "sign-in", `${via === "GOOGLE" ? "Google" : "Password"} sign-in started for ${clean}.`, { ip: meta.ip });
    const code = String(Math.floor(100_000 + Math.random() * 900_000));
    await this.prisma.emailCode.create({
      data: {
        email: clean,
        codeHash: await this.hash(code),
        purpose: "SIGN_IN",
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      },
    });
    await this.deliverCode(clean, code);
    // In development the code is returned so the mock-style flow works; the
    // production build drops the codeHint (docs/API.md › Access).
    if (process.env.NODE_ENV !== "production") return { sent: true, codeHint: code };
    return { sent: true };
  }

  async verifySignInCode(email: string, code: string): Promise<SessionUser> {
    const clean = email.trim().toLowerCase();
    this.checkLock(clean);
    const row = await this.prisma.emailCode.findFirst({
      where: { email: clean, purpose: "SIGN_IN", usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    const ok = row ? await this.verify(row.codeHash, code.trim()) : false;
    if (!row || !ok) {
      if (row) {
        // 5 wrong codes burn the challenge (SPEC › Access).
        const attempts = row.attempts + 1;
        if (attempts >= MAX_ATTEMPTS) {
          await this.prisma.emailCode.delete({ where: { id: row.id } });
          const entry = this.failures.get(clean) ?? { count: 0, lockedUntil: 0 };
          entry.lockedUntil = Date.now() + LOCK_MS;
          this.failures.set(clean, entry);
        } else {
          await this.prisma.emailCode.update({ where: { id: row.id }, data: { attempts } });
        }
      }
      const err = new Error("Wrong or expired code.");
      (err as Error & { status?: number }).status = 401;
      throw err;
    }
    await this.prisma.emailCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    const user = await this.prisma.user.findUnique({ where: { email: clean } });
    if (!user || user.status !== "ACTIVE") this.generic();
    this.failures.delete(clean);
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      photoUrl: user.photoUrl,
      role: user.role,
      status: user.status,
      workspaceId: user.workspaceId,
      signature: user.signature,
    };
  }

  /** Sessions live in httpOnly secure cookies; only the hash is stored. */
  async issueSessionToken(userId: string, meta: { ip?: string; userAgent?: string } = {}): Promise<string> {
    const tokenHash = await this.hash(crypto.randomUUID() + crypto.randomUUID());
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash,
        ip: meta.ip,
        userAgent: meta.userAgent,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    await this.prisma.user.update({ where: { id: userId }, data: { lastSignInAt: new Date() } });
    await this.prisma.membership.updateMany({
      where: { userId },
      data: { lastSignInAt: new Date(), status: "ACTIVE" },
    });
    this.failures.delete((await this.prisma.user.findUnique({ where: { id: userId } }))?.email ?? "");
    return tokenHash;
  }

  sessionCookie(tokenHash: string): { name: string; value: string; options: Record<string, unknown> } {
    return {
      name: SESSION_COOKIE,
      value: tokenHash,
      options: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_TTL_MS,
      },
    };
  }

  async userForToken(tokenHash: string | undefined): Promise<SessionUser | null> {
    if (!tokenHash) return null;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() < Date.now()) return null;
    if (session.user.status !== "ACTIVE") {
      // Disable = immediate logout: the session dies with the account.
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }
    await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
    return {
      id: session.user.id,
      email: session.user.email,
      displayName: session.user.displayName,
      photoUrl: session.user.photoUrl,
      role: session.user.role,
      status: session.user.status,
      workspaceId: session.user.workspaceId,
      signature: session.user.signature,
    };
  }

  async signOutToken(tokenHash: string | undefined): Promise<void> {
    if (tokenHash) await this.prisma.session.deleteMany({ where: { tokenHash } });
  }

  /** Disable = kick out: delete every session of that user NOW. */
  killSessions(userId: string): Promise<{ count: number }> {
    return this.prisma.session.deleteMany({ where: { userId } });
  }

  // ---------- crypto + email ----------

  async hash(value: string): Promise<string> {
    const argon2 = await import("@node-rs/argon2");
    return argon2.hash(value);
  }

  async verify(storedHash: string, value: string): Promise<boolean> {
    const argon2 = await import("@node-rs/argon2");
    return argon2.verify(storedHash, value);
  }

  private async deliverCode(email: string, code: string): Promise<void> {
    // Mailpit in development; SMTP in production. Without SMTP env the code is
    // logged so a developer can finish the flow.
    const host = process.env.SMTP_HOST;
    if (host) {
      const nodemailer = await import("nodemailer");
      const transporter = nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT ?? 1025),
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" }
          : undefined,
      });
      await transporter.sendMail({
        from: process.env.MAIL_FROM ?? "Team SMS <no-reply@example.com>",
        to: email,
        subject: "Your sign-in code",
        text: `Your code is ${code}. It expires in 10 minutes.`,
      });
      return;
    }
    console.log(`[auth] sign-in code for ${email}: ${code} (expires in 10 min)`);
  }
}
