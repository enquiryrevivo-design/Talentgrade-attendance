# 4. Module Documentation: Dashboard & Attendance

## 4.1 Dashboard (`DashboardView`)

**Purpose & Scope:** Serves as the landing operational hub (`/?page=dashboard`) giving each signed-in user immediate shift punch controls, live work-hour timers, upcoming team celebrations, and role-relevant workforce KPIs.

- **Roles & Access:** Accessible to all active users (`super_admin`, `team_leader`, `employee`). Displays personal shift actions to everyone; displays company-wide attendance/leave/payroll KPIs to Admins/Leaders; displays personal leave balances and recent requests to Employees.
- **UI Screens & Controls:**
  - Header welcome banner with localized date/time and quick status badge.
  - **Live Shift Punch Card:** Real-time working shift timer (`HH:MM:SS` ticking from `punchInTime`), active day schedule summary (e.g., `09:30–18:30`, grace period), and primary CTA buttons (`Punch In` / `Punch Out`).
  - **KPI Summary Grid:** Personal SL/CL remaining balances (respecting 6-month CL eligibility badge) or organization-wide Today's Attendance counts (`Present`, `Late`, `On Leave`, `Absent`).
  - **Celebrations Widget (`CelebrationsWidget`) & Quick Navigation Shortcuts:** One-click links to Leaves, Regularization, Team Availability, and My Assets.
- **Automated Sync:** Clicking `Punch In` or `Punch Out` triggers the shared `CameraCaptureModal`, calls `hrService.punchIn` / `punchOut`, refreshes Dashboard state, and automatically flips the employee's Team Availability record (`Working Remotely` / `Available` upon punch-in; `Offline` upon punch-out).
- **Security & Privacy:** Strictly queries only documents authorized for the caller's role in `firestore.rules`. No unauthenticated data loads before login completes.

## 4.2 Attendance, Live Verification & Regularization (`AttendanceView`)

**Purpose & Scope:** Captures verifiable daily work hours across multi-timezone offices (India & Dubai), visualizes individual working-hour patterns (`WorkingHoursAnalytics`), manages attendance regularization requests, and enforces a strict 30-day biometric photo retention policy.

[[DIAGRAM:attendance_flow]]

### Role-Based Access Rules

| Action | `employee` | `team_leader` | `super_admin` |
| --- | --- | --- | --- |
| **Punch In / Out (Selfie + GPS)** | Own attendance only | Own attendance only | Own attendance only |
| **View Attendance Records** | Own records only | Own + direct reports (`canViewAllEmployees` expands to company) | All records across both companies |
| **View Live Selfie Modal** | Own photos | Own + accessible team photos | Any retained photo + manual delete action |
| **Submit Regularization** | Own past/today dates | Own dates (cannot self-approve) | Own dates |
| **Review Regularizations** | Denied | Only if `canApproveCorrections: true` (non-self) | Full approve/reject authority |
| **Direct Attendance Edit** | Denied | Only if `canEditAttendance: true` (audit logged) | Full direct edit with mandatory reason |

### Inputs, Capture Constraints & Validations

- **Live Camera Selfie (`CameraCaptureModal`):** Requires live browser `navigator.mediaDevices.getUserMedia` front-camera feed (`facingMode: 'user'`). File uploads are intentionally disallowed for live punches to prevent static photo spoofing. Captured frame is scaled to `540px` width and compressed as JPEG (`0.72` quality) into `attendancePhotos`.
- **High-Accuracy GPS (`navigator.geolocation`):** Captures `latitude`, `longitude`, and `accuracy` (`enableHighAccuracy: true`, `15s` timeout). Records are location-logged without geo-fence rejection ("Punch allowed from any location").
- **Server Clock Verification (`/api/server-time`):** Every Punch In/Out and Regularization queries the server clock with the employee's IANA timezone (`Asia/Kolkata` or `Asia/Dubai`) so device clock tampering cannot alter timestamps or late minutes.
- **Regularization Types (`REGULARIZATION_REQUEST_TYPES`):**
  1. `missed_punch_in` (requires `requestedPunchIn`)
  2. `missed_punch_out` (requires `requestedPunchOut`)
  3. `missed_both` (requires both times)
  4. `incorrect_punch` (requires at least one corrected time)
  5. `work_from_home` / On-Duty full shift correction
