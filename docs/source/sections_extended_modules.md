# 10. Employee Onboarding & Offboarding Lifecycle (`LifecycleView`)

**Purpose & Scope:** Coordinates structured new-hire onboarding checklists, document collection, IT asset allocation, and controlled employee exit clearance workflows (`/?page=lifecycle`).

- **Roles & Access:**
  - Employees see **"My Hub"** listing only their own onboarding/offboarding tasks and document upload requests.
  - Super Admins and delegated Team Leaders (`canManageLifecycle: true`) access four tabs: **My Hub**, **Onboarding**, **Offboarding & Exit**, and **All Tasks** (scoped to own company for Team Leaders).
- **Onboarding Engine (`DEFAULT_ONBOARDING_CHECKLIST` & `DEFAULT_ONBOARDING_DOCUMENTS`):**
  - Can be initialized manually for any active employee or auto-triggered when provisioning accounts in EmployeesView.
  - Creates an `onboardingRecords/{id}` workflow plus pre-populated tasks (`lifecycleTasks`) across responsible functional roles (`hr`, `it`, `manager`, `admin`, `finance`, `employee`) with priority levels (`Urgent`, `High`, `Medium`, `Low`), due dates, and automatic overdue calculation (`isLifecycleTaskOverdue`).
  - Document Requests (`employeeDocuments`): Supports uploading KYC, Tax, Education, Offer Letter, Experience, and Bank Proof documents (`<= 500 KB` in `mediaAssets` typed `lifecycle_document`). Employees upload files (`Requested` -> `Uploaded`); HR verifies (`Approved` or `Rejected` with remarks).
  - **Inline IT Asset Allocation:** Onboarding managers can assign available company assets directly from the Onboarding detail drawer without switching to the Assets page.
- **Offboarding & Exit Clearance Engine:**
  - Initiated with Last Working Day, Exit Type (`Resignation`, `Termination`, `Retirement`, `Contract End`, `Mutual Separation`), and Final Settlement Status (`Pending`, `In Review`, `Processed`, `Settled`, `On Hold`).
  - Evaluates readiness via `evaluateOffboardingClearance()`, verifying open tasks + unreturned/lost `assetAssignments`.
  - HR/Super Admin may complete exit with an explicit **Override Clearance Modal** (requires non-empty override reason, recorded permanently in `offboardingRecords` and `auditLogs`).

# 11. Anonymous Feedback & Pulse Surveys (`SurveysView`)

**Purpose & Scope:** Enables organizations to run anonymous or named pulse surveys, one-off engagement questionnaires, and recurring team sentiment tracking (`/?page=surveys`).

- **Roles & Tabs:**
  - Employees access **"My Surveys"** (open targeted surveys + draft persistence + submission confirmation).
  - Super Admins and Team Leaders (`canManageSurveys: true`) access **My Surveys**, **Manage Surveys**, **Pulse & Templates**, and **HR Insights**.
- **Question Types & Templates (`shared/surveyEngine.ts`):**
  - Supports **10 question formats**: Single Choice (`multiple_choice` / `single_selection`), Multi-Select (`multiple_selection`), 1–5 Rating (`rating_5`), 1–10 eNPS/Scale (`rating_10`), Star Rating (`star_rating`), Yes/No (`yes_no`), 5-Point Likert Agreement (`likert`), Dropdown (`dropdown`), Short Text (`text_feedback`), and Long Form (`long_form`).
  - Pre-built **Pulse Survey Templates** (`PULSE_SURVEY_TEMPLATES`) and configurable recurring cadences (`One-Time`, `Weekly`, `Biweekly`, `Monthly`, `Quarterly`).
  - **Audience Targeting:** Scope by Company (`all`, `talentgrade`, `mygrade`) and Target (`all`, `departments`, `roles`, `employees`).
  - **Draft Auto-Save (`surveyDrafts/{surveyId}_{uid}`):** Employees can save partial progress privately under owner-only Firestore rules and resume anytime before deadline.

:::callout-important Strict Anonymity Architecture (`surveyParticipation` vs `surveyResponses`)
When `isAnonymous: true`, submitting a survey executes two **unlinked** operations:
1. Writes `{surveyId}_{uid}` to `surveyParticipation` containing **only** completion confirmation (zero answer payload) to prevent duplicate submissions.
2. Writes answer data to `surveyResponses` with a fresh random ID, **stripping `employeeUid`, `employeeId`, `employeeName`, and exact `createdAt`**, retaining only `submittedPeriod` (`YYYY-MM`) and `departmentBucket`.
3. `POST /api/surveys/analytics` refuses to reveal individual breakdowns unless response count meets `minAnonymityThreshold` (enforced server-side as `>= 5`). Text responses are scored via `classifyTextSentiment`.
:::

