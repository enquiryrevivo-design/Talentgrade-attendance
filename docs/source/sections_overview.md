# 1. Executive Product Overview

**TalentGrade Workforce – HRMS** (live portal at `https://attendance.talentgradehr.com`) is a production, dual-entity Human Resource Management System (HRMS) engineered for multi-region workforce operations across **India** (`Asia/Kolkata`) and **Dubai, United Arab Emirates** (`Asia/Dubai`). The platform centralizes daily attendance verification, real-time employee availability, leave accrual and ledger governance, employee directory administration, multi-currency expense reimbursements, IT and physical asset custody, onboarding/offboarding lifecycles, anonymous feedback surveys, salary revision workflows, Loss-of-Pay (LOP) payroll processing with server-generated PDF payslips, company announcements, milestone celebrations, browser-local personal productivity tools, and administrative reporting inside a single Progressive Web Application (PWA).

## 1.1 Organizational Entities & Dual-Company Isolation

The portal operates a strict dual-company tenancy model configured in `shared/companyConfig.ts` and enforced simultaneously in the React client, backend PDF/analytics endpoints, and Cloud Firestore security rules (`firestore.rules`):

| Attribute | TalentGrade HR Services Pvt Ltd (`talentgrade`) | MyGrade Learning Pvt Ltd (`mygrade`) |
| --- | --- | --- |
| **Company Identifier** | `talentgrade` | `mygrade` |
| **Short Display Name** | TalentGrade | MyGrade |
| **Supported Locations** | India (`Asia/Kolkata`), Dubai, UAE (`Asia/Dubai`) | India (`Asia/Kolkata`) only |
| **Supported Currencies** | `INR` (₹) and `AED` | Strictly `INR` (₹) enforced across UI, backend, and rules |
| **Brand Accent Identity** | Obsidian `#0B0B0D` and Crimson `#B5121B` | Obsidian and Blue/Slate badge distinction |
| **Cross-Company Administration** | Managed globally by Super Admin | Isolated to own company for delegated Team Leaders |

:::callout-important Dual-Company Financial & Operational Guardrail
MyGrade (`mygrade`) is restricted by application validators, backend payslip checks, and Firestore security rules to **India** work locations and **INR (₹)** currency. Attempting to save an `AED` salary, expense claim, asset purchase cost, or payroll record for a MyGrade employee is rejected automatically with an explicit validation error.
:::

## 1.2 Core Operational Problems Solved

1. **Verifiable Remote & Hybrid Attendance:** Eliminates client-clock spoofing and proxy punching by querying `/api/server-time` for authoritative timestamps while capturing a live front-camera selfie (`CameraCaptureModal`) and high-accuracy GPS coordinates (`latitude`, `longitude`, `accuracy`) for every Punch In and Punch Out.
2. **Audit-Proof Leave & Payroll Math:** Replaces spreadsheet leave tracking and manual Loss-of-Pay (LOP) calculations with idempotent server-computed accrual ledgers (`leaveLedger`), atomic deduction/reversal transactions, and standardized daily-rate LOP math (`Fixed Monthly Gross / Working Days in Month * LOP Days`).
3. **Spark/Starter-Tier Serverless Operation:** Avoids Firebase Cloud Storage billing tiers and service-account IAM dependencies by compressing attachments client-side under Firestore document limits (`~500 KB`) and verifying caller Firebase ID tokens server-side before proxying Firestore REST calls with the user's own Bearer credential.
4. **End-to-End Employee Lifecycle & Asset Accountability:** Links employee onboarding checklists, mandatory onboarding document uploads, IT asset custody acknowledgments (`assetAssignments`), exit asset return tracking, and HR clearance overrides into one traceable system with append-only `auditLogs`.

## 1.3 Verified Module Coverage Summary

As verified in the source codebase (`src/components/AppShell.tsx` and `src/App.tsx`), the portal exposes **16 routed navigation pages** plus global background services (Notifications Bell, Availability Status Popover, Celebration Wishes, Hourly Water Reminder, Smart Attendance Web Push, and PWA Install).

