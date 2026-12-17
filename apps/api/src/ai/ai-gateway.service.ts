import { Injectable } from "@nestjs/common";
import {
  AIRouter,
  GeminiProvider,
  OpenAIProvider,
} from "@repo/ai";
import { prisma } from "@repo/database";

@Injectable()
export class AIGatewayService {
  readonly router: AIRouter;
  readonly isGeminiConfigured: boolean;

  constructor() {
    const geminiKey = process.env.GEMINI_API_KEY?.trim() || undefined;
    this.isGeminiConfigured = Boolean(geminiKey);

    const openaiEnabled = process.env.OPENAI_ENABLED === "true";
    const budget = Number(process.env.AI_GLOBAL_DAILY_BUDGET_USD ?? "0");
    const allowPaidFallback = process.env.AI_FALLBACK_ENABLED === "true";

    this.router = new AIRouter({
      providers: {
        gemini: new GeminiProvider(geminiKey),
        openai: new OpenAIProvider({
          apiKey: process.env.OPENAI_API_KEY?.trim(),
          enabled: openaiEnabled,
          globalDailyBudgetUsd: budget,
        }),
      },
      policy: {
        primary: (process.env.AI_PRIMARY_PROVIDER as "gemini" | "openai") || "gemini",
        fallback: (process.env.AI_FALLBACK_PROVIDER as "gemini" | "openai") || "openai",
        allowPaidFallback,
        openaiEnabled,
        globalDailyBudgetUsd: budget,
        maxRequestsPerUserPerDay: Number(process.env.AI_MAX_REQUESTS_PER_USER_PER_DAY ?? "10"),
        maxInputCharacters: Number(process.env.AI_MAX_INPUT_CHARACTERS ?? "30000"),
        maxOutputTokens: Number(process.env.AI_MAX_OUTPUT_TOKENS ?? "2500"),
        models: {
          gemini: process.env.GEMINI_MODEL || "gemini-2.5-flash",
          openai: process.env.OPENAI_MODEL || "gpt-4o-mini",
        },
      },
      getUserDailyRequestCount: async (userId: string) => {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        return prisma.aIUsageLog.count({
          where: {
            userId,
            createdAt: { gte: startOfDay },
            status: "SUCCESS",
          },
        });
      },
      onUsage: async (event) => {
        await prisma.aIUsageLog.create({
          data: {
            userId: event.userId,
            provider: event.provider,
            model: event.model,
            task: event.task,
            promptVersion: event.promptVersion,
            inputCharacters: event.inputCharacters,
            outputTokens: event.outputTokens,
            estimatedCostUsd: event.estimatedCostUsd,
            latencyMs: event.latencyMs,
            status: event.status,
            errorCode: event.errorCode,
          },
        });
      },
    });
  }
}
