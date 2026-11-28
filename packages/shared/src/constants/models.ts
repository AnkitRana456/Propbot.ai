/**
 * Registry of the chat models (Gemini, OpenAI, Anthropic) an agent may use. Agents store a model id from this list, so
 * adding or retiring a model is a code change in one place, not a data migration.
 * Prices are approximate USD per 1,000 tokens and only drive cost estimates in usage views.
 */
export type ModelTier = 'fast' | 'balanced' | 'smart';
export type ModelProvider = 'gemini' | 'openai' | 'anthropic';

export interface ModelDefinition {
  id: string;
  provider: ModelProvider;
  label: string;
  tier: ModelTier;
  description: string;
  contextTokens: number;
  promptPer1k: number;
  completionPer1k: number;
}

export const DEFAULT_AGENT_MODEL = 'gemini-2.0-flash';

export const AI_MODELS: readonly ModelDefinition[] = [
  {
    id: 'gemini-2.0-flash',
    provider: 'gemini',
    label: 'Gemini 2.0 Flash',
    tier: 'balanced',
    description: 'Default. Fast, accurate and inexpensive for property Q&A and lead qualification.',
    contextTokens: 1_000_000,
    promptPer1k: 0.0001,
    completionPer1k: 0.0004,
  },
  {
    id: 'gemini-2.5-flash',
    provider: 'gemini',
    label: 'Gemini 2.5 Flash',
    tier: 'balanced',
    description: 'Smarter Flash variant. Better reasoning for complex buyer queries.',
    contextTokens: 1_000_000,
    promptPer1k: 0.0003,
    completionPer1k: 0.0025,
  },
  {
    id: 'gemini-2.0-flash-lite',
    provider: 'gemini',
    label: 'Gemini 2.0 Flash-Lite',
    tier: 'fast',
    description: 'Cheapest and quickest. Good for simple FAQ and classification agents.',
    contextTokens: 1_000_000,
    promptPer1k: 0.00005,
    completionPer1k: 0.0002,
  },
  {
    id: 'gemini-2.5-pro',
    provider: 'gemini',
    label: 'Gemini 2.5 Pro',
    tier: 'smart',
    description: 'Strongest reasoning for complex negotiations and multi-step advice. Slower and pricier.',
    contextTokens: 1_000_000,
    promptPer1k: 0.00125,
    completionPer1k: 0.005,
  },
  {
    id: 'gpt-4o-mini',
    provider: 'openai',
    label: 'OpenAI GPT-4o mini',
    tier: 'fast',
    description: 'Fast and inexpensive OpenAI model. Needs OPENAI_API_KEY on the server.',
    contextTokens: 128_000,
    promptPer1k: 0.00015,
    completionPer1k: 0.0006,
  },
  {
    id: 'gpt-4o',
    provider: 'openai',
    label: 'OpenAI GPT-4o',
    tier: 'smart',
    description: 'Stronger OpenAI model for complex buyer conversations. Needs OPENAI_API_KEY on the server.',
    contextTokens: 128_000,
    promptPer1k: 0.0025,
    completionPer1k: 0.01,
  },
  {
    id: 'claude-haiku-5-5',
    provider: 'anthropic',
    label: 'Claude Haiku 5.5',
    tier: 'fast',
    description: 'Fast Anthropic model. Needs ANTHROPIC_API_KEY on the server.',
    contextTokens: 200_000,
    promptPer1k: 0.001,
    completionPer1k: 0.005,
  },
  {
    id: 'claude-sonnet-5-5',
    provider: 'anthropic',
    label: 'Claude Sonnet 5.5',
    tier: 'smart',
    description: 'Strong Anthropic model for nuanced, multilingual conversations. Needs ANTHROPIC_API_KEY on the server.',
    contextTokens: 200_000,
    promptPer1k: 0.003,
    completionPer1k: 0.015,
  },
];

/** @deprecated use AI_MODELS (kept so older imports keep working). */
export const GEMINI_MODELS = AI_MODELS;

export function findModel(id: string | null | undefined): ModelDefinition | undefined {
  return AI_MODELS.find(m => m.id === id);
}

export function estimateCostUsd(modelId: string | null | undefined, promptTokens: number, completionTokens: number): number {
  const m = findModel(modelId) ?? AI_MODELS[0]!;
  return (promptTokens / 1000) * m.promptPer1k + (completionTokens / 1000) * m.completionPer1k;
}
