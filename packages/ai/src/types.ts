import { ZodTypeDef, ZodType } from "zod";

export type AIProviderName = "gemini" | "openai" | "anthropic";

export interface AIProvider {
  readonly name: AIProviderName;

  generateStructured<T>(input: {
    task: string;
    system: string;
    prompt: string;
    schema: ZodType<T, ZodTypeDef, unknown>;
    model: string;
    timeoutMs?: number;
    maxOutputTokens?: number;
  }): Promise<{ data: T; outputTokens?: number }>;

  generateText(input: {
    task: string;
    system: string;
    prompt: string;
    model: string;
    timeoutMs?: number;
    maxOutputTokens?: number;
  }): Promise<{ text: string; outputTokens?: number }>;
}

export interface AIProviderPolicy {
  primary: AIProviderName;
  fallback?: AIProviderName;
  allowPaidFallback: boolean;
  openaiEnabled: boolean;
  globalDailyBudgetUsd: number;
  maxRequestsPerUserPerDay: number;
  maxInputCharacters: number;
  maxOutputTokens: number;
  models: {
    gemini: string;
    openai: string;
  };
}

export interface AIUsageEvent {
  userId?: string;
  provider: string;
  model: string;
  task: string;
  promptVersion: string;
  inputCharacters: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: "SUCCESS" | "QUOTA_EXHAUSTED" | "VALIDATION_ERROR" | "PROVIDER_ERROR" | "BLOCKED";
  errorCode?: string;
}

export class AIQuotaExhaustedError extends Error {
  constructor(
    public readonly provider: string,
    message = "AI quota exhausted. Please retry later."
  ) {
    super(message);
    this.name = "AIQuotaExhaustedError";
  }
}

export class AIProviderDisabledError extends Error {
  constructor(
    public readonly provider: string,
    message = "AI provider is disabled by server budget policy."
  ) {
    super(message);
    this.name = "AIProviderDisabledError";
  }
}
