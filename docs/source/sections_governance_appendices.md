# 18. Security, Privacy & Data Governance Architecture

TalentGrade Workforce applies defense-in-depth security controls simultaneously across the React client, Express/Vercel API routes, and 2,648 lines of Cloud Firestore security rules (`firestore.rules`).

[[DIAGRAM:security_privacy]]

## 18.1 Authentication & Identity Safeguards

1. **Zero Anonymous Access:** Both Express `requireAuth` middleware and Firestore's `hasAuth()` primitive explicitly reject anonymous Firebase providers (`sign_in_provider != 'anonymous'`).
2. **Verified Email Requirement (`hasVerifiedEmail()`):** Automatic Super Admin bootstrapping (`enquiry.revivo@gmail.com`) and first-time UID-to-employee record linking strictly check `request.auth.token.email_verified == true`.
3. **No Self-Privilege Escalation:** Standard employees and Team Leaders cannot modify `role`, `uid`, `employeeCode`, `status`, leave balances, or salary figures on Firestore documents. Role documents (`roles/{uid}`) can only be elevated by an active Super Admin.
4. **Cross-Company & Self-Approval Guards:** Firestore rules and service transactions prevent Team Leaders from viewing or acting on employees/expenses/assets/surveys belonging to the opposite company (`talentgrade` vs `mygrade`), and block self-approval on Leave Applications, Attendance Regularizations, Expense Claims, and Salary Revisions (configurable).

## 18.2 Privacy & Storage Boundaries

- **Confidential Compensation Isolation:** `employeeSalaries`, `payrollRecords`, and `salaryHistory` deny all reads to standard employees (except their own **`Published`** `payrollRecords` slips and own activated `salaryHistory`).
- **Biometric Photo Minimization:** Live attendance selfies are downscaled to `540px` JPEG and purged automatically after **30 days** (`server/attendanceRetention.ts`). Deletion targets strictly `attendancePhotos` and `mediaAssets` typed `attendance_regularization_photo`; financial receipts, onboarding KYC docs, company logos, and employee avatars are protected from retention deletion.
- **Anonymous Survey Privacy:** Separating `surveyParticipation/{surveyId}_{uid}` from de-identified `surveyResponses` (backed by server-side `minAnonymityThreshold >= 5`) prevents HR/Admins from correlating responses to individual employees.
- **Immutable Auditability:** Append-only collections (`auditLogs`, `leaveLedger`, `salaryHistory`, `attendancePhotoCleanupLogs`, `payrollRecords`) permanently forbid client updates or deletes in `firestore.rules`.

# 19. Troubleshooting, Operational FAQs & Verified Disclosures

## 19.1 Operational Troubleshooting Matrix

| Symptom / Error Message | Verified Cause | Resolution Steps |
| --- | --- | --- |
| `"Access denied. Your corporate email is not registered..."` on Login | Authenticated user's email has no matching document in `employees`, or account `status` is `Inactive` / `Resigned` / `Terminated`. | Ask a Super Admin to open `Employees -> Add Employee` (or restore status to `Active`) using the exact corporate email address. |
| `"Account uses Google Sign-In..."` when entering password | Account was provisioned via Google SSO without an Email/Password credential. | Click **Sign in with Company Google Account** instead of the Email & Password form. |
| `"Camera permission denied"` or `"Location permission denied"` on Punch | Browser blocked `getUserMedia` or `geolocation` prompt, or non-HTTPS origin blocked media APIs. | Allow Camera and Location permissions in site settings (`https://attendance.talentgradehr.com`), then click **Retry Camera** / **Refresh GPS**. |
| `CL` Leave option locked or disabled | Employee has not yet completed `6` calendar months from `joiningDate` (`clEligibilityDate`). | Apply under `SL` (if balance available) or `LWP`, or ask Super Admin to adjust `clEligibilityDate` if contractually pre-approved. |
| Cannot edit or delete an Expense Claim | Claim status moved past `Pending` (`Approved`, `Rejected`, or `Paid`). | Submitted claims lock after review. Contact Finance/Admin (`Expenses`) for adjustments or submit a follow-up claim. |
| `"Unable to generate PDF"` on Payslip Download | Expired Firebase session token (`401`), `MyGrade` currency mismatch (`AED`), or Draft slip requested by non-admin. | Refresh session/re-login, verify Super Admin published the payslip, and confirm MyGrade slips use `INR`. |
| Attendance Photo displays `"Photo removed after 30-day retention"` | Biometric image exceeded the 30-day server retention window and was purged (`attendancePhotoRetention`). | Expected compliance behavior; attendance timestamps, GPS coords, and work hours remain permanently preserved. |
| Smart Attendance Push Reminders not arriving automatically | Browser notification permission denied, service worker not subscribed on current device, or portal hosted solely on stateless Vercel without always-on `server.ts`. | Open `Preferences -> Smart Attendance Reminders -> Enable on This Device` and run **Send Test Push**. For automated background ticks without manual triggers, run Node `server.ts`. |
| Notes missing after switching laptop or browser | **My Notes** and **Water Reminder Preferences** use browser-local `localStorage` only (`talentgrade_personal_notes_v1`). | Use **My Notes -> Export JSON** on the previous browser and **Import JSON (Merge)** on the new browser. |

