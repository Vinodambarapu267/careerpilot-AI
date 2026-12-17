import OpenAI from "openai";
import { ZodType, ZodTypeDef } from "zod";
import { AIProvider, AIProviderDisabledError, AIQuotaExhaustedError } from "../types";

export interface OpenAIProviderConfig {
  apiKey?: string;
  enabled: boolean;
  globalDailyBudgetUsd: number;
}

export class OpenAIProvider implements AIProvider {
  readonly name = "openai" as const;
  private readonly client: OpenAI | null;

  constructor(private readonly config: OpenAIProviderConfig) {
    this.client = config.enabled && config.apiKey ? new OpenAI({ apiKey: config.apiKey }) : null;
  }

  private ensureEnabled(): OpenAI {
    if (!this.config.enabled || this.config.globalDailyBudgetUsd <= 0) {
      throw new AIProviderDisabledError(
        "openai",
        "OpenAI provider is disabled until explicitly enabled with an active API budget."
      );
    }
    if (!this.client) {
      throw new Error("OPENAI_API_KEY is missing while OPENAI_ENABLED=true.");
    }
    return this.client;
  }

  async generateStructured<T>(input: {
    task: string;
    system: string;
    prompt: string;
    schema: ZodType<T, ZodTypeDef, unknown>;
    model: string;
    timeoutMs?: number;
    maxOutputTokens?: number;
  }): Promise<{ data: T; outputTokens?: number }> {
    const client = this.ensureEnabled();
    try {
      const completion = await client.chat.completions.create(
        {
          model: input.model,
          messages: [
            { role: "system", content: input.system },
            { role: "user", content: input.prompt },
          ],
          response_format: { type: "json_object" },
          max_tokens: input.maxOutputTokens ?? 2500,
          temperature: 0.1,
        },
        { timeout: input.timeoutMs ?? 25000 }
      );
      const raw = completion.choices[0]?.message?.content ?? "{}";
      const data = input.schema.parse(JSON.parse(raw));
      return {
        data,
        outputTokens: completion.usage?.completion_tokens ?? 0,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|quota|insufficient_quota/i.test(msg)) {
        throw new AIQuotaExhaustedError("openai", "OpenAI quota exceeded.");
      }
      throw err;
    }
  }

  async generateText(input: {
    task: string;
    system: string;
    prompt: string;
    model: string;
    timeoutMs?: number;
    maxOutputTokens?: number;
  }): Promise<{ text: string; outputTokens?: number }> {
    const client = this.ensureEnabled();
    const completion = await client.chat.completions.create(
      {
        model: input.model,
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.prompt },
        ],
        max_tokens: input.maxOutputTokens ?? 2500,
        temperature: 0.2,
      },
      { timeout: input.timeoutMs ?? 25000 }
    );
    return {
      text: completion.choices[0]?.message?.content ?? "",
      outputTokens: completion.usage?.completion_tokens ?? 0,
    };
  }
}
