import { ZodType, ZodTypeDef } from "zod";
import {
  AIProvider,
  AIProviderDisabledError,
  AIProviderName,
  AIProviderPolicy,
  AIQuotaExhaustedError,
  AIUsageEvent,
} from "./types";

export interface AIRouterDependencies {
  providers: Partial<Record<AIProviderName, AIProvider>>;
  policy: AIProviderPolicy;
  getUserDailyRequestCount?: (userId: string) => Promise<number>;
  onUsage?: (event: AIUsageEvent) => Promise<void> | void;
}

export class AIRouter {
  constructor(private readonly deps: AIRouterDependencies) {}

  private resolveModel(providerName: AIProviderName): string {
    if (providerName === "gemini") return this.deps.policy.models.gemini;
    if (providerName === "openai") return this.deps.policy.models.openai;
    throw new Error(`Unsupported provider: ${providerName}`);
  }

  private ensureProviderAllowed(providerName: AIProviderName): AIProvider {
    if (
      providerName === "openai" &&
      (!this.deps.policy.openaiEnabled || this.deps.policy.globalDailyBudgetUsd <= 0)
    ) {
      throw new AIProviderDisabledError("openai");
    }
    const provider = this.deps.providers[providerName];
    if (!provider) {
      throw new Error(`AI provider "${providerName}" is not registered.`);
    }
    return provider;
  }

  async generateStructured<T>(input: {
    userId?: string;
    task: string;
    promptVersion: string;
    system: string;
    prompt: string;
    schema: ZodType<T, ZodTypeDef, unknown>;
  }): Promise<{ data: T; provider: AIProviderName; model: string }> {
    const start = Date.now();
    const boundedPrompt = input.prompt.slice(0, this.deps.policy.maxInputCharacters);

    if (input.userId && this.deps.getUserDailyRequestCount) {
      const usedToday = await this.deps.getUserDailyRequestCount(input.userId);
      if (usedToday >= this.deps.policy.maxRequestsPerUserPerDay) {
        await this.deps.onUsage?.({
          userId: input.userId,
          provider: this.deps.policy.primary,
          model: this.resolveModel(this.deps.policy.primary),
          task: input.task,
          promptVersion: input.promptVersion,
          inputCharacters: boundedPrompt.length,
          outputTokens: 0,
          estimatedCostUsd: 0,
          latencyMs: Date.now() - start,
          status: "BLOCKED",
          errorCode: "USER_DAILY_QUOTA_EXCEEDED",
        });
        throw new AIQuotaExhaustedError(
          this.deps.policy.primary,
          `Daily AI request quota (${this.deps.policy.maxRequestsPerUserPerDay}) reached.`
        );
      }
    }

    const primaryName = this.deps.policy.primary;
    const primaryModel = this.resolveModel(primaryName);
    const primary = this.ensureProviderAllowed(primaryName);

    try {
      const res = await primary.generateStructured({
        task: input.task,
        system: input.system,
        prompt: boundedPrompt,
        schema: input.schema,
        model: primaryModel,
        maxOutputTokens: this.deps.policy.maxOutputTokens,
      });

      await this.deps.onUsage?.({
        userId: input.userId,
        provider: primaryName,
        model: primaryModel,
        task: input.task,
        promptVersion: input.promptVersion,
        inputCharacters: boundedPrompt.length,
        outputTokens: res.outputTokens ?? 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
        status: "SUCCESS",
      });

      return { data: res.data, provider: primaryName, model: primaryModel };
    } catch (err) {
      const isQuota = err instanceof AIQuotaExhaustedError;
      await this.deps.onUsage?.({
        userId: input.userId,
        provider: primaryName,
        model: primaryModel,
        task: input.task,
        promptVersion: input.promptVersion,
        inputCharacters: boundedPrompt.length,
        outputTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
        status: isQuota ? "QUOTA_EXHAUSTED" : "PROVIDER_ERROR",
        errorCode: err instanceof Error ? err.name : "UNKNOWN_ERROR",
      });

      // Strict zero-budget guard: NEVER silently fall back to paid OpenAI unless explicitly allowed
      const canFallback =
        this.deps.policy.allowPaidFallback &&
        this.deps.policy.fallback &&
        this.deps.policy.globalDailyBudgetUsd > 0 &&
        (this.deps.policy.fallback !== "openai" || this.deps.policy.openaiEnabled);

      if (!canFallback || !this.deps.policy.fallback) {
        throw err;
      }

      const fbName = this.deps.policy.fallback;
      const fbModel = this.resolveModel(fbName);
      const fallback = this.ensureProviderAllowed(fbName);
      const fbRes = await fallback.generateStructured({
        task: input.task,
        system: input.system,
        prompt: boundedPrompt,
        schema: input.schema,
        model: fbModel,
        maxOutputTokens: this.deps.policy.maxOutputTokens,
      });

      return { data: fbRes.data, provider: fbName, model: fbModel };
    }
  }
}
