/**
 * WhatsApp (Twilio) chats are stored, so the bot gets the earlier messages of the same phone number as memory.
 * AI replies come from the offline mock (tests never call a real provider or send a message).
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../src/server.js';
import { chatbots, conversations, messages, whatsappConfigs } from '../../src/db/schema/index.js';
import { testDb } from '../helpers/test-db.js';
import { createTestCompany } from '../helpers/test-fixtures.js';
import { retrievalService } from '../../src/modules/ai/retrieval.service.js';

const app = createApp();

describe('Twilio WhatsApp memory', () => {
  let companyId: string;
  const businessNumber = `91${crypto.randomInt(1e9, 9e9)}`;
  const visitor = `91${crypto.randomInt(1e9, 9e9)}`;

  const send = (from: string, body: string) =>
    request(app).post('/api/twilio/whatsapp/webhook').type('form').send({ From: `whatsapp:+${from}`, To: `whatsapp:+${businessNumber}`, Body: body, ProfileName: 'Kavya' });

  beforeAll(async () => {
    companyId = (await createTestCompany()).id;
    const [bot] = await testDb.insert(chatbots).values({ companyId, name: 'WA Bot', type: 'whatsapp', status: 'active', publicKey: `pb_wa_${crypto.randomBytes(6).toString('hex')}`, config: {} }).returning();
    await testDb.insert(whatsappConfigs).values({ companyId, chatbotId: bot!.id, businessPhoneNumber: businessNumber, verifyToken: 'test' });
  });

  it('stores both sides and passes the earlier messages to the bot on the next message', async () => {
    const spy = vi.spyOn(retrievalService, 'query');
    expect((await send(visitor, 'My budget is 95 lakh for a 2BHK')).status).toBe(200);
    const second = await send(visitor, 'What budget did I tell you?');
    expect(second.status).toBe(200);
    expect(second.text).toContain('<Message>');

    const history = spy.mock.calls.at(-1)![3]!.history!;
    expect(JSON.stringify(history)).toContain('My budget is 95 lakh');
    spy.mockRestore();

    const convs = await testDb.select().from(conversations).where(and(eq(conversations.companyId, companyId), eq(conversations.channel, 'whatsapp')));
    expect(convs).toHaveLength(1); // same phone number = same conversation
    const rows = await testDb.select().from(messages).where(eq(messages.conversationId, convs[0]!.id));
    expect(rows.filter(m => m.senderType === 'visitor')).toHaveLength(2);
    expect(rows.filter(m => m.senderType === 'bot')).toHaveLength(2);
  });

  it('never gives one phone number the history of another', async () => {
    const spy = vi.spyOn(retrievalService, 'query');
    await send(`91${crypto.randomInt(1e9, 9e9)}`, 'hello');
    expect(JSON.stringify(spy.mock.calls.at(-1)![3]!.history ?? [])).not.toContain('95 lakh');
    spy.mockRestore();
  });
});
