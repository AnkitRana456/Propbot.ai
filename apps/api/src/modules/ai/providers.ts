import { findModel, type ModelProvider } from '@propbot/shared';
import {
  classifyLlmError,
  generateText,
  generateTextStream,
  getGeminiModel,
  LlmError,
  type ChatTurn,
  type GenerateResult,
} from './llm.js';

/**
 * Provider-independent chat layer. One adapter per vendor (Gemini, OpenAI, Anthropic), all with the same
 * request/response shape, so the rest of the app never talks to a vendor SDK directly.
 * No key is mandatory: whichever providers have a key are usable. Keys are read from the server
 * environment only and are never returned by any function here.
 */
export type ProviderId = ModelProvider;
export const PROVIDER_IDS: readonly ProviderId[] = ['gemini', 'openai', 'anthropic'];

export interface ChatRequest {
  systemPrompt: string;
  userMessage: string;
  /** Earlier turns, oldest first. */
  history?: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  model: string;
  /** Ask the provider for a JSON object. */
  json?: boolean;
  timeoutMs?: number;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  readonly label: string;
  isConfigured(): boolean;
  /** Model used when neither the caller nor AI_DEFAULT_MODEL names one. */
  defaultModel(fast: boolean): string;
  generate(req: ChatRequest): Promise<GenerateResult>;
  stream(req: ChatRequest, onChunk: (chunk: string) => Promise<void> | void): Promise<GenerateResult>;
}

/** Parsed provider JSON. Shapes differ per vendor and are read defensively with optional chaining. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_STREAM_TIMEOUT_MS = 20_000;

export function aiTimeoutMs(): number {
  const n = Number(process.env.AI_TIMEOUT_MS);
  return Number.isFinite(n) && n >= 1000 ? n : DEFAULT_TIMEOUT_MS;
}

/** user/assistant turns that strictly alternate and start with the user (Anthropic rejects anything else). */
export function toMessages(req: Pick<ChatRequest, 'history' | 'userMessage'>): Array<{ role: 'user' | 'assistant'; content: string }> {
  const out: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  const turns = [...(req.history ?? []).filter(t => t.text.trim()).slice(-20), { role: 'user' as const, text: req.userMessage }];
  for (const t of turns) {
    const role = t.role === 'user' ? 'user' : 'assistant';
    const last = out[out.length - 1];
    if (!last && role === 'assistant') continue;
    if (last?.role === role) last.content += `\n${t.text}`;
    else out.push({ role, content: t.text });
  }
  return out;
}

const estimateTokens = (chars: number) => Math.ceil(chars / 4);

function result(req: ChatRequest, text: string, started: number, usage?: { prompt?: number; completion?: number }): GenerateResult {
  const promptTokens = usage?.prompt ?? estimateTokens(req.systemPrompt.length + req.userMessage.length + (req.history ?? []).reduce((n, t) => n + t.text.length, 0));
  const completionTokens = usage?.completion ?? estimateTokens(text.length);
  return { text, model: req.model, promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, latencyMs: Date.now() - started };
}

/** POST with a hard timeout. Non-2xx responses and network failures become classified LlmErrors. */
async function post(label: string, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<{ res: Response; done: () => void }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const done = () => clearTimeout(timer);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      // Only the status drives classification: provider error bodies are not trusted to describe themselves
      throw classifyLlmError({ status: res.status, message: `HTTP ${res.status} ${detail.slice(0, 120)}` }, label);
    }
    return { res, done };
  } catch (err) {
    done();
    throw classifyLlmError(err, label);
  }
}

/** Yields the JSON payload of each `data:` line of a server-sent-event response. */
async function* sse(res: Response, label: string): AsyncGenerator<Json> {
  if (!res.body) throw new LlmError('unavailable', `${label} returned no response body`, true);
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        yield JSON.parse(data) as Json;
      } catch {
        // a malformed event is skipped; the rest of the stream is still usable
      }
    }
  }
}

const geminiAdapter: ProviderAdapter = {
  id: 'gemini',
  label: 'Gemini',
  isConfigured: () => Boolean(process.env.GEMINI_API_KEY),
  defaultModel: () => getGeminiModel(),
  generate: req => generateText(req, { attempts: 1, timeoutMs: req.timeoutMs ?? aiTimeoutMs() }),
  stream: (req, onChunk) => generateTextStream(req, onChunk, { attempts: 1, timeoutMs: req.timeoutMs ?? Math.max(aiTimeoutMs(), DEFAULT_STREAM_TIMEOUT_MS) }),
};

