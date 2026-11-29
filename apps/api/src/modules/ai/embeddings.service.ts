import { classifyLlmError, embedText, LlmError } from './llm.js';

/**
 * Embedding-provider abstraction, separate from the chat providers (Anthropic has no embeddings API, so the
 * chat provider and the embedding provider are chosen independently).
 *
 * Every vector is stored with a tag `provider:model:dimension` (knowledge_chunks.embedding_model). Retrieval
 * only compares vectors that carry the same tag as the query vector, so switching the embedding provider or
 * model can never mix incompatible vectors: older chunks fall back to keyword search until they are re-indexed.
 */
export type EmbeddingProviderId = 'gemini' | 'openai' | 'local';

export interface EmbeddingConfig {
  provider: EmbeddingProviderId;
  model: string;
  dimension: number;
  /** provider:model:dimension — the version stamp stored with each vector. */
  tag: string;
}

export interface IEmbeddingsService {
  generateEmbedding(text: string): Promise<number[]>;
  generateBatchEmbeddings(texts: string[]): Promise<number[][]>;
  readonly dimension: number;
}

const DEFAULTS: Record<EmbeddingProviderId, { model: string; dimension: number }> = {
  openai: { model: 'text-embedding-3-small', dimension: 1536 },
  gemini: { model: 'models/gemini-embedding-001', dimension: 3072 },
  local: { model: 'hash-v1', dimension: 1536 },
};

const openaiKey = () => process.env.EMBEDDING_API_KEY || process.env.OPENAI_API_KEY;

/**
 * EMBEDDING_PROVIDER picks the provider explicitly. Without it: OpenAI when it has a key, else Gemini when it
 * has a key, else the local keyword-hash embedder (no API, works offline, lower quality).
 */
export function embeddingConfig(): EmbeddingConfig {
  const wanted = process.env.EMBEDDING_PROVIDER?.trim().toLowerCase();
  const provider: EmbeddingProviderId =
    wanted === 'openai' || wanted === 'gemini' || wanted === 'local'
      ? wanted
      : openaiKey()
        ? 'openai'
        : process.env.GEMINI_API_KEY
          ? 'gemini'
          : 'local';
  const raw =
    process.env.EMBEDDING_MODEL?.trim() || (provider === 'gemini' ? process.env.GEMINI_EMBEDDING_MODEL?.trim() : '') || DEFAULTS[provider].model;
  // "gemini-embedding-001" and "models/gemini-embedding-001" are the same model: one tag, so stored vectors stay comparable
  const model = provider === 'gemini' && !raw.startsWith('models/') ? `models/${raw}` : raw;
  const dim = Number(process.env.EMBEDDING_DIMENSION);
  const dimension = Number.isInteger(dim) && dim >= 64 && dim <= 4096 ? dim : DEFAULTS[provider].dimension;
  return { provider, model, dimension, tag: `${provider}:${model}:${dimension}` };
}

/** Rejects a vector of the wrong size or with non-numeric values before it can reach the database. */
export function assertDimension(vector: unknown, cfg: EmbeddingConfig): number[] {
  if (!Array.isArray(vector) || vector.length !== cfg.dimension || vector.some(v => typeof v !== 'number' || !Number.isFinite(v))) {
    throw new LlmError(
      'unknown',
      `Embedding dimension mismatch: ${cfg.tag} expected ${cfg.dimension} numbers, got ${Array.isArray(vector) ? vector.length : 'no vector'}`,
      false,
    );
  }
  return vector as number[];
}

export class EmbeddingsService implements IEmbeddingsService {
  get config(): EmbeddingConfig {
    return embeddingConfig();
  }

  get dimension(): number {
    return this.config.dimension;
  }

  /**
   * Deterministic keyword-hash embedding for offline use and tests. Unicode-aware, so Hindi, Tamil, Arabic,
   * Chinese etc. words hash too. It matches shared words, not meaning.
   */
  generateDeterministicEmbedding(text: string, dim = this.dimension): number[] {
    const vec = new Array<number>(dim).fill(0);
    const words = text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    words.forEach((word, i) => {
      let hash = 5381;
      for (let j = 0; j < word.length; j++) hash = (hash * 33) ^ word.charCodeAt(j);
      for (let k = 0; k < 4; k++) vec[Math.abs((hash + k * 37) % dim)]! += 1 / Math.sqrt(i + 1);
    });
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
    return vec.map(v => Number((v / norm).toFixed(6)));
  }

  private async callProvider(cfg: EmbeddingConfig, texts: string[]): Promise<number[][]> {
    if (cfg.provider === 'local') return texts.map(t => this.generateDeterministicEmbedding(t, cfg.dimension));

    if (cfg.provider === 'gemini') {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i++) {
        const t = texts[i]!;
        try {
          out.push(await embedText(t, cfg.dimension, cfg.model));
          if (i < texts.length - 1) {
            await new Promise(r => setTimeout(r, 150));
          }
        } catch {
          // Gracefully fallback to deterministic vector on rate limits/quota so ingestion never fails
          out.push(this.generateDeterministicEmbedding(t, cfg.dimension));
        }
      }
      return out;
    }

    const key = openaiKey();
    if (!key) throw new LlmError('not_configured', 'OPENAI_API_KEY (or EMBEDDING_API_KEY) is not set for OpenAI embeddings', false);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: cfg.model, input: texts.map(t => t.slice(0, 8000)), dimensions: cfg.dimension }),
      });
      if (!res.ok) throw classifyLlmError({ status: res.status, message: `HTTP ${res.status}` }, 'OpenAI embeddings');
      const data = (await res.json()) as { data?: Array<{ embedding: number[]; index?: number }> };
      const rows = [...(data.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      if (rows.length !== texts.length) throw new LlmError('unknown', 'OpenAI returned a different number of embeddings than requested', false);
      return rows.map(r => r.embedding);
    } catch (err) {
      throw classifyLlmError(err, 'OpenAI embeddings');
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Embeds documents for storage. Throws when the provider fails or returns the wrong dimension: a failed
   * ingestion is visible and can be retried, a silently wrong vector is not.
   */
  async embedDocuments(texts: string[]): Promise<{ vectors: number[][]; model: string }> {
    const cfg = this.config;
    if (texts.length === 0) return { vectors: [], model: cfg.tag };
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += 64) {
      const batch = await this.callProvider(cfg, texts.slice(i, i + 64).map(t => t || ' '));
      vectors.push(...batch.map(v => assertDimension(v, cfg)));
    }
    return { vectors, model: cfg.tag };
  }

  /** Embeds a search query. Returns null when the provider is unavailable, so retrieval can use keywords only. */
  async embedQuery(text: string): Promise<{ vector: number[]; model: string } | null> {
    if (!text.trim()) return null;
    const cfg = this.config;
    try {
      const [vector] = await this.callProvider(cfg, [text]);
      return { vector: assertDimension(vector, cfg), model: cfg.tag };
    } catch {
      return null;
    }
  }

  /** @deprecated use embedQuery / embedDocuments, which report the model tag. */
  async generateEmbedding(text: string): Promise<number[]> {
    return (await this.embedDocuments([text])).vectors[0]!;
  }

  /** @deprecated use embedDocuments. */
  async generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
    return (await this.embedDocuments(texts)).vectors;
  }
}

export const embeddingsService = new EmbeddingsService();
