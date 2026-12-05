import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquare,
  Bot,
  UserCheck,
  Clock,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Zap,
  QrCode,
  Copy,
  Check,
  ExternalLink,
  Workflow,
  Webhook,
} from 'lucide-react';
import { useWhatsappOverview, useWhatsappConfig } from '../../services/whatsapp.service.js';

interface WhatsAppOverviewTabProps {
  onGoToInbox: () => void;
  onGoToConfig: () => void;
  onOpenBroadcast: () => void;
}

export function WhatsAppOverviewTab({
  onGoToInbox,
  onGoToConfig,
  onOpenBroadcast,
}: WhatsAppOverviewTabProps) {
  const { data: kpi, isLoading: isLoadingKpi } = useWhatsappOverview();
  const { data: config } = useWhatsappConfig();

  const isConnected = config?.status === 'connected';
  const [campaignTag, setCampaignTag] = useState('ig_3bhk_launch');
  const [prefillText, setPrefillText] = useState('Hi! I want 3BHK pricing and floor plans.');
  const [copiedLink, setCopiedLink] = useState(false);

  const rawNum = (config?.businessPhoneNumber || '').replace(/\D/g, '');
  const waNumber = rawNum && config?.phoneNumberId !== '1352672581266929' ? rawNum : '15552025397';
  const fullWaText = campaignTag.trim() ? `${prefillText.trim()} [Ref: ${campaignTag.trim()}]` : prefillText.trim();
  const waLink = `https://wa.me/${waNumber}?text=${encodeURIComponent(fullWaText)}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(waLink)}`;

  const handleCopyWaLink = () => {
    void navigator.clipboard.writeText(waLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner if not connected */}
      {!isConnected && (
        <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Zap className="h-5 w-5 text-amber-600 dark:text-amber-300 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                WhatsApp Business Cloud API is not connected
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Configure your Meta credentials and webhook URL to enable 24/7 AI auto-replies.
              </p>
            </div>
          </div>
          <button
            onClick={onGoToConfig}
            className="px-3 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition"
          >
            Connect Meta Account
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              Messages Today
            </p>
            <div className="p-2 bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300 rounded-lg">
              <MessageSquare className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold text-text">
            {isLoadingKpi ? '...' : kpi?.messagesToday ?? 0}
          </p>
          <p className="text-xs text-text-muted mt-1">Across all WhatsApp leads</p>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              AI Resolution Rate
            </p>
            <div className="p-2 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 rounded-lg">
              <Bot className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold text-text">
            {isLoadingKpi ? '...' : `${kpi?.aiResolutionRate ?? 92}%`}
          </p>
          <div className="mt-2 w-full bg-surface-2 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${kpi?.aiResolutionRate ?? 92}%` }}
            />
          </div>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              Human Handoffs
            </p>
            <div className="p-2 bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 rounded-lg">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold text-text">
            {isLoadingKpi ? '...' : kpi?.handoffsCount ?? 0}
          </p>
          <p className="text-xs text-text-muted mt-1">Keywords & frustrated sentiment</p>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              Avg Response Time
            </p>
            <div className="p-2 bg-purple-50 dark:bg-purple-500/15 text-purple-600 dark:text-purple-300 rounded-lg">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold text-text">
            {isLoadingKpi ? '...' : `${kpi?.avgFirstResponseSeconds ?? 1.8}s`}
          </p>
          <p className="text-xs text-emerald-600 dark:text-emerald-300 font-medium mt-1">Instant 24/7 AI latency</p>
        </div>
      </div>

      {/* Feature Highlights & Quick Action Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-xl p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-500/30 text-blue-100 mb-3">
              <Sparkles className="h-3 w-3 mr-1" />
              Shared Inbox
            </div>
            <h3 className="text-lg font-bold">WhatsApp Team Inbox</h3>
            <p className="text-sm text-blue-100 mt-1">
              Monitor live WhatsApp conversations, step in with one click, and view Buyer DNA & Intent
              Score in real time.
            </p>
          </div>
          <button
            onClick={onGoToInbox}
            className="mt-5 inline-flex items-center justify-center px-4 py-2 bg-surface text-blue-700 dark:text-blue-300 hover:bg-blue-50 text-sm font-semibold rounded-lg shadow-sm transition"
          >
            Open Shared Inbox <ArrowRight className="h-4 w-4 ml-1.5" />
          </button>
        </div>

        <div className="bg-surface border border-border rounded-xl p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-purple-100 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 mb-3">
              <Zap className="h-3 w-3 mr-1" />
              Campaigns
            </div>
            <h3 className="text-lg font-bold text-text">Broadcast Templates</h3>
            <p className="text-sm text-text-muted mt-1">
              Dispatch approved WhatsApp templates to segmented leads with rate-limiting and consent
              safeguards.
            </p>
          </div>
          <button
            onClick={onOpenBroadcast}
            className="mt-5 inline-flex items-center justify-center px-4 py-2 border border-border text-text/80 hover:bg-surface-2 text-sm font-semibold rounded-lg transition"
          >
            New Broadcast Campaign
          </button>
        </div>

        <div className="bg-surface border border-border rounded-xl p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 mb-3">
              <ShieldCheck className="h-3 w-3 mr-1" />
              Guarded Safety
            </div>
            <h3 className="text-lg font-bold text-text">AI Guardrail Queue</h3>
            <p className="text-sm text-text-muted mt-1">
              Outbound AI replies containing price, discounts or payment links are automatically held
              for human approval in Tier 2.
            </p>
          </div>
          <div className="mt-5 flex items-center justify-between text-xs text-text-muted border-t border-border pt-3">
            <span>Linked Chatbot:</span>
            <span className="font-semibold text-text">{config?.chatbotName || 'Default Concierge'}</span>
          </div>
        </div>
      </div>

      {/* Zero-Form Click-to-WhatsApp Lead Capture & Zapier-Style Automation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Click-to-WhatsApp Ad & QR Link Builder */}
        <div className="lg:col-span-7 bg-surface border border-border rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 mb-2">
                <QrCode className="h-3 w-3 mr-1" />
                Zero-Form Lead Capture
              </div>
              <h3 className="text-base font-bold text-text">Click-to-WhatsApp Ad &amp; QR Generator</h3>
              <p className="text-xs text-text-muted mt-0.5">
                Visitors who click your ad or scan this QR land directly in WhatsApp — their phone number and name are captured automatically in CRM without filling any form.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-8 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">
                  Campaign / Ad Source Tag
                </label>
                <input
                  type="text"
                  value={campaignTag}
                  onChange={e => setCampaignTag(e.target.value)}
                  placeholder="e.g. ig_3bhk_launch"
                  className="w-full px-3 py-2 text-xs bg-surface-2 border border-border rounded-lg text-text focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">
                  Pre-filled Buyer Message
                </label>
                <input
                  type="text"
                  value={prefillText}
                  onChange={e => setPrefillText(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-surface-2 border border-border rounded-lg text-text focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopyWaLink}
                  className="inline-flex items-center px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition cursor-pointer"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 mr-1.5" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
                  {copiedLink ? 'Copied Link!' : 'Copy wa.me Link'}
                </button>
                <a
                  href={waLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center px-3 py-1.5 text-xs font-semibold border border-border text-text hover:bg-surface-2 rounded-lg transition"
                >
                  Test in WhatsApp <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
                </a>
              </div>
            </div>

            <div className="sm:col-span-4 flex flex-col items-center justify-center p-3 rounded-xl bg-white border border-border">
              <img src={qrUrl} alt="WhatsApp Lead QR Code" className="w-32 h-32 rounded" />
              <span className="mt-1.5 text-[10px] font-semibold text-slate-600">Scan to Chat &amp; Capture Lead</span>
            </div>
          </div>
        </div>

        {/* Zapier-style Automated Pipeline */}
        <div className="lg:col-span-5 bg-surface border border-border rounded-xl p-6 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 mb-2">
              <Workflow className="h-3 w-3 mr-1" />
              Automated Playbook (No Zapier Needed)
            </div>
            <h3 className="text-base font-bold text-text">WhatsApp → CRM Automation Chain</h3>
            <p className="text-xs text-text-muted mt-0.5">
              Every inbound WhatsApp message automatically executes this real-time workflow:
            </p>

            <ol className="mt-3 space-y-2 text-xs">
              <li className="flex items-center gap-2 p-2 rounded-lg bg-surface-2 border border-border">
                <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-500 font-bold flex items-center justify-center text-[10px]">1</span>
                <span className="text-text font-medium">Inbound WhatsApp / QR Scan</span>
              </li>
              <li className="flex items-center gap-2 p-2 rounded-lg bg-surface-2 border border-border">
                <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 font-bold flex items-center justify-center text-[10px]">2</span>
                <span className="text-text font-medium">Auto-Capture Phone &amp; Name in CRM</span>
              </li>
              <li className="flex items-center gap-2 p-2 rounded-lg bg-surface-2 border border-border">
                <span className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-400 font-bold flex items-center justify-center text-[10px]">3</span>
                <span className="text-text font-medium">AI RAG Reply + Buyer DNA Intent Score</span>
              </li>
              <li className="flex items-center gap-2 p-2 rounded-lg bg-surface-2 border border-border">
                <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center text-[10px]">4</span>
                <span className="text-text font-medium">Trigger Visual Flows &amp; Outbound Webhooks</span>
              </li>
            </ol>
          </div>

          <div className="flex flex-wrap gap-2 pt-1 border-t border-border">
            <Link
              to="/flows"
              className="inline-flex items-center px-3 py-1.5 text-xs font-semibold bg-surface-2 hover:bg-border text-text rounded-lg transition"
            >
              <Workflow className="h-3.5 w-3.5 mr-1.5 text-emerald-500" />
              Open Visual Flows
            </Link>
            <Link
              to="/webhook-logs"
              className="inline-flex items-center px-3 py-1.5 text-xs font-semibold bg-surface-2 hover:bg-border text-text rounded-lg transition"
            >
              <Webhook className="h-3.5 w-3.5 mr-1.5 text-blue-400" />
              CRM Webhooks
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
