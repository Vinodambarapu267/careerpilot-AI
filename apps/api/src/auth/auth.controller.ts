import { Body, Controller, Get, Inject, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { randomBytes } from "node:crypto";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  ForgotPasswordSchema,
  LoginSchema,
  RegisterSchema,
  ResetPasswordSchema,
  VerifyEmailSchema,
} from "@repo/contracts";
import { Request, Response } from "express";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "./auth.guard";
import { AuthService } from "./auth.service";

@ApiTags("auth")
@Controller()
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post("auth/register")
  async register(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = RegisterSchema.parse(body);
    const result = await this.auth.register(parsed);
    res.cookie("session_token", result.sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });
    return result;
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post("auth/login")
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const parsed = LoginSchema.parse(body);
    const result = await this.auth.login(parsed, req.headers["user-agent"]);
    res.cookie("session_token", result.sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });
    return result;
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Post("auth/logout")
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response
  ) {
    res.clearCookie("session_token");
    return this.auth.logout(user.sessionId, user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post("auth/verify-email")
  async verifyEmail(@Body() body: unknown) {
    const parsed = VerifyEmailSchema.parse(body);
    return this.auth.verifyEmail(parsed.token);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post("auth/forgot-password")
  async forgotPassword(@Body() body: unknown) {
    const parsed = ForgotPasswordSchema.parse(body);
    return this.auth.forgotPassword(parsed.email);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post("auth/reset-password")
  async resetPassword(@Body() body: unknown) {
    const parsed = ResetPasswordSchema.parse(body);
    return this.auth.resetPassword(parsed.token, parsed.newPassword);
  }

  @Get("auth/providers")
  getProviders() {
    return {
      credentials: true,
      googleOAuth: this.auth.isGoogleOAuthConfigured(),
    };
  }

  @Get("auth/google")
  startGoogleOAuth(@Res() res: Response) {
    if (!this.auth.isGoogleOAuthConfigured()) {
      const webUrl = process.env.WEB_URL || "http://localhost:3000";
      return res.redirect(`${webUrl}/login?oauthError=google_not_configured`);
    }
    const state = randomBytes(16).toString("hex");
    res.cookie("oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 10,
    });
    return res.redirect(this.auth.getGoogleAuthUrl(state));
  }

  @Get("auth/google/callback")
  async googleCallback(
    @Query("code") code: string | undefined,
    @Query("state") state: string | undefined,
    @Query("error") error: string | undefined,
    @Req() req: Request,
    @Res() res: Response
  ) {
    const webUrl = process.env.WEB_URL || "http://localhost:3000";
    if (error || !code) {
      return res.redirect(`${webUrl}/login?oauthError=${encodeURIComponent(error || "missing_code")}`);
    }
    const cookieHeader = req.headers?.cookie || "";
    const stateMatch = cookieHeader.match(/(?:^|;\s*)oauth_state=([^;]+)/);
    const savedState = stateMatch ? decodeURIComponent(stateMatch[1]) : undefined;
    if (!savedState || savedState !== state) {
      return res.redirect(`${webUrl}/login?oauthError=invalid_state`);
    }

    try {
      const result = await this.auth.handleGoogleCallback(code, req.headers["user-agent"]);
      res.clearCookie("oauth_state");
      res.cookie("session_token", result.sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 1000 * 60 * 60 * 24 * 7,
      });
      return res.redirect(`${webUrl}/auth/callback?token=${encodeURIComponent(result.sessionToken)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "oauth_failed";
      return res.redirect(`${webUrl}/login?oauthError=${encodeURIComponent(msg)}`);
    }
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Get("me")
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.getMe(user.id);
  }
}
