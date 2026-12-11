import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, addDoc, serverTimestamp } from 'firebase/firestore';

const projectId = 'demo-support-chat-rules';
const employeeUid = 'support-employee-1';
const otherUid = 'support-employee-2';
const adminUid = 'support-admin-1';
const rules = await readFile(new URL('./firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });

const employeeChat = {
  employeeUid,
  employeeId: 'emp_support_1',
  employeeCode: 'TG-101',
  employeeName: 'Support Employee',
  employeeEmail: 'employee@example.com',
  companyId: 'talentgrade',
  department: 'Operations',
  lastMessage: 'I need help',
  lastMessageBy: 'employee',
  lastMessageAt: serverTimestamp(),
  unreadForAdmin: true,
  unreadForEmployee: false,
  status: 'Open',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
};

try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'roles', employeeUid), { role: 'employee', status: 'Active', employeeId: 'emp_support_1' });
    await setDoc(doc(db, 'roles', otherUid), { role: 'employee', status: 'Active', employeeId: 'emp_support_2' });
    await setDoc(doc(db, 'roles', 'support-team-leader'), { role: 'team_leader', status: 'Active', employeeId: 'emp_support_3' });
  });

  const employeeDb = env.authenticatedContext(employeeUid).firestore();
  const chatRef = doc(employeeDb, 'supportChats', employeeUid);
  await assertSucceeds(setDoc(chatRef, employeeChat));
  await assertSucceeds(addDoc(collection(employeeDb, 'supportChats', employeeUid, 'messages'), {
    senderUid: employeeUid, senderRole: 'employee', senderName: 'Support Employee',
    text: 'I need help', createdAt: serverTimestamp(),
  }));
  console.log('PASS: employee can create their own conversation and send a message');

  const otherDb = env.authenticatedContext(otherUid).firestore();
  await assertFails(getDoc(doc(otherDb, 'supportChats', employeeUid)));
  await assertFails(getDocs(collection(otherDb, 'supportChats')));
  await assertFails(addDoc(collection(otherDb, 'supportChats', employeeUid, 'messages'), {
    senderUid: otherUid, senderRole: 'employee', senderName: 'Other Employee',
    text: 'Unauthorized message', createdAt: serverTimestamp(),
  }));
  console.log('PASS: another employee cannot read or message the conversation');

  const leaderDb = env.authenticatedContext('support-team-leader').firestore();
  await assertFails(getDoc(doc(leaderDb, 'supportChats', employeeUid)));
  await assertFails(getDocs(collection(leaderDb, 'supportChats')));
  console.log('PASS: Team Leaders cannot access the support inbox or conversations');

  const adminDb = env.authenticatedContext(adminUid, {
    email: 'enquiry.revivo@gmail.com',
    email_verified: true,
  }).firestore();
  await assertSucceeds(getDoc(doc(adminDb, 'supportChats', employeeUid)));
  await assertSucceeds(getDocs(collection(adminDb, 'supportChats')));
  await assertSucceeds(addDoc(collection(adminDb, 'supportChats', employeeUid, 'messages'), {
    senderUid: adminUid, senderRole: 'super_admin', senderName: 'Super Admin',
    text: 'We will help you', createdAt: serverTimestamp(),
  }));
  console.log('PASS: verified Super Admin can view inbox and reply');
} finally {
  await env.cleanup();
}
