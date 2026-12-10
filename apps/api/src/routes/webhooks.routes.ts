import { Router } from 'express';
import { eq, and } from 'drizzle-orm';
import { db } from '../db/index.js';
import { leads } from '../db/schema/index.js';
import { leadsService } from '../modules/leads/leads.service.js';
import { whatsappController } from '../modules/whatsapp/whatsapp.controller.js';
import { webhooksController } from '../modules/webhooks/webhooks.controller.js';

export const webhooksRouter: Router = Router();

// Public Meta WhatsApp Cloud API Webhook handshake
webhooksRouter.get('/meta', (req, res, next) => {
  whatsappController.verifyWebhook(req, res, next);
});

// Public Meta WhatsApp Cloud API Webhook event receiver
webhooksRouter.post('/meta', (req, res, next) => {
  whatsappController.processWebhook(req, res, next);
});

// Public / API-key Portal Inbound Lead Ingestion (99acres, MagicBricks, Housing, Meta Ads, Google Ads)
webhooksRouter.post('/inbound/leads', (req, res, next) => {
  webhooksController.inboundLead(req, res, next);
});

// 2-Way Google Sheets -> CRM Webhook (Apps Script onEdit / onChange)
webhooksRouter.post('/google-sheets', async (req, res, next) => {
  try {
    const body = (req.body || {}) as {
      companyId?: string;
      leadId?: string;
      name?: string;
      phone?: string;
      email?: string;
      stage?: string;
    };
    const companyId = body.companyId || process.env.DEFAULT_COMPANY_ID || 'eb9f581f-cf35-49ff-84ec-70a391cbe33c';

    if (body.leadId && body.stage) {
      await db
        .update(leads)
        .set({ status: body.stage as 'new', updatedAt: new Date() })
        .where(and(eq(leads.id, body.leadId), eq(leads.companyId, companyId)));
      res.json({ success: true, mode: 'updated', leadId: body.leadId, stage: body.stage });
      return;
    }

    if (body.phone && body.name) {
      const created = await leadsService.captureOrUpdateLead(companyId, {
        name: body.name,
        phone: body.phone,
        email: body.email,
        source: 'google_sheets',
      });
      res.json({ success: true, mode: 'created', ...created });
      return;
    }

    res.status(400).json({ error: 'Provide either (leadId + stage) or (name + phone)' });
  } catch (err) {
    next(err);
  }
});