:::callout-warning Verified Package Note: Workplace Chat (`@ethora/chat-component`)
Inspection of `package.json` confirms that `@ethora/chat-component` (`^26.12.2`) is listed as an installed dependency, **however**, zero TypeScript/React imports, API routes, Ethora provisioning handlers, or a `"Workplace Chat"` sidebar entry exist in the active application source code (`src/components/AppShell.tsx`, `src/App.tsx`, `server/app.ts`). Workplace Chat is therefore documented transparently as **not currently implemented in the live HRMS**.
:::

# 2. Technology Stack & System Architecture

TalentGrade Workforce combines a TypeScript React 19 Single Page Application with a hybrid Express 4 API tier capable of running both on a persistent Node.js server (`server.ts`, port `3000`) and as Vercel Serverless Functions (`api/index.ts`, `api/server-time.ts`, `api/payslips/pdf.ts`), backed by Firebase Authentication and Cloud Firestore.

[[DIAGRAM:arch_system]]

## 2.1 Complete Technology Matrix

| Architectural Layer | Verified Technologies & Libraries | Role in TalentGrade Workforce |
| --- | --- | --- |
| **Frontend UI** | React `19.0.1`, TypeScript, Vite `8.3.0`, Tailwind CSS `v4.3.3` | Responsive multi-module workspace supporting light/dark modes (`ThemeContext`), desktop sidebar + mobile bottom navigation bar, and safe-area iOS/Android modals. |
| **Icons & Motion** | `lucide-react` (`^0.546.0`), `motion` (`^12.23.24`) | Crisp vector iconography across 16 pages and subtle page/modal transitions. |
| **PWA & Offline Shell** | `vite-plugin-pwa` (`^2.0.0`), Workbox, `/public/sw-push.js` | Standalone mobile/desktop installation (`TalentGrade Workforce Portal`), offline shell precaching (`navigateFallbackDenylist: [/^\/api\//]`), and background Web Push click deep-linking (`/?page=attendance`). |
| **Authentication** | Firebase Authentication (`firebase ^13.4.0` client, `firebase-admin ^13.10.0` token check) | Google OAuth popup sign-in, Super-Admin-provisioned Email/Password authentication, and password reset emails (`authPersistenceReady`). Anonymous login is blocked across app and rules. |
| **Primary Database** | Cloud Firestore (`firebase-applet-config.json` named database) | 32 collections protected by `2,648` lines of schema-validated security rules (`firestore.rules`) and indexed via `firestore.indexes.json`. |
| **Backend API Tier** | Express `4.21.2`, `express-rate-limit` (`120 req/min/IP`), `pdfkit` (`^0.21.0`), `web-push` (`^4.0.0`) | Serves `/api/server-time`, `/api/payslips/pdf`, `/api/leave/accrual/compute`, `/api/attendance/regularization/*`, `/api/availability/validate`, `/api/celebrations/evaluate`, `/api/surveys/analytics`, `/api/attendance-photos/*`, and `/api/reminders/*` / `/api/push/*`. |
| **Font Typography** | `/fonts/NotoSans-Regular.ttf`, `/fonts/NotoSans-Bold.ttf` | Bundled into Vercel API functions (`vercel.json` `includeFiles`) for crisp Unicode PDF payslips including the Indian Rupee (`₹`) glyph. |
| **Browser-Local Tools** | `window.localStorage`, Web Audio API (`AudioContext`), Notification API | Powers **My Notes** (`talentgrade_personal_notes_v1`) and **Hourly Water Reminder** (`talentgrade_water_reminder_prefs_v1_{userKey}`) with zero cloud persistence. |

## 2.2 Dual Deployment Topology: Node Server vs. Vercel Serverless

The repository supports two execution modes sharing the exact Express application factory `createApiApp()` from `server/app.ts`:

