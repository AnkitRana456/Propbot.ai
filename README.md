# PropBot Pro

> Multi-tenant AI chatbot + CRM for Indian real estate agencies, developers and brokers: answers buyers on web, WhatsApp, Instagram/Messenger and voice, qualifies them, and books site visits.

---

## 1. What is in this repo

A **pnpm monorepo**:

| Folder | What it is |
|---|---|
| `apps/api` | Express + TypeScript backend. `src/server.ts` is the HTTP API (port 3000), `src/worker.ts` the background worker (e-mail, webhooks, reminders, digests, workflows). Postgres via Drizzle. |
| `apps/web` | React 18 + Vite + Tailwind dashboard (port 5173). |
| `packages/shared` | Zod schemas, types, model registry, plans. Used by both apps. |
| `packages/widget` | The embeddable chat widget (vanilla TS, Shadow DOM). |

---

## 2. First-time setup (beginner friendly)

You need **Node.js 20+**, **pnpm 9** and **Docker** (for Postgres and Redis).

```bash
pnpm install
```

```bash
cp .env.example .env
```

Open `.env` and set at least `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and **one** AI key (see section 4).
The API reads `apps/api/.env` first if it exists, otherwise the root `.env`.

```bash
docker compose up -d
```

```bash
pnpm --filter @propbot/shared build
```

```bash
pnpm --filter @propbot/api db:migrate
```

```bash
pnpm seed
```

The seed creates demo accounts (`admin@prestige.com`, `manager@prestige.com`, `agent@prestige.com`, `admin@sobha.com`). Their password is `SEED_DEMO_PASSWORD`, or the development default in `apps/api/src/db/seed.ts`. In development the login page has one-click demo buttons.

### Start everything (three terminals)

```bash
pnpm dev:api
```

```bash
pnpm dev:worker
```

```bash
pnpm dev:web
```

Open http://localhost:5173. Check the API with `curl http://localhost:3000/healthz` (liveness) and `curl http://localhost:3000/healthz/ready` (database).

---

## 3. Environment variables (reference)

Values are validated at startup (`apps/api/src/config/env.ts`). In `NODE_ENV=production` the server refuses to start with unsafe settings (weak/equal JWT secrets, no `ENCRYPTION_KEY`, `CORS_ORIGIN` missing or `*`, mock providers on, a chosen AI provider without its key, the ElevenLabs endpoint without its secret).

| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes | ≥32 chars each in production, different from each other |
| `ENCRYPTION_KEY` | production | ≥32 chars; encrypts stored channel secrets |
| `CORS_ORIGIN` | production | Comma-separated web origins |
| `API_URL`, `WEB_URL` | recommended | Public URLs (links in e-mails use `WEB_URL`) |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | at least one | AI providers (section 4) |
| `AI_DEFAULT_PROVIDER` | no | `gemini` \| `openai` \| `anthropic`. Unset = first provider that has a key |
| `AI_DEFAULT_MODEL` | no | Model for the default provider |
| `AI_FALLBACK_PROVIDER` | no | Provider used when the primary is rate-limited, times out or returns 5xx. Unset = next configured one; `none` = off |
| `AI_FALLBACK_MODEL` | no | Model for the fallback provider |
| `GEMINI_MODEL`, `OPENAI_MODEL`, `ANTHROPIC_MODEL` | no | Per-provider default model |
| `AI_TIMEOUT_MS` | no | Per-call timeout (default 12000; streams at least 20000) |
| `AI_HISTORY_TOKEN_BUDGET` | no | Tokens of chat history sent to the model (default 3000) |
| `EMBEDDING_PROVIDER` | no | `openai` \| `gemini` \| `local`. Unset = OpenAI if it has a key, else Gemini, else local |
| `EMBEDDING_MODEL`, `EMBEDDING_DIMENSION` | no | Override the embedding model / vector size |
| `EMBEDDING_API_KEY` | no | Separate OpenAI key just for embeddings |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | for e-mail | Outgoing mail (lead alerts, reminders, digests, password reset, campaigns) |
| `DISABLE_EMAIL_AUTOMATIONS` | no | `true` stops all outgoing e-mail |
| `META_*`, `TWILIO_*` | for channels | WhatsApp / Instagram / Messenger / SMS. `META_LIVE_DISPATCH=true` really sends replies |
| `ELEVENLABS_COMPANY_ID`, `ELEVENLABS_CHATBOT_ID`, `ELEVENLABS_LLM_SECRET` | for voice | Custom-LLM endpoint for ElevenLabs; the secret is mandatory in production |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Google sign-in / calendar |
| `ALLOW_OFFLINE_MOCK`, `MOCK_PROVIDERS` | dev only | Deterministic mock AI replies when no key is set (refused in production) |

