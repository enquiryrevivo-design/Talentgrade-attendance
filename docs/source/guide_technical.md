# 1. Technical Architecture & Runtime Topology

**TalentGrade Workforce – HRMS** is a TypeScript full-stack web application built on **React 19 + Vite 8 + Tailwind CSS v4** paired with an **Express 4 API server** (`server/app.ts`), **Firebase Authentication**, and **Cloud Firestore** (`2,648` lines of security rules).

[[DIAGRAM:arch_system]]

## 1.1 Dual Execution Environments (`server.ts` & Vercel `/api/*`)

The backend factory `createApiApp()` (`server/app.ts`) runs identically in two hosting modes:

| Execution Mode | Entrypoint | Routing & Middleware | Background Scheduler (`SmartAttendanceReminderService`) |
| --- | --- | --- | --- |
| **Persistent Node Server** | `server.ts` (`npm run dev` / `npm start`) | Listens on `0.0.0.0:3000`; mounts Vite dev middleware or serves `dist/` static SPA + Express `/api/*` routes. | Starts `setInterval(..., 30_000)` on boot; persists VAPID keys & push state in `.data/reminder-state.json`. |
| **Vercel Serverless** | `api/index.ts`, `api/server-time.ts`, `api/payslips/pdf.ts` (`vercel.json`) | `api/server-time` and `api/payslips/pdf` deploy as dedicated functions (`includeFiles: {fonts/**,firebase-applet-config.json}`); remaining `/api/*` rewrite via `api/index.ts?__path=`. | Stateless invocation mode (`/tmp/talentgrade-data`); `setInterval` does not persist between cold starts—requires manual `/api/reminders/run-now` or external cron/Node host. |

## 1.2 Starter/Spark-Tier Firebase Auth + Firestore REST Pattern

To remain compatible with Firebase Spark/Starter tier environments **without storing GCP IAM service-account private keys in Vercel env vars**:

1. `firebase-admin/app` + `firebase-admin/auth` initializes solely with `projectId` (from `FIREBASE_PROJECT_ID` or `firebase-applet-config.json`) to cryptographically verify incoming `Authorization: Bearer <ID_TOKEN>` JWTs via Google's public JWKS certificates.
2. Express routes requiring server-side Firestore reads/writes (`server/payslipHandler.ts`, `server/app.ts` `/api/surveys/analytics`, `server/attendanceRetention.ts`) forward the caller's own verified Bearer token directly to Cloud Firestore REST API v1 (`https://firestore.googleapis.com/v1/projects/{projectId}/databases/{databaseId}/documents/...`).
3. Consequently, **every backend Firestore read/write continues to obey `firestore.rules`** for the authenticated caller, eliminating admin-key privilege escalation risks.

# 2. Complete Backend API Reference (`server/app.ts`)

All `/api/*` routes enforce `express-rate-limit` (`120` requests/minute/IP, `trust proxy: 1`), `express.json({ limit: '5mb' })`, and `requireAuth` (rejecting anonymous Firebase providers with `HTTP 403`).

