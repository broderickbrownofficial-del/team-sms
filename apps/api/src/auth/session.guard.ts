import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { AuthService } from "./auth.service";

/** Reads the httpOnly session cookie; 401 when signed out or disabled. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user = await this.auth.userForToken(req.cookies?.[SESSION_COOKIE_NAME]);
    if (!user) throw new UnauthorizedException();
    (req as RequestWithUser).user = user;
    return true;
  }

  /** Socket connections authenticate with the same session cookie. */
  async canConnect(token: string | undefined) {
    return this.auth.userForToken(token);
  }
}

export const SESSION_COOKIE_NAME = "sms_session";

export interface RequestWithUser {
  user: {
    id: string;
    email: string;
    displayName: string;
    photoUrl: string | null;
    role: string;
    status: string;
    workspaceId: string | null;
    signature: string | null;
  };
  cookies?: Record<string, string>;
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
}