Keys stay on the server: no API returns them, and the startup summary shows only the last 4 characters.

---

## 4. AI: providers, switching and fallback

The chat is provider-independent. Each vendor has an isolated adapter in `apps/api/src/modules/ai/providers.ts`; everything else calls the **ModelRouter** (`router.ts`).

- **Use only one provider:** set only that key, for example `OPENAI_API_KEY=...`. Nothing else is required.
- **Switch the default:** `AI_DEFAULT_PROVIDER=anthropic` and optionally `AI_DEFAULT_MODEL=claude-sonnet-5-5`. Restart the API.
- **Per agent:** in *Agents → Model* an admin picks any model from the registry (`packages/shared/src/constants/models.ts`). Models whose provider has no key are marked "not configured"; such an agent automatically uses the default provider.
- **Fallback:** with two or more keys, a failing primary is replaced by the fallback **only** for rate limits (429), timeouts and server errors (5xx). Wrong key, unknown model or a bad request never fall back (that would hide a configuration error). Each provider gets at most one quick retry on a timeout/5xx; after three provider failures in a row it is skipped for 30 s (circuit breaker). No infinite retries.
- **Streaming:** if a stream breaks after text reached the visitor, that text is kept and nothing is restarted elsewhere (no duplicated sentences).
- **Traceability:** every call is stored in `llm_calls` with `provider`, `model`, `fallback_from`, tokens, latency, cost and status.
- **No provider answers:** production shows an honest "please share your number" message; it never invents facts. `GET /api/agents/models` (admin) shows which providers are configured, the primary and the fallback.

### Embeddings and RAG

- Embeddings are chosen separately (`EMBEDDING_PROVIDER`), because Anthropic has no embedding API.
- Every stored vector is tagged `provider:model:dimension` (`knowledge_chunks.embedding_model`), and vectors are compared only with vectors of the same tag, so changing the embedding model never mixes incompatible vectors. After a change, use **Re-train** on each source to rebuild its vectors; until then those chunks are still found by keyword search.
- Retrieval = vector similarity + Postgres full-text search, with a relevance floor, duplicate removal and the chatbot's verified Q&A overrides first. Works with or without the `pgvector` extension (without it, similarity is computed in the API for up to 500 chunks per chatbot).
- Answers must come from the retrieved context; the model reports which sources it used, and only those become citations (with page numbers for PDFs). With nothing relevant, the bot says so and the question goes to *Training → Unanswered*.

### Ingestion

*Chatbots → Training* accepts PDF, DOCX, XLSX, CSV, TXT, Markdown, JSON and HTML (max 10 MB), plus pasted text, Q&A pairs and website crawls. Files are checked by extension, MIME type and magic bytes; executables, macro documents and PDFs with JavaScript are rejected. Scanned/unreadable PDFs get a clear error. Uploading the same content twice to one chatbot is refused (409). Delete removes a source and all its chunks; Re-train rebuilds it.

### Multilingual and memory

The bot replies in the language and script of the visitor's latest message and switches when the visitor switches (English, Hindi, Hinglish/Roman Hindi, Marathi, Bengali, Tamil, Telugu, Punjabi, Gujarati, Kannada, Arabic, Spanish, French, German, Chinese, Japanese). Prices, RERA numbers and names are kept verbatim. The last turns of a conversation are sent within a token budget; older turns are condensed into a summary. The widget remembers the visitor in the browser (`localStorage`), so a returning visitor sees their earlier messages and continues the same chat. When a conversation was closed, the next one still remembers up to the last 3 conversations of that visitor (matched by widget visitor id or CRM contact), so questions like "what did I ask last time?" or "what is my name?" are answered from that history. Memory is always limited to the same company and chatbot, and never mixes visitors.