| Endpoint | Method | Role Gate | Purpose & Key Contract |
| --- | --- | --- | --- |
| `/api/server-time` | `GET` | Any Active Auth | Query `?tz=IANA`; returns `{ iso, epochMs, timezone, localDate, localHHmm, localMinutesOfDay }` with `no-store` headers. Also served standalone in `api/server-time.ts`. |
| `/api/leave/accrual/compute` | `POST` | Any Active Auth | Accepts `{ employees, policy, existingLedger, approvedLeaves, actor, isNewEmployeeInit }`; executes `computeEmployeeLeaveAccrualPlan` using authoritative server clock. |
| `/api/celebrations/evaluate` | `POST` | Any Active Auth | Evaluates `celebrationProfiles` in company timezone across `[lookbackDays..lookaheadDays]`. |
| `/api/attendance/regularization/validate` | `POST` | Any Active Auth | Validates target `date <= todayInTimezone`, `requestType`, `HH:mm` values, and `reason` against authoritative server timezone. |
| `/api/attendance/regularization/compute-approval` | `POST` | Any Active Auth | Recomputes regularized `punchInTime`, `punchOutTime`, `workingMinutes`, `isLate`, `earlyDepartureMinutes`, and final `status`. |
| `/api/availability/validate` | `POST` | Any Active Auth | Validates manual status enum, custom note length (`<=100`), and computes authoritative `expiresAtIso`. |
| `/api/payslips/pdf` | `POST` | `super_admin`, `team_leader` (`canViewSalary` & same co.), or own `Published` | Verifies Firestore record ownership for non-Super-Admins, enforces `MyGrade` INR check, and streams `application/pdf` rendered by `pdfkit` (`server/payslipPdf.ts`) with bundled `NotoSans` TTF fonts. |
| `/api/surveys/analytics` | `POST` | `super_admin` or `team_leader` (`canManageSurveys` & same co.) | Aggregates `surveyResponses` + `surveyParticipation`, enforces `minAnonymityThreshold >= 5`, strips PII on anonymous surveys, and scores sentiment (`computeSurveyAnalyticsReport`). |
| `/api/push/vapid-public-key` | `GET` | Any Active Auth | Returns public VAPID key (private key stays server-side). |
| `/api/push/subscribe` & `/api/push/unsubscribe` | `POST` | Any Active Auth | Registers/deactivates browser `PushManager` endpoint + `p256dh`/`auth` keys. |
| `/api/reminders/sync` & `/api/reminders/preferences` | `POST` | Self / Admin for Company | Syncs shift schedules, attendance, leaves, and reminder opt-ins into `SmartAttendanceReminderService`. |
| `/api/reminders/history` & `/api/reminders/test-self` | `GET` / `POST` | Self (`scope=all` Super Admin) | Retrieves push delivery history (`max 500`) or sends a test Web Push (`TTL: 3600`). |
| `/api/reminders/run-now` | `POST` | `super_admin` only | Immediately evaluates and dispatches due reminders across all active subscriptions. |
| `/api/attendance-photos/retention-status` & `/cleanup` | `GET` / `POST` | `super_admin` only | Summarizes & purges expired (`>30 days`) `attendancePhotos` and `attendance_regularization_photo` `mediaAssets`; patches `punchInPhotoExpired`/`punchOutPhotoExpired` on parent records; writes `attendancePhotoCleanupLogs` + `auditLogs`. |

# 3. Shared Domain Engines Inventory (`/shared/*.ts`)

Pure TypeScript modules under `/shared` guarantee identical business math and validation semantics between React browser code and Express Node/Vercel handlers:

- **`workingHoursEngine.ts` & `workingHoursSchedule.ts`:** Resolves hierarchical schedules (Employee override > Location+Day override e.g. `talentgrade::India` Saturday `09:30–16:00` > Location base > Global default), late grace minutes, early departure minutes, and charts analytics (`daily`, `weekly`, `monthly`).
- **`leaveAccrualEngine.ts`:** Computes monthly `SL`/`CL` accruals (`DEFAULT_LEAVE_POLICY`), `addCalendarMonths` 6-month CL eligibility (`clEligibilityDate`), Jan 1 resets/carry-forwards, deterministic ledger IDs, and migration variance checks.
- **`payrollLop.ts`:** Standardizes `Fixed Monthly Gross = Basic + HRA + Other Allowances`, computes `dailySalaryRate = salary / workingDays`, validates `lopDays <= workingDays`, and prevents duplicate LOP deduction rows.
- **`regularizationEngine.ts`:** Enforces valid date bounds, `HH:mm` format, deterministic lock keys (`makeRegularizationLockId`), and post-approval attendance recalculation.
- **`surveyEngine.ts`:** Defines 10 question types, Pulse Templates (`PULSE_SURVEY_TEMPLATES`), audience filters (`isEmployeeTargetedBySurvey`), deterministic anonymity threshold (`MIN_ANONYMITY_THRESHOLD = 5`), keyword sentiment scoring, and Excel/CSV export structures.
- **`lifecycleEngine.ts`:** Supplies `DEFAULT_ONBOARDING_CHECKLIST`, `DEFAULT_OFFBOARDING_CHECKLIST`, `DEFAULT_ONBOARDING_DOCUMENTS`, overdue detectors, and `evaluateOffboardingClearance`.
- **`promotionRevisionEngine.ts`:** Configurable multi-stage workflow (`team_leader`, `hr_admin`, `super_admin`), increment percentage/amount math, and scheduled effective-date activation check (`shouldActivateRevision`).
- **`attendancePhotoRetention.ts`:** Enforces strict 30-day retention rule (`ATTENDANCE_PHOTO_RETENTION_DAYS = 30`) and `NON_ATTENDANCE_MEDIA_ASSET_TYPE_SET` protection whitelist so receipts, KYC docs, avatars, and logos are never deleted.
- **`companyConfig.ts`, `availabilityEngine.ts`, `celebrationEngine.ts`, `announcementEngine.ts`, `attendanceReminderEngine.ts`:** Company currency/location guardrails, status expiry math, yearless MM-DD birthday evaluation, emoji reaction rules, and reminder scheduling windows.

