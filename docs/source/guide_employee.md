# 1. Welcome to TalentGrade Workforce Portal

This User Guide helps employees of **TalentGrade HR Services Pvt Ltd** and **MyGrade Learning Pvt Ltd** complete daily attendance punches, manage leaves, submit expense receipts, confirm IT asset custody, complete onboarding/surveys, download payslips, and use personal productivity tools on `https://attendance.talentgradehr.com`.

## 1.1 Signing In & Securing Your Account

Your corporate account is created internally by your **Super Admin**—public self-signup is disabled.

1. Open `https://attendance.talentgradehr.com` in Chrome, Safari, Edge, or your installed PWA shortcut.
2. **Google Workspace Sign-In:** Click **Sign in with Company Google Account** and select your registered corporate Gmail/Google Workspace account.
3. **Email & Password Sign-In:** If your Super Admin issued an Email/Password login, click **Or sign in with email & password**, enter your Work Email and Password, and click **Sign In with Password**.
4. **Forgot Password:** Click **Forgot password?** inside the email form to receive a Firebase password reset email. *(Note: Accounts using Google SSO do not use a separate portal password—always use the Google Sign-In button.)*

[[SCREENSHOT_PAIR:02_login_email_form_desktop.png|Figure 1.1: Corporate Google Sign-In and expanded Work Email / Password form.|03_login_mobile.png|Figure 1.2: Mobile sign-in experience supporting iOS/Android PWA installation.]]

## 1.2 Installing the Portal as an App (PWA) & Theme Switching

- **Light / Dark Theme:** Toggle between Light and Dark themes anytime using the **Dark / Light** button at the bottom of the desktop sidebar (or top-right sun/moon icon on mobile).
- **Install App:** Click **Install App** in the sidebar or `Preferences` to add **TalentGrade** to your desktop dock or smartphone home screen for quick launch and reliable Web Push reminders.

# 2. Daily Routine: Attendance & Live Status

## 2.1 Punching In & Punching Out (`Dashboard` or `Attendance`)

[[DIAGRAM:attendance_flow]]

1. Click **Punch In** from your **Dashboard** or **Attendance** (`/?page=attendance`) screen.
2. When prompted, allow **Camera** and **Location (GPS)** permissions in your browser.
   - Live attendance requires a real-time front-camera selfie (`CameraCaptureModal`); gallery uploads are disabled to verify live presence.
   - GPS records your coordinates for audit verification—remote and field punches are permitted from any location.
3. Once your GPS card shows **Location Verified**, click **Capture Live Selfie** (retake if blurry), then click **Confirm Punch In**.
4. **Shift Timing & Late Grace:** The portal fetches authoritative server time in your assigned timezone (`Asia/Kolkata` or `Asia/Dubai`). Punching in after your shift start + grace period (e.g., `09:30 + 15 mins`) automatically flags `Late` with exact late minutes.
5. At the end of your workday, click **Punch Out**, capture your closing selfie + GPS, and confirm. Working fewer hours than your day's full-day threshold automatically marks `Half Day`.

:::callout-tip Viewing Your Past Attendance Photos & Working Hours Charts
Open **Attendance** to view your interactive **Working Hours Analytics** (Daily/Weekly/Monthly charts and averages). Click the photo icon on any shift row to view side-by-side Punch-In and Punch-Out selfies (`AttendancePhotoModal`). For privacy compliance, attendance selfies are automatically purged after **30 days** while keeping your hours and timestamps intact.
:::

## 2.2 Submitting an Attendance Regularization

If you missed a punch, experienced a network outage, or worked on official off-site duty:

1. Go to **Attendance -> Regularizations** and click **Request Regularization**.
2. Choose the past or current date (future dates are blocked) and pick the **Request Type**:
   - `Missed Punch In`
   - `Missed Punch Out`
   - `Missed Both Punches`
   - `Incorrect Punch Timing`
   - `Work From Home / On-Duty`
3. Enter the corrected `HH:mm` times, explain clearly in **Reason**, and optionally attach a compressed screenshot/approval email (`<= 500 KB`).
4. Click **Submit Request**. Only one pending request per date and type is permitted at a time. You will receive an in-app Notification Bell update once your Team Leader or Super Admin reviews it.

## 2.3 Updating Your Team Availability Status (`Team Availability`)

1. Click your status badge in the top bar (desktop) or profile card (mobile/sidebar) to open `StatusSelectorPopover`, or visit **Team Availability** (`/?page=availability`).
2. Choose from 7 live statuses: **Available**, **Busy**, **In a Meeting**, **Do Not Disturb**, **Working Remotely**, **Away**, or **Offline**.
3. Add an optional **Status Note** (up to `100` characters, e.g., *"In client call until 4 PM"*) and select an **Expiry Preset** (`30 mins`, `1 hour`, `2 hours`, `End of Day`, or `Manual`).
4. Note: Punching In automatically sets you online and Punching Out flips your status to `Offline`; approved leaves display `On Leave` automatically.