- **Supporting Evidence:** Optional image or PDF (`<= 500 KB` via `compressImageFile` into `mediaAssets` with `assetType: 'attendance_regularization_photo'`).

### Step-by-Step Operational Workflows

1. **Daily Punch-In:** Click `Punch In` -> Allow camera & GPS -> Click `Capture Live Selfie` -> Click `Confirm Punch In`. The system uploads the photo to `attendancePhotos`, executes an atomic Firestore transaction creating `attendanceRecords/{employeeId}_{YYYY-MM-DD}`, marks status `Present` or `Late` (if elapsed minutes exceed `gracePeriodMinutes`), and sets Availability to online.
2. **Daily Punch-Out:** Click `Punch Out` -> Capture live selfie + GPS -> Confirm. `evaluateAttendanceTimings()` computes `workingMinutes`, early departure flags, and marks `Half Day` automatically if `workingMinutes < fullDayMinHours * 60` (e.g., `< 480` minutes on standard weekdays, `< 390` on India half-day Saturdays).
3. **Submitting Regularization:** Open Regularizations tab -> Select Date -> Choose request type -> Enter times (`HH:mm`) & reason -> Optionally attach screenshot/approval proof -> Submit. Calls `POST /api/attendance/regularization/validate`, then executes a Firestore transaction creating `attendanceCorrections/{id}` and a deterministic lock `regularizationLocks/{empId}_{date}_{type}` preventing duplicate pending submissions for the same day/type.
4. **Admin / Leader Approval:** Reviewer inspects original vs. requested times and opens attached evidence -> Clicks `Approve` or `Reject` with comment. On approval, `POST /api/attendance/regularization/compute-approval` recalculates `workingMinutes`, `status`, `isLate`, and `earlyDepartureMinutes`; an atomic transaction updates `attendanceRecords`, marks the request `Approved`, deletes `regularizationLocks`, writes an `auditLogs` entry, and dispatches `hrNotifications`.
5. **Viewing Photos (`AttendancePhotoModal`):** Responsive modal (`90dvh` desktop / `92dvh` mobile) displays Punch-In and Punch-Out selfies side-by-side (`object-contain`) without cropping or forced vertical scrolling. Photos older than 30 days display a clear retention-expired notice instead of broken images while keeping all time/status records intact.

:::callout-note Edge Cases & Automatic Protections
- **Midnight Overnight / Double-Punch Prevention:** A transaction explicitly checks `if (existingSnap.exists() && existingSnap.data().punchInTime)` to block duplicate punch-ins on the same local date.
- **Unclosed Prior Shifts:** Shifts without a `punchOutTime` surface as `Incomplete Attendance` in reports and require employee regularization before month-end payroll closure.
- **30-Day Biometric Retention (`server/attendanceRetention.ts`):** Only `attendancePhotos` and `mediaAssets` typed `attendance_regularization_photo` older than `30` days are deleted; employee avatars, expense receipts, and onboarding documents are strictly excluded by whitelist checks.
:::

# 5. Team Availability & Real-Time Presence (`TeamAvailabilityView`)

**Purpose & Scope:** Gives teams live visibility into colleague availability, custom status notes, leave overrides, and remote/meeting states across desktop and mobile (`/?page=availability`).

- **Roles & Access:**
  - All active employees update their own presence (`employeeAvailability/{uid}`) via the header/sidebar `StatusSelectorPopover` or the Team Availability view.
  - Viewing scope follows company rules: `super_admin` sees both TalentGrade and MyGrade (filterable); employees and leaders view colleagues in their own company.