## 19.2 Verified Disclosures & Non-Implemented Items

:::callout-warning Transparency Notice: Inspected Package vs. Active Features
1. **Workplace Chat (`@ethora/chat-component`):** Present in `package.json` (`^26.12.2`), but **not wired** into `src/App.tsx`, `src/components/AppShell.tsx`, or `/api/*`. No `"Workplace Chat"` view or Ethora integration currently runs in production.
2. **Legacy Attendance Photo Retention Docs:** Firestore collection `attendancePhotoRetention` tracks the global 30-day retention state triggered by Super Admin sessions (`ensureDailyAttendancePhotoCleanup`) or manually from Settings; no background cron runs independently on Vercel Spark/Serverless without a request trigger.
3. **Role Scope:** The system strictly defines **3** `UserRole` values (`super_admin`, `team_leader`, `employee`). Separate `"HR"` or `"Finance"` role enums do not exist; HR/Finance capabilities are delegated to `team_leader` accounts via the 11 boolean flags in `companySettings.teamLeaderPermissions`.
:::

# 20. Pending Authenticated Screenshots, Glossary & Appendices

## 20.1 Screenshot Verification & Pending Authenticated Captures

Unauthenticated production surfaces (`01_login_desktop.png`, `02_login_email_form_desktop.png`, `03_login_mobile.png`) were captured live from `https://attendance.talentgradehr.com` using headless Chromium, alongside live verification that deep-linking `/?page=employees` unauthenticated enforces the login gate. Because live corporate Google SSO / provisioned credentials are protected and mock/synthetic UI screenshots are strictly avoided, the authenticated views below remain **pending real session capture**:

| Target Module / View | Route / Trigger | Recommended Viewport(s) | Status |
| --- | --- | --- | --- |
| **Dashboard & Shift Timer** | `/?page=dashboard` (Employee & Super Admin) | `1440×900` + `390×844` | Pending authenticated capture |
| **Attendance, Live Selfie & Photo Modal** | `/?page=attendance` + Photo Modal + Regularization | `1440×900` + `390×844` | Pending authenticated capture |
| **Team Availability Directory** | `/?page=availability` + Status Selector Popover | `1440×900` | Pending authenticated capture |
| **Leaves & Accrual Ledger** | `/?page=leaves` + Apply Modal + Ledger Table | `1440×900` | Pending authenticated capture |
| **Employees, Provisioning & Salary Config** | `/?page=employees` + Add Employee Modal | `1440×900` | Pending authenticated capture |
| **Expenses & Multi-Currency Receipts** | `/?page=expenses` + Receipt Modal | `1440×900` | Pending authenticated capture |
| **Assets Registry, My Assets & Bulk CSV** | `/?page=assets` + Register / Exit Clearance | `1440×900` | Pending authenticated capture |
| **Onboarding / Offboarding Lifecycle** | `/?page=lifecycle` + Task & Document Drawer | `1440×900` | Pending authenticated capture |
| **Surveys Builder & HR Insights** | `/?page=surveys` + Analytics Charts | `1440×900` | Pending authenticated capture |
| **Promotions & Salary History Ledger** | `/?page=promotions` + Approval Stage Drawer | `1440×900` | Pending authenticated capture |
| **Payroll Grid, LOP Calculator & Payslip** | `/?page=payroll` + Edit LOP Drawer | `1440×900` | Pending authenticated capture |
| **Announcements, Celebrations & My Notes** | `/?page=announcements`, `celebrations`, `notes` | `1440×900` | Pending authenticated capture |
| **Reports & Settings (9 Admin Tabs)** | `/?page=reports`, `/?page=settings` | `1440×900` | Pending authenticated capture |