# 12. Promotions & Salary Revisions (`PromotionsView`)

**Purpose & Scope:** Manages formal role promotions and salary increments through configurable multi-stage approvals, scheduled effective dates, and an immutable salary ledger (`/?page=promotions`).

- **Roles & Access:** Hidden from standard `employee` role (direct route redirects to Dashboard). Visible to `super_admin` and `team_leader` users (`canManagePromotions` unlocks stage approvals; `Settings -> Role Permissions` configures the workflow order).
- **Workflow Architecture (`shared/promotionRevisionEngine.ts`):**
  - Two request types: **`promotion`** (designation/department/role change + optional compensation revision) and **`salary_increment`** (monetary revision keeping designation).
  - Supports configurable workflow steps (`team_leader`, `hr_admin`, `super_admin`) defined in `companySettings.promotionWorkflowConfig`, plus a toggle to **Block Self-Approval**.
  - **State Machine:** `Pending Approval` (advances per stage) -> `Modification Requested` (returns to initiator for revision) -> `Approved - Scheduled` (if `effectiveDate` is in future) -> `Activated` (effective immediately or auto-activated on/after `effectiveDate` via `activateDueSalaryRevisions`), or `Rejected` / `Cancelled`.
- **Immutable Ledger & Company Guards:**
  - Upon activation, updates `employees/{id}` designation/department, updates `employeeSalaries/{id}`, and writes an append-only record to `salaryHistory` (`SalaryHistoryPanel`). Updates/deletes on `salaryHistory` are permanently denied in `firestore.rules`.
  - Enforces MyGrade `INR`-only currency lock throughout salary breakdown previews.

# 13. Payroll Processing, Loss of Pay (LOP) & PDF Payslips (`PayrollView`)

**Purpose & Scope:** Calculates monthly employee earnings, statutory/other deductions, attendance-linked Loss of Pay (LOP), manages Draft -> Finalized -> Published lifecycles, and generates corporate-branded Unicode PDF payslips (`/?page=payroll`).

[[DIAGRAM:payroll_lop]]

## 13.1 Roles & Payslip Access

| Action | `employee` | `team_leader` | `super_admin` |
| --- | --- | --- | --- |
| **Sidebar Label** | `Payslips` | `Payslips` | `Payroll` |
| **View Payslips** | Own **`Published`** slips only | Own `Published` slips (+ Company list if `canViewSalary: true`) | All slips across both companies (all statuses) |
| **Generate / Bulk Generate / Publish** | Denied | Denied | Full authority |
| **Download Server PDF (`/api/payslips/pdf`)** | Own `Published` slips | Own `Published` (+ Co. slips if `canViewSalary`) | Any slip |

## 13.2 Standardized Loss of Pay (LOP) Engine (`shared/payrollLop.ts`)

1. **Monthly Fixed Gross Basis:** Calculated as `Basic Salary + HRA + sum(Other Allowances)` from `employeeSalaries/{id}` (fallback to Payroll form fixed inputs). Variable `Bonus / Incentives` are intentionally excluded from LOP daily-rate denominators.
2. **Working Days Calculation:** Automatically counts the employee's configured `workingDays` within the target calendar month (`1..31`), respecting custom India/Dubai location schedules.
3. **Daily Rate & Calculated LOP:**
   $$\text{Daily Rate} = \frac{\text{Configured Monthly Fixed Gross}}{\text{Working Days in Month}}, \qquad \text{Calculated LOP} = \text{round}_2(\text{Daily Rate} \times \text{LOP Days})$$
4. **Validation & Anti-Duplication Guards (`validateLopInputs`):**
   - Rejects negative LOP days, `lopDays > workingDaysInMonth`, or `lopDays > 0` when `workingDaysInMonth === 0`.
   - Explicitly rejects `Other Deductions` items labeled `"LOP"` or `"Loss of Pay"` to avoid double-deducting alongside the dedicated LOP field.
   - **Manual LOP Override:** Super Admins may override `finalLopAmount`, provided a mandatory `lopAdjustmentReason` is entered and audited.
5. **Lifecycle & Revision Protection:** Bulk generation skips existing `Finalized` or `Published` records so already-closed payrolls are never overwritten accidentally; regenerating refreshes only `Draft` records. Modifying any `Finalized` or `Published` record requires a non-empty `revisionReason` and creates a full before/after audit log.

## 13.3 Server-Side PDF Generation (`server/payslipHandler.ts` & `payslipPdf.ts`)

