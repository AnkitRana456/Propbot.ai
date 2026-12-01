import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { chatMessages, conversations } from '../../db/schema/index.js';
import { badRequest, notFound } from '../../utils/api-error.js';

export type ChatSenderType = 'user' | 'bot' | 'agent';

export interface StoreChatMessageInput {
  conversationId: string;
  senderId?: string | null;
  senderType: ChatSenderType;
  messengerId?: string | null;
  content: string;
  attachmentUrl?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: Date | string;
}

export interface ChatMessageRecord {
  id: string;
  conversationId: string;
  senderId: string | null;
  senderType: string;
  messengerId: string | null;
  content: string;
  attachmentUrl: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface CursorPaginatedMessages {
  messages: ChatMessageRecord[];
  nextCursor: string | null;
}

function validateAttachmentUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed)) {
    throw badRequest('INVALID_ATTACHMENT_URL', 'attachmentUrl must be an http(s) S3/R2 URL.');
  }
  return trimmed;
}

/**
 * Normalizes internal senderType labels (e.g. 'visitor' -> 'user') to the canonical
 * chat_messages sender_type values: 'user' | 'bot' | 'agent'.
 */
export function normalizeSenderType(senderType: string): ChatSenderType {
  if (senderType === 'visitor' || senderType === 'user') return 'user';
  if (senderType === 'bot' || senderType === 'agent') return senderType;
  throw badRequest('INVALID_SENDER_TYPE', `Unsupported senderType "${senderType}". Must be user, bot, or agent.`);
}

class ChatMessagesService {
  async assertConversationInCompany(companyId: string, conversationId: string): Promise<void> {
    const [conv] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.companyId, companyId)))
      .limit(1);
    if (!conv) throw notFound('Conversation');
  }

  /**
   * Persists a single chat message into the TimescaleDB chat_messages hypertable.
   */
  async storeMessage(input: StoreChatMessageInput): Promise<ChatMessageRecord> {
    const senderType = normalizeSenderType(input.senderType);
    const attachmentUrl = validateAttachmentUrl(input.attachmentUrl);
    const createdAt = input.createdAt ? new Date(input.createdAt) : undefined;
    if (createdAt && Number.isNaN(createdAt.getTime())) {
      throw badRequest('INVALID_TIMESTAMP', 'createdAt must be a valid ISO timestamp or Date.');
    }

    const [row] = await db
      .insert(chatMessages)
      .values({
        conversationId: input.conversationId,
        senderId: input.senderId ?? null,
        senderType,
        messengerId: input.messengerId ?? null,
        content: input.content,
        attachmentUrl,
        metadata: input.metadata ?? {},
        ...(createdAt ? { createdAt } : {}),
      })
      .returning();

    return {
      id: row!.id,
      conversationId: row!.conversationId,
      senderId: row!.senderId,
      senderType: row!.senderType,
      messengerId: row!.messengerId,
      content: row!.content,
      attachmentUrl: row!.attachmentUrl,
      metadata: (row!.metadata as Record<string, unknown>) ?? {},
      createdAt: row!.createdAt,
    };
  }

  /**
   * Cursor-based pagination over chat_messages (`created_at < cursor`, ordered by `created_at DESC`).
   * Never uses OFFSET. Returns `{ messages, nextCursor }`.
   */
  async getMessagesByCursor(params: {
    conversationId: string;
    cursor?: string | Date | null;
    limit?: number;
  }): Promise<CursorPaginatedMessages> {
    const limit = Math.min(Math.max(1, params.limit ?? 50), 100);
    const conditions = [eq(chatMessages.conversationId, params.conversationId)];

    if (params.cursor) {
      const cursorDate = params.cursor instanceof Date ? params.cursor : new Date(params.cursor);
      if (Number.isNaN(cursorDate.getTime())) {
        throw badRequest('INVALID_CURSOR', 'cursor must be a valid ISO-8601 timestamp.');
      }
      conditions.push(lt(chatMessages.createdAt, cursorDate));
    }

    const rows = await db
      .select()
      .from(chatMessages)
      .where(and(...conditions))
      .orderBy(desc(chatMessages.createdAt))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? page[page.length - 1]!.createdAt.toISOString() : null;

    return {
      messages: page.map(row => ({
        id: row.id,
        conversationId: row.conversationId,
        senderId: row.senderId,
        senderType: row.senderType,
        messengerId: row.messengerId,
        content: row.content,
        attachmentUrl: row.attachmentUrl,
        metadata: (row.metadata as Record<string, unknown>) ?? {},
        createdAt: row.createdAt,
      })),
      nextCursor,
    };
  }
}

export const chatMessagesService = new ChatMessagesService();
