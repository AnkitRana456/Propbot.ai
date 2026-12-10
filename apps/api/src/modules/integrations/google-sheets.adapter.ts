import crypto from 'node:crypto';
import type { IntegrationAdapter, SyncLeadPayload, SyncResult } from './integration.adapter.js';
import { pino } from 'pino';
import { simulationAllowed } from '../../utils/simulation.js';

const logger = pino({ name: 'google-sheets-adapter', level: process.env.LOG_LEVEL || 'info' });

export class MockGoogleSheetsProvider {
  private sheets: Map<string, Array<Array<string | number | undefined>>> = new Map();

  appendRow(spreadsheetId: string, row: Array<string | number | undefined>): void {
    if (!this.sheets.has(spreadsheetId)) {
      this.sheets.set(spreadsheetId, []);
    }
    this.sheets.get(spreadsheetId)!.push(row);
  }

  getRows(spreadsheetId: string): Array<Array<string | number | undefined>> {
    return this.sheets.get(spreadsheetId) || [];
  }

  clear(spreadsheetId?: string): void {
    if (spreadsheetId) {
      this.sheets.delete(spreadsheetId);
    } else {
      this.sheets.clear();
    }
  }
}

export const mockGoogleSheets = new MockGoogleSheetsProvider();

async function getServiceAccountAccessToken(email: string, privateKey: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  ).toString('base64url');

  const signingInput = `${header}.${payload}`;
  const normalizedKey = privateKey.replace(/\\n/g, '\n');
  const signature = crypto.createSign('RSA-SHA256').update(signingInput).sign(normalizedKey, 'base64url');
  const jwt = `${signingInput}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Service Account token error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

async function getOAuthAccessToken(refreshToken: string): Promise<string> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required for OAuth Google Sheets sync');
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google OAuth token error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export class GoogleSheetsAdapter implements IntegrationAdapter {
  providerName = 'google_sheets';

  async syncLead(
    companyId: string,
    lead: SyncLeadPayload,
    config: Record<string, unknown>,
  ): Promise<SyncResult> {
    const spreadsheetId = String(config.spreadsheetId || process.env.GOOGLE_SHEETS_SPREADSHEET_ID || 'default_propbot_leads_sheet');
    const sheetRange = String(config.sheetRange || config.sheetName || process.env.GOOGLE_SHEETS_RANGE || 'Sheet1!A:J');
    const row = [
      new Date().toISOString(),
      lead.leadId,
      lead.name,
      lead.phone,
      lead.email || '',
      lead.project || '',
      lead.budget || '',
      lead.intentScore || 0,
      lead.stage || 'new',
      lead.source || 'website',
    ];

    const serviceEmail = String(config.serviceAccountEmail || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '');
    const privateKey = String(config.privateKey || process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '');
    const refreshToken = String(config.refreshToken || '');

    if ((serviceEmail && privateKey) || refreshToken) {
      if (!spreadsheetId || spreadsheetId === 'default_propbot_leads_sheet') {
        return { success: false, message: 'Missing Google Sheets spreadsheetId in integration config.' };
      }
      try {
        const accessToken = refreshToken
          ? await getOAuthAccessToken(refreshToken)
          : await getServiceAccountAccessToken(serviceEmail, privateKey);

        const sheetName = sheetRange.split('!')[0] || 'Sheet1';
        const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values`;
        const readRes = await fetch(`${baseUrl}/${encodeURIComponent(`${sheetName}!A:B`)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        let existingRowIndex = -1;
        let hasHeaders = false;
        if (readRes.ok) {
          const readData = (await readRes.json()) as { values?: string[][] };
          const rows = readData.values || [];
          hasHeaders = rows.length > 0;
          const idx = rows.findIndex(r => r[1] === lead.leadId);
          if (idx !== -1) {
            existingRowIndex = idx + 1; // 1-based sheet row
          }
        }

        if (!hasHeaders) {
          const headers = ['Timestamp', 'Lead ID', 'Name', 'Phone', 'Email', 'Project', 'Budget', 'Intent Score', 'Stage', 'Source'];
          await fetch(`${baseUrl}/${encodeURIComponent(`${sheetName}!A1:J1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ values: [headers] }),
          });
        }

        const res = existingRowIndex > 0
          ? await fetch(`${baseUrl}/${encodeURIComponent(`${sheetName}!A${existingRowIndex}:J${existingRowIndex}`)}?valueInputOption=USER_ENTERED`, {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ values: [row] }),
            })
          : await fetch(`${baseUrl}/${encodeURIComponent(sheetRange)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ values: [row] }),
            });

        if (!res.ok) {
          const errText = await res.text();
          logger.error({ companyId, spreadsheetId, status: res.status, errText }, 'Google Sheets API sync failed');
          return { success: false, message: `Google Sheets API error (${res.status}): ${errText}` };
        }

        const data = (await res.json()) as { updates?: { updatedRange?: string }; updatedRange?: string };
        const updatedRange = data.updates?.updatedRange || data.updatedRange || `row_${Date.now()}`;
        logger.info({ companyId, spreadsheetId, leadId: lead.leadId, updatedRange, mode: existingRowIndex > 0 ? 'update' : 'append' }, 'Synced lead row to live Google Sheet');
        return {
          success: true,
          externalId: updatedRange,
          message: existingRowIndex > 0 ? 'Lead row updated in Google Sheets' : 'Lead appended to Google Sheets successfully',
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Sheets sync failed';
        logger.error({ companyId, spreadsheetId, err: msg }, 'Google Sheets sync exception');
        return { success: false, message: msg };
      }
    }

    if (!simulationAllowed()) {
      return { success: false, message: 'Google Sheets credentials not configured. Add Service Account or OAuth refreshToken.' };
    }
    // Simulated sheet for development and tests
    mockGoogleSheets.appendRow(spreadsheetId, row);
    logger.info({ companyId, spreadsheetId, leadId: lead.leadId }, 'Appended lead row to Google Sheets (mock)');

    return {
      success: true,
      externalId: `row_${Date.now()}`,
      message: 'Lead appended to Google Sheets successfully',
    };
  }
}

export const googleSheetsAdapter = new GoogleSheetsAdapter();