function getOpenAiConfig() {
  const hasNeonGateway = Boolean(process.env.NEON_AI_GATEWAY_TOKEN && process.env.NEON_AI_GATEWAY_BASE_URL);
  const apiKey = (hasNeonGateway ? process.env.NEON_AI_GATEWAY_TOKEN : process.env.OPENAI_API_KEY) ?? '';
  const url = hasNeonGateway
    ? `${process.env.NEON_AI_GATEWAY_BASE_URL!.replace(/\/+$/, '')}/v1/chat/completions`
    : 'https://api.openai.com/v1/chat/completions';
  return { apiKey, url, isConfigured: Boolean(process.env.OPENAI_API_KEY || (process.env.NEON_AI_GATEWAY_TOKEN && process.env.NEON_AI_GATEWAY_BASE_URL)) };
}

const openaiAdapter: ProviderAdapter = {
  id: 'openai',
  label: process.env.NEON_AI_GATEWAY_TOKEN ? 'Neon AI Gateway' : 'OpenAI',
  isConfigured: () => getOpenAiConfig().isConfigured,
  defaultModel: fast => process.env.OPENAI_MODEL?.trim() || (fast ? 'gpt-4o-mini' : 'gpt-4o'),
  async generate(req) {
    const started = Date.now();
    const { apiKey, url } = getOpenAiConfig();
    const { res, done } = await post('OpenAI', url, { Authorization: `Bearer ${apiKey}` }, openaiBody(req, false), req.timeoutMs ?? aiTimeoutMs());
    try {
      const data = (await res.json()) as Json;
      return result(req, data.choices?.[0]?.message?.content ?? '', started, { prompt: data.usage?.prompt_tokens, completion: data.usage?.completion_tokens });
    } finally {
      done();
    }
  },
  async stream(req, onChunk) {
    const started = Date.now();
    const { apiKey, url } = getOpenAiConfig();
    const { res, done } = await post('OpenAI', url, { Authorization: `Bearer ${apiKey}` }, openaiBody(req, true), req.timeoutMs ?? Math.max(aiTimeoutMs(), DEFAULT_STREAM_TIMEOUT_MS));
    let text = '';
    let usage: { prompt?: number; completion?: number } | undefined;
    try {
      for await (const ev of sse(res, 'OpenAI')) {
        const piece = ev.choices?.[0]?.delta?.content as string | undefined;
        if (ev.usage) usage = { prompt: ev.usage.prompt_tokens, completion: ev.usage.completion_tokens };
        if (piece) {
          text += piece;
          await onChunk(piece);
        }
      }
    } catch (err) {
      throw classifyLlmError(err, 'OpenAI');
    } finally {
      done();
    }
    return result(req, text, started, usage);
  },
};

function openaiBody(req: ChatRequest, stream: boolean) {
  return {
    model: req.model,
    messages: [{ role: 'system', content: req.systemPrompt }, ...toMessages(req)],
    temperature: req.temperature ?? 0.7,
    max_completion_tokens: req.maxTokens ?? 600,
    ...(req.json ? { response_format: { type: 'json_object' } } : {}),
    ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
  };
}

const anthropicHeaders = () => ({ 'x-api-key': process.env.ANTHROPIC_API_KEY ?? '', 'anthropic-version': '2023-06-01' });

function anthropicBody(req: ChatRequest, stream: boolean) {
  return {
    model: req.model,
    max_tokens: req.maxTokens ?? 600,
    temperature: req.temperature ?? 0.7,
    system: req.json ? `${req.systemPrompt}\n\nReturn only a valid JSON object, with no text before or after it.` : req.systemPrompt,
    messages: toMessages(req),
    ...(stream ? { stream: true } : {}),
  };
}

const anthropicAdapter: ProviderAdapter = {
  id: 'anthropic',
  label: 'Anthropic',
  isConfigured: () => Boolean(process.env.ANTHROPIC_API_KEY),
  defaultModel: fast => process.env.ANTHROPIC_MODEL?.trim() || (fast ? 'claude-haiku-5-5' : 'claude-sonnet-5-5'),
  async generate(req) {
    const started = Date.now();
    const { res, done } = await post('Anthropic', 'https://api.anthropic.com/v1/messages', anthropicHeaders(), anthropicBody(req, false), req.timeoutMs ?? aiTimeoutMs());
    try {
      const data = (await res.json()) as Json;
      const text = ((data.content ?? []) as Array<{ type?: string; text?: string }>).filter(b => b.type === 'text').map(b => b.text ?? '').join('');
      return result(req, text, started, { prompt: data.usage?.input_tokens, completion: data.usage?.output_tokens });
    } finally {
      done();
    }
  },
  async stream(req, onChunk) {
    const started = Date.now();
    const { res, done } = await post('Anthropic', 'https://api.anthropic.com/v1/messages', anthropicHeaders(), anthropicBody(req, true), req.timeoutMs ?? Math.max(aiTimeoutMs(), DEFAULT_STREAM_TIMEOUT_MS));
    let text = '';
    const usage: { prompt?: number; completion?: number } = {};
    try {
      for await (const ev of sse(res, 'Anthropic')) {
        if (ev.type === 'message_start') usage.prompt = ev.message?.usage?.input_tokens;
        if (ev.type === 'message_delta') usage.completion = ev.usage?.output_tokens;
        if (ev.type === 'error') throw classifyLlmError({ status: ev.error?.type === 'overloaded_error' ? 503 : 500, message: 'stream error' }, 'Anthropic');
        const piece = ev.type === 'content_block_delta' ? (ev.delta?.text as string | undefined) : undefined;
        if (piece) {
          text += piece;
          await onChunk(piece);
        }
      }
    } catch (err) {
      throw classifyLlmError(err, 'Anthropic');
    } finally {
      done();
    }
    return result(req, text, started, usage);
  },
};

