import { GoogleGenAI } from "@google/genai";
import { ZodType, ZodTypeDef } from "zod";
import { AIProvider, AIQuotaExhaustedError } from "../types";

export class GeminiProvider implements AIProvider {
  readonly name = "gemini" as const;
  private readonly client: GoogleGenAI | null;

  constructor(private readonly apiKey?: string) {
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  private ensureClient(): GoogleGenAI {
    if (!this.client) {
      throw new Error("GEMINI_API_KEY is not configured.");
    }
    return this.client;
  }

  private isQuotaError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err);
    return /429|quota|rate limit|RESOURCE_EXHAUSTED/i.test(msg);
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
    const client = this.ensureClient();
    try {
      const response = await client.models.generateContent({
        model: input.model,
        contents: input.prompt,
        config: {
          systemInstruction: input.system,
          responseMimeType: "application/json",
          maxOutputTokens: input.maxOutputTokens ?? 2500,
          temperature: 0.1,
        },
      });

      const rawText = response.text ?? "";
      const parsedJson = JSON.parse(rawText);
      const data = input.schema.parse(parsedJson);
      return {
        data,
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } catch (err) {
      if (this.isQuotaError(err)) {
        throw new AIQuotaExhaustedError("gemini", "Gemini free-tier quota exceeded.");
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
    const client = this.ensureClient();
    try {
      const response = await client.models.generateContent({
        model: input.model,
        contents: input.prompt,
        config: {
          systemInstruction: input.system,
          maxOutputTokens: input.maxOutputTokens ?? 2500,
          temperature: 0.2,
        },
      });
      return {
        text: response.text ?? "",
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } catch (err) {
      if (this.isQuotaError(err)) {
        throw new AIQuotaExhaustedError("gemini", "Gemini free-tier quota exceeded.");
      }
      throw err;
    }
  }
}