# 4. Data Model & Firestore Security Architecture

[[DIAGRAM:security_privacy]]

## 4.1 Security Rules Primitives (`firestore.rules` — 2,648 Lines)

Every match block inherits a default-deny root fallback (`allow read, write: if false;`) and strict helper functions:
- `hasAuth()` & `hasVerifiedEmail()`: Rejects unauthenticated and anonymous tokens; requires `email_verified == true` before trusting `token.email` for `isBootstrappedAdmin()` (`enquiry.revivo@gmail.com`) or initial UID linking.
- `isSuperAdmin()`, `isTeamLeader()`, `isActiveEmployee()`: Queries `roles/{request.auth.uid}` checking exact role and `status == 'Active'`.
- `hasLeaderPermission(permKey)`: Reads `companySettings/main.data.teamLeaderPermissions[permKey] == true`.
- **Schema Whitelists (`hasAll` / `hasOnly`):** Every collection validates exact required keys, allowed keys, string byte/character bounds, valid enum memberships, numeric ranges, and `request.time` timestamp integrity.
- **Immutability Locks:** `auditLogs`, `leaveLedger`, `salaryHistory`, `attendancePhotoCleanupLogs`, and `payrollRecords` disallow `delete` (and log collections disallow `update`).

## 4.2 Media Compression & Storage Strategy

TalentGrade intentionally operates with **zero Firebase Cloud Storage buckets**:
1. Images (receipts, profile avatars, asset photos, announcements, KYC docs, regularization proof) are compressed client-side (`compressImageFile` in `hrService.ts`) using HTML5 Canvas scaling/JPEG re-encoding (`<= 500 KB`) or uploaded as compact PDFs (`<= 500 KB`) encoded as base64 `dataUrl` documents in `mediaAssets`.
2. Live attendance punch selfies are captured at `540px` JPEG (`0.72` quality) inside `attendancePhotos` and automatically purged after **30 days**.

# 5. Browser-Local Modules & PWA Internals

## 5.1 Browser-Local Storage Keys (`Zero Cloud Persistence`)

- **My Notes (`src/lib/personalNotesStorage.ts`):** Persists array of `PersonalNote` objects under `localStorage` key `talentgrade_personal_notes_v1`. Uses a `240ms` debounced save loop, schema sanitizer (`sanitizeLoadedNotes`), and full JSON Export/Import (`Merge` or `Replace`).
- **Hourly Water Reminder (`src/lib/waterReminderService.ts` & `waterReminderAudio.ts`):** Persists per-user preferences under `talentgrade_water_reminder_prefs_v1_{userKey}` (interval `15/30/45/60/90/120` mins, muted state, background notification toggle). Synthesizes notification audio directly via Web Audio `AudioContext` (`1046.5 Hz C6 -> 1396.9 Hz F6` sine tones) with zero external audio requests.

## 5.2 PWA & Service Worker (`vite.config.ts` & `public/sw-push.js`)

- `VitePWA` (`registerType: 'autoUpdate'`) generates a Workbox service worker importing `/sw-push.js`, precaching static shell assets (`maxFileSizeToCacheInBytes: 5 MB`) while explicitly excluding `/api/*` (`navigateFallbackDenylist: [/^\/api\//]`).
- `public/sw-push.js` handles incoming `push` events (`showNotification`) and `notificationclick` deep-links, focusing existing windows and posting `{ type: 'NAVIGATE_ATTENDANCE', url: '/?page=attendance&action=punch' }` to `AppRouter`.

# 6. Dependency Audit, Security Observations & Verification

1. **Unused Chat Package (`@ethora/chat-component`):** Present in `package.json` (`^26.12.2`) without any active React imports, UI views, or Ethora backend routes in `src/` or `server/`.
2. **Codebase Verification Baseline:** Live public pages verified via headless Chromium on `https://attendance.talentgradehr.com` confirmed deep-link unauthenticated gating (`/?page=employees` -> `LoginView`) and responsive rendering (`01_login_desktop.png`, `02_login_email_form_desktop.png`, `03_login_mobile.png`). Authenticated view captures remain pending live credentialed session screenshots.
