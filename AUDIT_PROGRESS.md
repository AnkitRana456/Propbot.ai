# AUDIT_PROGRESS.md — production-readiness audit (resume file)

Rules: nothing committed (owner rule). Additive migrations only. No real e-mails. `.env` never printed.

## Baseline (before changes)
- typecheck pass. API tests 706 pass / 12 fail. Web 102 pass.
- Keys: only GEMINI_API_KEY (root .env and apps/api/.env). OpenAI/Anthropic = mocked only.
- NOTE: the API loads `apps/api/.env` first (cwd). It contains live Messenger/Twilio/SMTP creds and META_LIVE_DISPATCH=true.

## Done (all verified unless marked)
1. Providers: `modules/ai/providers.ts` (gemini/openai/anthropic adapters, aiConfig, planCalls, aiStatus), router rewrite (one run() for normal+stream; retry once on blip; fallback only quota/timeout/5xx; per-provider breaker; honest prod message; history to all providers; fitHistory). Registry `AI_MODELS` with provider. `/api/agents/models` returns `configured` + `status` (no keys). llm_calls.provider/fallback_from.
2. Embeddings: provider abstraction, EMBEDDING_PROVIDER/MODEL/DIMENSION, dimension check, `knowledge_chunks.embedding_model` tag; retrieval only compares same tag. Works without pgvector (local DB has none: in-app cosine over ≤500 chunks).
3. Retrieval: OR keyword tsquery (Unicode incl. combining marks — bug found by test), relevance floor, dedup, inline [Source N] stripped, untrusted-content rules, language directive (switch mid-chat).
4. Guardrails `modules/ai/guardrails.ts`: injection detection (EN/Hinglish/Hindi/ES/FR/DE) → security notice; output guard (keys, JWT, conn strings, env secret values, prompt leak) incl. streaming guard.
5. Memory: `loadConversationHistory(..., companyId)` tenant-scoped, older turns summarised (cached in conversations.metadata.historySummary).
6. Languages: detector + es/fr/de/zh/ja/pa (15 languages checked).
7. Ingestion: XLSX (jszip), HTML, MD, quoted CSV, PDF page numbers, unreadable/scanned PDF → 422, duplicate content → 409 (content_hash), URL re-train re-crawls in place, delete tenant-scoped.
8. Security: knowledge routes now verify chatbot belongs to caller's company (was missing → cross-tenant write). ElevenLabs route: secret mandatory in prod, timing-safe compare, zod body, rate limit, uses router. Env: AI_* vars, prod checks.
9. Chat: streaming no longer does two model calls; message length 4000 cap (413); stream errors sent in-stream.
10. Tests: `tests/setup-env.ts` blanks ALL external creds (was only AI keys → tests could hit real Messenger/SMTP). New `tests/ai/providers.test.ts` (22 scenarios, mocked). Stale tests updated (growth RERA/launch, omnichannel social, knowledge fixtures, upload html).
11. Migration 0027 applied.
12. Live Gemini check via running API: EN/Hinglish/ES answers grounded; injection + off-topic refused.

13. Password reset: mail is now really sent via SMTP (was only logged, with the token in the log); new `/reset-password` page; AuthPage follows URL (shared instance bug). Test `tests/auth/password-reset-mail.test.ts`.
14. Browser (Chrome, admin + manager): 33 pages, 0 failed API calls / 0 JS errors for admin; manager 403s are correct RBAC. Knowledge UI: add text → Ready → Hindi answer with citation → duplicate refused (409 message) → retrain → delete → "Not in knowledge base". Fixed AddSourceModal not clearing fields; upload accept list includes xlsx/html.
15. Live streaming chat verified (grounded, Hinglish switch, 413 on >4000 chars).

16. Final regression: typecheck pass; API 744/744 (113 files); web 102/102; eslint clean on all changed files. Fixed a stray backspace char in the French regex.
17. Dependencies: overrides for body-parser, qs, fast-uri (pnpm audit 8 → 1). Remaining: zod <4.6.6 inside @modelcontextprotocol/sdk (needs zod v4 major upgrade).

## Status: DONE for this pass. Open owner items are in the final report.

## Next (if resumed)
- confirm full API suite after fixture-id change; browser walk-through in Chrome (owner allowed, http://localhost:5173 currently); e-mail/jobs review; README; final report.