## 20.2 HRMS Glossary

- **Bootstrapped Super Admin:** The hardcoded primary administrator email (`enquiry.revivo@gmail.com`) authorized to auto-initialize `companySettings/main`, default departments, and initial role mappings on first verified Google Sign-In.
- **CL Eligibility Date:** Joining date plus configured waiting period (`6` calendar months by default) after which an employee can draw Casual Leave (`CL`).
- **Dual-Company Scope:** Logical separation between `talentgrade` (TalentGrade HR Services Pvt Ltd — India & Dubai, INR & AED) and `mygrade` (MyGrade Learning Pvt Ltd — India only, INR only).
- **Fixed Monthly Gross Basis:** Sum of `Basic Salary + HRA + Other Allowances` (excluding variable Bonus) used as the numerator for Loss of Pay (`LOP`) calculations.
- **Regularization Lock (`regularizationLocks`):** Deterministic Firestore lock document keyed by `{empId}_{date}_{requestType}` inside an atomic transaction preventing duplicate pending attendance correction requests.
- **Spark-Tier Firestore REST Pattern:** Architectural pattern wherein the backend verifies the caller's Firebase ID token (`firebase-admin/auth`) and forwards Firestore REST requests using the caller's own `Authorization: Bearer` token, eliminating IAM service-account private keys.

## 20.3 Appendix A: Verified Backend API Endpoints (`server/app.ts`)

| Method & Endpoint | Auth / Role Requirement | Primary Function |
| --- | --- | --- |
| `GET /api/server-time?tz=...` | Authenticated non-anonymous | Authoritative server ISO timestamp, epoch ms, and localized date/minute parts (`Asia/Kolkata` / `Asia/Dubai`). |
| `POST /api/leave/accrual/compute` | Authenticated non-anonymous | Runs `computeEmployeeLeaveAccrualPlan` against authoritative server clock without double-crediting. |
| `POST /api/celebrations/evaluate` | Authenticated non-anonymous | Computes upcoming birthdays/work anniversaries in company timezone (`1–365` days). |
| `POST /api/attendance/regularization/validate` | Authenticated non-anonymous | Validates regularization date (blocks future dates), times, and reason against server timezone. |
| `POST /api/attendance/regularization/compute-approval` | Authenticated non-anonymous | Computes post-approval working hours, late flags, and attendance status (`Present`/`Late`/`Half Day`). |
| `POST /api/availability/validate` | Authenticated non-anonymous | Validates custom status note (`<=100` chars) and computes authoritative `expiresAtIso`. |
| `POST /api/payslips/pdf` | Authenticated (`super_admin`, `team_leader` w/ `canViewSalary`, or own `Published`) | Renders A4 corporate PDF payslip via `pdfkit` + `NotoSans` fonts (`₹` Unicode compliant). |
| `POST /api/surveys/analytics` | `super_admin` or `team_leader` (`canManageSurveys`) | Aggregates de-identified survey analytics while enforcing `minAnonymityThreshold >= 5`. |
| `GET /api/push/vapid-public-key` | Authenticated non-anonymous | Returns VAPID public encryption key for `PushManager.subscribe()`. |
| `POST /api/push/subscribe` & `/unsubscribe` | Authenticated non-anonymous | Registers or deactivates browser Web Push endpoints in `SmartAttendanceReminderService`. |
| `POST /api/reminders/sync` & `/preferences` | Authenticated (Admin syncs company; Self updates prefs) | Synchronizes schedules/attendance/leaves snapshot and saves push preferences. |
| `GET /api/reminders/history` & `POST /api/reminders/test-self` | Authenticated (`scope=all` requires Super Admin) | Fetches push delivery logs or triggers self-test push notification. |
| `POST /api/reminders/run-now` | `super_admin` only | Manually executes immediate reminder evaluation cycle. |
| `GET /api/attendance-photos/retention-status` & `POST .../cleanup` | `super_admin` only | Inspects 30-day biometric photo storage metrics and executes safe deletion of expired attendance photos. |

