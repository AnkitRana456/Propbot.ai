import { Router } from 'express';
import { leadsController } from '../modules/leads/leads.controller.js';
import { leadsService } from '../modules/leads/leads.service.js';
import { googleSheetsAdapter } from '../modules/integrations/google-sheets.adapter.js';
import { authenticate } from '../middlewares/authenticate.js';
import { tenantGuard } from '../middlewares/tenant-guard.js';
import { requirePermission } from '../middlewares/rbac.js';

export const leadsRouter: Router = Router();

// All routes require authentication & tenant context
leadsRouter.use(authenticate, tenantGuard);

// Settings routes for scoring configuration
leadsRouter.get('/settings/scoring', requirePermission('view_leads'), (req, res, next) => {
  leadsController.getScoringConfig(req, res, next);
});

leadsRouter.put('/settings/scoring', requirePermission('manage_settings'), (req, res, next) => {
  leadsController.updateScoringConfig(req, res, next);
});

// Capture lead
leadsRouter.post('/capture', requirePermission('edit_leads'), (req, res, next) => {
  leadsController.capture(req, res, next);
});

// List leads
leadsRouter.get('/', requirePermission('view_leads'), (req, res, next) => {
  leadsController.list(req, res, next);
});

// Get lead detail by ID
leadsRouter.get('/:id', requirePermission('view_leads'), (req, res, next) => {
  leadsController.getById(req, res, next);
});

// Update lead status
leadsRouter.patch('/:id', requirePermission('edit_leads'), (req, res, next) => {
  leadsController.update(req, res, next);
});

leadsRouter.patch('/:id/status', requirePermission('edit_leads'), (req, res, next) => {
  leadsController.updateStatus(req, res, next);
});

// Merge duplicate leads
leadsRouter.post('/:id/merge', requirePermission('edit_leads'), (req, res, next) => {
  leadsController.merge(req, res, next);
});

// Get lead conversation transcript
leadsRouter.get('/:id/conversation', requirePermission('view_leads'), (req, res, next) => {
  leadsController.getConversation(req, res, next);
});

// Import leads from CSV (direct, no lead source needed)
leadsRouter.post('/import-csv', requirePermission('edit_leads'), (req, res, next) => {
  leadsController.importCsv(req, res, next);
});

// Bulk sync filtered/selected leads to Google Sheets
leadsRouter.post('/sync-sheets-bulk', requirePermission('view_leads'), async (req, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const { leadIds, spreadsheetId: rawSheet, sheetRange } = (req.body || {}) as {
      leadIds?: string[];
      spreadsheetId?: string;
      sheetRange?: string;
    };

    let spreadsheetId = rawSheet?.trim() || undefined;
    if (spreadsheetId) {
      const match = spreadsheetId.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (match?.[1]) spreadsheetId = match[1];
    }

    const listRes = await leadsService.listLeads(companyId, { limit: 100, page: 1 });
    const targetLeads = leadIds?.length
      ? listRes.items.filter(l => leadIds.includes(l.id))
      : listRes.items;

    let synced = 0;
    let failed = 0;
    for (const lead of targetLeads) {
      const result = await googleSheetsAdapter.syncLead(
        companyId,
        {
          leadId: lead.id,
          name: lead.name || 'Prospect',
          phone: lead.phone || '',
          email: lead.email ?? undefined,
          intentScore: lead.intentScore ?? 0,
          stage: lead.status || 'new',
          source: lead.source || 'website',
          createdAt: lead.createdAt ? new Date(lead.createdAt).toISOString() : new Date().toISOString(),
        },
        {
          ...(spreadsheetId ? { spreadsheetId } : {}),
          ...(sheetRange?.trim() ? { sheetRange: sheetRange.trim() } : {}),
        },
      );
      if (result.success) synced++;
      else failed++;
    }

    res.json({ total: targetLeads.length, synced, failed });
  } catch (err) {
    next(err);
  }
});

// Manually push a lead to Google Sheets (supports custom spreadsheetId/URL & sheetRange)
leadsRouter.post('/:id/sync-sheets', requirePermission('view_leads'), async (req, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const leadId = String(req.params.id);
    const { spreadsheetId: rawSheet, sheetRange } = (req.body || {}) as {
      spreadsheetId?: string;
      sheetRange?: string;
    };

    const lead = await leadsService.getLeadById(companyId, leadId);
    if (!lead) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }

    let spreadsheetId = rawSheet?.trim() || undefined;
    if (spreadsheetId) {
      const match = spreadsheetId.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (match?.[1]) spreadsheetId = match[1];
    }

    const result = await googleSheetsAdapter.syncLead(
      companyId,
      {
        leadId: lead.id,
        name: lead.name || 'Prospect',
        phone: lead.phone || '',
        email: lead.email ?? undefined,
        intentScore: lead.intentScore ?? 0,
        stage: lead.status || 'new',
        source: lead.source || 'website',
        createdAt: lead.createdAt ? new Date(lead.createdAt).toISOString() : new Date().toISOString(),
      },
      {
        ...(spreadsheetId ? { spreadsheetId } : {}),
        ...(sheetRange?.trim() ? { sheetRange: sheetRange.trim() } : {}),
      },
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});
