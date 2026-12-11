import React, { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCheck, CheckCircle2, ChevronDown, LifeBuoy, MessageCircle,
  MessageSquare, Minus, Paperclip, Send, ShieldCheck, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { Employee } from '../types/hr';
import {
  markSupportChatRead,
  sendSupportMessage,
  setSupportChatStatus,
  subscribeToAllSupportConversations,
  subscribeToSupportConversation,
  subscribeToSupportMessages,
  type SupportChatConversation,
  type SupportChatMessage,
} from '../lib/supportChatService';

function asDate(value: SupportChatMessage['createdAt'] | SupportChatConversation['lastMessageAt']) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') return value.toDate();
  return null;
}

function timeLabel(value: SupportChatMessage['createdAt'] | SupportChatConversation['lastMessageAt']) {
  const date = asDate(value);
  if (!date) return 'Just now';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function dateLabel(value: SupportChatMessage['createdAt']) {
  const date = asDate(value);
  if (!date) return '';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' · ' + timeLabel(value);
}

function employeeFromConversation(chat: SupportChatConversation): Employee {
  return {
    id: chat.employeeId,
    uid: chat.employeeUid,
    employeeCode: chat.employeeCode,
    fullName: chat.employeeName,
    email: chat.employeeEmail,
    companyId: chat.companyId as Employee['companyId'],
    department: chat.department,
    role: 'employee',
  } as Employee;
}

export function SupportChatWidget() {
  const { employee } = useAuth();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [conversations, setConversations] = useState<SupportChatConversation[]>([]);
  const [employeeConversation, setEmployeeConversation] = useState<SupportChatConversation | null>(null);
  const [selectedUid, setSelectedUid] = useState('');
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const isAdmin = employee?.role === 'super_admin';

  useEffect(() => {
    if (!employee || !isAdmin) return;
    return subscribeToAllSupportConversations(setConversations, (err) => setError(err.message));
  }, [employee?.uid, isAdmin]);

  useEffect(() => {
    if (!employee || isAdmin || !open) return;
    return subscribeToSupportConversation(
      employee.uid,
      setEmployeeConversation,
      (err) => setError(err.message)
    );
  }, [employee?.uid, isAdmin, open]);

  const activeConversation = isAdmin
    ? conversations.find((item) => item.employeeUid === selectedUid) || null
    : employeeConversation;
  const activeUid = isAdmin ? selectedUid : employee?.uid || '';

  useEffect(() => {
    if (!open || !activeUid || !activeConversation) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    const unsubscribe = subscribeToSupportMessages(activeUid, (items) => {
      setMessages(items);
      setLoadingMessages(false);
      void markSupportChatRead(activeUid, isAdmin ? 'super_admin' : 'employee').catch((err) => setError(err.message));
    }, (err) => {
      setLoadingMessages(false);
      setError(err.message);
    });
    return unsubscribe;
  }, [open, activeUid, Boolean(activeConversation), isAdmin]);

  useEffect(() => {
    if (open && !minimized) bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, open, minimized]);

  useEffect(() => {
    if (isAdmin && open && !selectedUid && conversations.length) {
      const first = conversations.find((item) => item.unreadForAdmin) || conversations[0];
      setSelectedUid(first.employeeUid);
    }
  }, [isAdmin, open, selectedUid, conversations]);

  const unreadCount = useMemo(
    () => isAdmin
      ? conversations.filter((item) => item.unreadForAdmin).length
      : employeeConversation?.unreadForEmployee ? 1 : 0,
    [isAdmin, conversations, employeeConversation]
  );

  if (!employee) return null;

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || sending) return;
    const clean = draft.trim();
    setDraft('');
    setSending(true);
    setError('');
    try {
      const target = isAdmin && activeConversation
        ? employeeFromConversation(activeConversation)
        : employee;
      await sendSupportMessage(target, employee, isAdmin ? 'super_admin' : 'employee', clean);
    } catch (err) {
      setDraft(clean);
      setError(err instanceof Error ? err.message : 'Unable to send your message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const openChat = () => {
    setOpen(true);
    setMinimized(false);
    if (isAdmin && !selectedUid && conversations.length) {
      setSelectedUid((conversations.find((item) => item.unreadForAdmin) || conversations[0]).employeeUid);
    }
  };

  const closeChat = () => {
    setOpen(false);
    setMinimized(false);
    setError('');
  };

  const changeStatus = async () => {
    if (!activeUid || !activeConversation) return;
    const next = activeConversation.status === 'Resolved' ? 'Open' : 'Resolved';
    try {
      await setSupportChatStatus(activeUid, next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update conversation status.');
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={openChat}
          aria-label="Chat with Super Admin"
          className="fixed z-[60] right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 lg:right-6 group flex items-center gap-2.5 rounded-full bg-[#B5121B] hover:bg-[#970d16] text-white pl-4 pr-5 h-14 shadow-[0_12px_35px_rgba(181,18,27,0.35)] transition-all hover:-translate-y-0.5 focus:outline-none focus:ring-4 focus:ring-red-300/50"
        >
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-white/15">
            <MessageCircle className="h-5 w-5" />
            {unreadCount > 0 && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[#B5121B] bg-emerald-300" />}
          </span>
          <span className="text-sm font-semibold">{isAdmin ? 'Employee Messages' : 'Chat with Admin'}</span>
          {unreadCount > 0 && <span className="min-w-5 h-5 px-1 rounded-full bg-white text-[#B5121B] text-[11px] font-bold flex items-center justify-center">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>
      )}

      {open && (
        <section
          aria-label={isAdmin ? 'Employee support inbox' : 'Chat with Super Admin'}
          className={`fixed z-[60] right-3 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:right-6 lg:bottom-6 w-[calc(100vw-1.5rem)] ${isAdmin ? 'sm:w-[min(760px,calc(100vw-3rem))]' : 'sm:w-[390px]'} ${minimized ? 'h-[64px]' : 'h-[min(620px,calc(100dvh-7rem))]'} min-h-[64px] max-h-[calc(100dvh-1.5rem)] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.25)] overflow-hidden flex flex-col`}
        >
          <header className="shrink-0 flex items-center justify-between gap-3 px-4 h-[68px] bg-[#171717] text-white">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-[#B5121B] flex items-center justify-center shrink-0">
                {isAdmin ? <ShieldCheck className="w-5 h-5" /> : <LifeBuoy className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{isAdmin ? 'Employee Support Inbox' : 'TalentGrade Support'}</div>
                <div className="text-[11px] text-white/60 truncate">{isAdmin ? 'Private · Super Admin only' : 'Private conversation with Super Admin'}</div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button onClick={() => setMinimized((value) => !value)} aria-label={minimized ? 'Expand chat' : 'Minimize chat'} className="h-9 w-9 rounded-lg hover:bg-white/10 flex items-center justify-center"><Minus className="w-4 h-4" /></button>
              <button onClick={closeChat} aria-label="Close chat" className="h-9 w-9 rounded-lg hover:bg-white/10 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
          </header>

          {!minimized && (
            <div className="flex-1 min-h-0 flex">
              {isAdmin && (
                <aside className="w-[42%] max-w-[290px] min-w-[150px] border-r border-zinc-200 dark:border-zinc-800 flex flex-col min-h-0">
                  <div className="px-3 py-3 border-b border-zinc-100 dark:border-zinc-800">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Conversations</div>
                    <div className="text-xs text-zinc-400 mt-0.5">{conversations.length} employee chats</div>
                  </div>
                  <div className="flex-1 overflow-y-auto">
                    {conversations.length === 0 && <div className="p-4 text-xs leading-5 text-zinc-500">No messages yet. Employee conversations will appear here when they contact you.</div>}
                    {conversations.map((chat) => (
                      <button
                        key={chat.employeeUid}
                        onClick={() => { setSelectedUid(chat.employeeUid); setError(''); }}
                        className={`w-full text-left px-3 py-3 border-b border-zinc-100 dark:border-zinc-800/70 transition-colors ${selectedUid === chat.employeeUid ? 'bg-red-50 dark:bg-red-950/25' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/60'}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="h-8 w-8 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center text-[11px] font-bold shrink-0">{chat.employeeName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">{chat.employeeName}</span>
                            <span className="block text-[10px] text-zinc-500 truncate">{chat.employeeCode} · {chat.companyId}</span>
                          </span>
                          {chat.unreadForAdmin && <span className="h-2.5 w-2.5 rounded-full bg-[#B5121B] shrink-0" />}
                        </div>
                        <div className="mt-2 text-[11px] text-zinc-500 truncate">{chat.lastMessage}</div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                          <span>{timeLabel(chat.lastMessageAt)}</span>
                          <span className={chat.status === 'Resolved' ? 'text-emerald-600' : 'text-amber-600'}>{chat.status}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </aside>
              )}

              <div className="flex-1 min-w-0 flex flex-col">
                {activeConversation || !isAdmin ? (
                  <>
                    <div className="shrink-0 px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">{isAdmin ? activeConversation?.employeeName : 'Super Admin'}</div>
                        <div className="text-[11px] text-zinc-500 truncate">{isAdmin ? `${activeConversation?.employeeCode} · ${activeConversation?.department || 'Employee'}` : 'Usually replies as soon as possible'}</div>
                      </div>
                      {isAdmin && activeConversation && (
                        <button onClick={changeStatus} className="shrink-0 text-[10px] font-semibold px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                          {activeConversation.status === 'Resolved' ? 'Reopen' : 'Resolve'}
                        </button>
                      )}
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-3 bg-zinc-50/80 dark:bg-zinc-950/50">
                      {loadingMessages && <div className="text-center text-xs text-zinc-400 py-4">Loading messages…</div>}
                      {!loadingMessages && messages.length === 0 && (
                        <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center px-5">
                          <div className="h-12 w-12 rounded-2xl bg-red-50 dark:bg-red-950/30 text-[#B5121B] flex items-center justify-center"><MessageSquare className="w-6 h-6" /></div>
                          <div className="mt-3 text-sm font-semibold text-zinc-800 dark:text-zinc-100">{isAdmin ? 'Conversation started' : 'How can we help?'}</div>
                          <p className="mt-1 text-xs leading-5 text-zinc-500">{isAdmin ? 'Reply directly to this employee.' : 'Send your question here. Only the Super Admin can see and reply to this chat.'}</p>
                        </div>
                      )}
                      {messages.map((message) => {
                        const mine = message.senderUid === employee.uid;
                        return (
                          <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 shadow-sm ${mine ? 'bg-[#B5121B] text-white rounded-br-md' : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-bl-md'}`}>
                              {!mine && <div className="text-[10px] font-bold mb-1 opacity-70">{message.senderName}</div>}
                              <p className="text-[13px] leading-5 whitespace-pre-wrap break-words">{message.text}</p>
                              <div className={`mt-1.5 flex items-center justify-end gap-1 text-[9px] ${mine ? 'text-white/70' : 'text-zinc-400'}`}>
                                {timeLabel(message.createdAt)}
                                {mine && <CheckCheck className="w-3 h-3" />}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={bottomRef} />
                    </div>
                    {error && <div role="alert" className="px-3 py-2 text-[11px] text-red-600 bg-red-50 dark:bg-red-950/30">{error}</div>}
                    <form onSubmit={handleSend} className="shrink-0 p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-end gap-2 bg-white dark:bg-zinc-900">
                      <textarea
                        value={draft}
                        onChange={(event) => setDraft(event.target.value.slice(0, 2000))}
                        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void handleSend(event); } }}
                        rows={1}
                        maxLength={2000}
                        placeholder="Write a message…"
                        aria-label="Write a message"
                        className="flex-1 resize-none max-h-24 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-[#B5121B] focus:ring-2 focus:ring-red-500/10 placeholder:text-zinc-400"
                      />
                      <button type="submit" disabled={!draft.trim() || sending || (isAdmin && !activeConversation)} aria-label="Send message" className="h-[42px] w-[42px] rounded-xl bg-[#B5121B] hover:bg-[#970d16] disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center shrink-0"><Send className="w-4 h-4" /></button>
                    </form>
                    <div className="shrink-0 px-3 pb-2 text-center text-[9px] text-zinc-400 bg-white dark:bg-zinc-900">Private support chat · Messages are visible to the employee and Super Admin only</div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-zinc-500">
                    <MessageCircle className="w-8 h-8 mb-3 opacity-40" />
                    <p className="text-sm font-medium">Select an employee conversation</p>
                    <p className="text-xs mt-1">New employee messages will appear in this inbox.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
