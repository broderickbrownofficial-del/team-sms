import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import crypto from "node:crypto";
import fs from "node:fs";
import type { Request } from "express";
import { RequestWithUser } from "./session.guard";

/**
 * CSRF protection for the cookie session: double-submit token. The API sets a
 * `sms_csrf` cookie (readable by our own JS) and mutating requests must echo
 * it in the `x-csrf-token` header. Cross-site requests cannot read our
 * cookies, so they cannot forge the header (SameSite=lax is the second wall).
 */
export const CSRF_COOKIE = "sms_csrf";

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & RequestWithUser>();
    const method = req.method ?? "GET";
    if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;
    // The public webhook + API-key endpoints authenticate differently (provider
    // signatures / X-API-Key) and are exempt from the cookie CSRF dance.
    const url = req.originalUrl ?? "";
    if (url.includes("/webhooks/") || url.includes("/api/send-message") || url.includes("/auth/")) return true;
    const cookieToken = (req.cookies ?? {})[CSRF_COOKIE];
    const headerToken = (req.headers ?? {})["x-csrf-token"];
    if (!cookieToken || !headerToken || !tokensMatch(String(cookieToken), String(headerToken))) {
      if (process.env.NODE_ENV === "test") {
        try {
          fs.appendFileSync("/tmp/api-errors.log", `CSRF reject: cookie=${JSON.stringify(Object.keys(req.cookies ?? {}))} header=${headerToken ? "present" : "absent"}\n`);
        } catch { /* ignore */ }
      }
      throw new ForbiddenException("CSRF token missing or mismatched.");
    }
    return true;
  }
}

export function tokensMatch(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function newCsrfToken(): string {
  return crypto.randomBytes(24).toString("hex");
}