export const PROVIDERS: Record<ProviderId, ProviderAdapter> = { gemini: geminiAdapter, openai: openaiAdapter, anthropic: anthropicAdapter };

const asProvider = (v: string | undefined): ProviderId | undefined => {
  const p = v?.trim().toLowerCase();
  return PROVIDER_IDS.includes(p as ProviderId) ? (p as ProviderId) : undefined;
};

/** Central AI settings, read from the environment on every call so a restart is the only step after an edit. */
export function aiConfig() {
  const fallbackRaw = process.env.AI_FALLBACK_PROVIDER?.trim().toLowerCase();
  return {
    /** AI_DEFAULT_PROVIDER, or the older LLM_PROVIDER name. */
    defaultProvider: asProvider(process.env.AI_DEFAULT_PROVIDER) ?? asProvider(process.env.LLM_PROVIDER),
    defaultModel: process.env.AI_DEFAULT_MODEL?.trim() || undefined,
    /** 'none' switches fallback off; unset means "the next configured provider". */
    fallbackDisabled: fallbackRaw === 'none' || fallbackRaw === 'off',
    fallbackProvider: asProvider(fallbackRaw),
    fallbackModel: process.env.AI_FALLBACK_MODEL?.trim() || undefined,
  };
}

export function configuredProviders(): ProviderId[] {
  return PROVIDER_IDS.filter(id => PROVIDERS[id].isConfigured());
}

export interface PlannedCall {
  adapter: ProviderAdapter;
  model: string;
}

/**
 * Ordered list of providers to try: the primary first, then at most one fallback.
 * `requestedModel` is the model an admin chose on an agent; it decides the provider when that provider has a key.
 */
export function planCalls(fast: boolean, requestedModel?: string): PlannedCall[] {
  const cfg = aiConfig();
  const ready = configuredProviders();
  if (ready.length === 0) return [];

  const requested = findModel(requestedModel);
  let primary: PlannedCall;
  if (requested && ready.includes(requested.provider)) {
    primary = { adapter: PROVIDERS[requested.provider], model: requested.id };
  } else {
    const id = cfg.defaultProvider && ready.includes(cfg.defaultProvider) ? cfg.defaultProvider : ready[0]!;
    const adapter = PROVIDERS[id];
    primary = { adapter, model: (id === cfg.defaultProvider && cfg.defaultModel) || adapter.defaultModel(fast) };
  }

  const plan = [primary];
  if (!cfg.fallbackDisabled) {
    const fallbackId = cfg.fallbackProvider && ready.includes(cfg.fallbackProvider) ? cfg.fallbackProvider : ready.find(id => id !== primary.adapter.id);
    if (fallbackId && fallbackId !== primary.adapter.id) {
      const adapter = PROVIDERS[fallbackId];
      plan.push({ adapter, model: (fallbackId === cfg.fallbackProvider && cfg.fallbackModel) || adapter.defaultModel(fast) });
    }
  }
  return plan;
}

/** Another provider is tried only for failures that are the provider's fault and likely specific to it. */
export function isFallbackEligible(err: LlmError): boolean {
  return err.kind === 'quota' || err.kind === 'timeout' || err.kind === 'unavailable';
}

/** Safe status for dashboards and health checks: which providers are usable. Never includes key material. */
export function aiStatus() {
  const cfg = aiConfig();
  const plan = planCalls(false);
  return {
    providers: PROVIDER_IDS.map(id => ({ id, label: PROVIDERS[id].label, configured: PROVIDERS[id].isConfigured() })),
    primary: plan[0] ? { provider: plan[0].adapter.id, model: plan[0].model } : null,
    fallback: plan[1] ? { provider: plan[1].adapter.id, model: plan[1].model } : null,
    fallbackDisabled: cfg.fallbackDisabled,
  };
}
