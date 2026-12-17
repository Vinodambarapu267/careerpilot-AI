import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  AIProvider,
  AIProviderDisabledError,
  AIQuotaExhaustedError,
  AIRouter,
  OpenAIProvider,
  redactSensitivePII,
} from "../index";

describe("AI router and budget guardrails", () => {
  it("never calls OpenAI when Gemini exhausts quota and paid fallback is disabled", async () => {
    const geminiMock: AIProvider = {
      name: "gemini",
      generateStructured: vi.fn().mockRejectedValue(new AIQuotaExhaustedError("gemini")),
      generateText: vi.fn(),
    };

    const openaiMock: AIProvider = {
      name: "openai",
      generateStructured: vi.fn().mockResolvedValue({ data: { ok: true } }),
      generateText: vi.fn(),
    };

    const router = new AIRouter({
      providers: { gemini: geminiMock, openai: openaiMock },
      policy: {
        primary: "gemini",
        fallback: "openai",
        allowPaidFallback: false,
        openaiEnabled: false,
        globalDailyBudgetUsd: 0,
        maxRequestsPerUserPerDay: 10,
        maxInputCharacters: 30000,
        maxOutputTokens: 2500,
        models: { gemini: "gemini-2.5-flash", openai: "gpt-4o-mini" },
      },
    });

    await expect(
      router.generateStructured({
        userId: "user-1",
        task: "resume_extraction",
        promptVersion: "v1",
        system: "Extract",
        prompt: "Resume text",
        schema: z.object({ ok: z.boolean() }),
      })
    ).rejects.toBeInstanceOf(AIQuotaExhaustedError);

    expect(openaiMock.generateStructured).not.toHaveBeenCalled();
  });

  it("blocks direct OpenAI calls when OPENAI_ENABLED=false or budget is 0", async () => {
    const openai = new OpenAIProvider({
      apiKey: "sk-test",
      enabled: false,
      globalDailyBudgetUsd: 0,
    });

    await expect(
      openai.generateStructured({
        task: "test",
        system: "sys",
        prompt: "hello",
        schema: z.object({}),
        model: "gpt-4o-mini",
      })
    ).rejects.toBeInstanceOf(AIProviderDisabledError);
  });

  it("redacts Aadhaar, PAN, emails, and phone numbers from untrusted text", () => {
    const raw =
      "Contact me at aarav@example.com or +91 9876543210. PAN: ABCDE1234F, Aadhaar: 1234 5678 9012.";
    const redacted = redactSensitivePII(raw);
    expect(redacted).not.toContain("aarav@example.com");
    expect(redacted).not.toContain("9876543210");
    expect(redacted).not.toContain("ABCDE1234F");
    expect(redacted).not.toContain("1234 5678 9012");
  });
});