- **Inputs & Status Options (`availabilityEngine.ts`):**
  - **Manual Selectable Statuses (7):** `Available`, `Busy`, `In a Meeting`, `Do Not Disturb`, `Working Remotely`, `Away`, `Offline`.
  - **System-Computed States:** `On Leave` (overrides when an approved leave covers today) and `Absent` (when inactive/unpunched per resolved state logic).
  - **Custom Status Note:** Up to `100` characters (`customMessage`) plus **Expiry Presets** (`30m`, `1h`, `2h`, `end_of_day`, or `manual` with no expiry).
- **Workflow & Server Sync:** Selecting a new status posts to `POST /api/availability/validate`, which verifies text length and calculates an authoritative `expiresAtIso` using the employee's timezone, then writes to `employeeAvailability/{uid}`.
- **UI Features:** Search by name/code/designation, filter by Company (Super Admin), Department, My Direct Team, Designation, or Status, toggle between Card Grid and Table View, and filter instantly by clicking top KPI summary tiles.
- **Edge Cases:** Expired statuses revert cleanly via client/shared evaluation (`resolveEffectiveAvailability`) without requiring cron jobs; manual offline choices are respected even when punched in unless explicitly toggled back.

# 6. Leave Management, Accrual Engine & Immutable Ledger (`LeavesView`)

**Purpose & Scope:** End-to-end quota accrual, eligibility tracking, leave application, atomic balance deduction/reversal, and audit-ready ledger reporting (`/?page=leaves`).

[[DIAGRAM:leave_accrual]]

## 6.1 Leave Types & Default Policy Rules (`shared/leaveAccrualEngine.ts`)

| Leave Type | Default Monthly Accrual | Carry-Forward Policy | Eligibility / Waiting Period | Annual Reset Rule |
| --- | --- | --- | --- | --- |
| **Sick Leave (`SL`)** | `1.0` day / month | Disabled (`false`) | Eligible from joining month | Resets unused balance to `0` on Jan 1 (`year_reset`) |
| **Casual Leave (`CL`)** | `1.0` day / month | Enabled (`true`), cap `0` = unlimited | Eligible after **6 calendar months** from `joiningDate` (`clEligibilityDate`) | Unexpired CL carries forward (`carry_forward`) |
| **Leave Without Pay (`LWP`)** | Unpaid (`0` accrual) | N/A | Available anytime; tracked in yearly summary & payroll LOP | Tracked per calendar year |

## 6.2 Workflows, Validations & Ledger Safeguards

- **Employee Application (`applyForLeave`):** Select Leave Type (`SL`, `CL`, `LWP`), Start/End Dates, Reason (max `500` chars), and optional medical/supporting file (`<= 500 KB`). UI displays real-time day count, eligibility status for CL (blocking non-eligible CL selection unless overridden), and remaining quota preview. Employees can cancel their own `Pending` requests anytime (`cancelPendingLeave`).
- **Admin / Leader Review (`reviewLeaveApplication`):** Executed inside a Firestore transaction (`runTransaction`) performing **all reads before writes**:
  - Team Leaders with `canApproveLeaves` cannot approve their own applications (Super Admin exempted).
  - On **Approval:** Deducts `days` from `employees/{id}` (`sickLeaveBalance` or `casualLeaveBalance`), writes an immutable negative `approved_deduction` entry (`ded_{leaveId}`) to `leaveLedger`, writes `Leave` attendance records for each date in `[startDate..endDate]`, updates `employeeAvailability` leave dates, and writes `auditLogs`.
  - On **Cancellation of an Approved Leave:** Restores deducted days back to `employees/{id}` and records a positive `leave_reversal` ledger entry (`rev_{leaveId}`).
