# AI Provider Routing & Guardrails Specification

Implemented in `packages/ai/src/router.ts` (`AIRouter`) and `apps/api/src/ai/ai-gateway.service.ts`:

1. **Providers & Models:**
   - Primary: `gemini` (`GEMINI_MODEL`, default `gemini-2.5-flash`)
   - Fallback: `openai` (`OPENAI_MODEL`, default `gpt-4o-mini`), **disabled by default** (`OPENAI_ENABLED=false`, `AI_FALLBACK_ENABLED=false`, `AI_GLOBAL_DAILY_BUDGET_USD=0`).
2. **Guardrails:**
   - Per-user daily request cap (`AI_MAX_REQUESTS_PER_USER_PER_DAY`, default `10`).
   - Input truncation (`AI_MAX_INPUT_CHARACTERS`, default `30000`).
   - Output token cap (`AI_MAX_OUTPUT_TOKENS`, default `2500`).
   - Strict Zod schema validation (`generateStructured<T>`) and `AIUsageLog` cost/status tracking.
   - Deterministic offline NLP fallbacks (`packages/contracts/src/jd-nlp.ts`) operate at ₹0 when no AI key is configured.