Clicking **Download PDF** invokes `POST /api/payslips/pdf` with the user's Firebase ID Bearer token. For non-Super-Admin callers, the server independently loads the `payrollRecords/{id}` document from Firestore REST to prevent payload tampering, enforces MyGrade `INR`-only currency rules, embeds the company's customized logo (`logoAssetId`), and renders an A4 payslip using `pdfkit` with embedded `NotoSans-Regular.ttf` and `NotoSans-Bold.ttf` fonts so Indian Rupee (`₹`) glyphs never corrupt into missing boxes.

# 14. Company Announcements & Reactions (`AnnouncementsView`)

**Purpose & Scope:** One-way organizational broadcast center for company notices, HR policies, holiday updates, and leadership messages (`/?page=announcements`).

- **Roles & Permissions:** All employees read targeted published notices and toggle emoji reactions. Super Admins and delegated Team Leaders (`canPostAnnouncements: true`) publish, schedule, pin, edit, and delete announcements (`companyAnnouncements`). Team Leaders are restricted to their own company.
- **Categories & Targeting:** 9 structured categories (Company News, HR Policy, Holidays, Events, IT/Security, Operations, Benefits, Culture, Urgent). Audience targets `all_company`, `departments`, `teams`, or `employees` across company scopes (`all`, `talentgrade`, `mygrade`).
- **Scheduling, Expiry & Media:** Supports immediate publishing or future `publishAtIso`, optional `expiryDate`, top pinning (`isPinned`), banner image (`<= 500 KB`), and attachment PDF/image.
- **Strict Single-Emoji Reactions & Read Receipts:** Free-text comment replies are intentionally excluded. Employees select at most one emoji per post from the curated palette (`👍`, `❤️`, `😂`, `🎉`, `👏`, `😮`, `🙏`) stored in `announcementReactions/{annId}_{uid}`. Viewing an announcement automatically records an idempotent read receipt (`announcementViews/{annId}_{uid}`) powering engagement analytics for publishers.

# 15. Team Celebrations & Milestone Wishes (`CelebrationsView`)

**Purpose & Scope:** Tracks employee birthdays and work anniversaries in a privacy-preserving feed with interactive celebration wishes (`/?page=celebrations`).

- **Privacy-Safe Architecture:** `celebrationProfiles/{empId}` stores `birthMonth` and `birthDay` (`MM-DD`) **without exposing birth year or age**, alongside `joiningDate` for tenure anniversary milestones (`1 Year`, `5 Years`, etc.). Evaluated server-side via `POST /api/celebrations/evaluate` using company timezone and configured lookahead (`1–30` days).
- **4 Interactive Views:** **Upcoming 30 Days**, **Calendar View**, **List View**, and **Celebration Feed**. Global popup notifications (`CelebrationWishModal`) and Dashboard `CelebrationsWidget` encourage colleagues to send wishes (`celebrationWishes`) when enabled in Settings.
- **Visibility Controls:** Respects `celebrationSettings.visibilityScope` (`all_active`, `department`, `leaders_only`) and feature toggles (`showBirthdays`, `showWorkAnniversaries`, `allowWishes`).

# 16. Browser-Local Tools: My Notes & Hourly Water Reminder

:::callout-important 100% Frontend Browser-Local Isolation Guarantee
Both **My Notes** and the **Hourly Water Reminder** store all state **strictly inside the employee's local browser (`window.localStorage`)**. Zero notes, hydration preferences, audio files, or activity events are ever transmitted to Firebase Firestore, Express APIs, or any external third-party server.
:::

## 16.1 Personal Sticky Notes (`MyNotesView` & `personalNotesStorage.ts`)

- **Navigation:** Sidebar item **"My Notes"** (`/?page=notes`) available to all signed-in roles (`super_admin`, `team_leader`, `employee`).
- **Capabilities:**
  - Create, search (live keyword filtering across title & body), sort (`Recently Edited` or `Recently Created`), switch between **Grid View** and **List View**, and pin/unpin notes into a dedicated **Pinned Notes** section above **All Notes**.
  - Choose from **6 sticky-note color themes** (`yellow`, `blue`, `green`, `pink`, `purple`, `grey`) styled smoothly in both Light and Dark themes.
  - **Debounced Auto-Save (`240ms`):** Eliminates manual Save buttons while showing live `Saving...` -> `Saved` status plus created/edited timestamps.
  - **Storage Key & Portability (`talentgrade_personal_notes_v1`):** Includes one-click **Export JSON** backup, **Import JSON** (`Merge` or `Replace` confirmation modal), **Clean Empty Notes**, and an automatic **Corrupted Storage Recovery** banner if browser storage was externally altered.

## 16.2 Hourly Water Reminder (`WaterReminderProvider`, `WaterReminderPopup` & `WaterReminderPreferencesCard`)