## 20.4 Appendix B: Complete Firestore Collections Inventory (`32` Collections)

| Collection | Primary Key Pattern | Lifecycle / Governance Rule |
| --- | --- | --- |
| `companySettings` | `main` | Single global config document (`Super Admin` write; active employees read). |
| `departments` | Safe dept ID | CRUD by `Super Admin` (`Engineering`, `Operations`, `People & Finance`, `Sales & Growth`, etc.). |
| `roles` | `{uid}` | Authoritative role lookup (`super_admin`, `team_leader`, `employee`) + `status`. |
| `employees` | `{empId}` (`emp_super_admin`, `emp_...`) | Master employee profiles, schedules, leave balances, company assignment. |
| `employeeSalaries` | `{empId}` | Confidential salary configs (`Super Admin` write; restricted read). |
| `attendanceRecords` | `{employeeId}_{YYYY-MM-DD}` | Daily shift timestamps, GPS, status, work minutes, photo IDs & expiry flags. |
| `attendancePhotos` | `photo_in_...` / `photo_out_...` | Base64 JPEG live punch selfies (purged after 30 days by retention cleanup). |
| `attendanceCorrections` | `reg_...` | Attendance regularization requests, reviewer decisions, and `appliedChanges`. |
| `regularizationLocks` | `{empId}_{date}_{type}` | Concurrency lock preventing duplicate pending regularizations. |
| `hrNotifications` | `hrn_...` | Bell feed alerts (`user`, `reviewers`, `all_active`, `company_all`). |
| `leaveApplications` | `leave_...` | `SL`/`CL`/`LWP` requests, deduction flags, reviewer audit fields. |
| `leaveLedger` | `ded_{leaveId}`, `rev_{leaveId}`, etc. | **Immutable** chronological leave credits, deductions, resets, adjustments. |
| `payrollRecords` | `{employeeId}_{YYYY-MM}` | Monthly earnings, LOP calculations, `Draft`/`Finalized`/`Published` payslips (**no delete**). |
| `expenses` | `exp_...` | Multi-currency (`INR`/`AED`) expense claims, `Pending -> Approved/Rejected -> Paid`. |
| `assets` | `ast_...` | Company hardware/furniture registry with unique `assetTag` & `serialNumber`. |
| `assetAssignments` | `asg_...` | Active/historical custody records + employee receipt acknowledgment timestamps. |
| `surveys` | `srv_...` | Survey definitions, questions, targeting, cadence, anonymity threshold (`>= 5`). |
| `surveyParticipation` | `{surveyId}_{uid}` | De-linked completion tracker preventing duplicate survey submissions. |
| `surveyDrafts` | `{surveyId}_{uid}` | Private owner-only in-progress survey draft answers. |
| `surveyResponses` | Random `resp_...` | Anonymized or attributed survey answers (`employeeUid` stripped when anonymous). |
| `onboardingRecords` / `offboardingRecords` | `onb_...` / `off_...` | Employee onboarding/exit workflow trackers and clearance override metadata. |
| `lifecycleTasks` / `employeeDocuments` | `tsk_...` / `doc_...` | Cross-department checklist items & uploaded KYC/HR verification documents. |
| `promotionRevisionRequests` | `promo_...` | Multi-stage promotion and salary increment requests with scheduled effective dates. |
| `salaryHistory` | `salh_...` | **Immutable** ledger of activated salary & role revisions. |
| `companyAnnouncements` | `ann_...` | Broadcast notices with pinning, scheduling, expiry, and targeting scopes. |
| `announcementReactions` / `announcementViews` | `{annId}_{uid}` | Single-emoji reactions & unique automatic read receipts. |
| `employeeAvailability` | `{uid}` | Live presence status, custom note (`<=100` chars), and authoritative expiry. |
| `celebrationProfiles` / `celebrationWishes` | `{empId}` / `wish_...` | Yearless MM-DD birthday profiles & peer celebration wishes. |
| `mediaAssets` | `asset_...` | Compressed `<= 500 KB` base64 images/PDFs (logos, receipts, docs, reg photos). |
| `pushSubscriptions` / `attendancePhotoRetention` / `attendancePhotoCleanupLogs` / `auditLogs` | Deterministic / `main` / `cleanup_...` / `audit_...` | Web Push device subscriptions, retention summary state, cleanup logs, and immutable audit trail. |
