import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middlewares/authenticate.js';
import { tenantGuard } from '../middlewares/tenant-guard.js';
import { requirePermission } from '../middlewares/rbac.js';
import { chatMessagesService } from '../modules/chat/chat-messages.service.js';

export const chatMessagesRouter: Router = Router();
chatMessagesRouter.use(authenticate, tenantGuard);

const storeMessageSchema = z.object({
  conversationId: z.string().uuid(),
  senderId: z.string().max(255).nullable().optional(),
  senderType: z.enum(['user', 'bot', 'agent']),
  messengerId: z.string().max(255).nullable().optional(),
  content: z.string().min(1),
  attachmentUrl: z.string().url().nullable().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
});

const historyQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

chatMessagesRouter.post('/', requirePermission('view_leads'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = storeMessageSchema.parse(req.body);
    await chatMessagesService.assertConversationInCompany(req.tenant!.companyId, body.conversationId);
    const message = await chatMessagesService.storeMessage({
      ...body,
      senderId: body.senderId ?? req.tenant!.userId ?? null,
    });
    res.status(201).json({ success: true, data: message });
  } catch (err) {
    next(err);
  }
});

chatMessagesRouter.get('/:conversationId', requirePermission('view_leads'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const conversationId = z.string().uuid().parse(req.params.conversationId);
    const { cursor, limit } = historyQuerySchema.parse(req.query);
    await chatMessagesService.assertConversationInCompany(req.tenant!.companyId, conversationId);
    const result = await chatMessagesService.getMessagesByCursor({
      conversationId,
      cursor,
      limit,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});
