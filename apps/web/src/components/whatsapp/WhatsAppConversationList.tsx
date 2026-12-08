import React from 'react';
import { Search, Flame, Bot, AlertCircle, CheckCircle2, User } from 'lucide-react';
import type {
  WhatsAppConversationItem,
  WhatsappConversationFilterTab,
} from '@propbot/shared';

interface WhatsAppConversationListProps {
  conversations: WhatsAppConversationItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  currentTab: WhatsappConversationFilterTab;
  onTabChange: (tab: WhatsappConversationFilterTab) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  isLoading: boolean;
}

export function WhatsAppConversationList({
  conversations,
  selectedId,
  onSelect,
  currentTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  isLoading,
}: WhatsAppConversationListProps) {
  const tabs: Array<{ id: WhatsappConversationFilterTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'mine', label: 'Mine' },
    { id: 'needs_human', label: 'Needs Human' },
    { id: 'ai_handled', label: 'AI Handled' },
    { id: 'unassigned', label: 'Unassigned' },
    { id: 'closed', label: 'Closed' },
  ];

  return (
    <div className="w-full lg:w-72 xl:w-[336px] shrink-0 border-b lg:border-b-0 lg:border-r border-border/70 bg-surface flex flex-col h-[420px] lg:h-full">
      {/* Search Bar */}
      <div className="px-4 pt-4 pb-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-text-faint pointer-events-none" />
          <input
            type="text"
            placeholder="Search leads, phone..."
            value={searchQuery}
            onChange={e => onSearchChange(e.target.value)}
            className="w-full pl-10 pr-3.5 py-2 text-xs bg-surface-2/80 border border-border/70 rounded-xl text-text placeholder:text-text-faint focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500/60 focus:bg-surface transition"
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap px-4 pb-3 border-b border-border/70 gap-1.5">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => onTabChange(t.id)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-lg whitespace-nowrap transition-all ${
              currentTab === t.id
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold'
                : 'text-text-muted hover:text-text hover:bg-surface-2/80 border border-transparent'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Conversation Items */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {isLoading ? (
          <div className="p-6 text-center text-xs text-text-faint">Loading conversations...</div>
        ) : conversations.length === 0 ? (
          <div className="p-10 text-center text-xs text-text-faint">No conversations found</div>
        ) : (
          conversations.map(conv => {
            const isSelected = conv.id === selectedId;
            const isHot = conv.intentScore >= 70;
            const isNeedsHuman = conv.status === 'needs_human';

            return (
              <div
                key={conv.id}
                onClick={() => onSelect(conv.id)}
                className={`px-3.5 py-3.5 rounded-xl cursor-pointer transition-all duration-150 text-left ${
                  isSelected
                    ? 'bg-emerald-500/12 ring-1 ring-emerald-500/30 shadow-2xs'
                    : isNeedsHuman
                    ? 'bg-amber-500/[0.04] hover:bg-amber-500/10'
                    : 'hover:bg-surface-2/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-text truncate tracking-tight">
                      {conv.visitorName || 'WhatsApp Visitor'}
                    </p>
                    <p className="text-[11px] text-text-muted font-mono mt-1">{conv.visitorPhone}</p>
                  </div>
                  {isHot && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 shrink-0">
                      <Flame className="h-3 w-3 mr-0.5 fill-rose-500 text-rose-500" />
                      {conv.intentScore}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-text-faint">
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    {conv.status === 'needs_human' ? (
                      <span className="inline-flex items-center text-amber-600 dark:text-amber-300 font-medium shrink-0">
                        <AlertCircle className="h-3 w-3 mr-1" /> Needs Human
                      </span>
                    ) : conv.status === 'bot' ? (
                      <span className="inline-flex items-center text-emerald-600 dark:text-emerald-300 font-medium shrink-0">
                        <Bot className="h-3 w-3 mr-1" /> AI Handled
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-text-muted font-medium shrink-0">
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Closed
                      </span>
                    )}

                    {conv.assignedAgentName && (
                      <span className="inline-flex items-center text-text-muted truncate">
                        <span className="mx-1 text-text-faint">•</span>
                        <User className="h-2.5 w-2.5 mr-1 shrink-0" />
                        <span className="truncate">{conv.assignedAgentName}</span>
                      </span>
                    )}
                  </div>

                  <span className="text-[10px] text-text-faint shrink-0 tabular-nums">
                    {new Date(conv.lastMessageAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