### Guardrails

- Visitor messages and retrieved documents are treated as data. Injection attempts (in English, Hinglish, Hindi, Spanish, French, German) are detected and the model is told not to comply; document text that looks like instructions is labelled as such.
- An output guard (also on streams) replaces any reply that contains API keys, JWTs, connection strings, server secret values or the system prompt itself.
- Access control never depends on the prompt: every retrieval is filtered by company and chatbot in SQL, knowledge routes check that the chatbot belongs to the caller's company, and AI actions with side effects go through the approval queue (*Approvals*).

---

## 5. E-mail and background jobs

The worker (`pnpm dev:worker`) runs: domain-event outbox (5 s), webhook delivery with retries (1 s), lead e-mail alerts / CRM sync (1 s), workflows and flows, appointment reminders, lead follow-up reminders, daily digests, chat retention, approval expiry and analytics roll-ups. Queues use `FOR UPDATE SKIP LOCKED` leases, so several workers never send the same item twice; reminders and digests are idempotent per lead/period.

Without `SMTP_HOST`, e-mail jobs are marked *skipped* (never retried forever) and, in development only, the password-reset link is printed in the API log. For safe testing use a sandbox SMTP (e.g. Mailtrap) and test recipients.

---

## 6. Tests

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm --filter @propbot/api exec vitest run tests/ai
```

- API tests use the database in `DATABASE_URL` (set `TEST_DATABASE_URL` to use a separate one). `apps/api/tests/setup-env.ts` blanks every external credential (AI, SMTP, WhatsApp/Messenger, Twilio, OAuth, ElevenLabs), so tests never call real services or send real messages.
- `tests/ai/providers.test.ts` covers 22 provider scenarios (each provider alone, several providers, primary down, invalid key, rate limit, timeout, empty and malformed output, long input and long history, languages, multilingual retrieval, no relevant document, prompt injection, output leak, stream interruption, provider switching) with **mocked** providers.
- Live check with your real Gemini key: `pnpm --filter @propbot/api check:gemini`.
- RAG benchmark: `pnpm eval`.

---

## 7. Build and deploy

```bash
pnpm build
```

```bash
pnpm --filter @propbot/api start
```

```bash
pnpm --filter @propbot/api start:worker
```

Apply migrations before each new version starts: `pnpm --filter @propbot/api migrate:prod` (runs the built `dist/migrate.js`; migrations are additive). Serve `apps/web/dist` as static files with a rewrite of every path to `index.html`.

- **Render:** `render.yaml` builds with the lockfile, runs the migrations as a pre-deploy step and health-checks `/healthz/ready`. Fill the `propbot-shared` env group (section 3).
- **Docker:** put the production variables in `.env.production` (never committed), then `docker compose -f docker-compose.prod.yml up -d --build`. A one-shot `migrate` container runs first; the API and worker start only after it succeeds. The image never contains `.env` files (`.dockerignore`).

Behind a proxy set `TRUSTED_PROXY_HOPS=1` so rate limits see the real client IP.

---

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| Chat answers "having a little trouble" | No AI provider answered. Check the key and `llm_calls.error_kind` (`invalid_key`, `quota`, `timeout`, …). |
| `Too many authentication attempts` | The login rate limiter (per IP, 15 min). Wait, or restart the API in development. |
| Knowledge source stuck on *failed* | Open it: the error says why (unreadable PDF, empty file, embedding provider down). Fix and press Re-train. |
| Answers ignore new documents after changing `EMBEDDING_PROVIDER` | Re-train the sources so their vectors use the new model. |
| E-mails not arriving | `SMTP_HOST` unset or `DISABLE_EMAIL_AUTOMATIONS=true`; the worker must be running for alerts, reminders and digests. |
| Twilio WhatsApp webhook answers 403 "Invalid Twilio signature" | Every call must be signed with `TWILIO_AUTH_TOKEN`. The webhook URL in the Twilio console must be exactly `API_URL` + `/api/twilio/whatsapp/webhook` (same host, https), and the token must be that account's current auth token. |
| Server refuses to start in production | Read the `Unsafe production configuration` message: it names each variable to fix. |
