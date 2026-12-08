import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Bot,
  User,
  ShieldAlert,
  Clock,
  Check,
  CheckCheck,
  AlertTriangle,
  Play,
  Pause,
  XCircle,
  FileText,
  Languages,
  Sparkles,
  Mic,
} from 'lucide-react';
import type { WhatsAppConversationDetail } from '@propbot/shared';
import {
  useSendInboxMessage,
  useTakeoverConversation,
  useResumeAi,
  useCloseConversation,
} from '../../services/whatsapp.service.js';
import {
  useTranslateText,
  useCopilotSuggestReply,
} from '../../services/copilot.service.js';

interface WhatsAppChatThreadProps {
  conversation: WhatsAppConversationDetail | null;
  isLoading: boolean;
}

export function WhatsAppChatThread({ conversation, isLoading }: WhatsAppChatThreadProps) {
  const [messageText, setMessageText] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [translations, setTranslations] = useState<Record<string, { text: string; language: string }>>({});
  const [translatingIds, setTranslatingIds] = useState<Record<string, boolean>>({});
  const [suggestedReplies, setSuggestedReplies] = useState<Array<{ id: string; title: string; text: string }>>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const sendMessageMutation = useSendInboxMessage();
  const takeoverMutation = useTakeoverConversation();
  const resumeAiMutation = useResumeAi();
  const closeMutation = useCloseConversation();
  const translateMutation = useTranslateText();
  const suggestReplyMutation = useCopilotSuggestReply(conversation?.leadId || '');

  const handleTranslate = async (msgId: string, content: string) => {
    if (translations[msgId]) {
      const next = { ...translations };
      delete next[msgId];
      setTranslations(next);
      return;
    }
    setTranslatingIds(prev => ({ ...prev, [msgId]: true }));
    try {
      const res = await translateMutation.mutateAsync({ text: content, targetLanguage: 'en' });
      setTranslations(prev => ({
        ...prev,
        [msgId]: { text: res.translatedText, language: res.detectedLanguageName || res.detectedLanguage },
      }));
    } finally {
      setTranslatingIds(prev => ({ ...prev, [msgId]: false }));
    }
  };

  const handleFetchSuggestions = async () => {
    if (!conversation?.leadId) return;
    const lastVisitorMsg = [...conversation.messages].reverse().find(m => m.senderType === 'visitor')?.content;
    const res = await suggestReplyMutation.mutateAsync({
      lastVisitorMessage: lastVisitorMsg,
      tone: 'warm',
    });
    if (res?.suggestions) {
      setSuggestedReplies(res.suggestions);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation?.messages]);

  if (isLoading || !conversation) {
    return (
      <div className="flex-1 min-w-0 flex items-center justify-center bg-surface-2/40 text-text-faint text-xs h-[480px] lg:h-full">
        {isLoading ? 'Loading conversation thread...' : 'Select a conversation from the left pane'}
      </div>
    );
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() && !selectedTemplate) return;

    await sendMessageMutation.mutateAsync({
      conversationId: conversation.id,
      input: {
        content: messageText.trim() || 'Template message dispatched',
        templateName: selectedTemplate || undefined,
      },
    });

    setMessageText('');
    setSelectedTemplate('');
  };

  const isWindowExpired = conversation.serviceWindowExpired;

  return (
    <div className="flex-1 min-w-0 flex flex-col bg-surface h-[620px] lg:h-full">
      {/* Thread Header */}
      <div className="px-5 py-4 border-b border-border/70 flex items-center justify-between gap-4 bg-surface z-10">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[15px] font-semibold text-text truncate tracking-tight">
              {conversation.visitorName}
            </h2>
            <span
              className={`px-2.5 py-0.5 text-[10px] font-semibold rounded-full shrink-0 ${
                conversation.status === 'needs_human'
                  ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : conversation.status === 'bot'
                  ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'bg-surface-2 text-text/80'
              }`}
            >
              {conversation.status === 'needs_human'
                ? 'Needs Human'
                : conversation.status === 'bot'
                ? 'AI Active'
                : 'Closed'}
            </span>
          </div>
          <p className="text-xs text-text-muted font-mono mt-1">{conversation.visitorPhone}</p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {conversation.aiPaused ? (
            <button
              onClick={() => resumeAiMutation.mutate(conversation.id)}
              disabled={resumeAiMutation.isPending}
              className="inline-flex items-center px-3 py-1.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/25 rounded-xl transition"
            >
              <Play className="h-3.5 w-3.5 mr-1.5" /> Resume AI
            </button>
          ) : (
            <button
              onClick={() => takeoverMutation.mutate(conversation.id)}
              disabled={takeoverMutation.isPending}
              className="inline-flex items-center px-3 py-1.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/25 rounded-xl transition"
            >
              <Pause className="h-3.5 w-3.5 mr-1.5" /> Take Over
            </button>
          )}

          {conversation.status !== 'closed' && (
            <button
              onClick={() => closeMutation.mutate(conversation.id)}
              disabled={closeMutation.isPending}
              className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-text-muted hover:text-text hover:bg-surface-2/80 border border-border/80 rounded-xl transition"
            >
              <XCircle className="h-3.5 w-3.5 mr-1.5 text-text-faint" /> Close
            </button>
          )}
        </div>
      </div>

      {/* 24-Hour Window Notification Banner */}
      {isWindowExpired ? (
        <div className="bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/20 px-5 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-300 shrink-0" />
            <span className="truncate">
              <strong>24-Hour Customer Window Expired.</strong> Freeform messaging blocked by Meta policy. Send an approved template.
            </span>
          </div>
          <button
            onClick={() => setSelectedTemplate('property_inquiry_details')}
            className="px-2.5 py-1 text-[11px] font-semibold bg-amber-200 hover:bg-amber-300 dark:bg-amber-400/20 dark:hover:bg-amber-400/30 rounded-lg text-amber-900 dark:text-amber-300 transition shrink-0"
          >
            Select Template
          </button>
        </div>
      ) : (
        <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/70 dark:border-emerald-500/20 px-5 py-2 flex items-center gap-2 text-[11px] text-emerald-800 dark:text-emerald-300">
          <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300 shrink-0" />
          <span>
            24-Hour Window Active ({conversation.serviceWindowRemainingHours}h remaining) — Freeform messages permitted.
          </span>
        </div>
      )}

      {/* Messages Thread Scroll Area */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-surface-2/40">
        {conversation.messages.length === 0 ? (
          <div className="text-center text-xs text-text-faint py-14">No messages in this conversation</div>
        ) : (
          conversation.messages.map(msg => {
            const isVisitor = msg.senderType === 'visitor';
            const isBot = msg.senderType === 'bot';
            const isGuarded = msg.isGuardedHold;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isVisitor ? 'items-start' : 'items-end'}`}
              >
                {/* Sender Tag */}
                <div className="flex items-center gap-1.5 text-[11px] text-text-faint mb-1.5 px-1">
                  {isVisitor ? (
                    <span className="font-medium text-text-muted">{conversation.visitorName}</span>
                  ) : isBot ? (
                    <span className="inline-flex items-center text-emerald-600 dark:text-emerald-300 font-semibold">
                      <Bot className="h-3 w-3 mr-1" /> PropBot AI
                    </span>
                  ) : (
                    <span className="inline-flex items-center text-indigo-600 dark:text-indigo-300 font-semibold">
                      <User className="h-3 w-3 mr-1" /> Agent
                    </span>
                  )}
                  <span>•</span>
                  <span className="tabular-nums">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                {/* Message Bubble */}
                <div
                  className={`max-w-[76%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed shadow-xs ${
                    isGuarded
                      ? 'bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-300'
                      : isVisitor
                      ? 'bg-surface border border-border/80 text-text rounded-bl-md'
                      : isBot
                      ? 'bg-emerald-600 dark:bg-emerald-900/65 dark:border dark:border-emerald-500/30 text-white dark:text-emerald-50 rounded-br-md'
                      : 'bg-indigo-600 dark:bg-indigo-900/65 dark:border dark:border-indigo-500/30 text-white dark:text-indigo-50 rounded-br-md'
                  }`}
                >
                  {isGuarded && (
                    <div className="flex items-center text-amber-700 dark:text-amber-300 font-semibold text-[11px] mb-1">
                      <ShieldAlert className="h-3.5 w-3.5 mr-1" />
                      Guarded AI Reply (Held for Approval)
                    </div>
                  )}

                  {Boolean(msg.metadata?.isVoiceNote) && (
                    <div className="flex items-center text-purple-600 dark:text-purple-300 font-semibold text-[10px] mb-1 bg-purple-50 dark:bg-purple-500/15 px-2 py-0.5 rounded-full inline-flex">
                      <Mic className="h-2.5 w-2.5 mr-1 text-purple-600 dark:text-purple-300 animate-pulse" />
                      Voice Note (Transcribed)
                    </div>
                  )}

                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

                  {/* Inline Translation on Visitor Message */}
                  {isVisitor && (
                    <div className="mt-1 flex items-center text-[10px]">
                      <button
                        type="button"
                        onClick={() => handleTranslate(msg.id, msg.content)}
                        disabled={translatingIds[msg.id]}
                        className="inline-flex items-center text-text-faint hover:text-emerald-400 transition font-medium cursor-pointer"
                      >
                        <Languages className="h-2.5 w-2.5 mr-1" />
                        {translatingIds[msg.id]
                          ? 'Translating...'
                          : translations[msg.id]
                          ? 'Show Original'
                          : 'Translate'}
                      </button>
                    </div>
                  )}

                  {translations[msg.id] ? (
                    <div className="mt-1.5 p-2 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-500/30 rounded-lg text-blue-900 dark:text-blue-200 text-xs">
                      <div className="text-[10px] font-semibold text-blue-600 dark:text-blue-300 mb-0.5">
                        Translated from {translations[msg.id]?.language}:
                      </div>
                      <p className="leading-relaxed">{translations[msg.id]?.text}</p>
                    </div>
                  ) : null}

                  {/* Delivery Status Indicator */}
                  {!isVisitor && (
                    <div className="flex items-center justify-end space-x-1 mt-1 text-[10px] opacity-75">
                      {msg.deliveryStatus === 'read' ? (
                        <CheckCheck className="h-3 w-3 text-cyan-200" />
                      ) : msg.deliveryStatus === 'delivered' ? (
                        <CheckCheck className="h-3 w-3" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input / Send Area */}
      <form onSubmit={handleSend} className="px-5 py-3.5 border-t border-border/70 bg-surface space-y-2.5">
        {/* Compact AI Suggested Replies */}
        {suggestedReplies.length > 0 && (
          <div className="p-2.5 bg-surface-2/70 border border-border/80 rounded-xl space-y-2">
            <div className="flex items-center justify-between px-1 text-[11px] font-medium text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-emerald-500 dark:text-emerald-400" />
                <span>AI Suggested Replies</span>
              </span>
              <button
                type="button"
                onClick={() => setSuggestedReplies([])}
                className="text-[11px] text-text-faint hover:text-text transition"
              >
                Dismiss
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {suggestedReplies.map(sug => (
                <button
                  key={sug.id}
                  type="button"
                  onClick={() => setMessageText(sug.text)}
                  className="text-left p-2.5 rounded-lg bg-surface hover:bg-surface-2 border border-border/70 hover:border-emerald-500/40 transition-all duration-150 group"
                >
                  <span className="font-semibold block text-[11.5px] text-text group-hover:text-emerald-600 dark:group-hover:text-emerald-300 truncate">
                    {sug.title}
                  </span>
                  <span className="text-text-muted line-clamp-2 text-[11px] leading-snug mt-0.5">
                    {sug.text}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Quick Template Picker */}
          <div className="flex items-center gap-2">
            <select
              value={selectedTemplate}
              onChange={e => {
                setSelectedTemplate(e.target.value);
                if (e.target.value) {
                  setMessageText(`[Template: ${e.target.value}]`);
                }
              }}
              className="text-xs bg-surface-2/80 border border-border/80 rounded-xl px-3 py-1.5 text-text/90 focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500/60 transition"
            >
              <option value="">Quick Replies / Templates</option>
              <option value="property_inquiry_details">Property Details Template</option>
              <option value="site_visit_invitation">Site Visit Invitation</option>
              <option value="brochure_share_followup">Brochure Share Follow-up</option>
            </select>

            {selectedTemplate && (
              <span className="inline-flex items-center text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 rounded-lg font-medium">
                <FileText className="h-3 w-3 mr-1" /> Template selected
              </span>
            )}
          </div>

          {/* AI Copilot Suggest Reply Button */}
          {conversation.leadId && (
            <button
              type="button"
              onClick={handleFetchSuggestions}
              disabled={suggestReplyMutation.isPending}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-700 dark:text-purple-300 hover:text-purple-800 dark:hover:text-purple-200 bg-purple-50 dark:bg-purple-500/10 hover:bg-purple-100 dark:hover:bg-purple-500/20 border border-purple-200 dark:border-purple-500/25 rounded-xl px-3 py-1.5 transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-600 dark:text-purple-300" />
              {suggestReplyMutation.isPending ? 'Generating...' : 'Suggest Reply'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 pt-0.5">
          <input
            type="text"
            placeholder={
              isWindowExpired
                ? 'Select an approved template above to message this lead...'
                : 'Type your message (sending will auto-pause AI)...'
            }
            disabled={isWindowExpired && !selectedTemplate}
            value={messageText}
            onChange={e => setMessageText(e.target.value)}
            className="flex-1 text-[13px] px-4 py-2.5 bg-surface-2/80 border border-border/80 rounded-xl text-text placeholder:text-text-faint focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500/60 focus:bg-surface transition disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={
              (!messageText.trim() && !selectedTemplate) ||
              sendMessageMutation.isPending ||
              (isWindowExpired && !selectedTemplate)
            }
            className="h-10 w-10 flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl disabled:opacity-40 transition shadow-xs shrink-0"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
