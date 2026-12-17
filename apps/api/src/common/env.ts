import { z } from "zod";

export const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(3001),
  WEB_URL: z.string().url().default("http://localhost:3000"),
  API_URL: z.string().url().default("http://localhost:3001"),
  ALLOWED_ORIGINS: z.string().optional(),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().default("redis://127.0.0.1:6380"),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  AI_PRIMARY_PROVIDER: z.enum(["gemini", "openai", "anthropic"]).default("gemini"),
  AI_FALLBACK_PROVIDER: z.enum(["gemini", "openai", "anthropic"]).default("openai"),
  AI_FALLBACK_ENABLED: z.coerce.boolean().default(false),
  OPENAI_ENABLED: z.coerce.boolean().default(false),
  AI_MAX_REQUESTS_PER_USER_PER_DAY: z.coerce.number().int().min(1).default(10),
  AI_MAX_INPUT_CHARACTERS: z.coerce.number().int().min(1000).default(30000),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(100).default(2500),
  AI_GLOBAL_DAILY_BUDGET_USD: z.coerce.number().min(0).default(0),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  LOCAL_PRIVATE_STORAGE_PATH: z.string().default("./.private-storage"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(10),
  EMAIL_PROVIDER: z.enum(["console", "resend"]).default("console"),
  RESEND_API_KEY: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  ENABLE_SWAGGER: z.coerce.boolean().default(false),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function validateEnv(): AppEnv {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Startup environment validation failed: ${details}`);
  }

  if (parsed.data.NODE_ENV === "production") {
    if (
      parsed.data.AUTH_SECRET.length < 32 ||
      parsed.data.AUTH_SECRET.includes("change-me") ||
      parsed.data.AUTH_SECRET.includes("dev-only")
    ) {
      throw new Error(
        "Startup failed: AUTH_SECRET must be a strong 32+ character random secret in production."
      );
    }
    if (!parsed.data.ALLOWED_ORIGINS && parsed.data.WEB_URL.includes("localhost")) {
      throw new Error(
        "Startup failed: Configure ALLOWED_ORIGINS or WEB_URL with your production domain."
      );
    }
  }

  return parsed.data;
}