- **Server-Side Accrual Sync (`POST /api/leave/accrual/compute`):** Super Admins trigger `Sync Monthly Accruals` in LeavesView. The server uses authoritative UTC/employee-timezone dates to calculate missed `monthly_accrual`, Jan 1 `year_reset` / `carry_forward`, and legacy balance variance flags (`needsMigrationReview`) idempotently without ever double-crediting.
- **Manual Balance Adjustment & Variance Resolution:** Super Admins can post positive/negative adjustments (`admin_adjustment`) or reconcile migrated legacy balances (`migration_baseline`) with mandatory reason strings. `leaveLedger` rules strictly deny all client updates or deletes.

# 7. Employee Directory, Provisioning & Salary Setup (`EmployeesView`)

**Purpose & Scope:** Authoritative workforce master directory (`/?page=employees`) for creating employee logins, assigning companies/managers/custom shift timings, managing lifecycle statuses, and configuring confidential compensation structures.

- **Access Control:** Entirely hidden from `employee` role (direct `?page=employees` redirects to Dashboard). `team_leader` users see direct reports (or own-company directory if `canViewAllEmployees: true`), without edit/create rights or salary visibility (unless `canViewSalary: true`). Only `super_admin` can create, edit, deactivate, or delete accounts.
- **Provisioning Account Workflow (`createEmployeeAccount`):**
  1. Uses a **secondary Firebase Auth app instance** in the browser (`createUserWithEmailAndPassword` with a secondary `initializeApp` session) so creating a new employee's Email/Password login **never signs out the active Super Admin**.
  2. Atomically creates `employees/{empId}`, `roles/{uid}`, optional `employeeSalaries/{empId}`, and initial `leaveLedger` / `onboardingRecords` + default checklists.
  3. Validates unique Employee Code & email, enforces `MyGrade` (`India` + `INR` only), and assigns `locationSchedules` defaults or per-employee shift overrides (`officeStartTime`, `officeEndTime`, `gracePeriodMinutes`, `workingDays`).
- **Salary Configuration Modal (`employeeSalaries/{empId}`):** Super Admins configure Basic Salary, HRA, customizable Other Earnings (e.g., Conveyance, Special Allowance), Default Bonus, Professional Tax, Recurring Deductions, and Currency (`INR` / `AED` for TalentGrade; `INR` only for MyGrade). Changes log to `auditLogs` without exposing raw amounts to non-authorized roles (`firestore.rules` restricts `employeeSalaries` reads to `super_admin` or `team_leader` with `canViewSalary` in same company).
- **Employee Deletion Safeguard:** Deleting an employee removes the active directory & role entry (`roles/{uid}`) and logs the deletion in `auditLogs` while leaving historical immutable ledger/audit records traceable.

# 8. Expense Reimbursements (`ExpensesView`)

**Purpose & Scope:** Structured submission, receipt archival, multi-currency review (`INR` and `AED`), and payout settlement tracking (`/?page=expenses`).

- **Roles & Access:**
  - **All Employees:** Submit new claims, edit or delete their own claims **strictly while status is `Pending`**, and track approval/payment reference details.
  - **Team Leaders (`canApproveExpenses: true`):** View and approve/reject/settle claims strictly within their assigned company (`talentgrade` or `mygrade`); **blocked from approving/paying their own claims**.
  - **Super Admin:** Full cross-company review, settlement, and CSV export.
- **Inputs & Validations:**
  - Category selection (`EXPENSE_CATEGORIES`, e.g., Travel, Meals, Client Entertainment, Software/Tools, Office Supplies, Accommodation, Communications, Other), Title, Amount (`> 0`), Currency (`INR` / `AED` for TalentGrade; locked to `INR` for MyGrade), Expense Date (`YYYY-MM-DD`), Merchant/Vendor, Description, and **mandatory compressed receipt upload** (`ReceiptCaptureModal` / `AttachmentUploadField`, image or PDF `<= 500 KB` stored in `mediaAssets` with `assetType: 'expense_receipt'`).
