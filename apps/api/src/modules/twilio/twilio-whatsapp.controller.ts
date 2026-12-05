import type { Request, Response, NextFunction } from 'express';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { conversations, messages, whatsappConfigs } from '../../db/schema/index.js';
import { retrievalService } from '../ai/retrieval.service.js';
import { leadsService } from '../leads/leads.service.js';
import { loadConversationHistory } from '../agents/agent-chat.js';
import { billingService } from '../billing/billing.service.js';
import { chatMessagesService } from '../chat/chat-messages.service.js';

/**
 * Handles inbound WhatsApp messages from Twilio Sandbox.
 * Twilio Trial accounts require TwiML <Response><Message>...</Message></Response> for freeform replies
 * (REST API freeform Body is rejected with 21654 ContentSid Required) and enforce a strict 15s HTTP timeout.
 *
 * Webhook URL: POST /api/twilio/whatsapp/webhook
 * Set this in Twilio Sandbox Settings → "When a message comes in"
 */
export class TwilioWhatsAppController {
  async inbound(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const from: string = (req.body?.From as string) || '';
      const to: string = (req.body?.To as string) || '';
      const body: string = (req.body?.Body as string)?.trim() || '';
      const profileName: string = (req.body?.ProfileName as string) || '';

      if (!from || !body) {
        res.type('text/xml').status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
        return;
      }

      const fromPhone = from.replace(/^whatsapp:\+?/, '').replace(/\D/g, '');
      const toDigits = to.replace(/^whatsapp:\+?/, '').replace(/\D/g, '');

      console.info('[Twilio] inbound', { from: fromPhone, to: toDigits, body });

      const defaultReply =
        'Namaste! Thank you for reaching out. We have 2BHK & 3BHK residences starting from ₹45 Lakh. Would you like pricing details or to schedule a site visit?';

      const work = async (): Promise<{
        companyId?: string;
        chatbotId?: string;
        conversationId?: string;
        answer?: string;
      }> => {
        const allConfigs = await db
          .select({
            companyId: whatsappConfigs.companyId,
            chatbotId: whatsappConfigs.chatbotId,
            businessPhoneNumber: whatsappConfigs.businessPhoneNumber,
            status: whatsappConfigs.status,
          })
          .from(whatsappConfigs)
          .orderBy(desc(whatsappConfigs.updatedAt));

        const matched = allConfigs.find(
          c => c.businessPhoneNumber?.replace(/\D/g, '') === toDigits,
        );
        const fallback = allConfigs[0];

        const targetCompanyId: string | undefined = matched?.companyId ?? fallback?.companyId;
        const targetChatbotId: string | undefined = matched?.chatbotId ?? fallback?.chatbotId ?? undefined;

        if (!targetCompanyId) {
          console.warn('[Twilio] no WhatsApp config found for', toDigits);
          return {};
        }

        const conversationId = !targetChatbotId
          ? undefined
          : await this.recordInbound(targetCompanyId, targetChatbotId, fromPhone, profileName, body).catch(e => {
              console.warn('[Twilio] could not store the conversation', e?.message);
              return undefined;
            });
        const history = conversationId
          ? await loadConversationHistory(conversationId, body, 12, targetCompanyId).catch(() => [])
          : [];

        if (!targetChatbotId) return { companyId: targetCompanyId, conversationId };
        try {
          const ragResult = await retrievalService.query(
            targetCompanyId,
            targetChatbotId,
            { query: body, topK: 4, similarityThreshold: 0.65, streaming: false },
            {
              history,
              agentInstructions: `This is a WhatsApp conversation — keep replies to 2-3 sentences maximum. No bullet points, no long lists. Answer only what was asked.${profileName ? ` The visitor's name is ${profileName}.` : ''} Only use facts from the knowledge base; if unavailable, offer to connect with a property consultant.`,
            },
          );
          return { companyId: targetCompanyId, chatbotId: targetChatbotId, conversationId, answer: ragResult?.answer };
        } catch (ragErr) {
          console.warn('[Twilio] RAG query failed, using fallback reply', ragErr);
          return { companyId: targetCompanyId, chatbotId: targetChatbotId, conversationId };
        }
      };

      // Strict 4.5s total deadline across DB + history + RAG so Twilio never times out
      const result = await Promise.race([
        work(),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 4_500)),
      ]);

      const replyText = result?.answer || defaultReply;
      const conversationId = result?.conversationId;
      const targetCompanyId = result?.companyId;
      const targetChatbotId = result?.chatbotId;

      if (conversationId && targetCompanyId) {
        void db
          .insert(messages)
          .values({
            companyId: targetCompanyId,
            conversationId,
            senderType: 'bot',
            content: replyText,
            metadata: { channel: 'whatsapp', provider: 'twilio' },
          })
          .catch(e => console.warn('[Twilio] could not store the reply', e?.message));
        void chatMessagesService
          .storeMessage({
            conversationId,
            senderId: targetChatbotId ?? null,
            senderType: 'bot',
            messengerId: fromPhone,
            content: replyText,
            metadata: { channel: 'whatsapp', provider: 'twilio' },
          })
          .catch(() => {});
      }

      const twiml = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(replyText)}</Message></Response>`;
      res.set('Content-Type', 'application/xml').status(200).send(twiml);
    } catch (err) {
      next(err);
    }
  }

  /** Captures the lead, reuses the contact's open WhatsApp conversation (or starts one) and stores the message. */
  private async recordInbound(
    companyId: string,
    chatbotId: string,
    fromPhone: string,
    profileName: string,
    body: string,
  ): Promise<string | undefined> {
    const { lead } = await leadsService.captureOrUpdateLead(companyId, {
      chatbotId,
      phone: `+${fromPhone}`,
      name: profileName?.trim() || 'WhatsApp Visitor',
      source: 'whatsapp',
      preserveName: true,
    });
    const [open] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.companyId, companyId),
          eq(conversations.channel, 'whatsapp'),
          eq(conversations.contactId, lead.contactId),
          ne(conversations.status, 'closed'),
        ),
      )
      .orderBy(desc(conversations.updatedAt))
      .limit(1);
    let conversationId = open?.id;
    if (!conversationId) {
      const withinQuota = await billingService.assertConversationQuota(companyId).then(() => true, () => false);
      if (!withinQuota) return undefined;
      const [created] = await db
        .insert(conversations)
        .values({
          companyId,
          chatbotId,
          contactId: lead.contactId,
          leadId: lead.id,
          channel: 'whatsapp',
          status: 'bot',
          metadata: { provider: 'twilio' },
        })
        .returning({ id: conversations.id });
      conversationId = created?.id;
    } else {
      await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));
    }
    if (!conversationId) return undefined;
    await db
      .insert(messages)
      .values({
        companyId,
        conversationId,
        senderType: 'visitor',
        senderId: fromPhone,
        content: body,
        metadata: { channel: 'whatsapp', provider: 'twilio' },
      });
    await chatMessagesService
      .storeMessage({
        conversationId,
        senderId: fromPhone,
        senderType: 'user',
        messengerId: fromPhone,
        content: body,
        metadata: { channel: 'whatsapp', provider: 'twilio' },
      })
      .catch(() => {});
    return conversationId;
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const twilioWhatsAppController = new TwilioWhatsAppController();
