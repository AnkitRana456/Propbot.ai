import React, { useState } from 'react';
import { X, Phone, Mail, Clock, GitMerge, CheckCircle2, MessageSquare, ChevronDown, User, FileText, Clock3, Dna, History, Sparkles, MapPin, Monitor, Globe, FileSpreadsheet, Loader2 } from 'lucide-react';
import type { LeadItemResponse, LeadStatus } from '@propbot/shared';
import { apiRequest } from '../../services/api-client.js';
import { BuyerDnaCard } from './BuyerDnaCard.js';
import { IntentScoreGauge } from './IntentScoreGauge.js';
import { NextBestActionBanner } from './NextBestActionBanner.js';
import { AgentCopilotPanel } from './AgentCopilotPanel.js';

import { NotesPanel } from '../crm/NotesPanel.js';

import { LostReasonModal } from '../crm/LostReasonModal.js';
import { AssignAgentModal } from '../crm/AssignAgentModal.js';

import { AppointmentsPanel } from '../appointments/AppointmentsPanel.js';
import { LeadCallHistoryTab } from '../voice/LeadCallHistoryTab.js';
import { LeadConversationTab } from './LeadConversationTab.js';
import { useUpdateLeadStatus, useMergeLead, useLeadTimeline } from '../../services/leads.service.js';

interface LeadDetailDrawerProps {
  lead: LeadItemResponse | null;
  isOpen: boolean;
  onClose: () => void;
}

const STATUS_OPTIONS: { value: LeadStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'AI Qualified' },
  { value: 'site_visit_scheduled', label: 'Site Visit' },
  { value: 'site_visit_done', label: 'Visit Completed' },
  { value: 'negotiation', label: 'Negotiation' },
  { value: 'booked', label: 'Booked / Closed' },
  { value: 'lost', label: 'Lost / Dropped' },
];

