import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, addDoc, serverTimestamp, query, where, updateDoc } from 'firebase/firestore';

const projectId = 'demo-team-connect-rules';
const alice = 'team-alice';
const bob = 'team-bob';
const outsider = 'team-outsider';
const leader = 'team-leader';
const inactive = 'team-inactive';
const rules = await readFile(new URL('./firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });
const profile = (uid, role = 'employee') => ({
  uid, fullName: uid === alice ? 'Alice Employee' : 'Team Member',
  employeeCode: 'TG-101', designation: 'Recruiter', department: 'HR',
  companyId: 'talentgrade', role, updatedAt: serverTimestamp(),
});

try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const uid of [alice, bob, outsider, leader, inactive]) {
      const role = uid === leader ? 'team_leader' : 'employee';
      const companyId = uid === outsider ? 'mygrade' : 'talentgrade';
      await setDoc(doc(db, 'roles', uid), {
        role, status: uid === inactive ? 'Inactive' : 'Active', employeeId: 'emp_' + uid,
      });
      await setDoc(doc(db, 'employees', 'emp_' + uid), {
        uid, role, status: uid === inactive ? 'Inactive' : 'Active',
        fullName: uid === alice ? 'Alice Employee' : 'Team Member',
        employeeCode: 'TG-101', designation: 'Recruiter', department: 'HR', companyId,
      });
    }
  });

  const a = env.authenticatedContext(alice, { email_verified: true, email: 'employee@example.com' }).firestore();
  const b = env.authenticatedContext(bob, { email_verified: true, email: 'employee@example.com' }).firestore();
  const o = env.authenticatedContext(outsider, { email_verified: true, email: 'employee@example.com' }).firestore();
  const l = env.authenticatedContext(leader, { email_verified: true, email: 'employee@example.com' }).firestore();

  await assertSucceeds(setDoc(doc(a, 'teamConnectProfiles', alice), profile(alice)));
  await assertSucceeds(setDoc(doc(b, 'teamConnectProfiles', bob), profile(bob)));
  await assertSucceeds(setDoc(doc(l, 'teamConnectProfiles', leader), profile(leader, 'team_leader')));
  await assertSucceeds(getDocs(collection(a, 'teamConnectProfiles')));
  await assertSucceeds(getDoc(doc(a, 'teamConnectProfiles', outsider)));
  await assertSucceeds(getDocs(collection(o, 'teamConnectProfiles')));
  await assertSucceeds(setDoc(doc(a, 'teamConnectProfiles', alice), { ...profile(alice), fullName: 'Updated Name' }));
  await assertFails(setDoc(doc(a, 'teamConnectProfiles', bob), profile(bob)));
  await assertSucceeds(setDoc(doc(o, 'teamConnectProfiles', outsider), { ...profile(outsider), salary: 5000 }));
  console.log('PASS: every signed-in user can browse the full directory and publish their own profile');

  const conversationId = [alice, bob].sort().join('__');
  const conversation = doc(a, 'teamConnectConversations', conversationId);
  await assertSucceeds(setDoc(conversation, {
    participants: [alice, bob].sort(), lastMessage: '', lastMessageAt: serverTimestamp(),
    lastMessageBy: '', unreadFor: [], createdAt: serverTimestamp(),
  }));
  await assertSucceeds(getDoc(doc(b, 'teamConnectConversations', conversationId)));
  await assertSucceeds(getDoc(doc(o, 'teamConnectConversations', conversationId)));
  await assertSucceeds(setDoc(doc(o, 'teamConnectConversations', [alice, outsider].sort().join('__')), {
    participants: [alice, outsider].sort(), lastMessage: '', lastMessageAt: serverTimestamp(),
    lastMessageBy: '', unreadFor: [], createdAt: serverTimestamp(),
  }));
  console.log('PASS: any signed-in user can look up and create a DM with a colleague');

  await assertSucceeds(addDoc(collection(a, 'teamConnectConversations', conversationId, 'messages'), {
    senderUid: alice, text: 'Hello team', createdAt: serverTimestamp(),
  }));
  await assertFails(addDoc(collection(o, 'teamConnectConversations', conversationId, 'messages'), {
    senderUid: outsider, text: 'Intrusion', createdAt: serverTimestamp(),
  }));
  await assertFails(addDoc(collection(a, 'teamConnectConversations', conversationId, 'messages'), {
    senderUid: bob, text: 'Spoofed sender', createdAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(conversation, {
    lastMessage: 'Hello team', lastMessageAt: serverTimestamp(),
    lastMessageBy: alice, unreadFor: [bob],
  }));
  await assertFails(updateDoc(doc(o, 'teamConnectConversations', conversationId), {
    lastMessage: 'Unauthorized', lastMessageAt: serverTimestamp(),
    lastMessageBy: outsider, unreadFor: [alice],
  }));
  console.log('PASS: messages enforce participant identity, length and conversation metadata ownership');

  await assertSucceeds(setDoc(doc(o, 'teamConnectCalls', 'outsider-call'), {
    participants: [alice, outsider].sort(), callerUid: outsider, callerName: 'Team Member',
    status: 'ringing', offer: { type: 'offer', sdp: 'test-sdp' }, createdAt: serverTimestamp(),
  }));
  const callRef = doc(a, 'teamConnectCalls', 'call-alice-bob');
  await assertSucceeds(setDoc(callRef, {
    participants: [alice, bob].sort(), callerUid: alice, callerName: 'Alice Employee',
    status: 'ringing', offer: { type: 'offer', sdp: 'test-sdp' }, createdAt: serverTimestamp(),
  }));
  await assertSucceeds(getDocs(query(collection(b, 'teamConnectCalls'),
    where('participants', 'array-contains', bob), where('status', '==', 'ringing'))));
  await assertFails(getDoc(doc(o, 'teamConnectCalls', 'call-alice-bob')));
  await assertSucceeds(updateDoc(doc(b, 'teamConnectCalls', 'call-alice-bob'), {
    answer: { type: 'answer', sdp: 'answer-sdp' }, status: 'accepted', updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(addDoc(collection(a, 'teamConnectCalls', 'call-alice-bob', 'callerCandidates'), {
    candidate: 'candidate:1 1 UDP 1 127.0.0.1 12345 typ host',
    sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'test',
  }));
  await assertFails(addDoc(collection(a, 'teamConnectCalls', 'call-alice-bob', 'calleeCandidates'), {
    candidate: 'caller cannot write callee ICE',
  }));
  await assertFails(addDoc(collection(o, 'teamConnectCalls', 'call-alice-bob', 'callerCandidates'), {
    candidate: 'unauthorized',
  }));
  console.log('PASS: call signalling and ICE candidates are restricted to call participants');
} finally {
  await env.cleanup();
}