- **Company-Wide Scope:** Automatically active for all authenticated employees across TalentGrade and MyGrade immediately after login.
- **Interactive Popup Behavior:** Appears in the bottom-right corner every `60` minutes by default (configurable in `Preferences` / `Settings` to `15`, `30`, `45`, `60`, `90`, or `120` minutes). Displays a custom water-glass SVG illustration, headline `"Time to drink some water! Stay hydrated 💧"`, subtitle `"Take a quick sip and keep yourself refreshed."`, `"Done, Thanks!"` action button, mute/unmute button, and a **15-second auto-dismiss countdown progress bar**.
- **Built-In Web Audio Notification (`waterReminderAudio.ts`):** Uses the browser's native Web Audio API (`AudioContext`) to synthesize a gentle two-tone chime (`C6` 1046.5 Hz -> `F6` 1396.9 Hz sine envelope) with zero external audio URL dependencies. Unlocks audio automatically on the user's first `pointerdown` or `keydown` interaction to respect browser autoplay policies.
- **Preferences Storage (`talentgrade_water_reminder_prefs_v1_{userKey}`):** Allows employees to enable/disable reminders, pick interval frequency, mute chime sound, enable optional background browser notifications when the portal tab is hidden, and trigger a **Test Popup & Chime** button anytime.

# 17. Workforce Reports, Global Settings & Smart Push Reminders

## 17.1 Workforce Reports (`ReportsView`)

Available to `super_admin` and `team_leader` (`/?page=reports`), organized into 4 analytical tabs with date-range, company, and department filters plus one-click CSV download (`exportToCsv`):

1. **Attendance Reports:** Monthly Matrix, Daily Attendance Log, Employee Summary, Late Arrivals, Absenteeism, Half-Day Shifts, and Incomplete Attendance. Also embeds interactive per-employee `WorkingHoursAnalytics` (Daily/Weekly/Monthly bar charts and average/min/max duration metrics).
2. **Leave Reports:** Leave Application History, Current SL/CL/CF Balances Snapshot, and Yearly Accrual/Consumption Summary.
3. **Employee Roster:** Active/Resigned/Terminated directory export with company, location, timezone, manager, and custom shift schedule metadata.
4. **Payroll Summary Reports:** Restricted strictly to `super_admin` or `team_leader` with `canViewSalary: true`; separates `INR` and `AED` totals accurately and surfaces LOP deductions.

## 17.2 Global Settings & Preferences (`SettingsView`)

- **For Employees & Team Leaders (`Preferences`):** Displays effective working hours/days schedule summary, **Smart Attendance Push Notification Preferences** (`SmartAttendanceRemindersCard`), **Hourly Water Reminder Settings** (`WaterReminderPreferencesCard`), and **Install Desktop/Mobile App (`PWAInstallButton`)**.
- **For Super Admins (`Settings` — 9 Configuration Tabs):**
  1. **Company Profile:** Legal entity names, addresses, tax IDs, uploaded brand logos (`mediaAssets`), and currency policies for TalentGrade (`INR`/`AED`) and MyGrade (`INR` only).
  2. **Default Working Rules:** Multi-location schedules (`talentgrade::India`, `mygrade::India`, `talentgrade::Dubai, UAE`), per-day weekday overrides (e.g., India Saturday `09:30–16:00` with `390` expected minutes), grace periods, half/full-day thresholds, official Holidays list, and `leavePolicy` (SL/CL accrual rates, 6-month CL waiting period, carry-forward caps).
  3. **Attendance Photo Retention (`AttendancePhotoRetentionPanel`):** Inspect live counts & MB usage of `attendancePhotos` and `attendance_regularization_photo` assets, view cutoff timestamp (`now - 30 days`), trigger manual cleanup, and audit recent `attendancePhotoCleanupLogs`.
  4. **Smart Attendance Reminders (`AdminSmartRemindersPanel`):** Toggle master reminders (`Punch-In Delay Grace`, `Missing Punch-Out Delay`, `Excluded Weekends/Holidays`, `Push Notification Content`), view active browser subscriptions across workforce, send self-test push, or click **Run Evaluation Cycle Now** (`/api/reminders/run-now`).
  5. **My Notification Devices:** Manage active browser subscriptions (`Endpoint`, `Device Label`, `Status`) and send test pushes (`POST /api/reminders/test-self`).
  6. **Celebrations:** Configure birthday/anniversary visibility, `1–30` day window, company timezone, and celebration wish toggles.
  7. **Role Permissions:** Toggle all **11 Team Leader Permission Flags** + build the ordered **Promotion & Salary Revision Approval Workflow**.
  8. **Departments:** Create and delete organization departments (`Engineering`, `Operations`, `People & Finance`, `Sales & Growth`, etc.).
  9. **Audit Logs:** Read-only filterable feed of the latest 200 immutable system actions (`auditLogs`) showing Actor, Action Code, Entity, Before/After snapshots, and Summary.
