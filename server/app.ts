import express, { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, DecodedIdToken, Auth } from 'firebase-admin/auth';
import {
  computeEmployeeLeaveAccrualPlan,
  EngineApprovedLeaveInput,
  EngineEmployeeInput,
  LeaveLedgerEntry,
  normalizeLeavePolicyConfig,
} from '../shared/leaveAccrualEngine.js';
import {
  EngineCelebrationProfileInput,
  evaluateCelebrationsWindow,
  normalizeCelebrationSettings,
} from '../shared/celebrationEngine.js';
import {
  computeRegularizedAttendanceMetrics,
  RegularizationRequestType,
  resolveSafeTimezone,
  validateRegularizationPayload,
} from '../shared/regularizationEngine.js';
import {
  computeSurveyAnalyticsReport,
  MIN_ANONYMITY_THRESHOLD,
  SurveyDefinition,
  SurveyResponse,
} from '../shared/surveyEngine.js';
import { normalizeCompanyId } from '../shared/companyConfig.js';
import {
  computeAvailabilityExpiresAtIso,
  validateAvailabilityUpdateInput,
} from '../shared/availabilityEngine.js';
import { SmartAttendanceReminderService } from './pushScheduler.js';
import { handlePayslipPdfRequest } from './payslipHandler.js';
import {
  createFirestoreRestRetentionStore,
  executeAttendancePhotoRetentionCleanup,
  getAttendancePhotoRetentionSummary,
} from './attendanceRetention.js';

const BOOTSTRAPPED_ADMIN_EMAIL = 'enquiry.revivo@gmail.com';
const FALLBACK_FIREBASE_PROJECT_ID = 'gen-lang-client-0264117228';
const FALLBACK_FIRESTORE_DATABASE_ID = 'ai-studio-8571b2ef-56ab-4f5a-9f14-103ac191cd0a';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveFirebaseConfig(): { projectId: string; databaseId: string } {
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const envDbId = (process.env.FIRESTORE_DATABASE_ID || process.env.VITE_FIRESTORE_DATABASE_ID || '').trim();

  let fileProjectId = '';
  let fileDbId = '';
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
        };
        if (parsed.projectId && !fileProjectId) fileProjectId = parsed.projectId;
        if (parsed.firestoreDatabaseId && !fileDbId) fileDbId = parsed.firestoreDatabaseId;
      }
    } catch {
      // Fall through to next candidate / fallback
    }
  }

  return {
    projectId: envProjectId || fileProjectId || FALLBACK_FIREBASE_PROJECT_ID,
    databaseId: envDbId || fileDbId || FALLBACK_FIRESTORE_DATABASE_ID,
  };
}

let cachedAdminAuth: Auth | null = null;
function getAdminAuth(): Auth {
  if (cachedAdminAuth) return cachedAdminAuth;
  // Initialize Firebase Admin ONLY for ID token verification (works on Starter Tier without IAM)
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: resolveFirebaseConfig().projectId });
  cachedAdminAuth = getAuth(adminApp);
  return cachedAdminAuth;
}

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
  bearerToken?: string;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    if (decoded.firebase?.sign_in_provider === 'anonymous') {
      return res.status(403).json({ error: 'Forbidden: Anonymous authentication is not permitted' });
    }
    req.authUser = decoded;
    req.bearerToken = token;
    next();
  } catch (err) {
    const code = typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code : '';
    console.error('Token verification failed:', code || err);
    if (code === 'auth/id-token-expired') {
      return res.status(401).json({
        error: 'Session token expired. Please retry to refresh your session.',
        code: 'TOKEN_EXPIRED',
      });
    }
    if (code === 'auth/id-token-revoked') {
      return res.status(401).json({
        error: 'Session was revoked. Please sign in again.',
        code: 'TOKEN_REVOKED',
      });
    }
    if (code === 'auth/user-disabled') {
      return res.status(403).json({
        error: 'Account disabled in Firebase Authentication.',
        code: 'USER_DISABLED',
      });
    }
    return res.status(401).json({
      error: 'Unauthorized: Invalid or expired session token',
      code: 'INVALID_TOKEN',
    });
  }
}

function resolveTimezoneParts(date: Date, timeZone: string): {
  localDate: string;
  localHHmm: string;
  localMinutesOfDay: number;
} {
  let validTz = 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(date);
    validTz = timeZone;
  } catch {
    validTz = 'Asia/Kolkata';
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: validTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  }).formatToParts(date);

  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hourNum = Number(getPart('hour')) % 24;
  const minNum = Number(getPart('minute'));
  const hh = String(hourNum).padStart(2, '0');
  const mm = String(minNum).padStart(2, '0');

  return {
    localDate: `${year}-${month}-${day}`,
    localHHmm: `${hh}:${mm}`,
    localMinutesOfDay: hourNum * 60 + minNum,
  };
}

