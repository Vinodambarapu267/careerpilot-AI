import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { prisma } from "@repo/database";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  sessionId: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const req = ctx.switchToHttp().getRequest();
    return req.user;
  }
);

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const SESSION_CACHE_TTL_MS = 15_000;
const sessionCache = new Map<
  string,
  { user: AuthenticatedUser; expiresAtMs: number; cacheUntilMs: number }
>();

export function invalidateSessionCache(tokenHash?: string) {
  if (tokenHash) {
    sessionCache.delete(tokenHash);
  } else {
    sessionCache.clear();
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    const cookieHeader: string | undefined = req.headers?.cookie;

    let rawToken: string | undefined;
    if (authHeader?.startsWith("Bearer ")) {
      rawToken = authHeader.slice(7).trim();
    } else if (cookieHeader) {
      const match = cookieHeader.match(/(?:^|;\s*)session_token=([^;]+)/);
      if (match) rawToken = decodeURIComponent(match[1]);
    }

    if (!rawToken) {
      throw new UnauthorizedException("Missing authentication session token.");
    }

    const tokenHash = hashSessionToken(rawToken);
    const now = Date.now();
    const cached = sessionCache.get(tokenHash);
    if (cached && cached.cacheUntilMs > now && cached.expiresAtMs > now) {
      req.user = cached.user;
      return true;
    }

    const session = await prisma.session.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            status: true,
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt < new Date() ||
      session.user.status === "SUSPENDED"
    ) {
      sessionCache.delete(tokenHash);
      throw new UnauthorizedException("Session is invalid or expired.");
    }

    const authUser: AuthenticatedUser = {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      sessionId: session.id,
    };

    if (sessionCache.size >= 5000) {
      const oldestKey = sessionCache.keys().next().value;
      if (oldestKey) sessionCache.delete(oldestKey);
    }
    sessionCache.set(tokenHash, {
      user: authUser,
      expiresAtMs: session.expiresAt.getTime(),
      cacheUntilMs: now + SESSION_CACHE_TTL_MS,
    });

    req.user = authUser;
    return true;
  }
}