1. **Vercel Production Hosting (`vercel.json`):** Static Vite bundle served from `dist/`. Requests to `/api/server-time` and `/api/payslips/pdf` invoke dedicated serverless entrypoints (`api/server-time.ts` and `api/payslips/pdf.ts`), while all other `/api/*` routes rewrite to `/api/index?__path=/api/$1`. Non-API routes rewrite to `/index.html` for SPA routing.
2. **Node.js Server (`server.ts`):** Runs Express on `0.0.0.0:3000`, mounts Vite middleware in development (`vite.middlewares`) or static `dist/` in production, and initializes the background 30-second `SmartAttendanceReminderService` polling timer.

:::callout-warning Operational Distinction: Smart Reminder Background Scheduler
In persistent Node execution (`npm start` via `server.ts`), `SmartAttendanceReminderService.startScheduler(30_000)` evaluates due Punch-In/Punch-Out reminders every 30 seconds and persists state in `.data/reminder-state.json`. Under stateless Vercel serverless execution (`VERCEL` environment), state writes fall back to ephemeral `/tmp/talentgrade-data` and background intervals do not run between invocations; administrators must either deploy `server.ts` on an always-on host or trigger `POST /api/reminders/run-now` externally if relying on serverless hosting.
:::

# 3. Authentication, Access Control & Dual-Company Security

## 3.1 Authentication Methods & Public Signup Restriction

TalentGrade Workforce is a **closed internal organizational portal**. Public self-registration is explicitly disabled in both the UI (`LoginView.tsx`) and Firestore rules (`firestore.rules`). Employees gain access only after a Super Admin provisions their profile in the Employees module or matches their verified corporate email.