export function createApiApp() {
  const app = express();
  let reminderServiceInstance: SmartAttendanceReminderService | null = null;
  const getReminderService = () => {
    if (!reminderServiceInstance) {
      reminderServiceInstance = new SmartAttendanceReminderService();
    }
    return reminderServiceInstance;
  };

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    keyGenerator: (req) => {
      const forwarded = req.headers['x-forwarded-for'];
      const firstForwarded = Array.isArray(forwarded)
        ? forwarded[0]
        : typeof forwarded === 'string'
        ? forwarded.split(',')[0]?.trim()
        : '';
      return req.ip || firstForwarded || 'unknown';
    },
    message: { error: 'Too many requests. Please wait a moment and try again.' },
  });
  app.use('/api/', apiLimiter);

  // Authoritative server timestamp endpoint with per-employee IANA timezone calculation
  app.get('/api/server-time', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const now = new Date();
    const tz = typeof req.query.tz === 'string' && req.query.tz ? req.query.tz : 'Asia/Kolkata';
    const resolved = resolveTimezoneParts(now, tz);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      iso: now.toISOString(),
      epochMs: now.getTime(),
      timezone: tz,
      ...resolved,
    });
  });

  // Authenticated backend diagnostic logging for attendance punch failures (persisted durably to Firestore + local tmp buffer)
  app.post('/api/attendance/client-error', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const action = body.action === 'punch_in' ? 'punch_in' : 'punch_out';
      const sanitizeStr = (val: unknown, maxLen: number) =>
        typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

      const stages = Array.isArray(body.stages)
        ? body.stages
            .filter((s): s is string => typeof s === 'string')
            .slice(0, 20)
            .map((s) => s.trim().slice(0, 64))
        : [];

      let diagnostics: Record<string, unknown> | undefined;
      if (body.diagnostics && typeof body.diagnostics === 'object' && !Array.isArray(body.diagnostics)) {
        try {
          const rawDiag = JSON.stringify(body.diagnostics);
          if (rawDiag.length <= 12000) {
            const parsed = JSON.parse(rawDiag) as Record<string, unknown>;
            delete parsed.dataUrl;
            delete parsed.token;
            delete parsed.password;
            delete parsed.email;
            diagnostics = parsed;
          }
        } catch {
          diagnostics = undefined;
        }
      }

      const timestampIso = new Date().toISOString();
      const referenceId = `att_err_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const correlationId = sanitizeStr(body.correlationId, 64);
      const operation = sanitizeStr(body.operation, 32) || 'unknown';
      const docPath = sanitizeStr(body.path, 200);
      const recordId = sanitizeStr(body.recordId, 160);
      const employeeId = sanitizeStr(body.employeeId, 128);
      const firebaseCode = sanitizeStr(body.firebaseCode, 64);
      const errorMessage = sanitizeStr(body.errorMessage, 500);
      const timezone = sanitizeStr(body.timezone, 80);
      const diagnosticsJson = diagnostics ? JSON.stringify(diagnostics).slice(0, 12000) : '';

      // Sanitized structured diagnostic entry (excludes email, tokens, passwords, selfie payloads)
      const logEntry = {
        referenceId,
        correlationId,
        timestamp: timestampIso,
        action,
        stages,
        operation,
        path: docPath,
        recordId,
        employeeId,
        firebaseCode,
        errorMessage,
        timezone,
        ...(diagnostics ? { diagnostics } : {}),
      };

      console.error('[ATTENDANCE_CLIENT_ERROR]', JSON.stringify(logEntry));
      try {
        const logFile = '/tmp/attendance-client-errors.jsonl';
        fs.appendFileSync(logFile, `${JSON.stringify(logEntry)}\n`, 'utf8');
      } catch {
        // Non-blocking diagnostic file log
      }

      if (req.bearerToken) {
        try {
          const { projectId, databaseId } = resolveFirebaseConfig();
          const store = createFirestoreRestRetentionStore({
            projectId,
            databaseId,
            bearerToken: req.bearerToken,
          });
          await Promise.race([
            store.setDoc(
              'attendanceClientErrors',
              referenceId,
              {
                referenceId,
                correlationId,
                uid,
                action,
                operation,
                path: docPath,
                recordId,
                employeeId,
                firebaseCode,
                errorMessage,
                timezone,
                stages,
                diagnosticsJson,
                timestampIso,
              },
              ['createdAt']
            ),
            new Promise<void>((resolve) => setTimeout(resolve, 2200)),
          ]);
        } catch (fsErr) {
          console.warn('Firestore attendance diagnostic persistence warning:', fsErr instanceof Error ? fsErr.message : fsErr);
        }
      }

      return res.status(202).json({ ok: true, referenceId });
    } catch (err) {
      console.error('Failed to record attendance diagnostic error:', err);
      return res.status(500).json({ error: 'Failed to record diagnostic error' });
    }
  });

  // Super-Admin-only correlated diagnostic log lookup by referenceId or correlationId (reads Firestore + local tmp)
  app.get('/api/attendance/client-errors', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!req.bearerToken) {
      return res.status(401).json({ error: 'Unauthorized: Missing bearer token.' });
    }
    try {
      const adminCheck = await verifyAndSyncFirestoreSuperAdmin(req.authUser, req.bearerToken);
      if (!adminCheck.authorized) {
        return res.status(403).json({ error: 'Forbidden: Super Admin access required.' });
      }
      const refFilter = typeof req.query.referenceId === 'string' ? req.query.referenceId.trim() : '';
      const corrFilter = typeof req.query.correlationId === 'string' ? req.query.correlationId.trim() : '';
      const rawLimit = Number(req.query.limit || 25);
      const limitCount = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.round(rawLimit))) : 25;

      const byRef = new Map<string, Record<string, unknown>>();

      const parseDiag = (raw: unknown): Record<string, unknown> | null => {
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          return raw as Record<string, unknown>;
        }
        if (typeof raw === 'string' && raw.trim()) {
          try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
          } catch {
            return null;
          }
        }
        return null;
      };

      // 1. Query durable Firestore attendanceClientErrors collection
      try {
        const { projectId, databaseId } = resolveFirebaseConfig();
        const store = createFirestoreRestRetentionStore({
          projectId,
          databaseId,
          bearerToken: req.bearerToken,
        });
        const fsDocs = refFilter
          ? await store.getDoc('attendanceClientErrors', refFilter).then((d) => (d ? [d] : []))
          : corrFilter && store.queryByField
          ? await store.queryByField('attendanceClientErrors', 'correlationId', corrFilter, limitCount)
          : await store.listDocs('attendanceClientErrors', 5);

        for (const docItem of fsDocs) {
          const refId = typeof docItem.referenceId === 'string' && docItem.referenceId ? docItem.referenceId : docItem.id;
          const corrId = typeof docItem.correlationId === 'string' ? docItem.correlationId : '';
          if (refFilter && refId !== refFilter) continue;
          if (corrFilter && corrId !== corrFilter) continue;
          byRef.set(refId, {
            referenceId: refId,
            correlationId: corrId,
            timestamp: typeof docItem.timestampIso === 'string' ? docItem.timestampIso : '',
            action: docItem.action || '',
            stages: Array.isArray(docItem.stages) ? docItem.stages : [],
            operation: docItem.operation || '',
            path: docItem.path || '',
            recordId: docItem.recordId || '',
            employeeId: docItem.employeeId || '',
            firebaseCode: docItem.firebaseCode || '',
            errorMessage: docItem.errorMessage || '',
            timezone: docItem.timezone || '',
            diagnostics: parseDiag(docItem.diagnosticsJson),
          });
        }
      } catch (fsReadErr) {
        console.warn('Firestore attendance diagnostics read warning:', fsReadErr instanceof Error ? fsReadErr.message : fsReadErr);
      }

      // 2. Merge any buffered local tmp entries
      const logFile = '/tmp/attendance-client-errors.jsonl';
      if (fs.existsSync(logFile)) {
        const lines = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean);
        for (const line of lines) {
          try {
            const item = JSON.parse(line) as Record<string, unknown>;
            const refId = typeof item.referenceId === 'string' ? item.referenceId : '';
            if (!refId) continue;
            if (refFilter && refId !== refFilter) continue;
            if (corrFilter && item.correlationId !== corrFilter) continue;
            if (!byRef.has(refId)) {
              byRef.set(refId, {
                referenceId: refId,
                correlationId: item.correlationId || '',
                timestamp: item.timestamp || '',
                action: item.action || '',
                stages: Array.isArray(item.stages) ? item.stages : [],
                operation: item.operation || '',
                path: item.path || '',
                recordId: item.recordId || '',
                employeeId: item.employeeId || '',
                firebaseCode: item.firebaseCode || '',
                errorMessage: item.errorMessage || '',
                timezone: item.timezone || '',
                diagnostics: parseDiag(item.diagnostics),
              });
            }
          } catch {
            // Skip malformed log line
          }
        }
      }

      const sorted = Array.from(byRef.values())
        .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')))
        .slice(0, limitCount);

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.json({ ok: true, entries: sorted });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Failed to read attendance diagnostic errors:', message);
      const safeDiagnostic = message
        .replace(/Bearer\\s+[A-Za-z0-9._~-]+/gi, 'Bearer [redacted]')
        .replace(/-----BEGIN PRIVATE KEY-----[\\s\\S]*?-----END PRIVATE KEY-----/g, '[private key redacted]')
        .slice(0, 700);
      return res.status(500).json({
        error: 'Failed to retrieve attendance diagnostic errors.',
        diagnostic: safeDiagnostic || 'Unknown server error',
      });
    }
  });

  // Server-side Leave Accrual & Policy Engine (authoritative server clock)
  app.post('/api/leave/accrual/compute', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        employees,
        policy,
        existingLedger,
        approvedLeaves,
        actor,
        isNewEmployeeInit,
      } = req.body || {};

      if (!Array.isArray(employees)) {
        return res.status(400).json({ error: 'employees array is required' });
      }

      const normalizedPolicy = normalizeLeavePolicyConfig(policy);
      const ledgerList: LeaveLedgerEntry[] = Array.isArray(existingLedger) ? existingLedger : [];
      const approvedList: EngineApprovedLeaveInput[] = Array.isArray(approvedLeaves) ? approvedLeaves : [];
      const referenceNow = new Date();
      const actorUid = String(actor?.uid || req.authUser?.uid || 'system');
      const actorName = String(actor?.name || req.authUser?.email || 'System Engine');

      const plans = (employees as EngineEmployeeInput[]).map((emp) =>
        computeEmployeeLeaveAccrualPlan({
          employee: emp,
          policy: normalizedPolicy,
          existingLedger: ledgerList,
          approvedLeaves: approvedList,
          referenceNow,
          actorUid,
          actorName,
          isNewEmployeeInit: Boolean(isNewEmployeeInit),
        })
      );

      res.json({
        serverTimeIso: referenceNow.toISOString(),
        policy: normalizedPolicy,
        plans,
      });
    } catch (err) {
      console.error('Error computing leave accruals:', err);
      res.status(500).json({ error: 'Failed to compute leave accruals on server' });
    }
  });

  // Server-side Birthday & Work Anniversary Evaluation (authoritative server clock & company timezone)
  app.post('/api/celebrations/evaluate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { profiles, celebrationSettings, companyName, lookbackDays, lookaheadDays } = req.body || {};
      if (!Array.isArray(profiles)) {
        return res.status(400).json({ error: 'profiles array is required' });
      }
      const normalized = normalizeCelebrationSettings(celebrationSettings);
      const result = evaluateCelebrationsWindow({
        profiles: profiles as EngineCelebrationProfileInput[],
        settings: normalized,
        companyName: typeof companyName === 'string' && companyName.trim() ? companyName.trim() : 'TalentGrade',
        referenceNow: new Date(),
        lookbackDays: typeof lookbackDays === 'number' ? Math.min(31, Math.max(0, lookbackDays)) : 7,
        lookaheadDays:
          typeof lookaheadDays === 'number'
            ? Math.min(365, Math.max(0, lookaheadDays))
            : normalized.upcomingWindowDays,
      });

      res.json({
        serverTimeIso: new Date().toISOString(),
        settings: normalized,
        ...result,
      });
    } catch (err) {
      console.error('Error evaluating celebrations:', err);
      res.status(500).json({ error: 'Failed to evaluate celebrations on server' });
    }
  });

  // Server-side Attendance Regularization Validation (authoritative server clock & employee timezone)
  app.post('/api/attendance/regularization/validate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { date, requestType, requestedPunchIn, requestedPunchOut, reason, timezone } = req.body || {};
      const safeTz = resolveSafeTimezone(typeof timezone === 'string' ? timezone : 'Asia/Kolkata');
      const now = new Date();
      const resolved = resolveTimezoneParts(now, safeTz);

      const validation = validateRegularizationPayload({
        date: typeof date === 'string' ? date : '',
        todayInTimezone: resolved.localDate,
        requestType: requestType as RegularizationRequestType,
        requestedPunchIn: typeof requestedPunchIn === 'string' ? requestedPunchIn : '',
        requestedPunchOut: typeof requestedPunchOut === 'string' ? requestedPunchOut : '',
        reason: typeof reason === 'string' ? reason : '',
      });

      if (!validation.valid) {
        return res.status(400).json({
          valid: false,
          error: validation.error,
          todayDate: resolved.localDate,
          timezone: safeTz,
        });
      }

      res.json({
        valid: true,
        serverTimeIso: now.toISOString(),
        todayDate: resolved.localDate,
        timezone: safeTz,
        normalizedPunchIn: validation.normalizedPunchIn,
        normalizedPunchOut: validation.normalizedPunchOut,
        normalizedReason: validation.normalizedReason,
      });
    } catch (err) {
      console.error('Error validating attendance regularization:', err);
      res.status(500).json({ error: 'Failed to validate attendance regularization request' });
    }
  });

  // Server-side Availability Status & Authoritative Expiry Calculation
  app.post('/api/availability/validate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { status, customMessage, expiryPreset, timezone } = req.body || {};
      const validation = validateAvailabilityUpdateInput({
        status,
        customMessage,
        expiryPreset,
      });
      if (!validation.valid || !validation.status) {
        return res.status(400).json({
          valid: false,
          error: validation.error || 'Invalid availability status input.',
        });
      }

      const safeTz = resolveSafeTimezone(typeof timezone === 'string' ? timezone : 'Asia/Kolkata');
      const now = new Date();
      const nowMs = now.getTime();
      const expiresAtIso = computeAvailabilityExpiresAtIso(validation.expiryPreset, nowMs, safeTz);

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.json({
        valid: true,
        status: validation.status,
        customMessage: validation.customMessage,
        expiryPreset: validation.expiryPreset,
        expiresAtIso,
        updatedAtIso: now.toISOString(),
        serverEpochMs: nowMs,
        timezone: safeTz,
      });
    } catch (err) {
      console.error('Error validating availability status:', err);
      return res.status(500).json({ error: 'Failed to validate availability status on server.' });
    }
  });

  // Server-side Attendance Regularization Approval Metrics Calculation
  app.post('/api/attendance/regularization/compute-approval', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        date,
        timezone,
        requestedPunchIn,
        requestedPunchOut,
        existingPunchInIso,
        existingPunchOutIso,
        schedule,
      } = req.body || {};

      if (typeof date !== 'string' || !date) {
        return res.status(400).json({ valid: false, error: 'Attendance date is required.' });
      }

      const safeTz = resolveSafeTimezone(
        typeof timezone === 'string' && timezone
          ? timezone
          : typeof schedule?.timezone === 'string'
          ? schedule.timezone
          : 'Asia/Kolkata'
      );

      const rawGrace = Number(schedule?.gracePeriodMinutes ?? 15);
      const rawHalf = Number(schedule?.halfDayMinHours ?? 4);
      const rawFull = Number(schedule?.fullDayMinHours ?? 8);
      const rawScheduled =
        schedule?.scheduledMinutes !== undefined ? Number(schedule.scheduledMinutes) : undefined;

      const computed = computeRegularizedAttendanceMetrics({
        date,
        timeZone: safeTz,
        requestedPunchIn: typeof requestedPunchIn === 'string' ? requestedPunchIn : '',
        requestedPunchOut: typeof requestedPunchOut === 'string' ? requestedPunchOut : '',
        existingPunchInIso: typeof existingPunchInIso === 'string' ? existingPunchInIso : undefined,
        existingPunchOutIso: typeof existingPunchOutIso === 'string' ? existingPunchOutIso : undefined,
        schedule: {
          timezone: safeTz,
          officeStartTime: typeof schedule?.officeStartTime === 'string' ? schedule.officeStartTime : '09:30',
          officeEndTime: typeof schedule?.officeEndTime === 'string' ? schedule.officeEndTime : undefined,
          gracePeriodMinutes: Number.isFinite(rawGrace) ? rawGrace : 15,
          halfDayMinHours: Number.isFinite(rawHalf) ? rawHalf : 4,
          fullDayMinHours: Number.isFinite(rawFull) ? rawFull : 8,
          scheduledMinutes:
            rawScheduled !== undefined && Number.isFinite(rawScheduled) ? rawScheduled : undefined,
        },
      });

      res.json({
        valid: true,
        serverTimeIso: new Date().toISOString(),
        computed,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid regularization approval metrics';
      res.status(400).json({ valid: false, error: msg });
    }
  });

  // Server-side PDF Payslip Generation (Company-Aware Black & Crimson Identity, Unicode NotoSans font for ₹)
  app.post('/api/payslips/pdf', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    await handlePayslipPdfRequest(req, res);
  });

  // =========================================================================
  // ANONYMITY-ENFORCED EMPLOYEE SURVEY ANALYTICS API
  // =========================================================================
  type FsValue = {
    nullValue?: null;
    booleanValue?: boolean;
    integerValue?: string;
    doubleValue?: number;
    timestampValue?: string;
    stringValue?: string;
    arrayValue?: { values?: FsValue[] };
    mapValue?: { fields?: Record<string, FsValue> };
  };

  function decodeFirestoreValue(val: FsValue | undefined): unknown {
    if (!val) return undefined;
    if ('nullValue' in val) return null;
    if ('booleanValue' in val) return val.booleanValue;
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return Number(val.doubleValue);
    if ('timestampValue' in val) return val.timestampValue;
    if ('stringValue' in val) return val.stringValue;
    if ('arrayValue' in val) {
      return (val.arrayValue?.values || []).map((v) => decodeFirestoreValue(v));
    }
    if ('mapValue' in val) {
      const out: Record<string, unknown> = {};
      const fields = val.mapValue?.fields || {};
      for (const [k, v] of Object.entries(fields)) {
        out[k] = decodeFirestoreValue(v);
      }
      return out;
    }
    return undefined;
  }

  function decodeFirestoreDoc<T>(docObj: { name?: string; fields?: Record<string, FsValue> }): T & { id: string } {
    const fullName = docObj.name || '';
    const id = fullName.split('/').pop() || '';
    const out: Record<string, unknown> = { id };
    for (const [k, v] of Object.entries(docObj.fields || {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out as T & { id: string };
  }

  async function firestoreGetDoc(
    collectionPath: string,
    docId: string,
    bearerToken: string
  ): Promise<Record<string, unknown> | null> {
    const { projectId, databaseId } = resolveFirebaseConfig();
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new Error(`Firestore read failed (${resp.status}) on ${collectionPath}/${docId}`);
    }
    const json = (await resp.json()) as { name?: string; fields?: Record<string, FsValue> };
    return decodeFirestoreDoc<Record<string, unknown>>(json);
  }

  async function firestoreQueryByField(
    collectionId: string,
    fieldPath: string,
    value: string,
    bearerToken: string,
    limitCount = 1000
  ): Promise<Record<string, unknown>[]> {
    const { projectId, databaseId } = resolveFirebaseConfig();
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: value },
            },
          },
          limit: limitCount,
        },
      }),
    });
    if (!resp.ok) {
      throw new Error(`Firestore query failed (${resp.status}) on ${collectionId}`);
    }
    const rows = (await resp.json()) as { document?: { name?: string; fields?: Record<string, FsValue> } }[];
    return rows.filter((r) => Boolean(r.document)).map((r) => decodeFirestoreDoc(r.document!));
  }

  app.post('/api/surveys/analytics', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      const bearer = req.bearerToken;
      if (!uid || !bearer) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const surveyId = typeof req.body?.surveyId === 'string' ? req.body.surveyId.trim() : '';
      if (!surveyId || !/^[a-zA-Z0-9_-]{1,128}$/.test(surveyId)) {
        return res.status(400).json({ error: 'Valid surveyId is required.' });
      }

      const filterCompany = typeof req.body?.companyId === 'string' ? req.body.companyId : 'all';
      const filterDepartment = typeof req.body?.department === 'string' ? req.body.department : 'all';
      const dateFrom = typeof req.body?.dateFrom === 'string' ? req.body.dateFrom : '';
      const dateTo = typeof req.body?.dateTo === 'string' ? req.body.dateTo : '';

      // Verify caller permissions strictly on the server
      const isBootstrapped =
        (req.authUser?.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
        req.authUser?.email_verified === true;

      let callerIsSuperAdmin = isBootstrapped;
      let callerCanManageSurveys = isBootstrapped;
      let callerCompanyId = 'talentgrade';

      if (!callerIsSuperAdmin) {
        const roleDoc = await firestoreGetDoc('roles', uid, bearer);
        if (!roleDoc || roleDoc.status !== 'Active') {
          return res.status(403).json({ error: 'Forbidden: Active employee role required.' });
        }
        if (roleDoc.role === 'super_admin') {
          callerIsSuperAdmin = true;
          callerCanManageSurveys = true;
        } else if (roleDoc.role === 'team_leader') {
          const [settingsDoc, empDoc] = await Promise.all([
            firestoreGetDoc('companySettings', 'main', bearer),
            typeof roleDoc.employeeId === 'string'
              ? firestoreGetDoc('employees', roleDoc.employeeId, bearer)
              : Promise.resolve(null),
          ]);
          const perms = (settingsDoc?.teamLeaderPermissions || {}) as Record<string, unknown>;
          callerCanManageSurveys = perms.canManageSurveys === true;
          callerCompanyId = normalizeCompanyId(
            typeof empDoc?.companyId === 'string' ? empDoc.companyId : 'talentgrade'
          );
        }
      }

      if (!callerIsSuperAdmin && !callerCanManageSurveys) {
        return res.status(403).json({ error: 'Forbidden: Survey insights access is restricted to HR/Admin.' });
      }

      const surveyRaw = await firestoreGetDoc('surveys', surveyId, bearer);
      if (!surveyRaw) {
        return res.status(404).json({ error: 'Survey not found.' });
      }
      const survey = surveyRaw as unknown as SurveyDefinition;

      if (!callerIsSuperAdmin && survey.companyScope !== callerCompanyId) {
        return res.status(403).json({
          error: 'Forbidden: Company HR/Admin can only inspect surveys scoped to their assigned company.',
        });
      }

      const [rawResponses, rawParticipations] = await Promise.all([
        firestoreQueryByField('surveyResponses', 'surveyId', surveyId, bearer, 2000),
        firestoreQueryByField('surveyParticipation', 'surveyId', surveyId, bearer, 2000),
      ]);

      let responses = rawResponses as unknown as SurveyResponse[];
      // Enforce company isolation on responses for non-Super-Admin
      if (!callerIsSuperAdmin) {
        responses = responses.filter((r) => normalizeCompanyId(r.companyId) === callerCompanyId);
      } else if (filterCompany === 'talentgrade' || filterCompany === 'mygrade') {
        responses = responses.filter((r) => normalizeCompanyId(r.companyId) === filterCompany);
      }

      if (filterDepartment && filterDepartment !== 'all') {
        responses = responses.filter(
          (r) => (r.department || r.departmentBucket || '') === filterDepartment
        );
      }

      if (dateFrom || dateTo) {
        const fromYm = dateFrom ? dateFrom.slice(0, 7) : '';
        const toYm = dateTo ? dateTo.slice(0, 7) : '';
        responses = responses.filter((r) => {
          const p = r.submittedPeriod || '';
          if (fromYm && p < fromYm) return false;
          if (toYm && p > toYm) return false;
          return true;
        });
      }

      // Never pass identifiable metadata back for anonymous surveys
      if (survey.isAnonymous) {
        responses = responses.map((r) => ({
          id: r.id,
          surveyId: r.surveyId,
          companyId: r.companyId,
          isAnonymous: true,
          answers: r.answers || {},
          departmentBucket: r.departmentBucket,
          submittedPeriod: r.submittedPeriod,
        }));
      }

      // Load historical series surveys if part of a recurring pulse series
      let historicalSeriesSurveys: { survey: SurveyDefinition; responses: SurveyResponse[] }[] | undefined;
      if (survey.seriesId) {
        const seriesDocs = (await firestoreQueryByField(
          'surveys',
          'seriesId',
          survey.seriesId,
          bearer,
          50
        )) as unknown as SurveyDefinition[];

        const accessibleSeries = callerIsSuperAdmin
          ? seriesDocs
          : seriesDocs.filter((s) => s.companyScope === callerCompanyId);

        if (accessibleSeries.length > 1) {
          historicalSeriesSurveys = await Promise.all(
            accessibleSeries.map(async (s) => {
              const sResps =
                s.id === survey.id
                  ? responses
                  : ((await firestoreQueryByField(
                      'surveyResponses',
                      'surveyId',
                      s.id,
                      bearer,
                      2000
                    )) as unknown as SurveyResponse[]);
              const safeResps = callerIsSuperAdmin
                ? sResps
                : sResps.filter((r) => normalizeCompanyId(r.companyId) === callerCompanyId);
              return { survey: s, responses: safeResps };
            })
          );
        }
      }

      const report = computeSurveyAnalyticsReport({
        survey: {
          ...survey,
          minAnonymityThreshold: survey.isAnonymous
            ? Math.max(MIN_ANONYMITY_THRESHOLD, Number(survey.minAnonymityThreshold || MIN_ANONYMITY_THRESHOLD))
            : 1,
        },
        responses,
        participationsCount: rawParticipations.length,
        historicalSeriesSurveys,
      });

      res.json({
        ok: true,
        generatedAtIso: new Date().toISOString(),
        report,
      });
    } catch (err) {
      console.error('Error computing survey analytics:', err);
      res.status(500).json({ error: 'Failed to compute survey analytics.' });
    }
  });

  // =========================================================================
  // SMART ATTENDANCE REMINDERS — WEB PUSH & BACKGROUND SCHEDULER APIs
  // =========================================================================
  const isVerifiedSuperAdmin = async (
    authUser?: DecodedIdToken,
    bearerToken?: string
  ): Promise<boolean> => {
    if (!authUser) return false;
    if (
      (authUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
      authUser.email_verified === true
    ) {
      return true;
    }

    // Verify caller's authoritative roles/{uid} document via Firestore REST API using caller's Bearer token
    // so promoted Super Admins stay verified across Vercel serverless cold starts.
    if (bearerToken && authUser.uid) {
      try {
        const { projectId, databaseId } = resolveFirebaseConfig();
        const roleUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/roles/${encodeURIComponent(authUser.uid)}`;
        const resp = await fetch(roleUrl, {
          method: 'GET',
          headers: { Authorization: `Bearer ${bearerToken}` },
        });
        if (resp.ok) {
          const docJson = (await resp.json()) as {
            fields?: {
              role?: { stringValue?: string };
              status?: { stringValue?: string };
            };
          };
          return (
            docJson.fields?.role?.stringValue === 'super_admin' &&
            docJson.fields?.status?.stringValue === 'Active'
          );
        }
      } catch (err) {
        console.warn('Firestore REST Super Admin role check warning:', err);
      }
    }

    const snap = getReminderService().getStateSnapshot();
    return Object.values(snap.employees).some(
      (e) => e.uid === authUser.uid && e.role === 'super_admin' && e.status === 'Active'
    );
  };

  const verifyAndSyncFirestoreSuperAdmin = async (
    authUser?: DecodedIdToken,
    bearerToken?: string
  ): Promise<{ authorized: boolean; actorName?: string }> => {
    if (!authUser?.uid || !bearerToken) {
      return { authorized: false };
    }
    const isBootstrapped =
      (authUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
      authUser.email_verified === true;
    if (isBootstrapped) {
      return {
        authorized: true,
        actorName: authUser.name || authUser.email || 'Super Admin',
      };
    }

    const roleDoc = await firestoreGetDoc('roles', authUser.uid, bearerToken).catch(() => null);
    if (roleDoc && roleDoc.role === 'super_admin' && roleDoc.status === 'Active') {
      let actorName = authUser.name || authUser.email || 'Super Admin';
      if (typeof roleDoc.employeeId === 'string' && roleDoc.employeeId) {
        const empDoc = await firestoreGetDoc('employees', roleDoc.employeeId, bearerToken).catch(() => null);
        if (empDoc && typeof empDoc.fullName === 'string' && empDoc.fullName.trim()) {
          actorName = empDoc.fullName.trim();
        }
      }
      return { authorized: true, actorName };
    }

    // If roles/{uid} is missing or out of sync with employees/{id}, verify against the user's
    // authoritative employees record in Firestore and sync roles/{uid} with their Bearer token.
    const empMatches = await firestoreQueryByField('employees', 'uid', authUser.uid, bearerToken, 5).catch(
      () => []
    );
    const activeSuperAdminEmp = empMatches.find(
      (e) => e.uid === authUser.uid && e.role === 'super_admin' && e.status === 'Active'
    );
    if (!activeSuperAdminEmp) {
      return { authorized: false };
    }

    const { projectId, databaseId } = resolveFirebaseConfig();
    const store = createFirestoreRestRetentionStore({ projectId, databaseId, bearerToken });
    const empEmail =
      (typeof activeSuperAdminEmp.email === 'string' && activeSuperAdminEmp.email.trim()) ||
      authUser.email ||
      '';
    if (empEmail) {
      await store
        .setDoc(
          'roles',
          authUser.uid,
          {
            uid: authUser.uid,
            email: empEmail.toLowerCase().slice(0, 120),
            role: 'super_admin',
            employeeId: activeSuperAdminEmp.id,
            status: 'Active',
          },
          ['updatedAt']
        )
        .catch(() => {});
    }

    const verifySyncedRole = await firestoreGetDoc('roles', authUser.uid, bearerToken).catch(() => null);
    if (
      !verifySyncedRole ||
      verifySyncedRole.role !== 'super_admin' ||
      verifySyncedRole.status !== 'Active'
    ) {
      return { authorized: false };
    }

    const fullName =
      typeof activeSuperAdminEmp.fullName === 'string' && activeSuperAdminEmp.fullName.trim()
        ? activeSuperAdminEmp.fullName.trim()
        : authUser.name || authUser.email || 'Super Admin';
    return { authorized: true, actorName: fullName };
  };

  // Expose ONLY the VAPID public key to authenticated users (private key stays strictly server-side)
  app.get('/api/push/vapid-public-key', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ publicKey: getReminderService().getPublicVapidKey() });
  });

  // Register or refresh a Web Push subscription for the authenticated employee
  app.post('/api/push/subscribe', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) return res.status(401).json({ error: 'Unauthorized' });

      const { employeeId, subscription, deviceLabel, employeeSnapshot } = req.body || {};
      const endpoint = typeof subscription?.endpoint === 'string' ? subscription.endpoint.trim() : '';
      const p256dh = typeof subscription?.keys?.p256dh === 'string' ? subscription.keys.p256dh.trim() : '';
      const authKey = typeof subscription?.keys?.auth === 'string' ? subscription.keys.auth.trim() : '';

      if (!endpoint || (!endpoint.startsWith('https://') && !endpoint.startsWith('http://localhost'))) {
        return res.status(400).json({ error: 'Valid HTTPS push endpoint is required.' });
      }
      if (!p256dh || !authKey) {
        return res.status(400).json({ error: 'Push encryption keys (p256dh, auth) are required.' });
      }

      const safeEmpId =
        typeof employeeId === 'string' && employeeId.trim() ? employeeId.trim().slice(0, 128) : uid;

      const record = getReminderService().registerSubscription({
        employeeId: safeEmpId,
        employeeUid: uid,
        endpoint,
        keys: { p256dh, auth: authKey },
        expirationTime:
          typeof subscription?.expirationTime === 'number' ? subscription.expirationTime : null,
        deviceLabel: typeof deviceLabel === 'string' ? deviceLabel : 'Browser Device',
        employeeSnapshot:
          employeeSnapshot && typeof employeeSnapshot === 'object' ? employeeSnapshot : undefined,
      });

      res.json({
        ok: true,
        subscription: {
          id: record.id,
          employeeId: record.employeeId,
          deviceLabel: record.deviceLabel,
          status: record.status,
          updatedAtIso: record.updatedAtIso,
        },
      });
    } catch (err) {
      console.error('Error registering push subscription:', err);
      res.status(500).json({ error: 'Failed to register push subscription' });
    }
  });

  // Unsubscribe specific device or disable all push notifications for authenticated employee
  app.post('/api/push/unsubscribe', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) return res.status(401).json({ error: 'Unauthorized' });

      const { endpoint, subscriptionId, disableAllForUser } = req.body || {};
      const deactivated = getReminderService().deactivateSubscription({
        employeeUid: uid,
        endpoint: typeof endpoint === 'string' ? endpoint : undefined,
        subscriptionId: typeof subscriptionId === 'string' ? subscriptionId : undefined,
        disableAllForUser: Boolean(disableAllForUser),
      });
      res.json({ ok: true, deactivated });
    } catch (err) {
      console.error('Error unsubscribing push subscription:', err);
      res.status(500).json({ error: 'Failed to unsubscribe push notifications' });
    }
  });

  // Sync employee schedule, attendance state, leaves, and (for Super Admin) company reminder rules
  app.post('/api/reminders/sync', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) return res.status(401).json({ error: 'Unauthorized' });

      const callerIsAdmin = await isVerifiedSuperAdmin(req.authUser, req.bearerToken);
      const { company, employees, attendanceRecords, approvedLeaves } = req.body || {};
      const service = getReminderService();

      service.syncClientSnapshot({
        callerUid: uid,
        callerIsAdmin,
        company: callerIsAdmin && company && typeof company === 'object' ? company : undefined,
        employees: Array.isArray(employees) ? employees : undefined,
        attendanceRecords: Array.isArray(attendanceRecords) ? attendanceRecords : undefined,
        approvedLeaves: Array.isArray(approvedLeaves) ? approvedLeaves : undefined,
      });

      const userSubs = service.getSubscriptionsForUser(uid).map((s) => ({
        id: s.id,
        endpoint: s.endpoint,
        deviceLabel: s.deviceLabel,
        status: s.status,
        updatedAtIso: s.updatedAtIso,
        lastFailureReason: s.lastFailureReason,
      }));

      res.json({
        ok: true,
        subscriptions: userSubs,
        overview: callerIsAdmin ? service.getOverviewMetrics() : undefined,
      });
    } catch (err) {
      console.error('Error syncing reminder state:', err);
      res.status(500).json({ error: 'Failed to synchronize reminder state' });
    }
  });

  // Update authenticated employee's own Smart Attendance Reminder preferences
  app.post('/api/reminders/preferences', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) return res.status(401).json({ error: 'Unauthorized' });

      const { employeeId, preferences } = req.body || {};
      const safeEmpId =
        typeof employeeId === 'string' && employeeId.trim() ? employeeId.trim().slice(0, 128) : uid;

      const updated = getReminderService().updateEmployeePreferences({
        employeeId: safeEmpId,
        employeeUid: uid,
        preferences: preferences && typeof preferences === 'object' ? preferences : {},
      });
      res.json({ ok: true, preferences: updated });
    } catch (err) {
      console.error('Error updating employee reminder preferences:', err);
      res.status(500).json({ error: 'Failed to update reminder preferences' });
    }
  });

  // Retrieve reminder delivery history & subscription status (self for employees, company-wide for Super Admin)
  app.get('/api/reminders/history', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) return res.status(401).json({ error: 'Unauthorized' });

      const callerIsAdmin = await isVerifiedSuperAdmin(req.authUser, req.bearerToken);
      const scope = req.query.scope === 'all' && callerIsAdmin ? 'all' : 'self';
      const limitCount = Number(req.query.limit || 150);
      const service = getReminderService();

      const logs = service.getHistory({
        callerUid: uid,
        callerIsAdmin: scope === 'all',
        limitCount: Number.isFinite(limitCount) ? limitCount : 150,
      });

      const subscriptions = service.getSubscriptionsForUser(uid).map((s) => ({
        id: s.id,
        endpoint: s.endpoint,
        deviceLabel: s.deviceLabel,
        status: s.status,
        updatedAtIso: s.updatedAtIso,
        lastFailureReason: s.lastFailureReason,
      }));

      res.json({
        logs,
        subscriptions,
        overview: callerIsAdmin ? service.getOverviewMetrics() : undefined,
      });
    } catch (err) {
      console.error('Error fetching reminder history:', err);
      res.status(500).json({ error: 'Failed to load reminder history' });
    }
  });

  // Trigger a genuine test Web Push notification to the signed-in employee's active browser subscription(s)
  app.post('/api/reminders/test-self', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) return res.status(401).json({ error: 'Unauthorized' });

      const result = await getReminderService().sendTestNotification(uid);
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test push notification failed';
      res.status(400).json({ ok: false, error: msg });
    }
  });

  // Super Admin manual evaluation cycle trigger
  app.post('/api/reminders/run-now', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!(await isVerifiedSuperAdmin(req.authUser, req.bearerToken))) {
      return res.status(403).json({ error: 'Forbidden: Super Admin access required' });
    }
    try {
      const service = getReminderService();
      const result = await service.processDueAttendanceReminders(new Date());
      res.json({
        ok: true,
        ...result,
        overview: service.getOverviewMetrics(),
      });
    } catch (err) {
      console.error('Error executing manual reminder run:', err);
      res.status(500).json({ error: 'Failed to run attendance reminder cycle' });
    }
  });

  // =========================================================================
  // ATTENDANCE PHOTO 30-DAY RETENTION & AUTOMATIC CLEANUP APIs (SUPER ADMIN)
  // =========================================================================
  app.get(
    '/api/attendance-photos/retention-status',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.bearerToken) {
        return res.status(401).json({ error: 'Unauthorized: Missing bearer token.' });
      }
      const adminCheck = await verifyAndSyncFirestoreSuperAdmin(req.authUser, req.bearerToken);
      if (!adminCheck.authorized) {
        return res.status(403).json({ error: 'Forbidden: Super Admin access required.' });
      }
      try {
        const { projectId, databaseId } = resolveFirebaseConfig();
        const store = createFirestoreRestRetentionStore({
          projectId,
          databaseId,
          bearerToken: req.bearerToken,
        });
        const summary = await getAttendancePhotoRetentionSummary({
          store,
          nowMs: Date.now(),
        });
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.json({
          ok: true,
          schedulerActive: true,
          ...summary,
        });
      } catch (err) {
        console.error('Error fetching attendance photo retention status:', err);
        res.status(500).json({ error: 'Failed to inspect attendance photo retention status.' });
      }
    }
  );

  app.post(
    '/api/attendance-photos/cleanup',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.authUser?.uid || !req.bearerToken) {
        return res.status(401).json({ error: 'Unauthorized.' });
      }
      const adminCheck = await verifyAndSyncFirestoreSuperAdmin(req.authUser, req.bearerToken);
      if (!adminCheck.authorized) {
        return res.status(403).json({ error: 'Forbidden: Only Super Admin can run attendance photo cleanup.' });
      }
      try {
        const mode = req.body?.mode === 'scheduled_daily' ? 'scheduled_daily' : 'manual';
        const { projectId, databaseId } = resolveFirebaseConfig();
        const store = createFirestoreRestRetentionStore({
          projectId,
          databaseId,
          bearerToken: req.bearerToken,
        });

        const actorName = (adminCheck.actorName || req.authUser.name || req.authUser.email || 'Super Admin').trim() || 'Super Admin';

        // Authoritative server clock enforced strictly — client timestamps/retention days ignored
        const result = await executeAttendancePhotoRetentionCleanup({
          store,
          nowMs: Date.now(),
          mode,
          actorUid: req.authUser.uid,
          actorName,
          actorRole: 'super_admin',
        });

        res.json({
          ok: true,
          ...result,
        });
      } catch (err) {
        console.error('Error running attendance photo retention cleanup:', err);
        res.status(500).json({ error: 'Failed to execute attendance photo retention cleanup.' });
      }
    }
  );

  return { app, getReminderService };
}
