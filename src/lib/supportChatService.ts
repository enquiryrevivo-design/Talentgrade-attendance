import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import type { Employee } from '../types/hr';

export interface SupportChatConversation {
  id: string;
  employeeUid: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  employeeEmail: string;
  companyId: string;
  department: string;
  lastMessage: string;
  lastMessageBy: string;
  lastMessageAt?: { toDate?: () => Date } | Date | null;
  unreadForAdmin: boolean;
  unreadForEmployee: boolean;
  status: 'Open' | 'Resolved';
  updatedAt?: unknown;
}

export interface SupportChatMessage {
  id: string;
  senderUid: string;
  senderRole: 'employee' | 'super_admin';
  senderName: string;
  text: string;
  createdAt?: { toDate?: () => Date } | Date | null;
}

const chatRef = (uid: string) => doc(db, 'supportChats', uid);
const messagesRef = (uid: string) => collection(db, 'supportChats', uid, 'messages');

export function subscribeToSupportConversation(
  uid: string,
  callback: (conversation: SupportChatConversation | null) => void,
  onError?: (error: Error) => void
) {
  return onSnapshot(
    chatRef(uid),
    (snapshot) => callback(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as SupportChatConversation) : null),
    (error) => onError?.(error)
  );
}

export function subscribeToSupportMessages(
  uid: string,
  callback: (messages: SupportChatMessage[]) => void,
  onError?: (error: Error) => void
) {
  return onSnapshot(
    query(messagesRef(uid), orderBy('createdAt', 'asc')),
    (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as SupportChatMessage))),
    (error) => onError?.(error)
  );
}

export function subscribeToAllSupportConversations(
  callback: (conversations: SupportChatConversation[]) => void,
  onError?: (error: Error) => void
) {
  return onSnapshot(
    query(collection(db, 'supportChats'), orderBy('updatedAt', 'desc')),
    (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as SupportChatConversation))),
    (error) => onError?.(error)
  );
}

export async function sendSupportMessage(
  conversationEmployee: Employee,
  sender: Employee,
  senderRole: 'employee' | 'super_admin',
  text: string
) {
  const cleanText = text.trim();
  if (!cleanText || cleanText.length > 2000) throw new Error('Messages must be between 1 and 2,000 characters.');

  const conversationRef = chatRef(conversationEmployee.uid);
  const existing = await getDoc(conversationRef);
  const message = {
    senderUid: sender.uid,
    senderRole,
    senderName: sender.fullName,
    text: cleanText,
    createdAt: serverTimestamp(),
  };

  if (!existing.exists()) {
    if (senderRole !== 'employee' || sender.uid !== conversationEmployee.uid) throw new Error('This employee has not started a conversation yet.');
    await setDoc(conversationRef, {
      employeeUid: conversationEmployee.uid,
      employeeId: conversationEmployee.id,
      employeeCode: conversationEmployee.employeeCode,
      employeeName: conversationEmployee.fullName,
      employeeEmail: conversationEmployee.email,
      companyId: conversationEmployee.companyId || 'talentgrade',
      department: conversationEmployee.department || '',
      lastMessage: cleanText,
      lastMessageBy: senderRole,
      lastMessageAt: serverTimestamp(),
      unreadForAdmin: true,
      unreadForEmployee: false,
      status: 'Open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(conversationRef, {
      lastMessage: cleanText,
      lastMessageBy: senderRole,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...(senderRole === 'employee'
        ? { unreadForAdmin: true, status: 'Open' }
        : { unreadForEmployee: true }),
    });
  }

  await addDoc(messagesRef(conversationEmployee.uid), message);
}

export async function markSupportChatRead(uid: string, reader: 'employee' | 'super_admin') {
  await updateDoc(chatRef(uid), {
    ...(reader === 'employee' ? { unreadForEmployee: false } : { unreadForAdmin: false }),
    updatedAt: serverTimestamp(),
  });
}

export async function setSupportChatStatus(uid: string, status: 'Open' | 'Resolved') {
  await updateDoc(chatRef(uid), { status, updatedAt: serverTimestamp() });
}