[[SCREENSHOT:01_login_desktop.png|Figure 3.1: Live TalentGrade Workforce Portal sign-in view captured at 1440×900 desktop resolution from https://attendance.talentgradehr.com, displaying corporate workspace branding, Google Workspace SSO button, and closed-registration notice.]]

[[SCREENSHOT_PAIR:02_login_email_form_desktop.png|Figure 3.2: Expanded Work Email & Password sign-in form with inline Forgot Password toggle.|03_login_mobile.png|Figure 3.3: Responsive mobile layout (390×844) with single-column touch targets.]]

### Session Resolution Sequence (`AuthContext.tsx` & `hrService.ts`)

1. **Identity Provider Sign-In:** User authenticates via **Sign in with Company Google Account** (`signInWithPopup`) or **Work Email & Password** (`signInWithEmailAndPassword`). Users requiring a password reset can request a reset link via `sendPasswordResetEmail`.
2. **Failed Login & Auth Error Handling (`authErrors.ts`):** Maps Firebase error codes to user-safe remediation notices without leaking internal stack traces. If an account uses Google SSO only, password-login attempts inspect `fetchSignInMethodsForEmail` to guide the user back to Google sign-in.
3. **Bootstrapped Super Admin (`enquiry.revivo@gmail.com`):** Upon first sign-in by verified email `enquiry.revivo@gmail.com`, `bootstrapCompanyAndAdmin()` automatically provisions `companySettings/main`, 4 default departments (`Engineering`, `Operations`, `People & Finance`, `Sales & Growth`), `employees/emp_super_admin`, and `roles/{uid}` if missing.
4. **UID Linking & Active Status Enforcement:** For all other users, `resolveEmployeeSession()` checks `roles/{uid}`, verifies active status (`status === 'Active'`), or links a pre-provisioned employee document matched by verified email (`email.toLowerCase()`). Inactive, Resigned, or Terminated employees are signed out immediately with a descriptive message.
5. **Unauthenticated Route Gate Verification:** Verified live against `https://attendance.talentgradehr.com/?page=employees` — deep-linking directly to protected views while signed out immediately gates to `LoginView` and exposes zero protected records.

## 3.2 Three-Tier Role Hierarchy & 11 Team Leader Permission Flags

Every active employee holds exactly one `UserRole` (`super_admin`, `team_leader`, or `employee`) stored both on `employees/{id}` and mirrored in `roles/{uid}` for fast, tamper-resistant security rule evaluation.

[[DIAGRAM:rbac_companies]]

| Permission Flag (`teamLeaderPermissions`) | Default | Module Controlled | Scope When Enabled for `team_leader` (Own Company Only) |
| --- | --- | --- | --- |
| `canViewAllEmployees` | `false` | Employees / Attendance / Availability | View all active/inactive directory employees within assigned company instead of direct reports only. |
| `canEditAttendance` | `false` | Attendance | Directly adjust shift punch times/status with mandatory edit note and audit log. |
| `canApproveCorrections` | `false` | Attendance Regularization | Review, approve, or reject team attendance regularizations (self-approval blocked). |
| `canApproveLeaves` | `false` | Leaves | Approve, reject, or cancel approved leaves for employees (self-approval blocked). |
| `canViewSalary` | `false` | Employees / Payroll / Reports | View employee salary structures, payroll history, and payroll reports (read-only/own company); cannot modify salary or run payroll. |
| `canApproveExpenses` | `false` | Expenses | Approve, reject, or settle expense claims inside assigned company (self-approval blocked). |
| `canManageAssets` | `false` | Assets | Register, edit, assign, transfer, return, and bulk-import company assets inside assigned company. |
| `canManageSurveys` | `false` | Surveys | Create, publish, close, and view HR Insights for surveys scoped to own company. |
| `canManageLifecycle` | `false` | Lifecycle | Initiate onboarding/offboarding, assign/complete checklists, and verify uploaded documents. |
| `canManagePromotions` | `false` | Promotions | Submit/review promotions & salary revisions according to configurable workflow stages. |
| `canPostAnnouncements` | `false` | Announcements | Publish, schedule, pin, edit, and delete company announcements within assigned company. |

## 3.3 Full Sidebar Visibility & Route Matrix

| Sidebar Label (`AppShell.tsx`) | Route (`?page=`) | `super_admin` | `team_leader` | `employee` |
| --- | --- | --- | --- | --- |
| **Dashboard** | `dashboard` | Full Workspace | Team + Self | Self-Service |
| **Attendance** | `attendance` | Full + Reg Badge | Self/Team + Optional Review | Self Punch + Reg. |
| **Team Availability** | `availability` | Cross-Company | Filtered Company/Team | Company Directory |
| **Leaves** | `leaves` | Full + Accrual Sync | Self + Optional Approvals | Apply/Cancel Self |
| **Employees** | `employees` | Full CRUD + Provision | Read Directory (Scoped) | Hidden (Redirects) |
| **Expenses** | `expenses` | Cross-Co Approval & Pay | Self + Optional Co. Review | Submit/Edit Pending |
| **Assets** | `assets` | Cross-Co Registry + CSV | Self or Co. Registry (Flag) | "My Assets" Receipt |
| **Lifecycle** | `lifecycle` | Full Onboarding/Exit | Self or Co. Lifecycle (Flag) | "My Hub" Tasks/Docs |
| **Surveys** | `surveys` | Create + Global Insights | Take + Optional Co. Insights | Take + My Drafts |
| **Promotions** | `promotions` | Approve & Activate Ledger | View/Submit/Review Stage | Hidden (Redirects) |
| **Payroll** / **Payslips** | `payroll` | Full Run, LOP, Salaries | "Payslips" (+ Co. Read if Flag) | "Payslips" Published |
| **Announcements** | `announcements` | Publish/Pin Cross-Co | Feed + Optional Co. Post | Feed + Emoji React |
| **Celebrations** | `celebrations` | Full Feed + Wishes | Full Feed + Wishes | Full Feed + Wishes |
| **My Notes** | `notes` | Private Local Browser | Private Local Browser | Private Local Browser |
| **Reports** | `reports` | All 4 Categories + CSV | Scoped Reports (No Salary*) | Hidden (Redirects) |
| **Settings** / **Preferences** | `settings` | Full 9-Tab Config Suite | "Preferences" (Self Only) | "Preferences" Only |

*\*Note: Team Leaders see Payroll Reports only when `canViewSalary` is enabled by the Super Admin.*
