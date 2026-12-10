import React, { useState } from 'react';
import { BarChart3, FileSpreadsheet, LayoutGrid, List, Loader2 } from 'lucide-react';
import type { LeadItemResponse } from '@propbot/shared';
import { apiRequest } from '../services/api-client.js';
import { PageHeader } from '../components/layout/PageHeader.js';
import { LeadsTable } from '../components/crm/LeadsTable.js';
import { LeadsKanbanBoard } from '../components/crm/LeadsKanbanBoard.js';
import { CrmReportsDrawer } from '../components/crm/CrmReportsDrawer.js';
import { LeadDetailDrawer } from '../components/leads/LeadDetailDrawer.js';
import { Button } from '../components/ui/Button.js';
import { SubNav, SUBNAV } from '../components/layout/SubNav.js';

export const LeadsPage: React.FC = () => {
  const [view, setView] = useState<'table' | 'kanban'>('table');
  const [reportsOpen, setReportsOpen] = useState(false);
  const [kanbanLead, setKanbanLead] = useState<LeadItemResponse | null>(null);
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [bulkResult, setBulkResult] = useState<string | null>(null);

  const handleBulkSync = async () => {
    setBulkSyncing(true);
    setBulkResult(null);
    try {
      const spreadsheetId = localStorage.getItem('propbot_custom_sheet_id') || undefined;
      const sheetRange = localStorage.getItem('propbot_custom_sheet_range') || undefined;
      const res = await apiRequest<{ total: number; synced: number; failed: number }>('/api/leads/sync-sheets-bulk', {
        method: 'POST',
        body: JSON.stringify({ spreadsheetId, sheetRange }),
      });
      setBulkResult(`Synced ${res.synced}/${res.total}`);
    } catch {
      setBulkResult('Sync failed');
    } finally {
      setBulkSyncing(false);
    }
  };

  return (
    <div>
      <SubNav label="Leads pages" items={SUBNAV.leads} />
      <PageHeader
        title="Leads"
        description="Every enquiry from your chatbot, WhatsApp and forms. Double-click a cell to edit it, click a row for details."
        action={
          <>
            <div role="group" aria-label="View" className="flex rounded-lg border border-border bg-surface p-0.5">
              {([['table', 'Table', List], ['kanban', 'Board', LayoutGrid]] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${view === id ? 'bg-accent-soft text-accent' : 'text-text-muted hover:text-text'}`}
                >
                  <Icon aria-hidden className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleBulkSync}
              disabled={bulkSyncing}
              leftIcon={bulkSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4 text-emerald-500" />}
            >
              {bulkSyncing ? 'Syncing...' : bulkResult || 'Sync All to Sheet'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setReportsOpen(true)} leftIcon={<BarChart3 className="h-4 w-4" />}>
              Reports
            </Button>
          </>
        }
      />

      {view === 'table' ? <LeadsTable /> : <LeadsKanbanBoard onSelectLead={setKanbanLead} />}

      <LeadDetailDrawer lead={kanbanLead} isOpen={Boolean(kanbanLead)} onClose={() => setKanbanLead(null)} />
      <CrmReportsDrawer isOpen={reportsOpen} onClose={() => setReportsOpen(false)} />
    </div>
  );
};

export default LeadsPage;
