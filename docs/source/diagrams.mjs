export const SVG_DIAGRAMS = {
  arch_system: {
    caption: 'Figure 1: TalentGrade Workforce Hybrid Architecture (React 19 PWA + Express / Vercel Serverless + Firebase Auth & Firestore REST/SDK)',
    svg: `<svg viewBox="0 0 820 404" xmlns="http://www.w3.org/2000/svg" font-family="Noto Sans Doc, sans-serif">
  <defs>
    <marker id="arrowDark" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#27272A"/>
    </marker>
    <marker id="arrowRed" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#B5121B"/>
    </marker>
    <marker id="arrowBlue" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#1D4ED8"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="820" height="404" rx="8" fill="#FAFAFA"/>
  <!-- Left Column: Client Tier -->
  <rect x="26" y="16" width="227" height="332" rx="8" fill="#FFFFFF" stroke="#D4D4D8" stroke-width="1.5"/>
  <rect x="26" y="16" width="227" height="28" rx="8" fill="#0B0B0D"/>
  <rect x="26" y="36" width="227" height="8" fill="#0B0B0D"/>
  <text x="139" y="34" text-anchor="middle" fill="#FFFFFF" font-size="10.8" font-weight="700">BROWSER / PWA CLIENT (VITE 8)</text>

  <rect x="38" y="56" width="203" height="58" rx="6" fill="#F4F4F5" stroke="#E4E4E7"/>
  <text x="139" y="75" text-anchor="middle" fill="#111827" font-size="10.2" font-weight="700">React 19 + TypeScript SPA</text>
  <text x="139" y="91" text-anchor="middle" fill="#52525B" font-size="8.8">16 Views · Tailwind v4 · Light/Dark</text>
  <text x="139" y="105" text-anchor="middle" fill="#52525B" font-size="8.8">Live Camera + GPS Capture Modals</text>

  <rect x="38" y="124" width="203" height="58" rx="6" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="139" y="143" text-anchor="middle" fill="#B5121B" font-size="10.2" font-weight="700">Client-Only Browser Storage</text>
  <text x="139" y="159" text-anchor="middle" fill="#52525B" font-size="8.8">My Notes (localStorage v1 + JSON)</text>
  <text x="139" y="173" text-anchor="middle" fill="#52525B" font-size="8.8">Water Reminder + Web Audio C6-F6</text>

  <rect x="38" y="192" width="203" height="56" rx="6" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="139" y="211" text-anchor="middle" fill="#1D4ED8" font-size="10.2" font-weight="700">Service Worker &amp; Workbox PWA</text>
  <text x="139" y="227" text-anchor="middle" fill="#52525B" font-size="8.8">public/sw-push.js · PushManager</text>
  <text x="139" y="241" text-anchor="middle" fill="#52525B" font-size="8.8">Deep-Link: /?page=attendance</text>

  <rect x="38" y="258" width="203" height="76" rx="6" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="139" y="277" text-anchor="middle" fill="#047857" font-size="10.2" font-weight="700">Shared Business Engines (/shared)</text>
  <text x="139" y="293" text-anchor="middle" fill="#52525B" font-size="8.6">workingHours · leaveAccrual · payrollLop</text>
  <text x="139" y="307" text-anchor="middle" fill="#52525B" font-size="8.6">regularization · survey · lifecycle</text>
  <text x="139" y="321" text-anchor="middle" fill="#52525B" font-size="8.6">promotionRevision · attendanceRetention</text>

  <!-- Center Column: API & Auth Layer -->
  <rect x="295" y="16" width="235" height="332" rx="8" fill="#FFFFFF" stroke="#D4D4D8" stroke-width="1.5"/>
  <rect x="295" y="16" width="235" height="28" rx="8" fill="#B5121B"/>
  <rect x="295" y="36" width="235" height="8" fill="#B5121B"/>
  <text x="412" y="34" text-anchor="middle" fill="#FFFFFF" font-size="10.8" font-weight="700">API &amp; SERVER RUNTIME (/api/*)</text>

  <rect x="309" y="56" width="207" height="62" rx="6" fill="#F4F4F5" stroke="#E4E4E7"/>
  <text x="412" y="74" text-anchor="middle" fill="#111827" font-size="10.2" font-weight="700">Dual Hosting Architecture</text>
  <text x="412" y="90" text-anchor="middle" fill="#52525B" font-size="8.8">Node Express (server.ts, Port 3000)</text>
  <text x="412" y="104" text-anchor="middle" fill="#52525B" font-size="8.8">Vercel Serverless (/api/index.ts)</text>

  <rect x="309" y="128" width="207" height="62" rx="6" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="412" y="146" text-anchor="middle" fill="#B45309" font-size="10.2" font-weight="700">Auth &amp; Rate-Limit Middleware</text>
  <text x="412" y="162" text-anchor="middle" fill="#52525B" font-size="8.8">firebase-admin/auth ID Token Verify</text>
  <text x="412" y="176" text-anchor="middle" fill="#52525B" font-size="8.8">120 req/min/IP · Blocks Anonymous</text>

  <rect x="309" y="200" width="207" height="74" rx="6" fill="#F4F4F5" stroke="#E4E4E7"/>
  <text x="412" y="218" text-anchor="middle" fill="#111827" font-size="10.2" font-weight="700">Authoritative API Endpoints</text>
  <text x="412" y="234" text-anchor="middle" fill="#52525B" font-size="8.5">/api/server-time · /api/payslips/pdf (pdfkit)</text>
  <text x="412" y="248" text-anchor="middle" fill="#52525B" font-size="8.5">/api/leave/accrual/compute · /api/surveys/analytics</text>
  <text x="412" y="262" text-anchor="middle" fill="#52525B" font-size="8.5">/api/attendance-photos/cleanup &amp; validation</text>

  <rect x="309" y="284" width="207" height="50" rx="6" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="412" y="302" text-anchor="middle" fill="#1D4ED8" font-size="10" font-weight="700">Web Push Scheduler (.data/)</text>
  <text x="412" y="318" text-anchor="middle" fill="#52525B" font-size="8.6">VAPID + 30s loop (persistent Node only)</text>

  <!-- Right Column: Firebase Cloud -->
  <rect x="572" y="16" width="230" height="332" rx="8" fill="#FFFFFF" stroke="#D4D4D8" stroke-width="1.5"/>
  <rect x="572" y="16" width="230" height="28" rx="8" fill="#18181B"/>
  <rect x="572" y="36" width="230" height="8" fill="#18181B"/>
  <text x="687" y="34" text-anchor="middle" fill="#FFFFFF" font-size="10.8" font-weight="700">FIREBASE CLOUD SERVICES</text>

  <rect x="586" y="56" width="202" height="70" rx="6" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="687" y="75" text-anchor="middle" fill="#B45309" font-size="10.2" font-weight="700">Firebase Authentication</text>
  <text x="687" y="91" text-anchor="middle" fill="#52525B" font-size="8.8">Google OAuth Popup</text>
  <text x="687" y="105" text-anchor="middle" fill="#52525B" font-size="8.8">Admin-Provisioned Email/Password</text>
  <text x="687" y="119" text-anchor="middle" fill="#52525B" font-size="8.8">Password Reset · Self-Signup Disabled</text>

  <rect x="586" y="136" width="202" height="124" rx="6" fill="#F4F4F5" stroke="#E4E4E7"/>
  <text x="687" y="155" text-anchor="middle" fill="#111827" font-size="10.2" font-weight="700">Cloud Firestore (32 Collections)</text>
  <text x="687" y="172" text-anchor="middle" fill="#52525B" font-size="8.7">Strict Schema Security Rules (2,648 LOC)</text>
  <text x="687" y="187" text-anchor="middle" fill="#52525B" font-size="8.7">Direct Client SDK + Server REST w/ Bearer</text>
  <text x="687" y="202" text-anchor="middle" fill="#52525B" font-size="8.7">Atomic Transactions (Leaves, Assets, Reg.)</text>
  <text x="687" y="217" text-anchor="middle" fill="#52525B" font-size="8.7">Base64 Media Docs (attendancePhotos,</text>
  <text x="687" y="231" text-anchor="middle" fill="#52525B" font-size="8.7">mediaAssets) — No Firebase Storage</text>
  <text x="687" y="246" text-anchor="middle" fill="#52525B" font-size="8.7">Immutable Ledgers &amp; Audit Logs</text>

  <rect x="586" y="270" width="202" height="64" rx="6" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="687" y="289" text-anchor="middle" fill="#B5121B" font-size="10.2" font-weight="700">Browser Push Services</text>
  <text x="687" y="305" text-anchor="middle" fill="#52525B" font-size="8.7">FCM / Mozilla / Apple Web Push endpoints</text>
  <text x="687" y="319" text-anchor="middle" fill="#52525B" font-size="8.7">Encrypted VAPID Payloads (TTL 3600s)</text>

  <!-- Gutter Arrows (Zero text overlap) -->
  <line x1="253" y1="86" x2="293" y2="86" stroke="#B5121B" stroke-width="1.8" marker-end="url(#arrowRed)"/>
  <text x="274" y="79" text-anchor="middle" fill="#B5121B" font-size="7.5" font-weight="700">Bearer</text>

  <line x1="530" y1="158" x2="584" y2="92" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrowDark)"/>
  <line x1="530" y1="236" x2="584" y2="202" stroke="#B5121B" stroke-width="1.6" marker-end="url(#arrowRed)"/>
  <line x1="530" y1="310" x2="584" y2="302" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrowDark)"/>

  <!-- Direct Client SDK -> Firestore via bottom gutter -->
  <path d="M 253 218 L 274 218 L 274 366 L 551 366 L 551 228 L 584 228" fill="none" stroke="#27272A" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#arrowDark)"/>
  <text x="412" y="361" text-anchor="middle" fill="#27272A" font-size="7.8" font-weight="700">Direct Client Firebase SDK ↔ Firestore (Enforced by Security Rules)</text>

  <!-- Browser Push -> Service Worker via bottom + far-left gutter -->
  <path d="M 687 334 L 687 389 L 11 389 L 11 220 L 36 220" fill="none" stroke="#1D4ED8" stroke-width="1.5" stroke-dasharray="3 3" marker-end="url(#arrowBlue)"/>
  <text x="412" y="384" text-anchor="middle" fill="#1D4ED8" font-size="7.8" font-weight="700">Browser Web Push Delivery → sw-push.js Push Notification Event</text>
</svg>`
  },

  rbac_companies: {
    caption: 'Figure 2: Dual-Company Isolation & Three-Tier Role Delegation Matrix',
    svg: `<svg viewBox="0 0 820 310" xmlns="http://www.w3.org/2000/svg" font-family="Noto Sans Doc, sans-serif">
  <rect x="0" y="0" width="820" height="310" rx="8" fill="#FAFAFA"/>
  <!-- Super Admin -->
  <rect x="20" y="18" width="245" height="274" rx="8" fill="#0B0B0D" stroke="#0B0B0D"/>
  <rect x="20" y="18" width="245" height="34" rx="8" fill="#B5121B"/>
  <rect x="20" y="44" width="245" height="8" fill="#B5121B"/>
  <text x="142" y="40" text-anchor="middle" fill="#FFFFFF" font-size="11.5" font-weight="700">1. SUPER ADMIN</text>
  <text x="34" y="72" fill="#FCA5A5" font-size="9" font-weight="700">Global Multi-Company Authority</text>
  <text x="34" y="92" fill="#F4F4F5" font-size="8.8">• Cross-company read/write across</text>
  <text x="42" y="106" fill="#D4D4D8" font-size="8.8">TalentGrade &amp; MyGrade entities</text>
  <text x="34" y="126" fill="#F4F4F5" font-size="8.8">• Configures 9 Settings tabs, shifts,</text>
  <text x="42" y="140" fill="#D4D4D8" font-size="8.8">holidays &amp; leave accrual policy</text>
  <text x="34" y="160" fill="#F4F4F5" font-size="8.8">• Provisions/edits employees &amp; roles</text>
  <text x="34" y="180" fill="#F4F4F5" font-size="8.8">• Sets salary structures &amp; runs payroll</text>
  <text x="34" y="200" fill="#F4F4F5" font-size="8.8">• Triggers 30-day photo cleanup</text>
  <text x="34" y="220" fill="#F4F4F5" font-size="8.8">• Controls 11 Team Leader flags</text>
  <rect x="34" y="242" width="217" height="36" rx="5" fill="#18181B" stroke="#3F3F46"/>
  <text x="142" y="258" text-anchor="middle" fill="#F87171" font-size="8.3" font-weight="700">Bootstrap Lock:</text>
  <text x="142" y="271" text-anchor="middle" fill="#E4E4E7" font-size="8">enquiry.revivo@gmail.com (verified)</text>

  <!-- Team Leader -->
  <rect x="285" y="18" width="265" height="274" rx="8" fill="#FFFFFF" stroke="#D4D4D8" stroke-width="1.5"/>
  <rect x="285" y="18" width="265" height="34" rx="8" fill="#18181B"/>
  <rect x="285" y="44" width="265" height="8" fill="#18181B"/>
  <text x="417" y="40" text-anchor="middle" fill="#FFFFFF" font-size="11.5" font-weight="700">2. TEAM LEADER (DELEGATED)</text>
  <text x="299" y="72" fill="#B5121B" font-size="9" font-weight="700">Scoped by 11 Boolean Flags + Company</text>
  <text x="299" y="91" fill="#111827" font-size="8.6">• Self-service + Direct Reports (managerUid)</text>
  <text x="299" y="109" fill="#52525B" font-size="8.3">1. canViewAllEmployees   7. canManageAssets</text>
  <text x="299" y="124" fill="#52525B" font-size="8.3">2. canEditAttendance     8. canManageSurveys</text>
  <text x="299" y="139" fill="#52525B" font-size="8.3">3. canApproveCorrections 9. canManageLifecycle</text>
  <text x="299" y="154" fill="#52525B" font-size="8.3">4. canApproveLeaves     10. canManagePromotions</text>
  <text x="299" y="169" fill="#52525B" font-size="8.3">5. canViewSalary        11. canPostAnnouncements</text>
  <text x="299" y="184" fill="#52525B" font-size="8.3">6. canApproveExpenses</text>
  <rect x="299" y="200" width="237" height="78" rx="5" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="309" y="217" fill="#B5121B" font-size="8.5" font-weight="700">Hard Security Guardrails:</text>
  <text x="309" y="232" fill="#3F3F46" font-size="8">✗ Blocked from cross-company actions</text>
  <text x="309" y="246" fill="#3F3F46" font-size="8">✗ Blocked from self-approving leaves/reg./exp.</text>
  <text x="309" y="260" fill="#3F3F46" font-size="8">✗ Blocked from System Settings &amp; Payroll Edits</text>
  <text x="309" y="274" fill="#3F3F46" font-size="8">✗ Can never edit/promote Super Admins</text>

  <!-- Employee & Dual Company -->
  <rect x="570" y="18" width="230" height="132" rx="8" fill="#FFFFFF" stroke="#D4D4D8" stroke-width="1.5"/>
  <rect x="570" y="18" width="230" height="30" rx="8" fill="#3F3F46"/>
  <rect x="570" y="40" width="230" height="8" fill="#3F3F46"/>
  <text x="685" y="38" text-anchor="middle" fill="#FFFFFF" font-size="11" font-weight="700">3. EMPLOYEE (SELF-SERVICE)</text>
  <text x="582" y="66" fill="#111827" font-size="8.5">• Punch In/Out (Live Selfie + GPS)</text>
  <text x="582" y="81" fill="#111827" font-size="8.5">• Submit Regularization, Leaves, Expenses</text>
  <text x="582" y="96" fill="#111827" font-size="8.5">• Acknowledge Assigned Assets &amp; Tasks</text>
  <text x="582" y="111" fill="#111827" font-size="8.5">• Published Payslips PDF · Surveys · Feed</text>
  <text x="582" y="126" fill="#111827" font-size="8.5">• Personal Notes &amp; Water Reminder (Local)</text>
  <text x="582" y="141" fill="#B5121B" font-size="8.2" font-weight="700">Zero access to Directory, Payroll Run, Reports</text>

  <!-- Dual Company Enforcement -->
  <rect x="570" y="164" width="230" height="128" rx="8" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="1.5"/>
  <text x="685" y="184" text-anchor="middle" fill="#1D4ED8" font-size="10.5" font-weight="700">DUAL-COMPANY ENFORCEMENT</text>
  <rect x="582" y="194" width="206" height="40" rx="5" fill="#FFFFFF" stroke="#D4D4D8"/>
  <text x="590" y="210" fill="#0B0B0D" font-size="8.8" font-weight="700">TalentGrade HR Services Pvt Ltd</text>
  <text x="590" y="224" fill="#52525B" font-size="8">Locations: India, Dubai UAE · INR or AED</text>
  <rect x="582" y="242" width="206" height="40" rx="5" fill="#FFFFFF" stroke="#BFDBFE"/>
  <text x="590" y="258" fill="#1D4ED8" font-size="8.8" font-weight="700">MyGrade Learning Pvt Ltd</text>
  <text x="590" y="272" fill="#52525B" font-size="8">Location: India Only · Strictly INR (₹)</text>
</svg>`
  },

  attendance_flow: {
    caption: 'Figure 3: Attendance Punch-In/Out, Regularization Lock Workflow & 30-Day Photo Retention Lifecycle',
    svg: `<svg viewBox="0 0 820 265" xmlns="http://www.w3.org/2000/svg" font-family="Noto Sans Doc, sans-serif">
  <defs>
    <marker id="arr1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#27272A"/>
    </marker>
    <marker id="arrRed1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#B5121B"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="820" height="265" rx="8" fill="#FAFAFA"/>
  <!-- Top row: Punch flow -->
  <rect x="18" y="20" width="142" height="78" rx="7" fill="#FFFFFF" stroke="#D4D4D8"/>
  <text x="89" y="40" text-anchor="middle" fill="#B5121B" font-size="9.5" font-weight="700">1. Capture Modal</text>
  <text x="89" y="56" text-anchor="middle" fill="#111827" font-size="8.3">Live Camera Selfie (540px</text>
  <text x="89" y="69" text-anchor="middle" fill="#111827" font-size="8.3">JPEG) + High-Accuracy</text>
  <text x="89" y="82" text-anchor="middle" fill="#111827" font-size="8.3">Browser GPS (Lat/Lng/Acc)</text>

  <rect x="180" y="20" width="142" height="78" rx="7" fill="#FFFFFF" stroke="#D4D4D8"/>
  <text x="251" y="40" text-anchor="middle" fill="#0B0B0D" font-size="9.5" font-weight="700">2. Server Clock Sync</text>
  <text x="251" y="56" text-anchor="middle" fill="#52525B" font-size="8.3">GET /api/server-time?tz=...</text>
  <text x="251" y="69" text-anchor="middle" fill="#52525B" font-size="8.3">Resolves Day Schedule &amp;</text>
  <text x="251" y="82" text-anchor="middle" fill="#52525B" font-size="8.3">India Sat Half-Shift Override</text>

  <rect x="342" y="20" width="150" height="78" rx="7" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="417" y="40" text-anchor="middle" fill="#047857" font-size="9.5" font-weight="700">3. Punch-In Tx Write</text>
  <text x="417" y="56" text-anchor="middle" fill="#111827" font-size="8.3">Writes attendancePhotos</text>
  <text x="417" y="69" text-anchor="middle" fill="#111827" font-size="8.3">attendanceRecords/{empId_date}</text>
  <text x="417" y="82" text-anchor="middle" fill="#111827" font-size="8.3">Status: Present / Late (&gt;grace)</text>

  <rect x="512" y="20" width="146" height="78" rx="7" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="585" y="40" text-anchor="middle" fill="#1D4ED8" font-size="9.5" font-weight="700">4. Punch-Out Tx</text>
  <text x="585" y="56" text-anchor="middle" fill="#111827" font-size="8.3">Computes workingMinutes</text>
  <text x="585" y="69" text-anchor="middle" fill="#111827" font-size="8.3">Half Day if &lt; fullDayMinHours</text>
  <text x="585" y="82" text-anchor="middle" fill="#111827" font-size="8.3">Syncs Presence -> Offline</text>

  <rect x="678" y="20" width="124" height="78" rx="7" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="740" y="40" text-anchor="middle" fill="#B45309" font-size="9.5" font-weight="700">5. 30d Retention</text>
  <text x="740" y="56" text-anchor="middle" fill="#52525B" font-size="8.1">Auto/Manual Cleanup</text>
  <text x="740" y="69" text-anchor="middle" fill="#52525B" font-size="8.1">Purges Base64 &gt;30d</text>
  <text x="740" y="82" text-anchor="middle" fill="#52525B" font-size="8.1">Keeps Attendance Row</text>

  <line x1="160" y1="59" x2="178" y2="59" stroke="#27272A" stroke-width="1.6" marker-end="url(#arr1)"/>
  <line x1="322" y1="59" x2="340" y2="59" stroke="#27272A" stroke-width="1.6" marker-end="url(#arr1)"/>
  <line x1="492" y1="59" x2="510" y2="59" stroke="#27272A" stroke-width="1.6" marker-end="url(#arr1)"/>
  <line x1="658" y1="59" x2="676" y2="59" stroke="#27272A" stroke-width="1.6" marker-end="url(#arr1)"/>

  <!-- Bottom row: Regularization workflow -->
  <rect x="18" y="132" width="784" height="114" rx="8" fill="#FFFFFF" stroke="#D4D4D8"/>
  <text x="34" y="153" fill="#0B0B0D" font-size="10" font-weight="700">Attendance Regularization &amp; Anti-Duplicate Lock Workflow</text>

  <rect x="34" y="166" width="172" height="64" rx="6" fill="#F4F4F5" stroke="#E4E4E7"/>
  <text x="120" y="184" text-anchor="middle" fill="#111827" font-size="8.8" font-weight="700">Employee Submits Request</text>
  <text x="120" y="199" text-anchor="middle" fill="#52525B" font-size="8">Missed In / Missed Out / Both</text>
  <text x="120" y="212" text-anchor="middle" fill="#52525B" font-size="8">Incorrect Punch · WFH/On-Duty</text>
  <text x="120" y="224" text-anchor="middle" fill="#52525B" font-size="8">Optional Evidence (&lt;=500 KB)</text>

  <rect x="228" y="166" width="175" height="64" rx="6" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="315" y="184" text-anchor="middle" fill="#B5121B" font-size="8.8" font-weight="700">Server Validation &amp; Lock Tx</text>
  <text x="315" y="199" text-anchor="middle" fill="#52525B" font-size="8">POST /regularization/validate</text>
  <text x="315" y="212" text-anchor="middle" fill="#52525B" font-size="8">Creates attendanceCorrections</text>
  <text x="315" y="224" text-anchor="middle" fill="#52525B" font-size="8">+ regularizationLocks (no dupes)</text>

  <rect x="425" y="166" width="175" height="64" rx="6" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="512" y="184" text-anchor="middle" fill="#1D4ED8" font-size="8.8" font-weight="700">HR / Leader Review Queue</text>
  <text x="512" y="199" text-anchor="middle" fill="#52525B" font-size="8">Self-approval strictly blocked</text>
  <text x="512" y="212" text-anchor="middle" fill="#52525B" font-size="8">for Team Leaders &amp; Employees</text>
  <text x="512" y="224" text-anchor="middle" fill="#52525B" font-size="8">Sidebar Badge + Bell Alert</text>

  <rect x="622" y="166" width="166" height="64" rx="6" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="705" y="184" text-anchor="middle" fill="#047857" font-size="8.8" font-weight="700">Atomic Decision Apply</text>
  <text x="705" y="199" text-anchor="middle" fill="#52525B" font-size="8">/compute-approval recalculates</text>
  <text x="705" y="212" text-anchor="middle" fill="#52525B" font-size="8">Patches attendanceRecord, frees</text>
  <text x="705" y="224" text-anchor="middle" fill="#52525B" font-size="8">lock, writes Audit &amp; Notification</text>

  <line x1="206" y1="198" x2="226" y2="198" stroke="#B5121B" stroke-width="1.6" marker-end="url(#arrRed1)"/>
  <line x1="403" y1="198" x2="423" y2="198" stroke="#27272A" stroke-width="1.6" marker-end="url(#arr1)"/>
  <line x1="600" y1="198" x2="620" y2="198" stroke="#27272A" stroke-width="1.6" marker-end="url(#arr1)"/>
</svg>`
  },

  leave_accrual: {
    caption: 'Figure 4: Server-Authoritative Leave Accrual Engine, 6-Month Casual Leave Rule & Ledger Pipeline',
    svg: `<svg viewBox="0 0 820 220" xmlns="http://www.w3.org/2000/svg" font-family="Noto Sans Doc, sans-serif">
  <defs>
    <marker id="arrL" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#27272A"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="820" height="220" rx="8" fill="#FAFAFA"/>
  <rect x="18" y="20" width="180" height="180" rx="7" fill="#FFFFFF" stroke="#D4D4D8"/>
  <text x="108" y="42" text-anchor="middle" fill="#0B0B0D" font-size="10" font-weight="700">1. Policy Inputs</text>
  <text x="30" y="64" fill="#111827" font-size="8.4">• SL Rate: 1.0 day / month</text>
  <text x="30" y="80" fill="#52525B" font-size="8.2">  No carry-forward (Jan 1 reset)</text>
  <text x="30" y="102" fill="#111827" font-size="8.4">• CL Rate: 1.0 day / month</text>
  <text x="30" y="118" fill="#52525B" font-size="8.2">  Eligibility: joiningDate + 6 mos</text>
  <text x="30" y="134" fill="#52525B" font-size="8.2">  Carry-forward enabled (unlim.)</text>
  <text x="30" y="156" fill="#111827" font-size="8.4">• LWP: Unpaid · No quota cap</text>
  <text x="30" y="176" fill="#B5121B" font-size="8">• Evaluated via /api/leave/accrual</text>

  <rect x="220" y="20" width="188" height="180" rx="7" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="314" y="42" text-anchor="middle" fill="#1D4ED8" font-size="10" font-weight="700">2. Idempotent Accrual</text>
  <text x="232" y="64" fill="#111827" font-size="8.4">• Deterministic ledger IDs prevent</text>
  <text x="232" y="79" fill="#52525B" font-size="8.2">  double-crediting across runs</text>
  <text x="232" y="101" fill="#111827" font-size="8.4">• Jan 1 Annual Cycle:</text>
  <text x="232" y="117" fill="#52525B" font-size="8.2">  Expires prior year unused SL;</text>
  <text x="232" y="132" fill="#52525B" font-size="8.2">  carries eligible CL forward</text>
  <text x="232" y="154" fill="#111827" font-size="8.4">• Legacy Migration Review flag</text>
  <text x="232" y="170" fill="#52525B" font-size="8.2">  compares stored vs policy bal.</text>

  <rect x="430" y="20" width="182" height="180" rx="7" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="521" y="42" text-anchor="middle" fill="#047857" font-size="10" font-weight="700">3. Approval Transaction</text>
  <text x="442" y="64" fill="#111827" font-size="8.4">• Validates non-overlapping dates</text>
  <text x="442" y="80" fill="#52525B" font-size="8.2">• Approver ≠ Applicant (unless SA)</text>
  <text x="442" y="102" fill="#111827" font-size="8.4">• Deducts SL/CL atomically</text>
  <text x="442" y="118" fill="#52525B" font-size="8.2">• Writes ded_{leaveId} ledger</text>
  <text x="442" y="140" fill="#111827" font-size="8.4">• Marks attendanceRecords 'Leave'</text>
  <text x="442" y="156" fill="#52525B" font-size="8.2">  &amp; updates Availability status</text>
  <text x="442" y="178" fill="#52525B" font-size="8.2">• Cancel Approved -> reverses bal.</text>

  <rect x="634" y="20" width="168" height="180" rx="7" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="718" y="42" text-anchor="middle" fill="#B45309" font-size="10" font-weight="700">4. Immutable Ledger</text>
  <text x="646" y="64" fill="#111827" font-size="8.4">Collection: leaveLedger</text>
  <text x="646" y="84" fill="#52525B" font-size="8.1">• monthly_accrual</text>
  <text x="646" y="99" fill="#52525B" font-size="8.1">• year_reset / carry_forward</text>
  <text x="646" y="114" fill="#52525B" font-size="8.1">• approved_deduction</text>
  <text x="646" y="129" fill="#52525B" font-size="8.1">• leave_reversal</text>
  <text x="646" y="144" fill="#52525B" font-size="8.1">• admin_adjustment</text>
  <text x="646" y="159" fill="#52525B" font-size="8.1">• migration_baseline</text>
  <text x="646" y="180" fill="#B5121B" font-size="8" font-weight="700">Update/Delete: Denied (Rules)</text>

  <line x1="198" y1="110" x2="218" y2="110" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrL)"/>
  <line x1="408" y1="110" x2="428" y2="110" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrL)"/>
  <line x1="612" y1="110" x2="632" y2="110" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrL)"/>
</svg>`
  },

  payroll_lop: {
    caption: 'Figure 5: Payroll Calculation, Working-Day LOP Formula & Server-Side PDFKit Payslip Generation',
    svg: `<svg viewBox="0 0 820 215" xmlns="http://www.w3.org/2000/svg" font-family="Noto Sans Doc, sans-serif">
  <defs>
    <marker id="arrP" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#27272A"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="820" height="215" rx="8" fill="#FAFAFA"/>
  <rect x="18" y="20" width="182" height="175" rx="7" fill="#FFFFFF" stroke="#D4D4D8"/>
  <text x="109" y="42" text-anchor="middle" fill="#0B0B0D" font-size="10" font-weight="700">1. Salary Basis</text>
  <text x="29" y="64" fill="#111827" font-size="8.3">Source: employeeSalaries/{empId}</text>
  <text x="29" y="84" fill="#52525B" font-size="8.1">Fixed Monthly Gross Basis:</text>
  <text x="29" y="99" fill="#0B0B0D" font-size="8.3" font-weight="700">Basic + HRA + Other Allowances</text>
  <text x="29" y="116" fill="#52525B" font-size="8">Variable Bonus excluded from LOP</text>
  <text x="29" y="138" fill="#B5121B" font-size="8.1" font-weight="700">Company Currency Rule:</text>
  <text x="29" y="153" fill="#52525B" font-size="8">TalentGrade: INR or AED</text>
  <text x="29" y="167" fill="#52525B" font-size="8">MyGrade: Strictly INR (₹)</text>

  <rect x="220" y="20" width="194" height="175" rx="7" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="317" y="42" text-anchor="middle" fill="#B5121B" font-size="10" font-weight="700">2. Attendance &amp; LOP Math</text>
  <text x="232" y="64" fill="#111827" font-size="8.2">• Scans employee workingDays in month</text>
  <text x="232" y="80" fill="#111827" font-size="8.2">• Counts Present/Late + Leave days</text>
  <rect x="232" y="94" width="170" height="44" rx="5" fill="#FFFFFF" stroke="#FECACA"/>
  <text x="317" y="112" text-anchor="middle" fill="#B5121B" font-size="8.3" font-weight="700">Daily Rate = Monthly Gross ÷ WorkDays</text>
  <text x="317" y="128" text-anchor="middle" fill="#111827" font-size="8.3" font-weight="700">Calc LOP = Daily Rate × LOP Days</text>
  <text x="232" y="156" fill="#52525B" font-size="8">• Optional manual override (requires reason)</text>
  <text x="232" y="170" fill="#52525B" font-size="8">• Blocks duplicate "LOP" in Other Deduct.</text>

  <rect x="434" y="20" width="182" height="175" rx="7" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="525" y="42" text-anchor="middle" fill="#1D4ED8" font-size="10" font-weight="700">3. Payroll Lifecycle</text>
  <text x="446" y="66" fill="#111827" font-size="8.3">Net = Gross − (PT + Ded + Final LOP)</text>
  <text x="446" y="88" fill="#0B0B0D" font-size="8.5" font-weight="700">Draft → Finalized → Published</text>
  <text x="446" y="108" fill="#52525B" font-size="8.1">• Draft: Bulk-regeneratable &amp; editable</text>
  <text x="446" y="124" fill="#52525B" font-size="8.1">• Finalized / Published: Editing requires</text>
  <text x="446" y="138" fill="#52525B" font-size="8.1">  mandatory revisionReason + Audit Log</text>
  <text x="446" y="158" fill="#52525B" font-size="8.1">• Employees ONLY see Published slips</text>
  <text x="446" y="174" fill="#52525B" font-size="8.1">• Records cannot be deleted (rules)</text>

  <rect x="636" y="20" width="166" height="175" rx="7" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="719" y="42" text-anchor="middle" fill="#047857" font-size="10" font-weight="700">4. PDF Payslip API</text>
  <text x="648" y="64" fill="#111827" font-size="8.2">POST /api/payslips/pdf</text>
  <text x="648" y="82" fill="#52525B" font-size="8">• Verifies Firebase ID token &amp; RBAC</text>
  <text x="648" y="98" fill="#52525B" font-size="8">• Non-admins fetch authoritative doc</text>
  <text x="648" y="114" fill="#52525B" font-size="8">• Renders server-side via pdfkit</text>
  <text x="648" y="130" fill="#52525B" font-size="8">• Embeds NotoSans-Regular/Bold.ttf</text>
  <text x="648" y="146" fill="#52525B" font-size="8">  for clean ₹ &amp; international glyphs</text>
  <text x="648" y="164" fill="#047857" font-size="8" font-weight="700">• Company-branded header &amp; logo</text>

  <line x1="200" y1="108" x2="218" y2="108" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrP)"/>
  <line x1="414" y1="108" x2="432" y2="108" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrP)"/>
  <line x1="616" y1="108" x2="634" y2="108" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrP)"/>
</svg>`
  },

  assets_lifecycle: {
    caption: 'Figure 6: Asset Custody States, Same-Company Transfer & Offboarding Exit Clearance Gate',
    svg: `<svg viewBox="0 0 820 205" xmlns="http://www.w3.org/2000/svg" font-family="Noto Sans Doc, sans-serif">
  <defs>
    <marker id="arrA" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#27272A"/>
    </marker>
    <marker id="arrAR" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#B5121B"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="820" height="205" rx="8" fill="#FAFAFA"/>
  <rect x="18" y="22" width="175" height="160" rx="7" fill="#FFFFFF" stroke="#D4D4D8"/>
  <text x="105" y="44" text-anchor="middle" fill="#0B0B0D" font-size="9.8" font-weight="700">Registration / CSV Import</text>
  <text x="29" y="66" fill="#52525B" font-size="8.2">• Single Form OR Bulk CSV Upload</text>
  <text x="29" y="82" fill="#52525B" font-size="8.2">• Duplicate Asset Tag &amp; Serial Check</text>
  <text x="29" y="98" fill="#52525B" font-size="8.2">• Option A: Available / Unassigned</text>
  <text x="29" y="114" fill="#047857" font-size="8.2" font-weight="700">• Option B: Already Assigned</text>
  <text x="29" y="130" fill="#52525B" font-size="8">  Creates Asset + Assignment atomically</text>
  <text x="29" y="150" fill="#B5121B" font-size="8">Enforces Active + Same Company</text>

  <rect x="218" y="22" width="180" height="72" rx="7" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="308" y="42" text-anchor="middle" fill="#047857" font-size="9.8" font-weight="700">Active Custody (Assigned)</text>
  <text x="230" y="60" fill="#111827" font-size="8.1">• Employee sees in "My Assets"</text>
  <text x="230" y="74" fill="#111827" font-size="8.1">• Clicks "Confirm Receipt" (Audit Log)</text>
  <text x="230" y="88" fill="#52525B" font-size="7.9">• Custody Transfer closes old &amp; opens new</text>

  <rect x="218" y="110" width="180" height="72" rx="7" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="308" y="130" text-anchor="middle" fill="#B45309" font-size="9.8" font-weight="700">Maintenance / Non-Active</text>
  <text x="230" y="148" fill="#52525B" font-size="8.1">• Available · Under repair</text>
  <text x="230" y="162" fill="#52525B" font-size="8.1">• Damaged · Lost · Retired</text>
  <text x="230" y="176" fill="#B5121B" font-size="7.9">Must return before status change</text>

  <rect x="425" y="22" width="180" height="160" rx="7" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="515" y="44" text-anchor="middle" fill="#1D4ED8" font-size="9.8" font-weight="700">Return Processing Tx</text>
  <text x="436" y="66" fill="#111827" font-size="8.2">• Records returnDate &amp; condition</text>
  <text x="436" y="82" fill="#111827" font-size="8.2">• Sets returned: true on assignment</text>
  <text x="436" y="98" fill="#111827" font-size="8.2">• Clears currentAssignmentId &amp;</text>
  <text x="436" y="112" fill="#111827" font-size="8.2">  updates Asset status cleanly</text>
  <text x="436" y="134" fill="#52525B" font-size="8">• Supports inline returns directly</text>
  <text x="436" y="148" fill="#52525B" font-size="8">  inside Lifecycle Offboarding</text>

  <rect x="630" y="22" width="172" height="160" rx="7" fill="#FEF2F2" stroke="#FECACA"/>
  <text x="716" y="44" text-anchor="middle" fill="#B5121B" font-size="9.8" font-weight="700">Exit Clearance Gate</text>
  <text x="642" y="66" fill="#111827" font-size="8.1">Checks Resigned / Terminated /</text>
  <text x="642" y="80" fill="#111827" font-size="8.1">Inactive employees:</text>
  <text x="642" y="100" fill="#B5121B" font-size="8.1" font-weight="700">• Pending Return: Blocked</text>
  <text x="642" y="115" fill="#52525B" font-size="7.9">  (unreturned or Lost asset open)</text>
  <text x="642" y="135" fill="#047857" font-size="8.1" font-weight="700">• Cleared: All returned</text>
  <text x="642" y="153" fill="#52525B" font-size="7.9">• Super Admin/HR Override modal</text>
  <text x="642" y="167" fill="#52525B" font-size="7.9">  logs exception reason in Audit Log</text>

  <line x1="193" y1="58" x2="216" y2="58" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrA)"/>
  <line x1="193" y1="146" x2="216" y2="146" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrA)"/>
  <line x1="398" y1="58" x2="423" y2="58" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrA)"/>
  <line x1="425" y1="142" x2="400" y2="142" stroke="#27272A" stroke-width="1.6" marker-end="url(#arrA)"/>
  <line x1="605" y1="102" x2="628" y2="102" stroke="#B5121B" stroke-width="1.6" marker-end="url(#arrAR)"/>
</svg>`
  },

  security_privacy: {
    caption: 'Figure 7: Security Boundaries — Firestore Rules, Survey Anonymity Isolation, Media Cap & Browser-Local Storage',
    svg: `<svg viewBox="0 0 820 220" xmlns="http://www.w3.org/2000/svg" font-family="Noto Sans Doc, sans-serif">
  <rect x="0" y="0" width="820" height="220" rx="8" fill="#FAFAFA"/>

  <rect x="18" y="20" width="248" height="180" rx="8" fill="#FFFFFF" stroke="#D4D4D8"/>
  <rect x="18" y="20" width="248" height="28" rx="8" fill="#0B0B0D"/>
  <rect x="18" y="40" width="248" height="8" fill="#0B0B0D"/>
  <text x="142" y="38" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="700">FIRESTORE RULES &amp; AUTH GATES</text>
  <text x="30" y="68" fill="#111827" font-size="8.2">• Default deny-all fallback rule</text>
  <text x="30" y="84" fill="#111827" font-size="8.2">• Blocks anonymous providers everywhere</text>
  <text x="30" y="100" fill="#111827" font-size="8.2">• Strict field whitelists &amp; type checks</text>
  <text x="30" y="116" fill="#111827" font-size="8.2">• Verified token email required for</text>
  <text x="38" y="130" fill="#52525B" font-size="8">UID linking &amp; bootstrapped admin</text>
  <text x="30" y="148" fill="#111827" font-size="8.2">• Immutable auditLogs, leaveLedger,</text>
  <text x="38" y="162" fill="#52525B" font-size="8">salaryHistory, cleanupLogs</text>
  <text x="30" y="182" fill="#B5121B" font-size="8.1" font-weight="700">Server-side ID Token check on /api/*</text>

  <rect x="286" y="20" width="248" height="180" rx="8" fill="#FFFFFF" stroke="#D4D4D8"/>
  <rect x="286" y="20" width="248" height="28" rx="8" fill="#B5121B"/>
  <rect x="286" y="40" width="248" height="8" fill="#B5121B"/>
  <text x="410" y="38" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="700">ANONYMOUS SURVEY UNLINKABILITY</text>
  <rect x="300" y="60" width="220" height="50" rx="5" fill="#FFFBEB" stroke="#FDE68A"/>
  <text x="410" y="77" text-anchor="middle" fill="#B45309" font-size="8.5" font-weight="700">surveyParticipation/{surveyId}_{uid}</text>
  <text x="410" y="92" text-anchor="middle" fill="#52525B" font-size="7.9">Tracks ONLY completion (no answers)</text>
  <text x="410" y="104" text-anchor="middle" fill="#52525B" font-size="7.9">to prevent duplicate submissions</text>

  <rect x="300" y="120" width="220" height="66" rx="5" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="410" y="137" text-anchor="middle" fill="#047857" font-size="8.5" font-weight="700">surveyResponses/{randomId}</text>
  <text x="410" y="152" text-anchor="middle" fill="#52525B" font-size="7.9">Strips UID, employeeId, Name &amp; timestamp</text>
  <text x="410" y="165" text-anchor="middle" fill="#52525B" font-size="7.9">Uses YYYY-MM period + Dept bucket</text>
  <text x="410" y="178" text-anchor="middle" fill="#B5121B" font-size="7.9" font-weight="700">Analytics locked until &gt;= 5 responses</text>

  <rect x="554" y="20" width="248" height="180" rx="8" fill="#FFFFFF" stroke="#D4D4D8"/>
  <rect x="554" y="20" width="248" height="28" rx="8" fill="#1D4ED8"/>
  <rect x="554" y="40" width="248" height="8" fill="#1D4ED8"/>
  <text x="678" y="38" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="700">MEDIA CAP &amp; 100% LOCAL MODULES</text>
  <text x="566" y="68" fill="#111827" font-size="8.2">• Zero Firebase Storage dependency</text>
  <text x="566" y="84" fill="#111827" font-size="8.2">• Client compresses images (~500 KB max)</text>
  <text x="566" y="100" fill="#111827" font-size="8.2">• 30-day cleanup deletes ONLY attendance</text>
  <text x="574" y="114" fill="#52525B" font-size="8">photos &amp; reg. photos (protects receipts)</text>
  <rect x="566" y="128" width="224" height="58" rx="5" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="678" y="145" text-anchor="middle" fill="#1D4ED8" font-size="8.4" font-weight="700">Zero-Cloud Local Features:</text>
  <text x="678" y="160" text-anchor="middle" fill="#52525B" font-size="8">My Notes: localStorage (notes_v1)</text>
  <text x="678" y="174" text-anchor="middle" fill="#52525B" font-size="8">Water Reminder: localStorage + Web Audio</text>
</svg>`
  }
};
