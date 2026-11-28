/**
 * ElevenLabs Custom LLM endpoint — OpenAI-compatible streaming completions.
 *
 * ElevenLabs docs: https://elevenlabs.io/docs/conversational-ai/customization/custom-llm
 *
 * Configure in ElevenLabs dashboard:
 *   Custom LLM URL: https://<your-api>/api/elevenlabs/llm/v1/chat/completions
 *   Custom LLM extra headers: { "x-elevenlabs-secret": "<ELEVENLABS_LLM_SECRET>" }
 *
 * Required env vars:
 *   ELEVENLABS_CHATBOT_ID   — the PropBot chatbot UUID to use for RAG
 *   ELEVENLABS_COMPANY_ID   — the company UUID that owns the chatbot
 *   ELEVENLABS_LLM_SECRET   — shared secret to verify requests are from ElevenLabs (required in production)
 */
import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { retrievalService } from '../modules/ai/retrieval.service.js';
import { modelRouter, TaskTier } from '../modules/ai/router.js';
import { LLM_FALLBACK_MESSAGE } from '../modules/ai/llm.js';
import { publicChatRateLimiter } from '../middlewares/rate-limiter.js';

export const elevenLabsLlmRouter: Router = Router();

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.string().max(20), content: z.string().max(8000).nullish() }).passthrough())
    .min(1)
    .max(200),
});

const safeEqual = (a: string, b: string) => {
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
};

elevenLabsLlmRouter.post('/v1/chat/completions', publicChatRateLimiter.middleware(), async (req: Request, res: Response) => {
  // Shared secret: mandatory in production (this endpoint spends AI credits and reads a tenant's knowledge base)
  const secret = process.env.ELEVENLABS_LLM_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    res.status(503).json({ error: 'ELEVENLABS_LLM_SECRET is not set' });
    return;
  }
  const provided = req.headers['x-elevenlabs-secret'];
  if (secret && (typeof provided !== 'string' || !safeEqual(provided, secret))) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const companyId = process.env.ELEVENLABS_COMPANY_ID;
  const chatbotId = process.env.ELEVENLABS_CHATBOT_ID;
  if (!companyId || !chatbotId) {
    res.status(503).json({ error: 'ELEVENLABS_COMPANY_ID / ELEVENLABS_CHATBOT_ID not set' });
    return;
  }

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request body: "messages" must be a list of { role, content }' });
    return;
  }
  const messages = parsed.data.messages.map(m => ({ role: m.role, content: m.content ?? '' }));
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  const userMessage = lastUserIdx >= 0 ? messages[lastUserIdx]?.content ?? '' : '';
  if (!userMessage.trim()) {
    res.status(400).json({ error: 'No user message found' });
    return;
  }

  // Build history from prior turns (skip last user message, already used as query)
  const history = messages
    .slice(0, lastUserIdx)
    .filter(m => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .map(m => ({ role: m.role === 'user' ? ('visitor' as const) : ('assistant' as const), content: m.content }));

  // Get RAG system prompt without generating (we stream ourselves)
  let systemPrompt: string;
  try {
    const rag = await retrievalService.query(companyId, chatbotId, { query: userMessage, topK: 4 }, { skipGeneration: true, history });
    systemPrompt = rag.systemPrompt ?? `You are a helpful real estate assistant.`;
  } catch {
    systemPrompt = `You are a helpful real estate assistant.`;
  }

  // Stream in OpenAI SSE format
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const id = `chatcmpl-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);
  const model = 'propbot-rag';
  const write = (delta: Record<string, unknown>, finish: string | null = null) =>
    res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);

  write({ role: 'assistant' });
  try {
    await modelRouter.executeStream(
      { tier: TaskTier.STRONG, companyId, chatbotId, systemPrompt, userMessage, history, maxTokens: 300, promptName: 'voice_agent_stream', trace: { channel: 'voice', purpose: 'chat' } },
      chunk => {
        write({ content: chunk });
      },
    );
  } catch {
    write({ content: LLM_FALLBACK_MESSAGE });
  }
  write({}, 'stop');
  res.write('data: [DONE]\n\n');
  res.end();
});