# 3. Leaves, Expenses & My Assets

## 3.1 Applying for Leave (`Leaves`)

- Check your real-time **Sick Leave (`SL`)**, **Casual Leave (`CL`)**, and **Carry Forward** balances on the **Leaves** page (`/?page=leaves`).
- **6-Month CL Eligibility Rule:** Casual Leave unlocks after completing **6 calendar months** from your joining date (`clEligibilityDate` shown directly on your quota card). Before eligibility, use `SL` or `LWP` (Leave Without Pay).
- **Yearly Policy:** Unused Sick Leave resets on January 1; eligible Casual Leave carries forward.
- Click **Apply for Leave**, select Leave Type, Start/End Dates, enter a clear Reason, attach optional medical documentation (`<= 500 KB`), and submit. You can **Cancel** any `Pending` request before it is reviewed.

## 3.2 Submitting Expense Reimbursements (`Expenses`)

1. Open **Expenses** (`/?page=expenses`) -> click **Submit Claim**.
2. Select Expense Category, Title, Expense Date, Merchant, Amount, Currency (**TalentGrade:** `INR` or `AED`; **MyGrade:** `INR` only), and **upload your receipt photo/PDF** (`<= 500 KB`).
3. While status remains **Pending**, you can **Edit** or **Delete** your claim. Once **Approved** and marked **Paid**, your claim card displays the settlement Payment Reference number.

## 3.3 Confirming Custody of Assigned Assets (`My Assets`)

1. Open **My Assets** (`/?page=assets`) to view company laptops, phones, SIM cards, monitors, ID cards, or furniture issued to you.
2. For newly assigned items showing **Acknowledgment Pending**, inspect the serial number/asset tag and click **Confirm Asset Receipt** to log your timestamped digital custody confirmation.

# 4. Onboarding Tasks, Surveys, Payslips & Feed

| Feature | How Employees Use It |
| --- | --- |
| **Lifecycle (`My Hub`)** | Complete assigned onboarding or exit checklist tasks and upload requested KYC/Education/Tax/Bank documents (`<= 500 KB`). Watch status move from `Uploaded` -> `Approved`. |
| **Surveys (`My Surveys`)** | Complete assigned engagement or pulse surveys. Partial answers auto-save to **My Drafts**. Anonymous surveys (`Anonymous Badge`) never link your name or UID to your answers—results stay hidden unless `>= 5` colleagues respond. |
| **Payslips (`/?page=payroll`)** | View all monthly **`Published`** payslips (`Draft` slips remain private to HR/Admin until published). Click **Download PDF** for an official company-branded A4 PDF payslip showing Earnings, Deductions, and Loss of Pay (`LOP`). |
| **Announcements (`/?page=announcements`)** | Read pinned HR policies, holiday circulars, and company news. Tap any emoji (`👍`, `❤️`, `😂`, `🎉`, `👏`, `😮`, `🙏`) to react—text replies are intentionally disabled to keep announcements clean. |
| **Celebrations (`/?page=celebrations`)** | Browse upcoming birthdays (month/day only—birth year is hidden for privacy) and work anniversaries in Calendar, List, or Feed views, and send wishes to teammates. |

# 5. Personal Productivity & Notification Preferences

## 5.1 My Notes — 100% Private Browser Sticky Notes (`/?page=notes`)

- **Complete Privacy:** Your notes are saved **exclusively in your browser's `localStorage`** (`talentgrade_personal_notes_v1`). Neither Super Admins, managers, nor Firebase servers can view your notes.
- Create colored sticky notes (6 color themes), pin priority notes to the top, search instantly, toggle Grid/List views, and watch the live `Saving... / Saved` auto-save indicator.
- **Switching Devices?** Because notes live only in your current browser, use **Export JSON** to save a backup file and **Import JSON** on your new laptop/browser.

## 5.2 Hourly Water Reminder & Smart Attendance Push (`Preferences`)

- **Hourly Water Reminder:** Every **60 minutes** while logged in (configurable in `Preferences` to `15–120` mins), a bottom-right hydration popup reminds you to drink water with a gentle built-in chime (`Done, Thanks!` or automatic dismiss after `15` seconds). You can mute the chime or adjust the interval anytime.
- **Smart Attendance Push Reminders (`Preferences -> Smart Attendance Reminders`):** Enable browser notifications on each laptop/phone where you want gentle reminders if you forget to punch in after your grace window or forget to punch out after shift end. Click **Send Test Push** to confirm delivery on your device.

:::callout-note Pending Employee Screenshots Notice
Live screenshots of the authenticated Dashboard, Punch Camera modal, Leaves, Expenses, My Assets, Payslips, Announcements, My Notes, and Water Reminder popup require an active employee sign-in session and will be added once verified employee screenshots are captured or supplied.
:::
