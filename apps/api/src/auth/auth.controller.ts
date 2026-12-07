import { Body, Controller, Get, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Response } from "express";
import { AuditService } from "./audit.service";
import { AuthService, SESSION_COOKIE } from "./auth.service";
import { CSRF_COOKIE, newCsrfToken } from "./csrf.guard";
import { RequestWithUser, SessionGuard } from "./session.guard";

@Controller("v1")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  /** User | null (null while signed out) — never an error. */
  @Get("me")
  async me(@Req() req: RequestWithUser) {
    return this.auth.userForToken(req.cookies?.[SESSION_COOKIE]);
  }

  @Post("auth/sign-in")
  @HttpCode(200)
  async signIn(@Req() req: RequestWithUser, @Body() body: { email: string; password: string }) {
    return this.auth.beginSignIn(body.email, "PASSWORD", { ip: req.ip });
  }

  @Post("auth/google")
  @HttpCode(200)
  async signInWithGoogle(@Req() req: RequestWithUser, @Body() body: { email: string }) {
    // Google sign-in only works for an ACTIVE member (SPEC › Access).
    // The ID token is verified server-side when real OAuth lands.
    return this.auth.beginSignIn(body.email, "GOOGLE", { ip: req.ip });
  }

  @Post("auth/verify")
  @HttpCode(200)
  async verify(
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
    @Body() body: { email: string; code: string },
  ) {
    const user = await this.auth.verifySignInCode(body.email, body.code);
    const tokenHash = await this.auth.issueSessionToken(user.id, {
      ip: req.ip,
      userAgent: typeof req.headers?.["user-agent"] === "string" ? req.headers["user-agent"] : undefined,
    });
    const cookie = this.auth.sessionCookie(tokenHash);
    res.cookie(cookie.name, cookie.value, cookie.options);
    // Double-submit CSRF token: readable by our JS, echoed in x-csrf-token.
    res.cookie(CSRF_COOKIE, newCsrfToken(), {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 86_400_000,
    });
    return { user };
  }

  @Post("auth/sign-out")
  @HttpCode(204)
  async signOut(@Req() req: RequestWithUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.signOutToken(req.cookies?.[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
  }
}
