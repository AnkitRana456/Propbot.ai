import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { createApp } from '../../src/server.js';
import { chatbots, chatMessages, companies, companyAiSettings, conversations, users } from '../../src/db/schema/index.js';
import { chatMessagesService } from '../../src/modules/chat/chat-messages.service.js';
import { hashPassword, signAccessToken } from '../../src/modules/auth/auth.utils.js';
import { testDb } from '../helpers/test-db.js';

const app = createApp();

describe('TimescaleDB chat_messages storage & cursor pagination', () => {
  let companyId: string;
  let userId: string;
  let authHeader: string;
  let chatbotId: string;
  let publicKey: string;
  let conversationId: string;

  beforeAll(async () => {
    const rand = crypto.randomBytes(4).toString('hex');
    const [company] = await testDb
      .insert(companies)
      .values({ name: `Timescale Test ${rand}`, slug: `timescale-test-${rand}`, plan: 'growth', status: 'active' })
      .returning();
    companyId = company!.id;

    await testDb.insert(companyAiSettings).values({
      companyId,
      killSwitch: false,
      allowedTiers: ['T0', 'T1'],
      dailyActionCap: 100,
    });

    const passwordHash = await hashPassword('SecureP@ssw0rd123!');
    const [user] = await testDb
      .insert(users)
      .values({
        companyId,
        name: `Agent ${rand}`,
        email: `ts_agent_${rand}@example.com`,
        passwordHash,
        role: 'company_admin',
        status: 'active',
      })
      .returning();
    userId = user!.id;

    const token = signAccessToken({
      sub: userId,
      companyId,
      email: user!.email,
      name: user!.name,
      role: 'company_admin',
      status: 'active',
    });
    authHeader = `Bearer ${token}`;
    publicKey = `pb_ts_${crypto.randomBytes(6).toString('hex')}`;

    const [bot] = await testDb
      .insert(chatbots)
      .values({
        companyId,
        name: 'Timescale Bot',
        type: 'web',
        status: 'active',
        publicKey,
        config: {},
      })
      .returning();
    chatbotId = bot!.id;

    const [conv] = await testDb
      .insert(conversations)
      .values({
        companyId,
        chatbotId,
        channel: 'whatsapp',
        status: 'open',
        assignedAgentId: userId,
        metadata: {},
      })
      .returning();
    conversationId = conv!.id;
  });

  afterAll(async () => {
    if (conversationId) {
      await testDb.delete(chatMessages).where(eq(chatMessages.conversationId, conversationId));
      await testDb.delete(conversations).where(eq(conversations.id, conversationId));
    }
    if (companyId) {
      await testDb.delete(companies).where(eq(companies.id, companyId));
    }
  });

  it('1. enables timescaledb extension, registers chat_messages as a 1-month hypertable, and has no retention policy', async () => {
    const extRes = await testDb.execute(
      sql`SELECT extname, extversion FROM pg_extension WHERE extname = 'timescaledb'`,
    );
    const extRows = Array.isArray(extRes) ? extRes : (extRes as { rows: Array<{ extname: string }> }).rows;
    expect(extRows.length).toBe(1);
    expect(extRows[0]!.extname).toBe('timescaledb');

    const htRes = await testDb.execute(
      sql`SELECT hypertable_name, num_dimensions FROM timescaledb_information.hypertables WHERE hypertable_name = 'chat_messages'`,
    );
    const htRows = Array.isArray(htRes) ? htRes : (htRes as { rows: Array<{ hypertable_name: string }> }).rows;
    expect(htRows.length).toBe(1);
    expect(htRows[0]!.hypertable_name).toBe('chat_messages');

    const dimRes = await testDb.execute(
      sql`SELECT column_name, time_interval::text AS time_interval FROM timescaledb_information.dimensions WHERE hypertable_name = 'chat_messages'`,
    );
    const dimRows = Array.isArray(dimRes) ? dimRes : (dimRes as { rows: Array<{ column_name: string; time_interval: string }> }).rows;
    expect(dimRows.length).toBe(1);
    expect(dimRows[0]!.column_name).toBe('created_at');
    expect(dimRows[0]!.time_interval).toMatch(/1 mon|30 days/);

    // Verify indexes exist
    const idxRes = await testDb.execute(
      sql`SELECT indexname FROM pg_indexes WHERE tablename = 'chat_messages'`,
    );
    const idxNames = (Array.isArray(idxRes) ? idxRes : (idxRes as { rows: Array<{ indexname: string }> }).rows).map(r => r.indexname);
    expect(idxNames).toContain('chat_messages_pkey');
    expect(idxNames).toContain('chat_messages_conversation_created_idx');
    expect(idxNames).toContain('chat_messages_messenger_id_idx');

    // Verify NO data retention / chunk-dropping policy exists
    const retRes = await testDb.execute(
      sql`SELECT job_id FROM timescaledb_information.jobs WHERE hypertable_name = 'chat_messages' AND proc_name = 'policy_retention'`,
    );
    const retRows = Array.isArray(retRes) ? retRes : (retRes as { rows: unknown[] }).rows;
    expect(retRows.length).toBe(0);
  });

  it('2. verifies 30-day compression policy when supported by TimescaleDB license', async () => {
    const licRes = await testDb.execute(sql`SELECT current_setting('timescaledb.license', true) AS license`);
    const license = (Array.isArray(licRes) ? licRes : (licRes as { rows: Array<{ license: string }> }).rows)[0]?.license;

    const jobRes = await testDb.execute(
      sql`SELECT proc_name, config FROM timescaledb_information.jobs WHERE hypertable_name = 'chat_messages' AND proc_name = 'policy_compression'`,
    );
    const jobs = Array.isArray(jobRes) ? jobRes : (jobRes as { rows: Array<{ proc_name: string; config: { compress_after?: string } }> }).rows;

    if (license === 'timescale') {
      expect(jobs.length).toBe(1);
      expect(jobs[0]!.config?.compress_after).toBe('30 days');
    } else {
      // Neon ships Apache-licensed TimescaleDB where native compression is unavailable
      expect(license).toBe('apache');
    }
  });

  it('3. stores chatbot and agent messages with sender_id, messenger_id, and attachment_url', async () => {
    const botRes = await request(app)
      .post('/api/chat-messages')
      .set('Authorization', authHeader)
      .send({
        conversationId,
        senderId: chatbotId,
        senderType: 'bot',
        messengerId: 'wa_wamid_bot_001',
        content: 'Welcome! Here is the 3BHK brochure.',
        attachmentUrl: 'https://cdn.example.com/brochures/3bhk.pdf',
        metadata: { channel: 'whatsapp' },
      });

    expect(botRes.status).toBe(201);
    expect(botRes.body.data.senderType).toBe('bot');
    expect(botRes.body.data.senderId).toBe(chatbotId);
    expect(botRes.body.data.messengerId).toBe('wa_wamid_bot_001');
    expect(botRes.body.data.attachmentUrl).toBe('https://cdn.example.com/brochures/3bhk.pdf');

    const agentRes = await request(app)
      .post('/api/chat-messages')
      .set('Authorization', authHeader)
      .send({
        conversationId,
        senderId: userId,
        senderType: 'agent',
        messengerId: 'fb_mid_agent_002',
        content: 'I have scheduled your site visit for Saturday 11 AM.',
      });

    expect(agentRes.status).toBe(201);
    expect(agentRes.body.data.senderType).toBe('agent');
    expect(agentRes.body.data.senderId).toBe(userId);
    expect(agentRes.body.data.messengerId).toBe('fb_mid_agent_002');

    // Rejects data: URLs (no binary data in DB)
    const badRes = await request(app)
      .post('/api/chat-messages')
      .set('Authorization', authHeader)
      .send({
        conversationId,
        senderType: 'user',
        content: 'Here is a file',
        attachmentUrl: 'data:image/png;base64,iVBORw0KGgo=',
      });
    expect(badRes.status).toBe(400);
  });

  it('4. paginates message history with cursor-based pagination (created_at DESC) without duplicates or missing rows', async () => {
    const [pagConv] = await testDb
      .insert(conversations)
      .values({ companyId, chatbotId, channel: 'web', status: 'bot', metadata: {} })
      .returning();
    const pagConvId = pagConv!.id;

    try {
      const baseTime = new Date('2026-11-01T10:00:00.000Z').getTime();
      const insertedIds: string[] = [];

      // Insert 12 messages 1 second apart
      for (let i = 0; i < 12; i++) {
        const msg = await chatMessagesService.storeMessage({
          conversationId: pagConvId,
          senderId: i % 2 === 0 ? 'visitor_1' : chatbotId,
          senderType: i % 2 === 0 ? 'user' : 'bot',
          messengerId: i % 3 === 0 ? `ig_mid_${i}` : null,
          content: `Message #${i + 1}`,
          createdAt: new Date(baseTime + i * 1000),
        });
        insertedIds.push(msg.id);
      }

      // Fetch 3 pages with limit=5 -> 5, 5, 2
      const p1 = await request(app)
        .get(`/api/chat-messages/${pagConvId}`)
        .set('Authorization', authHeader)
        .query({ limit: 5 });
      expect(p1.status).toBe(200);
      expect(p1.body.data.messages).toHaveLength(5);
      expect(p1.body.data.nextCursor).toBeTruthy();

      const p2 = await request(app)
        .get(`/api/chat-messages/${pagConvId}`)
        .set('Authorization', authHeader)
        .query({ limit: 5, cursor: p1.body.data.nextCursor });
      expect(p2.status).toBe(200);
      expect(p2.body.data.messages).toHaveLength(5);
      expect(p2.body.data.nextCursor).toBeTruthy();

      const p3 = await request(app)
        .get(`/api/chat-messages/${pagConvId}`)
        .set('Authorization', authHeader)
        .query({ limit: 5, cursor: p2.body.data.nextCursor });
      expect(p3.status).toBe(200);
      expect(p3.body.data.messages).toHaveLength(2);
      expect(p3.body.data.nextCursor).toBeNull();

      const allFetched = [
        ...p1.body.data.messages,
        ...p2.body.data.messages,
        ...p3.body.data.messages,
      ] as Array<{ id: string; content: string; createdAt: string }>;

      // No duplicates, no missing messages
      const fetchedIds = allFetched.map(m => m.id);
      expect(new Set(fetchedIds).size).toBe(12);
      expect(new Set(fetchedIds)).toEqual(new Set(insertedIds));

      // Strictly descending created_at order: Message #12 down to Message #1
      expect(allFetched[0]!.content).toBe('Message #12');
      expect(allFetched[11]!.content).toBe('Message #1');
      for (let i = 1; i < allFetched.length; i++) {
        expect(new Date(allFetched[i - 1]!.createdAt).getTime()).toBeGreaterThan(
          new Date(allFetched[i]!.createdAt).getTime(),
        );
      }
    } finally {
      await testDb.delete(chatMessages).where(eq(chatMessages.conversationId, pagConvId));
      await testDb.delete(conversations).where(eq(conversations.id, pagConvId));
    }
  });
});