- **Lifecycle Workflow:** `Pending` -> `Approved` (reviewer comment optional) or `Rejected` (reviewer note required) -> `Paid` (optional Payment Reference ID, e.g., UTR/NEFT/Transfer ref, plus settlement timestamp & note).
- **Multi-Currency KPIs & Export:** Dashboard cards cleanly aggregate **INR** and **AED** totals separately rather than summing incompatible currencies. CSV exports include full claim, status, reviewer, and payment reference columns.

# 9. Asset Management, Custody Confirmation & CSV Bulk Import (`AssetsView`)

**Purpose & Scope:** Centralized registry for tracking IT hardware, SIM cards, furniture, and ID badges across both companies, supporting unassigned stock, pre-assigned registration, digital custody confirmation, transfers, and offboarding clearance (`/?page=assets`).

[[DIAGRAM:assets_lifecycle]]

- **Roles & Tab Visibility:**
  - Employees without `canManageAssets` see **"My Assets"** in the sidebar showing their currently assigned assets, custody history, and pending digital acknowledgment banners.
  - Super Admins and Team Leaders with `canManageAssets: true` see three tabs: **My Assets**, **Asset Registry**, and **Exit Clearance**.
- **13 Asset Categories & Core Fields:** `Laptop`, `Desktop`, `Mobile Phone`, `SIM Card`, `Monitor`, `Keyboard`, `Mouse`, `Headset`, `ID Card`, `Furniture`, `Other` (plus `ACCESSORIES`/`Networking` enums validated in `hr.ts`), Asset Name, Asset Tag / Inventory ID (uppercase uniqueness enforced), Brand, Model, Serial Number (case-insensitive uniqueness enforced), Company (`TalentGrade` / `MyGrade`), Purchase Date, Purchase Value & Currency (`INR`/`AED`; `MyGrade` locked to `INR`), Warranty Expiry, Condition (`New`, `Good`, `Fair`, `Damaged`, `Needs Repair`), Status (`Available`, `Assigned`, `Under repair`, `Damaged`, `Lost`, `Retired`), Optional Asset Photo (`asset_photo`), and Notes.
- **Two Registration Flows (`createCompanyAsset`):**
  1. **Available / Unassigned:** Registers stock directly into inventory under selected status (cannot start as `Assigned` without an employee).
  2. **Already Assigned to Employee:** Simultaneously creates both the `assets/{id}` record (status `Assigned`) and an active `assetAssignments/{id}` custody record in one atomic Firestore transaction—enforcing that the selected employee is `Active` and belongs to the **same company** as the asset.
- **Employee Digital Custody Acknowledgment (`acknowledgeAssetAssignment`):** Employees click **"Confirm Asset Receipt"**, recording `acknowledged: true`, server timestamp, and `ASSET_ACKNOWLEDGMENT_NOTICE` ("timestamped confirmation verifies custody receipt only") while writing an `ASSET_ACKNOWLEDGED` audit entry.
- **Transfer & Return Workflows:**
  - **Transfer Custody (`transferAssetToEmployee`):** Atomically marks the previous assignment `returned: true` (noting transfer recipient), opens a new unacknowledged assignment for the receiving active employee in the same company, and updates `assets/{id}`.
  - **Return Asset (`returnAssignedAsset`):** Marks assignment returned with `returnDate`, `returnCondition`, and transitions the asset to `Available`, `Under repair`, `Damaged`, `Lost`, or `Retired`.
- **Bulk CSV Import (`parseAssetImportCsv` & `bulkImportAssets`):** Provides a downloadable sample template (`talentgrade_assets_import_template.csv`), validates duplicate tags/serials both within the CSV and against live Firestore records, resolves assigned employees by Employee Code, Email, or ID, enforces `MyGrade` INR currency rules, and commits valid rows sequentially with per-row error reporting.
- **Exit Clearance Tab:** Evaluates every `Resigned`, `Terminated`, and `Inactive` employee (`computeEmployeeAssetClearance`) as `No Assets Assigned`, `Pending Return` (including unreturned `Lost` assets), or `Cleared`.
