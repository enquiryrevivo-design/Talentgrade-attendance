# 1. Administrator Overview & Portal Bootstrap

This Administrator Manual is designed for **Super Admins** (global multi-company authority across TalentGrade HR Services Pvt Ltd and MyGrade Learning Pvt Ltd) and **Delegated Team Leaders** granted specific operational privileges via `Settings -> Role Permissions`.

[[DIAGRAM:rbac_companies]]

## 1.1 First-Time Super Admin Bootstrap & Sign-In

1. Open `https://attendance.talentgradehr.com` and click **Sign in with Company Google Account** using the bootstrapped administrator account (`enquiry.revivo@gmail.com`).
2. On first verified Google Sign-In, `bootstrapCompanyAndAdmin()` automatically provisions:
   - `companySettings/main` with default India/Dubai schedules and leave policies
   - 4 default departments: `Engineering`, `Operations`, `People & Finance`, `Sales & Growth`
   - `employees/emp_super_admin` (`EMP-001`) and authoritative role entry `roles/{uid}`
3. Additional Super Admins or Team Leaders can be promoted only by an existing Super Admin in the **Employees** directory.

[[SCREENSHOT:01_login_desktop.png|Figure 1.1: Administrator sign-in entrypoint at https://attendance.talentgradehr.com (Google Workspace SSO or Super-Admin-provisioned Email/Password).]]

# 2. Global Configuration (`SettingsView` — 9 Tabs)

Super Admins access all 9 governance tabs under `Settings` (`/?page=settings`). Delegated Team Leaders and standard Employees see only personal `Preferences`.

| Settings Tab | Administrative Responsibilities |
| --- | --- |
| **Company Profile** | Configure legal names, registered addresses, tax IDs, phone/email/website, uploaded brand logos (`<= 500 KB`), and currency rules for **TalentGrade** (`INR`/`AED`) and **MyGrade** (`INR` strictly locked). |
| **Default Working Rules** | Set default shift timings (`09:30–18:30`), grace minutes (`15`), half-day (`4h`) & full-day (`8h`) thresholds, location schedules (`talentgrade::India`, `mygrade::India`, `talentgrade::Dubai, UAE`), Saturday half-shift rules (`09:30–16:00`), holidays, and `leavePolicy` (`SL` `1/mo` reset Jan 1; `CL` `1/mo` after `6` months). |
| **Attendance Photo Retention** | Inspect current `attendancePhotos` + regularization evidence count and storage bytes, review 30-day cutoff date, trigger immediate **Run 30-Day Cleanup Now**, and audit recent cleanup logs (`attendancePhotoCleanupLogs`). |
| **Smart Attendance Reminders** | Toggle Web Push reminder automation, customize Punch-In grace delay & Missing Punch-Out delays, monitor subscribed employee/device coverage, and click **Run Evaluation Cycle Now** (`POST /api/reminders/run-now`). |
| **My Notification Devices** | Subscribe/unsubscribe the current admin browser and run **Send Test Push** (`POST /api/reminders/test-self`). |
| **Celebrations** | Enable/disable Birthday & Anniversary tracking, set visibility (`all_active`, `department`, `leaders_only`), configure upcoming lookahead (`1–30` days), and toggle interactive peer wishes. |
| **Role Permissions** | Toggle all **11 Team Leader Permission Flags** and configure ordered approval stages (`team_leader`, `hr_admin`, `super_admin`) + self-approval block for **Promotions & Salary Revisions**. |
| **Departments** | Add or delete corporate departments (`Engineering`, `Operations`, `People & Finance`, `Sales & Growth`, etc.). |
| **Audit Logs** | Read-only immutable log viewer showing recent actions, actor names/roles, timestamps, before/after diffs, and operational summaries. |

# 3. Employee Provisioning & Compensation Management

## 3.1 Creating New Employee Accounts (`Employees -> Add Employee`)

1. Click **Add Employee** (`EmployeesView`).
2. Enter Employee Code (must be unique), Full Name, Corporate Email, Phone, Role (`employee`, `team_leader`, or `super_admin`), Company (`talentgrade` or `mygrade`), Department, Designation, Manager, Joining Date (`YYYY-MM-DD`), and Location (`India` or `Dubai, UAE`).
3. **Authentication Provisioning:** Supply an initial temporary password (`createUserWithEmailAndPassword` executes cleanly on a secondary Firebase Auth instance so your Super Admin session stays logged in) or leave for verified Google SSO linking on first sign-in.
4. **Shift Overrides & Opening Quotas:** Optionally customize employee-specific working hours/working days and initial Sick/Casual leave balances. Confirming automatically creates an Onboarding Workflow + default checklists if enabled.

:::callout-important Company Isolation Guardrail for Delegated Team Leaders
Even when all 11 Team Leader flags are enabled, Team Leaders are strictly confined by both UI filters and `firestore.rules` to employees, expenses, assets, lifecycle tasks, announcements, and surveys within their **own assigned company** (`talentgrade` OR `mygrade`). Only `super_admin` operates across both entities.
:::

## 3.2 Managing Confidential Salary Configurations

1. Open an employee row -> **Configure Salary** (`employeeSalaries/{empId}`).
2. Set `Currency` (`INR` or `AED` for TalentGrade; locked to `INR` for MyGrade), **Basic Salary**, **HRA**, customizable **Other Allowances** (automatically included in Fixed Monthly Gross for LOP), **Default Bonus** (excluded from LOP denominator), **Professional Tax**, and **Recurring Deductions**.
3. Save changes—every compensation update records a redacted metadata audit event without exposing figures in general notifications.

# 4. Attendance Governance, Regularizations & Photo Audits

[[DIAGRAM:attendance_flow]]

## 4.1 Daily Review & Attendance Photo Modal

- Open **Attendance** (`/?page=attendance`) to monitor live daily punch status, late arrivals, early departures, and incomplete shifts.
- Click the **Camera/Photo** icon on any attendance row to inspect side-by-side **Punch-In** and **Punch-Out** live selfies inside the viewport-locked `AttendancePhotoModal`. Super Admins can manually delete retained photos if requested; photos older than 30 days display retention expiry notices automatically.

## 4.2 Approving Attendance Regularizations

1. A crimson badge next to **Attendance** in the sidebar displays pending regularization count.
2. Open **Regularizations** tab -> inspect original vs. requested times and any attached proof image/PDF (`<= 500 KB`).
3. Click **Approve** (triggers `/api/attendance/regularization/compute-approval`, updates `attendanceRecords` atomically, deletes `regularizationLocks`, and notifies the employee) or **Reject** with a mandatory review note.
4. Direct manual edits (**Edit Attendance**) are permitted only for `super_admin` or `team_leader` with `canEditAttendance: true` and require a recorded note.

# 5. Leave Policy Sync, Reconciliation & Approvals

1. **Reviewing Leave Requests (`Leaves -> Team Requests`):** Approve or reject pending `SL`, `CL`, or `LWP` requests. Team Leaders (`canApproveLeaves`) cannot approve their own requests. Approvals atomically deduct balance, append to `leaveLedger`, and write `Leave` records into `attendanceRecords`. Cancelling an already-approved leave restores the balance via a `leave_reversal` ledger entry.
2. **Monthly Accrual Sync (`Sync Monthly Accruals`):** Click the server sync button in `LeavesView` (`POST /api/leave/accrual/compute`). Reviews every active employee's `joiningDate`, 6-month `clEligibilityDate`, Jan 1 SL resets, CL carry-forwards, and posts idempotent monthly credits without duplicating entries.
3. **Migration Variance Resolution & Adjustments:** Employees flagged `Needs Migration Review` display policy-expected vs. stored balances so Super Admins can reconcile legacy opening balances cleanly (`migration_baseline`) or apply `admin_adjustment` credits/debits with mandatory reasons.

# 6. Payroll Processing, LOP Overrides & Publishing

[[DIAGRAM:payroll_lop]]

## 6.1 Monthly Payroll Run SOP (`PayrollView`)

1. Select **Target Month (`YYYY-MM`)** and optional **Company Filter** (`All`, `TalentGrade`, `MyGrade`).
2. Click **Bulk Generate Payroll** (`Draft` or `Finalized`). The engine scans all active salaried employees, skips existing `Finalized`/`Published` slips (preserving finalized runs), counts employee-specific working days, pulls attendance Present/Late & Leave counts, and applies the **Standardized LOP Formula** (`Fixed Monthly Gross / Working Days * LOP Days`).
3. To review or adjust individual LOP days/amounts, open **Edit Payslip**:
   - Adjust `LOP Days` to auto-recompute `Calculated LOP`.
   - To manually override `Final LOP Amount`, toggle Manual LOP Adjustment and provide a mandatory **LOP Adjustment Reason**.
   - Never add duplicate `"LOP"` rows under Other Deductions (blocked automatically).
4. **Finalize & Publish:** Transition status from `Draft` -> `Finalized` -> `Published`. Only `Published` payslips appear in employees' `Payslips` view (`POST /api/payslips/pdf`). Modifying any `Finalized`/`Published` record requires a mandatory **Revision Reason**.

# 7. Expenses, Assets, Lifecycle, Surveys, Promotions & Announcements

| Module | Primary Administrator / Delegated Leader Actions |
| --- | --- |
| **Expenses (`/?page=expenses`)** | Review `Pending` claims (`canApproveExpenses`), inspect mandatory receipt image/PDF, **Approve** or **Reject** (comment required), then **Mark Paid** with Payment Reference (UTR/Transfer ID). Export CSV ledgers separated by `INR` and `AED`. |
| **Assets (`/?page=assets`)** | Register assets as **Available** or **Already Assigned** (`canManageAssets`), upload CSV batches using **Bulk Import CSV** + template, transfer custody between same-company active employees, process returns, and monitor **Exit Clearance** for separating staff. |
| **Lifecycle (`/?page=lifecycle`)** | Launch Onboarding (`onb_...`) or Offboarding (`off_...`) workflows (`canManageLifecycle`), assign cross-functional tasks (`hr`, `it`, `manager`, `finance`), verify uploaded employee KYC/tax docs, allocate/return assets inline, and grant audited **Exit Clearance Overrides** when needed. |
| **Surveys (`/?page=surveys`)** | Create/schedule surveys (`canManageSurveys`) or clone Pulse Templates, publish to target companies/departments, and open **HR Insights** (`/api/surveys/analytics`, enforcing `>= 5` responses on anonymous surveys) + export Excel/CSV analytics. |
| **Promotions (`/?page=promotions`)** | Submit `promotion` or `salary_increment` requests (`canManagePromotions`), advance multi-stage approvals or request modifications, and trigger/review scheduled `effectiveDate` activations recorded in immutable `salaryHistory`. |
| **Announcements (`/?page=announcements`)** | Draft, schedule (`publishAtIso`), set expiry, pin high-priority notices (`canPostAnnouncements`), target all-company/departments/teams, and inspect unique read receipts (`announcementViews`) & emoji reaction counts. |

# 8. Administrative Reference & Pending Screenshots

- **Remember Push Scheduler Hosting:** Automated 30-second background push sweeps require persistent Node execution (`npm start` via `server.ts`). On Vercel serverless hosting, use **Settings -> Smart Attendance Reminders -> Run Evaluation Cycle Now** or schedule an authenticated external cron trigger.
- **Pending Admin Screenshots:** Live production capture at `https://attendance.talentgradehr.com` verified login and unauthenticated RBAC gating; authenticated screenshots for all 9 Settings tabs, Payroll LOP editor, Employee Provisioning, Bulk CSV Asset Import, and Approval Queues await an authorized Super Admin capture session.
