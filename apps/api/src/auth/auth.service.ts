import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { prisma } from "@repo/database";
import { AuditService } from "../common/audit.service";
import { RedisCacheService } from "../common/cache.service";
import { hashSessionToken } from "./auth.guard";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Optional() @Inject(RedisCacheService) private readonly cache?: RedisCacheService
  ) {}

  private hashPassword(password: string): string {
    const salt = randomBytes(16).toString("hex");
    const derived = scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${derived}`;
  }

  private verifyPassword(password: string, stored: string): boolean {
    const [salt, hashHex] = stored.split(":");
    if (!salt || !hashHex) return false;
    const derived = scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hashHex, "hex");
    return storedBuf.length === derived.length && timingSafeEqual(derived, storedBuf);
  }

  async register(input: { email: string; password: string; fullName: string }) {
    const email = input.email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("An account with this email already exists.");
    }

    const verifyToken = randomBytes(24).toString("hex");
    const user = await prisma.user.create({
      data: {
        email,
        fullName: input.fullName.trim(),
        passwordHash: this.hashPassword(input.password),
        emailVerifyToken: verifyToken,
        status: "PENDING_VERIFICATION",
        profile: {
          create: {
            currentCountry: "IN",
            targetCountries: ["IN"],
            preferredWorkModes: ["REMOTE", "HYBRID"],
            preferredEmploymentTypes: ["FULL_TIME"],
          },
        },
      },
    });

    await this.audit.record({
      userId: user.id,
      action: "USER_REGISTERED",
      resourceType: "User",
      resourceId: user.id,
    });

    const sessionToken = await this.createSession(user.id);
    if (process.env.EMAIL_PROVIDER !== "resend" && process.env.NODE_ENV !== "production") {
      this.logger.debug(`Email verification queued for ${email}`);
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        status: user.status,
      },
      sessionToken,
      devVerificationToken: process.env.NODE_ENV !== "production" ? verifyToken : undefined,
    };
  }

  async login(input: { email: string; password: string }, userAgent?: string) {
    const email = input.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash || !this.verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedException("Invalid email or password.");
    }

    const sessionToken = await this.createSession(user.id, userAgent);
    await this.audit.record({
      userId: user.id,
      action: "USER_LOGIN",
      resourceType: "User",
      resourceId: user.id,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        status: user.status,
        emailVerifiedAt: user.emailVerifiedAt,
      },
      sessionToken,
    };
  }

  private async createSession(userId: string, userAgent?: string): Promise<string> {
    const rawToken = randomBytes(32).toString("hex");
    await prisma.session.create({
      data: {
        userId,
        tokenHash: hashSessionToken(rawToken),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
        userAgent,
      },
    });
    return rawToken;
  }

  async logout(sessionId: string, userId: string) {
    await prisma.session.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({
      userId,
      action: "USER_LOGOUT",
      resourceType: "Session",
      resourceId: sessionId,
    });
    return { ok: true };
  }

  async verifyEmail(token: string) {
    const user = await prisma.user.findFirst({ where: { emailVerifyToken: token } });
    if (!user) throw new BadRequestException("Invalid verification token.");
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: new Date(),
        emailVerifyToken: null,
        status: "ACTIVE",
      },
    });
    return { verified: true };
  }

  async forgotPassword(email: string) {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (!user) return { ok: true };
    const token = randomBytes(24).toString("hex");
    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetPasswordToken: token,
        resetPasswordExpiresAt: new Date(Date.now() + 1000 * 60 * 30),
      },
    });
    if (process.env.EMAIL_PROVIDER !== "resend" && process.env.NODE_ENV !== "production") {
      this.logger.debug(`Password reset queued for ${user.email}`);
    }
    return {
      ok: true,
      devResetToken: process.env.NODE_ENV !== "production" ? token : undefined,
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await prisma.user.findFirst({
      where: {
        resetPasswordToken: token,
        resetPasswordExpiresAt: { gt: new Date() },
      },
    });
    if (!user) throw new BadRequestException("Reset token is invalid or expired.");
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: this.hashPassword(newPassword),
        resetPasswordToken: null,
        resetPasswordExpiresAt: null,
      },
    });
    await prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  isGoogleOAuthConfigured(): boolean {
    return Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
    );
  }

  getGoogleAuthUrl(state: string): string {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      throw new BadRequestException(
        "Google OAuth is not configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env."
      );
    }
    const apiBase = process.env.API_URL || "http://localhost:3001";
    const redirectUri = `${apiBase}/api/v1/auth/google/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "offline",
      prompt: "select_account",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleGoogleCallback(code: string, userAgent?: string) {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new BadRequestException("Google OAuth credentials are missing.");
    }

    const apiBase = process.env.API_URL || "http://localhost:3001";
    const redirectUri = `${apiBase}/api/v1/auth/google/callback`;

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      throw new UnauthorizedException("Failed to exchange Google authorization code.");
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new UnauthorizedException("Google did not return an access token.");
    }

    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!profileRes.ok) {
      throw new UnauthorizedException("Failed to fetch Google user profile.");
    }

    const googleUser = (await profileRes.json()) as {
      email?: string;
      name?: string;
      email_verified?: boolean;
    };
    if (!googleUser.email) {
      throw new UnauthorizedException("Google account has no email address.");
    }

    const email = googleUser.email.toLowerCase().trim();
    let user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          fullName: googleUser.name?.trim() || email.split("@")[0],
          emailVerifiedAt: googleUser.email_verified ? new Date() : null,
          status: "ACTIVE",
          profile: {
            create: {
              currentCountry: "IN",
              targetCountries: ["IN"],
              preferredWorkModes: ["REMOTE", "HYBRID"],
              preferredEmploymentTypes: ["FULL_TIME"],
            },
          },
        },
      });
      await this.audit.record({
        userId: user.id,
        action: "USER_REGISTERED_GOOGLE_OAUTH",
        resourceType: "User",
        resourceId: user.id,
      });
    } else {
      await this.audit.record({
        userId: user.id,
        action: "USER_LOGIN_GOOGLE_OAUTH",
        resourceType: "User",
        resourceId: user.id,
      });
    }

    const sessionToken = await this.createSession(user.id, userAgent);
    return { user, sessionToken };
  }

  async getMe(userId: string) {
    const loader = async () =>
      prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          fullName: true,
          status: true,
          emailVerifiedAt: true,
          aiConsentGrantedAt: true,
          aiConsentVersion: true,
          notifyEmailEnabled: true,
          notifyInAppEnabled: true,
          createdAt: true,
        },
      });
    return this.cache ? this.cache.getOrSet(`me:${userId}`, 30, loader) : loader();
  }
}