export const LeadDetailDrawer: React.FC<LeadDetailDrawerProps> = ({ lead, isOpen, onClose }) => {
  const updateStatusMutation = useUpdateLeadStatus();
  const mergeMutation = useMergeLead();

  const [activeTab, setActiveTab] = useState<
    'overview' | 'copilot' | 'chat' | 'dna' | 'calls' | 'timeline' | 'notes' | 'tasks' | 'appointments' | 'documents'
  >('overview');

  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [isLostModalOpen, setIsLostModalOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [customSheetId, setCustomSheetId] = useState(() => localStorage.getItem('propbot_custom_sheet_id') || '');
  const [customSheetRange, setCustomSheetRange] = useState(() => localStorage.getItem('propbot_custom_sheet_range') || 'Sheet1!A:J');
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetStatus, setSheetStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Must be called unconditionally (Rules of Hooks) — enabled only when drawer is open
  const { data: timelineData } = useLeadTimeline(lead?.id ?? null);

  if (!isOpen || !lead) return null;

  const handleStatusChange = (newStatus: LeadStatus) => {
    setIsStatusDropdownOpen(false);
    if (newStatus === 'lost') {
      setIsLostModalOpen(true);
      return;
    }
    updateStatusMutation.mutate({
      leadId: lead.id,
      status: newStatus,
    });
  };

  const handlePushToSheet = async () => {
    setSyncingSheet(true);
    setSheetStatus(null);
    localStorage.setItem('propbot_custom_sheet_id', customSheetId.trim());
    localStorage.setItem('propbot_custom_sheet_range', customSheetRange.trim() || 'Sheet1!A:J');
    try {
      const res = await apiRequest<{ success: boolean; message: string }>(`/api/leads/${lead.id}/sync-sheets`, {
        method: 'POST',
        body: JSON.stringify({
          spreadsheetId: customSheetId.trim() || undefined,
          sheetRange: customSheetRange.trim() || undefined,
        }),
      });
      setSheetStatus({ ok: res.success, msg: res.message || (res.success ? 'Added to Google Sheet!' : 'Sync failed') });
    } catch (err) {
      setSheetStatus({ ok: false, msg: err instanceof Error ? err.message : 'Failed to push to Google Sheet' });
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleConfirmLost = (reason: string) => {
    updateStatusMutation.mutate({
      leadId: lead.id,
      status: 'lost',
      lostReason: reason,
    });
    setIsLostModalOpen(false);
  };

  const handleMerge = () => {
    if (!lead.duplicateMergeSuggestion) return;
    mergeMutation.mutate({
      targetLeadId: lead.id,
      sourceLeadId: lead.duplicateMergeSuggestion.existingLeadId,
    });
  };

  // Avatar tone based on lead name
  const nameHash = (lead.name || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const tones = [
    'bg-[#F0D9CC] text-accent dark:bg-[#3A241A] dark:text-[#E07A4C]', // Terracotta
    'bg-[#F6EED8] text-[#A9822B] dark:bg-[#342A16] dark:text-[#D1A94E]', // Brass
    'bg-[#E3EEEA] text-[#2F5D50] dark:bg-[#1E332D] dark:text-[#6FA593]', // Pine
  ];
  const avatarTone = tones[nameHash % tones.length];
  const initial = lead.name ? lead.name.charAt(0).toUpperCase() : 'L';

  // Format budget for display
  const budgetDisplay = lead.buyerDna?.budgetMin && lead.buyerDna?.budgetMax
    ? `₹${(lead.buyerDna.budgetMin / 10000000).toFixed(2)} Cr – ₹${(lead.buyerDna.budgetMax / 10000000).toFixed(2)} Cr`
    : null;

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-hidden bg-[var(--text)]/20 transition-opacity">
        <div className="fixed inset-y-0 right-0 flex max-w-full pl-6 sm:pl-10">
          <div className="w-screen max-w-3xl bg-[var(--surface)] border-l border-[var(--border)] shadow-[0_12px_36px_rgba(28,26,22,0.18)] flex flex-col font-sans">
            {/* Top Bar Header */}
            <div className="border-b border-[var(--border)] px-6 py-4 bg-[var(--surface-2)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`flex h-11 w-11 items-center justify-center rounded-[6px] font-serif text-base font-bold ${avatarTone}`}>
                    {initial}
                  </div>
                  <div>
                    <h3 className="font-serif text-lg font-medium text-[var(--text)] flex items-center gap-2">
                      {lead.name}
                      {lead.phoneVerified && (
                        <span className="pill-badge bg-[#2F5D50]/15 text-[#2F5D50] dark:text-[#6FA593] text-[10px]">
                          <CheckCircle2 className="h-3 w-3 mr-1" /> Verified Phone
                        </span>
                      )}
                    </h3>
                    <div className="flex items-center gap-3 text-xs font-mono text-[var(--text-muted)] mt-0.5">
                      {lead.phone && (
                        <a href={`tel:${lead.phone}`} className="flex items-center gap-1 hover:text-[var(--accent)]">
                          <Phone className="h-3 w-3" /> {lead.phone}
                        </a>
                      )}
                      {lead.email && (
                        <a href={`mailto:${lead.email}`} className="flex items-center gap-1 hover:text-[var(--accent)]">
                          <Mail className="h-3 w-3" /> {lead.email}
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Close Button */}
                <button
                  onClick={onClose}
                  className="rounded-[6px] p-2 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Stage & Assigned Advisor Bar */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <button
                      onClick={() => setIsStatusDropdownOpen(!isStatusDropdownOpen)}
                      className="btn-ink-outline px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1.5"
                    >
                      <span className="capitalize">{lead.status.replace('_', ' ')}</span>
                      <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
                    </button>

                    {isStatusDropdownOpen && (
                      <div className="absolute left-0 mt-1.5 w-44 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-dropdown z-50">
                        {STATUS_OPTIONS.map(opt => (
                          <button
                            key={opt.value}
                            onClick={() => handleStatusChange(opt.value)}
                            className="w-full px-3 py-1.5 text-left text-xs font-mono text-[var(--text)] hover:bg-[var(--surface-2)] flex items-center justify-between"
                          >
                            <span>{opt.label}</span>
                            {lead.status === opt.value && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => setIsAssignModalOpen(true)}
                    className="btn-ink-outline px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1.5"
                  >
                    <User className="h-3 w-3 text-[var(--brass)]" />
                    <span>{lead.assignedAgentName || 'Assign Advisor'}</span>
                  </button>

                  <button
                    onClick={() => {
                      setIsSheetOpen(v => !v);
                      setSheetStatus(null);
                    }}
                    className="btn-ink-outline px-2.5 py-1 text-xs font-mono inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
                  >
                    <FileSpreadsheet className="h-3 w-3" />
                    <span>Push to Sheet</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs font-mono text-[var(--text-muted)]">
                  <Clock className="h-3 w-3" />
                  <span>Captured {new Date(lead.createdAt).toLocaleDateString()}</span>
                </div>
              </div>

              {isSheetOpen && (
                <div className="mt-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                      Push Lead to Google Sheet
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">Leave blank for default company sheet</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="Custom Google Sheet URL or ID (optional)"
                      value={customSheetId}
                      onChange={e => setCustomSheetId(e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <input
                      type="text"
                      placeholder="Tab (e.g. Sheet1!A:J)"
                      value={customSheetRange}
                      onChange={e => setCustomSheetRange(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {sheetStatus ? (
                      <span className={`text-[11px] font-medium ${sheetStatus.ok ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {sheetStatus.msg}
                      </span>
                    ) : (
                      <span className="text-[10px] text-[var(--text-muted)]">
                        Share custom sheet with: propbot-sheets@propbot-513119.iam.gserviceaccount.com
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handlePushToSheet}
                      disabled={syncingSheet}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                    >
                      {syncingSheet && <Loader2 className="h-3 w-3 animate-spin" />}
                      {syncingSheet ? 'Pushing...' : 'Send Now'}
                    </button>
                  </div>
                </div>
              )}

              {/* Navigation Tabs */}
              <div className="mt-4 flex flex-wrap gap-1 border-t border-[var(--border)] pt-2.5">
                {[
                  { id: 'overview', label: 'Dossier Overview', icon: FileText },
                  { id: 'copilot', label: 'AI Copilot', icon: Sparkles },
                  { id: 'dna', label: 'Buyer DNA', icon: Dna },
                  { id: 'chat', label: 'Chat Log', icon: MessageSquare },
                  { id: 'calls', label: 'Voice Calls', icon: Phone },
                  { id: 'notes', label: 'Notes', icon: FileText },
                  { id: 'appointments', label: 'Visits', icon: Clock3 },
                ].map(tab => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as typeof activeTab)}
                      className={`flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-mono transition-colors ${
                        isActive
                          ? 'bg-[var(--accent)] text-[var(--surface)] font-semibold'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)]'
                      }`}
                    >
                      <Icon className="h-3 w-3 stroke-[1.5]" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Duplicate Contact Alert */}
            {lead.duplicateMergeSuggestion && (
              <div className="bg-[var(--surface-2)] border-b border-[var(--border)] p-3 flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-2">
                  <GitMerge className="h-4 w-4 text-[var(--brass)]" />
                  <span>Duplicate inquiry detected for phone {lead.duplicateMergeSuggestion.matchingValue}.</span>
                </div>
                <button
                  onClick={handleMerge}
                  disabled={mergeMutation.isPending}
                  className="btn-terracotta px-2.5 py-1 text-[11px]"
                >
                  Merge
                </button>
              </div>
            )}

            {/* Drawer Body Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-6">
              {/* TWO-COLUMN EDITORIAL DOSSIER (Requested Screen 6) */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {lead.nextBestAction && (
                    <NextBestActionBanner leadId={lead.id} nba={lead.nextBestAction} />
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                    {/* LEFT COLUMN: Contact info & Buyer Requirements */}
                    <div className="md:col-span-6 space-y-4">
                      {/* Contact Dossier */}
                      <div className="editorial-card p-4 space-y-3">
                        <span className="blueprint-label">Contact Credentials</span>
                        <div className="space-y-2 text-xs font-mono">
                          <div className="flex justify-between py-1 border-b border-[var(--border)]">
                            <span className="text-[var(--text-muted)]">Full Name:</span>
                            <span className="font-serif font-medium text-[var(--text)]">{lead.name}</span>
                          </div>
                          <div className="flex justify-between py-1 border-b border-[var(--border)]">
                            <span className="text-[var(--text-muted)]">Phone:</span>
                            <span className="text-[var(--text)]">{lead.phone}</span>
                          </div>
                          <div className="flex justify-between py-1 border-b border-[var(--border)]">
                            <span className="text-[var(--text-muted)]">Email:</span>
                            <span className="text-[var(--text)] truncate max-w-[150px]">{lead.email || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between py-1 border-b border-[var(--border)]">
                            <span className="text-[var(--text-muted)]">Acquisition Source:</span>
                            <span className="uppercase text-[var(--accent)] font-semibold">{lead.source}</span>
                          </div>
                          <div className="flex justify-between py-1">
                            <span className="text-[var(--text-muted)]">Advisor In-Charge:</span>
                            <span className="text-[var(--text)]">{lead.assignedAgentName || 'Unassigned'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Ad Attribution & Device — always shown */}
                      <div className="editorial-card p-4 space-y-3">
                        <span className="blueprint-label flex items-center gap-1.5"><Globe className="w-3.5 h-3.5" /> Ad Attribution & Device</span>
                        {!(lead.utmParams || lead.deviceType || lead.city) ? (
                          <p className="text-xs text-[var(--text-muted)] italic">No tracking data — lead captured without UTM params or device info.</p>
                        ) : (
                          <div className="space-y-2 text-xs font-mono">
                            {Boolean((lead.utmParams as Record<string,unknown> | null)?.[`utm_source`]) && (
                              <div className="flex justify-between py-1 border-b border-[var(--border)]">
                                <span className="text-[var(--text-muted)]">Source:</span>
                                <span className="uppercase text-[var(--accent)] font-semibold">{String((lead.utmParams as Record<string,unknown>)['utm_source'])}</span>
                              </div>
                            )}
                            {Boolean((lead.utmParams as Record<string,unknown> | null)?.[`utm_campaign`]) && (
                              <div className="flex justify-between py-1 border-b border-[var(--border)]">
                                <span className="text-[var(--text-muted)]">Campaign:</span>
                                <span className="text-[var(--text)] truncate max-w-[160px]">{String((lead.utmParams as Record<string,unknown>)['utm_campaign'])}</span>
                              </div>
                            )}
                            {Boolean((lead.utmParams as Record<string,unknown> | null)?.[`utm_medium`]) && (
                              <div className="flex justify-between py-1 border-b border-[var(--border)]">
                                <span className="text-[var(--text-muted)]">Medium:</span>
                                <span className="text-[var(--text)]">{String((lead.utmParams as Record<string,unknown>)['utm_medium'])}</span>
                              </div>
                            )}
                            {Boolean((lead.utmParams as Record<string,unknown> | null)?.[`utm_content`]) && (
                              <div className="flex justify-between py-1 border-b border-[var(--border)]">
                                <span className="text-[var(--text-muted)]">Ad Content:</span>
                                <span className="text-[var(--text)]">{String((lead.utmParams as Record<string,unknown>)['utm_content'])}</span>
                              </div>
                            )}
                            {Boolean((lead.utmParams as Record<string,unknown> | null)?.[`gclid`] || (lead.utmParams as Record<string,unknown> | null)?.[`fbclid`]) && (
                              <div className="flex justify-between py-1 border-b border-[var(--border)]">
                                <span className="text-[var(--text-muted)]">Click ID:</span>
                                <span className="text-[var(--text)] truncate max-w-[160px] font-mono text-[10px]">
                                  {String((lead.utmParams as Record<string,unknown>)['gclid'] ?? (lead.utmParams as Record<string,unknown>)['fbclid'])}
                                </span>
                              </div>
                            )}
                            {(lead.deviceType || lead.browserName || lead.osName) && (
                              <div className="flex justify-between py-1 border-b border-[var(--border)]">
                                <span className="text-[var(--text-muted)] flex items-center gap-1"><Monitor className="w-3 h-3" /> Device:</span>
                                <span className="text-[var(--text)]">{[lead.browserName, lead.osName, lead.deviceType].filter(Boolean).join(' · ')}</span>
                              </div>
                            )}
                            {(lead.city || lead.state) && (
                              <div className="flex justify-between py-1">
                                <span className="text-[var(--text-muted)] flex items-center gap-1"><MapPin className="w-3 h-3" /> Location:</span>
                                <span className="text-[var(--text)]">{[lead.city, lead.state, lead.country].filter(Boolean).join(', ')}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Buyer Requirements Dossier */}
                      <div className="editorial-card p-4 space-y-3">
                        <span className="blueprint-label">Buyer Requirements (DNA)</span>
                        <div className="space-y-2 text-xs font-mono">
                          <div className="flex justify-between py-1 border-b border-[var(--border)]">
                            <span className="text-[var(--text-muted)]">Target Budget:</span>
                            <span className="font-semibold text-[var(--accent)] tabular-nums">
                              {budgetDisplay ?? '—'}
                            </span>
                          </div>
                          <div className="flex justify-between py-1 border-b border-[var(--border)]">
                            <span className="text-[var(--text-muted)]">Preferred Typology:</span>
                            <span className="text-[var(--text)] font-semibold">
                              {lead.buyerDna?.bhk?.join(' / ') || '—'}
                            </span>
                          </div>
                          <div className="flex justify-between py-1 border-b border-[var(--border)]">
                            <span className="text-[var(--text-muted)]">Locality Requirement:</span>
                            <span className="text-[var(--text)]">{lead.buyerDna?.localities?.join(', ') || '—'}</span>
                          </div>
                          <div className="flex justify-between py-1">
                            <span className="text-[var(--text-muted)]">Possession Window:</span>
                            <span className="text-[var(--text)]">{lead.buyerDna?.timeline || '—'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Intent Gauge */}
                      <IntentScoreGauge
                        score={lead.intentScore}
                        label={lead.intentLabel}
                        reasons={lead.scoreExplanation}
                      />
                    </div>

                    {/* RIGHT COLUMN: Matched Properties & Unified Timeline */}
                    <div className="md:col-span-6 space-y-4">
                      {/* Matched Properties */}
                      <div className="editorial-card p-4 space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                          <span className="blueprint-label">Matched Inventory</span>
                          <span className="font-mono text-[10px] text-[var(--success)]">Algorithm Grounded</span>
                        </div>

                        <p className="text-xs text-text-muted">
                          Inventory matching is available from the unit catalogue once properties are configured.
                        </p>
                      </div>

                      {/* Unified Activity Timeline (calls, messages, visits, notes) */}
                      <div className="editorial-card p-4 space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                          <span className="blueprint-label">Unified Activity Ledger</span>
                          <History className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        </div>

                        <div className="space-y-3 pt-1 font-mono text-xs">
                          {(timelineData?.items ?? []).length === 0 ? (
                            <p className="text-[var(--text-muted)] text-[11px]">No activity recorded yet.</p>
                          ) : (timelineData?.items ?? []).map((ev) => (
                            <div key={ev.id} className="flex gap-2.5 pb-2.5 border-b border-[var(--border)]/60 last:border-b-0">
                              <div className="w-2 h-2 rounded-full bg-[var(--accent)] mt-1 shrink-0" />
                              <div className="space-y-0.5 flex-1 min-w-0">
                                <div className="flex justify-between text-[11px]">
                                  <span className="font-medium text-[var(--text)] truncate">{ev.title}</span>
                                  <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                                    {new Date(ev.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                                  </span>
                                </div>
                                {ev.description && (
                                  <p className="text-[10px] text-[var(--text-muted)] leading-relaxed">{ev.description}</p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'copilot' && <AgentCopilotPanel lead={lead} />}

              {activeTab === 'dna' && (
                <div className="space-y-6">
                  <IntentScoreGauge
                    score={lead.intentScore}
                    label={lead.intentLabel}
                    reasons={lead.scoreExplanation}
                  />
                  <BuyerDnaCard dna={lead.buyerDna} />
                </div>
              )}

              {activeTab === 'calls' && (
                <LeadCallHistoryTab leadId={lead.id} leadName={lead.name} phone={lead.phone} />
              )}

              {activeTab === 'chat' && <LeadConversationTab leadId={lead.id} />}

              {activeTab === 'notes' && <NotesPanel leadId={lead.id} />}

              {activeTab === 'appointments' && (
                <AppointmentsPanel leadId={lead.id} leadName={lead.name} />
              )}
            </div>

            {/* Quick Action Footer */}
            <div className="border-t border-[var(--border)] bg-[var(--surface-2)] p-4 flex items-center justify-between font-mono text-xs">
              <span className="text-[var(--text-muted)]">Source: {lead.source}</span>
              <div className="flex items-center gap-2">
                {lead.phone && (
                  <a
                    href={`https://wa.me/${lead.phone.replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ink-outline px-3 py-1.5 text-xs inline-flex items-center gap-1.5 text-[#2F5D50]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 stroke-[1.5]" />
                    <span>WhatsApp</span>
                  </a>
                )}
                {lead.phone && (
                  <a
                    href={`tel:${lead.phone}`}
                    className="btn-terracotta px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Phone className="h-3.5 w-3.5 stroke-[1.75]" />
                    <span>Direct Call</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {isLostModalOpen && (
        <LostReasonModal
          isOpen={isLostModalOpen}
          leadName={lead.name}
          onClose={() => setIsLostModalOpen(false)}
          onConfirm={handleConfirmLost}
        />
      )}

      {isAssignModalOpen && (
        <AssignAgentModal
          isOpen={isAssignModalOpen}
          leadId={lead.id}
          currentAgentId={lead.assignedAgentId}
          onClose={() => setIsAssignModalOpen(false)}
        />
      )}
    </>
  );
};

export default LeadDetailDrawer;
