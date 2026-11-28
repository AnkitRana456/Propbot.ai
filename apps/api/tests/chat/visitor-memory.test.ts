/**
 * Chat memory across visits: a returning visitor continues the same conversation, and once that conversation
 * is closed, the next one still remembers what was said before. Memory never crosses visitors or chatbots.
 * AI replies come from the offline mock (tests never call a real provider).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/server.js';
import { chatbots, conversations } from '../../src/db/schema/index.js';
import { testDb } from '../helpers/test-db.js';
import { createTestCompany } from '../helpers/test-fixtures.js';
import { loadConversationHistory } from '../../src/modules/agents/agent-chat.js';
import { SUMMARY_PREFIX } from '../../src/modules/ai/router.js';

const app = createApp();

describe('visitor memory across conversations', () => {
  let companyId: string;
  let publicKey: string;
  let otherBotKey: string;

  const session = async (key: string, visitorId?: string) =>
    (await request(app).post('/public/session').send({ publicKey: key, visitorId })).body.data as { sessionToken: string; conversationId: string; isNewSession: boolean };
  const say = (s: { sessionToken: string; conversationId: string }, message: string) =>
    request(app).post('/public/message').set('Authorization', `Bearer ${s.sessionToken}`).send({ conversationId: s.conversationId, message });

  beforeAll(async () => {
    const company = await createTestCompany();
    companyId = company.id;
    publicKey = `pb_mem_${crypto.randomBytes(6).toString('hex')}`;
    otherBotKey = `pb_mem2_${crypto.randomBytes(6).toString('hex')}`;
    await testDb.insert(chatbots).values([
      { companyId, name: 'Memory Bot', type: 'web', status: 'active', publicKey, config: {} },
      { companyId, name: 'Other Bot', type: 'web', status: 'active', publicKey: otherBotKey, config: {} },
    ]);
  });

  it('a returning visitor resumes the same conversation and can load its history', async () => {
    const visitorId = `vis_${crypto.randomBytes(8).toString('hex')}`;
    const first = await session(publicKey, visitorId);
    expect(first.isNewSession).toBe(true);
    expect((await say(first, 'My name is Rahul and my budget is 1.2 Cr')).status).toBe(200);

    const again = await session(publicKey, visitorId);
    expect(again.isNewSession).toBe(false);
    expect(again.conversationId).toBe(first.conversationId);
    const history = await request(app).get('/public/history').set('Authorization', `Bearer ${again.sessionToken}`).query({ conversationId: again.conversationId });
    expect(history.body.data.messages.some((m: { content: string }) => m.content.includes('budget is 1.2 Cr'))).toBe(true);
  });

  it('a new conversation remembers the previous (closed) one, only for the same visitor and chatbot', async () => {
    const visitorId = `vis_${crypto.randomBytes(8).toString('hex')}`;
    const first = await session(publicKey, visitorId);
    await say(first, 'I want a 3BHK near the metro, my name is Priya');
    await testDb.update(conversations).set({ status: 'closed' }).where(eq(conversations.id, first.conversationId));

    const second = await session(publicKey, visitorId);
    expect(second.isNewSession).toBe(true);
    expect(second.conversationId).not.toBe(first.conversationId);
    const history = await loadConversationHistory(second.conversationId, 'what did I ask last time?', 12, companyId);
    expect(history[0]!.content.startsWith(SUMMARY_PREFIX)).toBe(true);
    expect(history[0]!.content).toContain('3BHK near the metro');

    // Another visitor on the same bot, and the same visitor id on another bot, see none of it
    const stranger = await session(publicKey, `vis_${crypto.randomBytes(8).toString('hex')}`);
    expect(JSON.stringify(await loadConversationHistory(stranger.conversationId, 'hi', 12, companyId))).not.toContain('3BHK near the metro');
    const otherBot = await session(otherBotKey, visitorId);
    expect(JSON.stringify(await loadConversationHistory(otherBot.conversationId, 'hi', 12, companyId))).not.toContain('3BHK near the metro');
    // A wrong company id finds nothing at all
    expect(await loadConversationHistory(second.conversationId, 'hi', 12, crypto.randomUUID())).toEqual([]);
  });

  it('ignores a malformed visitor id from the browser', async () => {
    const s = await session(publicKey, "x' OR 1=1 --");
    expect(s.isNewSession).toBe(true);
    const [conv] = await testDb.select({ metadata: conversations.metadata }).from(conversations).where(eq(conversations.id, s.conversationId));
    expect((conv!.metadata as { visitorId: string }).visitorId).toMatch(/^vis_[0-9a-f]{24}$/);
  });
});
