import {
  collection,
  deleteField,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  ASSET_STATUSES,
  assertCurrencyAllowedForCompany,
  AssetAssignment,
  AssetCategory,
  AssetCondition,
  AssetStatus,
  CompanyAsset,
  CompanyId,
  Employee,
  normalizeCompanyId,
  SupportedCurrency,
} from '../types/hr';
import { cleanObject, makeSafeId, writeAuditLog } from './hrService';

export const ASSET_ACKNOWLEDGMENT_NOTICE =
  'Digital receipt confirmation recorded by the employee in the portal. This timestamped confirmation verifies custody receipt only and is not represented as a legally binding cryptographic signature.';

function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'string') {
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof ts === 'object' && ts !== null) {
    const maybe = ts as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  }
  return 0;
}

export interface EmployeeAssetClearanceSummary {
  employeeId: string;
  assignments: AssetAssignment[];
  currentlyAssigned: AssetAssignment[];
  unacknowledged: AssetAssignment[];
  returned: AssetAssignment[];
  lostAssets: CompanyAsset[];
  clearanceStatus: 'No Assets Assigned' | 'Pending Return' | 'Pending Acknowledgment' | 'Cleared';
}

export function computeEmployeeAssetClearance(
  employeeId: string,
  assignments: AssetAssignment[],
  assets?: CompanyAsset[]
): EmployeeAssetClearanceSummary {
  const empAssignments = assignments.filter((a) => a.employeeId === employeeId);
  const currentlyAssigned = empAssignments.filter((a) => !a.returned);
  const unacknowledged = currentlyAssigned.filter((a) => !a.acknowledged);
  const returned = empAssignments.filter((a) => a.returned);

  const lostAssets: CompanyAsset[] = [];
  if (Array.isArray(assets) && assets.length > 0) {
    const linkedAssetIds = new Set(empAssignments.map((a) => a.assetId));
    const seenLost = new Set<string>();
    for (const asset of assets) {
      if (
        asset.status === 'Lost' &&
        !seenLost.has(asset.id) &&
        (asset.assignedToEmployeeId === employeeId || linkedAssetIds.has(asset.id))
      ) {
        seenLost.add(asset.id);
        lostAssets.push(asset);
      }
    }
  }

  let clearanceStatus: EmployeeAssetClearanceSummary['clearanceStatus'] = 'No Assets Assigned';
  if (currentlyAssigned.length > 0 || lostAssets.length > 0) {
    clearanceStatus = 'Pending Return';
  } else if (empAssignments.length > 0) {
    clearanceStatus = 'Cleared';
  }

  return {
    employeeId,
    assignments: empAssignments,
    currentlyAssigned,
    unacknowledged,
    returned,
    lostAssets,
    clearanceStatus,
  };
}

export async function fetchAssets(
  actor: Employee,
  canManageAssets: boolean
): Promise<CompanyAsset[]> {
  try {
    const actorCompanyId = normalizeCompanyId(actor.companyId);
    const callerUid = auth.currentUser?.uid || actor.uid;

    if (actor.role === 'super_admin') {
      const snap = await getDocs(
        query(collection(db, 'assets'), orderBy('createdAt', 'desc'), limit(500))
      );
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CompanyAsset, 'id'>),
      }));
    }

    if (actor.role === 'team_leader' && canManageAssets) {
      const snap = await getDocs(
        query(collection(db, 'assets'), where('companyId', '==', actorCompanyId))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CompanyAsset, 'id'>) }))
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }

    const queryPromises = [
      getDocs(query(collection(db, 'assets'), where('assignedToEmployeeUid', '==', callerUid))),
    ];
    if (actor.id) {
      queryPromises.push(
        getDocs(query(collection(db, 'assets'), where('assignedToEmployeeId', '==', actor.id)))
      );
    }

    const results = await Promise.allSettled(queryPromises);
    const map = new Map<string, CompanyAsset>();
    let anyFulfilled = false;
    let firstError: unknown = null;

    for (const res of results) {
      if (res.status === 'fulfilled') {
        anyFulfilled = true;
        for (const d of res.value.docs) {
          map.set(d.id, { id: d.id, ...(d.data() as Omit<CompanyAsset, 'id'>) });
        }
      } else if (!firstError) {
        firstError = res.reason;
      }
    }

    if (!anyFulfilled && firstError) {
      throw firstError;
    }

    return Array.from(map.values()).sort(
      (a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'assets');
  }
}

export async function fetchAssetAssignments(
  actor: Employee,
  canManageAssets: boolean,
  canViewAllEmployees = false
): Promise<AssetAssignment[]> {
  try {
    const actorCompanyId = normalizeCompanyId(actor.companyId);
    const callerUid = auth.currentUser?.uid || actor.uid;

    if (actor.role === 'super_admin') {
      const snap = await getDocs(
        query(collection(db, 'assetAssignments'), orderBy('createdAt', 'desc'), limit(500))
      );
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AssetAssignment, 'id'>),
      }));
    }

    if (actor.role === 'team_leader' && (canManageAssets || canViewAllEmployees)) {
      const snap = await getDocs(
        query(collection(db, 'assetAssignments'), where('companyId', '==', actorCompanyId))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AssetAssignment, 'id'>) }))
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }

    const queryPromises = [
      getDocs(query(collection(db, 'assetAssignments'), where('employeeUid', '==', callerUid))),
    ];
    if (actor.id) {
      queryPromises.push(
        getDocs(query(collection(db, 'assetAssignments'), where('employeeId', '==', actor.id)))
      );
    }
    if (actor.role === 'team_leader') {
      queryPromises.push(
        getDocs(
          query(
            collection(db, 'assetAssignments'),
            where('companyId', '==', actorCompanyId),
            where('managerUid', '==', callerUid)
          )
        )
      );
    }

    const results = await Promise.allSettled(queryPromises);
    const map = new Map<string, AssetAssignment>();
    let anyFulfilled = false;
    let firstError: unknown = null;

    for (const res of results) {
      if (res.status === 'fulfilled') {
        anyFulfilled = true;
        for (const d of res.value.docs) {
          map.set(d.id, { id: d.id, ...(d.data() as Omit<AssetAssignment, 'id'>) });
        }
      } else if (!firstError) {
        firstError = res.reason;
      }
    }

    if (!anyFulfilled && firstError) {
      throw firstError;
    }

    return Array.from(map.values()).sort(
      (a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'assetAssignments');
  }
}

async function fetchExistingAssetsForDuplicateCheck(
  actor: Employee,
  companyId: CompanyId
): Promise<CompanyAsset[]> {
  if (actor.role === 'super_admin') {
    const snap = await getDocs(collection(db, 'assets'));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CompanyAsset, 'id'>) }));
  }
  const snap = await getDocs(
    query(collection(db, 'assets'), where('companyId', '==', companyId))
  );
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CompanyAsset, 'id'>) }));
}

function assertUniqueAssetIdentifiers(params: {
  existingAssets: CompanyAsset[];
  assetTag: string;
  serialNumber?: string;
  excludeAssetId?: string;
}): void {
  const normalizedTag = params.assetTag.trim().toUpperCase();
  const normalizedSerial = (params.serialNumber || '').trim().toLowerCase();

  for (const existing of params.existingAssets) {
    if (params.excludeAssetId && existing.id === params.excludeAssetId) continue;
    if ((existing.assetTag || '').trim().toUpperCase() === normalizedTag) {
      throw new Error(`Duplicate Asset Tag: "${normalizedTag}" is already registered.`);
    }
    if (
      normalizedSerial &&
      (existing.serialNumber || '').trim().toLowerCase() === normalizedSerial
    ) {
      throw new Error(
        `Duplicate Serial Number: "${params.serialNumber?.trim()}" is already registered under ${existing.assetTag}.`
      );
    }
  }
}

export interface InitialAssetAssignmentInput {
  targetEmployee: Employee;
  assignedDate: string;
  conditionOnAssign: AssetCondition;
  assignRemarks?: string;
}

export async function createCompanyAsset(params: {
  actor: Employee;
  canManageAssets: boolean;
  assetTag: string;
  name: string;
  category: AssetCategory;
  brand?: string;
  model?: string;
  serialNumber?: string;
  purchaseDate?: string;
  purchaseCost?: number;
  currency?: SupportedCurrency;
  warrantyExpiry?: string;
  condition: AssetCondition;
  status?: AssetStatus;
  companyId: CompanyId;
  notes?: string;
  photoAssetId?: string;
  initialAssignment?: InitialAssetAssignmentInput;
  skipDuplicateQuery?: CompanyAsset[];
}): Promise<CompanyAsset> {
  const isSuperAdmin = params.actor.role === 'super_admin';
  const isAllowedLeader = params.actor.role === 'team_leader' && params.canManageAssets;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('Only Super Admins or authorized Asset Managers can register company assets.');
  }

  const companyId = normalizeCompanyId(params.companyId);
  if (!isSuperAdmin && companyId !== normalizeCompanyId(params.actor.companyId)) {
    throw new Error('Cross-company asset creation is restricted to Super Admin.');
  }
  if (!ASSET_CATEGORIES.includes(params.category)) {
    throw new Error('Invalid asset category.');
  }
  if (!ASSET_CONDITIONS.includes(params.condition)) {
    throw new Error('Invalid asset condition.');
  }

  const assetTag = params.assetTag.trim().toUpperCase();
  const name = params.name.trim();
  const serialNumber = params.serialNumber?.trim().slice(0, 100) || undefined;
  if (!assetTag || assetTag.length > 60) {
    throw new Error('Asset ID / Tag is required (max 60 characters).');
  }
  if (!name || name.length > 120) {
    throw new Error('Asset name is required (max 120 characters).');
  }

  const initAssign = params.initialAssignment;
  let status: AssetStatus;
  if (initAssign) {
    if (initAssign.targetEmployee.status !== 'Active') {
      throw new Error(
        `Cannot assign to ${initAssign.targetEmployee.fullName} because their account status is ${initAssign.targetEmployee.status}.`
      );
    }
    const targetCo = normalizeCompanyId(initAssign.targetEmployee.companyId);
    if (targetCo !== companyId) {
      throw new Error(
        `Company mismatch: asset belongs to ${companyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'}, whereas ${initAssign.targetEmployee.fullName} belongs to ${targetCo === 'mygrade' ? 'MyGrade' : 'TalentGrade'}.`
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(initAssign.assignedDate.trim())) {
      throw new Error('Assignment date must be in YYYY-MM-DD format.');
    }
    if (!ASSET_CONDITIONS.includes(initAssign.conditionOnAssign)) {
      throw new Error('Invalid condition at assignment.');
    }
    status = 'Assigned';
  } else {
    status = (params.status || 'Available') as AssetStatus;
    if (!ASSET_STATUSES.includes(status) || status === 'Assigned') {
      throw new Error('Unassigned assets must start as Available, Under repair, Damaged, Lost, or Retired.');
    }
  }

  const hasCost = typeof params.purchaseCost === 'number' && !Number.isNaN(params.purchaseCost);
  const purchaseCost = hasCost ? Math.round(params.purchaseCost! * 100) / 100 : undefined;
  if (purchaseCost !== undefined && (purchaseCost < 0 || purchaseCost > 100000000)) {
    throw new Error('Purchase cost must be zero or positive.');
  }
  const currency = params.currency
    ? assertCurrencyAllowedForCompany(companyId, params.currency)
    : 'INR';

  const existingAssets =
    params.skipDuplicateQuery ??
    (await fetchExistingAssetsForDuplicateCheck(params.actor, companyId));
  assertUniqueAssetIdentifiers({
    existingAssets,
    assetTag,
    serialNumber,
  });

  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const callerName = (params.actor.fullName || params.actor.email || 'Admin').trim().slice(0, 120);
  const id = makeSafeId('ast');
  const assignmentId = initAssign ? makeSafeId('asg') : undefined;
  const nowIso = new Date().toISOString();
  const brand = params.brand?.trim().slice(0, 80) || undefined;
  const model = params.model?.trim().slice(0, 80) || undefined;
  const photoAssetId = params.photoAssetId?.trim().slice(0, 128) || undefined;

  const assetPayload = cleanObject({
    assetTag,
    name,
    category: params.category,
    brand,
    model,
    serialNumber,
    purchaseDate: params.purchaseDate?.trim() || undefined,
    purchaseCost,
    currency,
    warrantyExpiry: params.warrantyExpiry?.trim() || undefined,
    condition: initAssign ? initAssign.conditionOnAssign : params.condition,
    status,
    companyId,
    notes: params.notes?.trim().slice(0, 500) || undefined,
    photoAssetId,
    ...(initAssign && assignmentId
      ? {
          currentAssignmentId: assignmentId,
          assignedToEmployeeId: initAssign.targetEmployee.id,
          assignedToEmployeeUid: initAssign.targetEmployee.uid || '',
          assignedToEmployeeName: initAssign.targetEmployee.fullName.slice(0, 120),
          assignedAtIso: nowIso,
        }
      : {}),
    createdByUid: callerUid,
    createdByName: callerName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const assignmentPayload =
    initAssign && assignmentId
      ? cleanObject({
          assetId: id,
          assetTag,
          assetName: name,
          assetCategory: params.category,
          assetBrand: brand,
          assetModel: model,
          serialNumber,
          photoAssetId,
          companyId,
          employeeId: initAssign.targetEmployee.id,
          employeeUid: initAssign.targetEmployee.uid || '',
          employeeCode: (initAssign.targetEmployee.employeeCode || 'EMP').slice(0, 40),
          employeeName: initAssign.targetEmployee.fullName.slice(0, 120),
          department: (initAssign.targetEmployee.department || 'General').slice(0, 80),
          managerUid: initAssign.targetEmployee.managerUid || undefined,
          assignedDate: initAssign.assignedDate.trim(),
          assignedByUid: callerUid,
          assignedByName: callerName,
          conditionOnAssign: initAssign.conditionOnAssign,
          assignRemarks: initAssign.assignRemarks?.trim().slice(0, 500) || undefined,
          acknowledged: false,
          returned: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      : null;

  try {
    const assetRef = doc(db, 'assets', id);
    await runTransaction(db, async (tx) => {
      tx.set(assetRef, assetPayload);
      if (assignmentId && assignmentPayload) {
        tx.set(doc(db, 'assetAssignments', assignmentId), assignmentPayload);
      }
    });

    await writeAuditLog({
      actor: params.actor,
      action: 'ASSET_CREATED',
      entityType: 'CompanyAsset',
      entityId: id,
      updatedValues: {
        assetTag,
        name,
        category: params.category,
        companyId,
        condition: initAssign ? initAssign.conditionOnAssign : params.condition,
        status,
        ...(initAssign
          ? {
              assignedToEmployeeId: initAssign.targetEmployee.id,
              assignedToEmployeeName: initAssign.targetEmployee.fullName,
            }
          : {}),
      },
      summary: initAssign
        ? `Registered asset ${assetTag} (${name} · ${params.category}) as already assigned to ${initAssign.targetEmployee.fullName} (${initAssign.targetEmployee.employeeCode}).`
        : `Registered asset ${assetTag} (${name} · ${params.category}) under ${companyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'}.`,
    });

    return {
      id,
      ...(assetPayload as unknown as Omit<CompanyAsset, 'id'>),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Duplicate') ||
        err.message.includes('Company mismatch') ||
        err.message.includes('Cross-company') ||
        err.message.includes('Cannot assign'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `assets/${id}`);
  }
}

export async function updateCompanyAsset(params: {
  assetId: string;
  actor: Employee;
  canManageAssets: boolean;
  assetTag: string;
  name: string;
  category: AssetCategory;
  brand?: string;
  model?: string;
  serialNumber?: string;
  purchaseDate?: string;
  purchaseCost?: number;
  currency?: SupportedCurrency;
  warrantyExpiry?: string;
  condition: AssetCondition;
  status: AssetStatus;
  companyId: CompanyId;
  notes?: string;
  photoAssetId?: string;
}): Promise<void> {
  const isSuperAdmin = params.actor.role === 'super_admin';
  const isAllowedLeader = params.actor.role === 'team_leader' && params.canManageAssets;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('You do not have permission to update assets.');
  }

  const assetTag = params.assetTag.trim().toUpperCase();
  const name = params.name.trim();
  const serialNumber = params.serialNumber?.trim().slice(0, 100) || '';
  if (!assetTag || !name) {
    throw new Error('Asset tag and asset name are required.');
  }

  const targetCompany = normalizeCompanyId(params.companyId);
  const existingAssets = await fetchExistingAssetsForDuplicateCheck(params.actor, targetCompany);
  assertUniqueAssetIdentifiers({
    existingAssets,
    assetTag,
    serialNumber,
    excludeAssetId: params.assetId,
  });

  const ref = doc(db, 'assets', params.assetId);
  const actorCompanyId = normalizeCompanyId(params.actor.companyId);

  try {
    let previousValues: Record<string, unknown> = {};
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Asset record not found.');
      const existing = snap.data() as CompanyAsset;

      if (!isSuperAdmin) {
        if (existing.companyId !== actorCompanyId) {
          throw new Error('Cross-company asset edits are restricted to Super Admin.');
        }
        if (targetCompany !== existing.companyId) {
          throw new Error('Only Super Admins can transfer assets between companies.');
        }
      }

      if (existing.currentAssignmentId && params.status !== 'Assigned') {
        throw new Error('Assigned assets must be processed via the Return Asset workflow.');
      }
      if (!existing.currentAssignmentId && params.status === 'Assigned') {
        throw new Error('Use Assign Asset to allocate this asset to an employee.');
      }

      const safeCurrency = params.currency
        ? assertCurrencyAllowedForCompany(targetCompany, params.currency)
        : existing.currency || 'INR';
      const hasCost = typeof params.purchaseCost === 'number' && !Number.isNaN(params.purchaseCost);
      const purchaseCost = hasCost ? Math.round(params.purchaseCost! * 100) / 100 : undefined;

      previousValues = {
        assetTag: existing.assetTag,
        name: existing.name,
        condition: existing.condition,
        status: existing.status,
      };

      const nextDoc: Record<string, unknown> = {
        assetTag,
        name,
        category: params.category,
        brand: params.brand?.trim().slice(0, 80) || '',
        model: params.model?.trim().slice(0, 80) || '',
        serialNumber,
        purchaseDate: params.purchaseDate?.trim() || '',
        currency: safeCurrency,
        warrantyExpiry: params.warrantyExpiry?.trim() || '',
        condition: params.condition,
        status: params.status,
        companyId: targetCompany,
        notes: params.notes?.trim().slice(0, 500) || '',
        updatedAt: serverTimestamp(),
      };
      if (purchaseCost !== undefined) {
        nextDoc.purchaseCost = purchaseCost;
      } else if ('purchaseCost' in existing) {
        nextDoc.purchaseCost = deleteField();
      }
      if (params.photoAssetId !== undefined) {
        nextDoc.photoAssetId = params.photoAssetId ? params.photoAssetId.slice(0, 128) : '';
      }

      tx.update(ref, nextDoc);
    });

    await writeAuditLog({
      actor: params.actor,
      action: 'ASSET_UPDATED',
      entityType: 'CompanyAsset',
      entityId: params.assetId,
      previousValues,
      updatedValues: {
        assetTag,
        name,
        condition: params.condition,
        status: params.status,
      },
      summary: `Updated asset ${assetTag} (${name}) — Status: ${params.status}, Condition: ${params.condition}.`,
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') ||
        err.message.includes('Duplicate') ||
        err.message.includes('Return Asset') ||
        err.message.includes('Assign Asset') ||
        err.message.includes('Cross-company') ||
        err.message.includes('transfer') ||
        err.message.includes('MyGrade'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `assets/${params.assetId}`);
  }
}

export async function updateAssetStatus(params: {
  assetId: string;
  actor: Employee;
  canManageAssets: boolean;
  status: Exclude<AssetStatus, 'Assigned'>;
  condition?: AssetCondition;
  notes?: string;
}): Promise<void> {
  const isSuperAdmin = params.actor.role === 'super_admin';
  const isAllowedLeader = params.actor.role === 'team_leader' && params.canManageAssets;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('You do not have permission to update asset statuses.');
  }
  const nextStatus = params.status as AssetStatus;
  if (!ASSET_STATUSES.includes(nextStatus) || nextStatus === 'Assigned') {
    throw new Error('Select Available, Under repair, Damaged, Lost, or Retired.');
  }

  const ref = doc(db, 'assets', params.assetId);
  const actorCompanyId = normalizeCompanyId(params.actor.companyId);

  try {
    let assetTag = params.assetId;
    let previousStatus: AssetStatus = 'Available';
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Asset record not found.');
      const existing = snap.data() as CompanyAsset;
      assetTag = existing.assetTag;
      previousStatus = existing.status;

      if (!isSuperAdmin && existing.companyId !== actorCompanyId) {
        throw new Error('Cross-company asset edits are restricted to Super Admin.');
      }
      if (existing.currentAssignmentId || existing.status === 'Assigned') {
        throw new Error('Assigned assets must be returned or transferred before changing status.');
      }

      const patch: Record<string, unknown> = {
        status: params.status,
        updatedAt: serverTimestamp(),
      };
      if (params.condition && ASSET_CONDITIONS.includes(params.condition)) {
        patch.condition = params.condition;
      }
      if (params.notes !== undefined) {
        patch.notes = params.notes.trim().slice(0, 500);
      }
      tx.update(ref, patch);
    });

    await writeAuditLog({
      actor: params.actor,
      action: 'ASSET_STATUS_UPDATED',
      entityType: 'CompanyAsset',
      entityId: params.assetId,
      previousValues: { status: previousStatus },
      updatedValues: { status: params.status, condition: params.condition },
      summary: `Updated status of ${assetTag} from ${previousStatus} to ${params.status}.`,
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') ||
        err.message.includes('Cross-company') ||
        err.message.includes('Assigned assets'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `assets/${params.assetId}`);
  }
}

export async function assignAssetToEmployee(params: {
  assetId: string;
  targetEmployee: Employee;
  actor: Employee;
  canManageAssets: boolean;
  assignedDate: string;
  conditionOnAssign: AssetCondition;
  assignRemarks?: string;
}): Promise<AssetAssignment> {
  const isSuperAdmin = params.actor.role === 'super_admin';
  const isAllowedLeader = params.actor.role === 'team_leader' && params.canManageAssets;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('You do not have permission to assign assets.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.assignedDate.trim())) {
    throw new Error('Assignment date must be in YYYY-MM-DD format.');
  }
  if (params.targetEmployee.status !== 'Active') {
    throw new Error(
      `Cannot assign asset to ${params.targetEmployee.fullName} (${params.targetEmployee.status}). Select an Active employee.`
    );
  }

  const actorUid = auth.currentUser?.uid || params.actor.uid;
  const actorName = (params.actor.fullName || params.actor.email || 'Admin').trim().slice(0, 120);
  const actorCompanyId = normalizeCompanyId(params.actor.companyId);
  const targetCompanyId = normalizeCompanyId(params.targetEmployee.companyId);
  const assignmentId = makeSafeId('asg');
  const nowIso = new Date().toISOString();
  const assetRef = doc(db, 'assets', params.assetId);
  const assignmentRef = doc(db, 'assetAssignments', assignmentId);

  let createdAssignment: AssetAssignment | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(assetRef);
      if (!snap.exists()) {
        throw new Error('Asset record not found.');
      }
      const asset = { id: snap.id, ...(snap.data() as Omit<CompanyAsset, 'id'>) };

      if (!isSuperAdmin && asset.companyId !== actorCompanyId) {
        throw new Error('Cross-company asset assignment is restricted to Super Admin.');
      }
      if (asset.companyId !== targetCompanyId) {
        throw new Error(
          `Company mismatch: ${asset.assetTag} belongs to ${asset.companyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'}, whereas ${params.targetEmployee.fullName} belongs to ${targetCompanyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'}.`
        );
      }
      if (asset.status !== 'Available' || asset.currentAssignmentId) {
        throw new Error(`Asset ${asset.assetTag} is currently ${asset.status} and cannot be assigned.`);
      }

      const assignmentPayload = cleanObject({
        assetId: asset.id,
        assetTag: asset.assetTag,
        assetName: asset.name,
        assetCategory: asset.category,
        assetBrand: asset.brand || undefined,
        assetModel: asset.model || undefined,
        serialNumber: asset.serialNumber || undefined,
        photoAssetId: asset.photoAssetId || undefined,
        companyId: asset.companyId,
        employeeId: params.targetEmployee.id,
        employeeUid: params.targetEmployee.uid || '',
        employeeCode: (params.targetEmployee.employeeCode || 'EMP').slice(0, 40),
        employeeName: params.targetEmployee.fullName.slice(0, 120),
        department: (params.targetEmployee.department || 'General').slice(0, 80),
        managerUid: params.targetEmployee.managerUid || undefined,
        assignedDate: params.assignedDate.trim(),
        assignedByUid: actorUid,
        assignedByName: actorName,
        conditionOnAssign: params.conditionOnAssign,
        assignRemarks: params.assignRemarks?.trim().slice(0, 500) || undefined,
        acknowledged: false,
        returned: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(assignmentRef, assignmentPayload);
      tx.update(assetRef, {
        status: 'Assigned',
        condition: params.conditionOnAssign,
        currentAssignmentId: assignmentId,
        assignedToEmployeeId: params.targetEmployee.id,
        assignedToEmployeeUid: params.targetEmployee.uid || '',
        assignedToEmployeeName: params.targetEmployee.fullName.slice(0, 120),
        assignedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });

      createdAssignment = {
        id: assignmentId,
        ...(assignmentPayload as unknown as Omit<AssetAssignment, 'id'>),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });

    await writeAuditLog({
      actor: params.actor,
      action: 'ASSET_ASSIGNED',
      entityType: 'CompanyAsset',
      entityId: params.assetId,
      updatedValues: {
        assignmentId,
        employeeId: params.targetEmployee.id,
        employeeName: params.targetEmployee.fullName,
        assignedDate: params.assignedDate,
        conditionOnAssign: params.conditionOnAssign,
      },
      summary: `Assigned ${createdAssignment!.assetTag} (${createdAssignment!.assetName}) to ${params.targetEmployee.fullName} (${params.targetEmployee.employeeCode}).`,
    });

    return createdAssignment!;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') ||
        err.message.includes('Company mismatch') ||
        err.message.includes('cannot be assigned') ||
        err.message.includes('Cross-company') ||
        err.message.includes('Cannot assign'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `assets/${params.assetId}`);
  }
}

export async function transferAssetToEmployee(params: {
  assetId: string;
  targetEmployee: Employee;
  actor: Employee;
  canManageAssets: boolean;
  transferDate: string;
  conditionOnTransfer: AssetCondition;
  transferRemarks?: string;
}): Promise<AssetAssignment> {
  const isSuperAdmin = params.actor.role === 'super_admin';
  const isAllowedLeader = params.actor.role === 'team_leader' && params.canManageAssets;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('You do not have permission to transfer assets.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.transferDate.trim())) {
    throw new Error('Transfer date must be in YYYY-MM-DD format.');
  }
  if (params.targetEmployee.status !== 'Active') {
    throw new Error(
      `Cannot transfer asset to ${params.targetEmployee.fullName} (${params.targetEmployee.status}). Select an Active employee.`
    );
  }

  const actorUid = auth.currentUser?.uid || params.actor.uid;
  const actorName = (params.actor.fullName || params.actor.email || 'Admin').trim().slice(0, 120);
  const actorCompanyId = normalizeCompanyId(params.actor.companyId);
  const targetCompanyId = normalizeCompanyId(params.targetEmployee.companyId);
  const newAssignmentId = makeSafeId('asg');
  const nowIso = new Date().toISOString();
  const assetRef = doc(db, 'assets', params.assetId);
  const newAssignmentRef = doc(db, 'assetAssignments', newAssignmentId);

  let createdAssignment: AssetAssignment | null = null;
  let previousAssigneeName = '';
  let previousEmployeeId = '';

  try {
    await runTransaction(db, async (tx) => {
      const assetSnap = await tx.get(assetRef);
      if (!assetSnap.exists()) {
        throw new Error('Asset record not found.');
      }
      const asset = { id: assetSnap.id, ...(assetSnap.data() as Omit<CompanyAsset, 'id'>) };

      if (!isSuperAdmin && asset.companyId !== actorCompanyId) {
        throw new Error('Cross-company asset transfer is restricted to Super Admin.');
      }
      if (asset.companyId !== targetCompanyId) {
        throw new Error(
          `Company mismatch: ${asset.assetTag} belongs to ${asset.companyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'}, whereas ${params.targetEmployee.fullName} belongs to ${targetCompanyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'}.`
        );
      }
      if (asset.status !== 'Assigned' || !asset.currentAssignmentId) {
        throw new Error(`Asset ${asset.assetTag} must currently be Assigned to transfer custody.`);
      }
      if (asset.assignedToEmployeeId === params.targetEmployee.id) {
        throw new Error(`${asset.assetTag} is already assigned to ${params.targetEmployee.fullName}.`);
      }

      const prevAsgRef = doc(db, 'assetAssignments', asset.currentAssignmentId);
      const prevAsgSnap = await tx.get(prevAsgRef);
      if (!prevAsgSnap.exists()) {
        throw new Error('Current active assignment record not found.');
      }
      const prevAsg = prevAsgSnap.data() as AssetAssignment;
      if (prevAsg.returned) {
        throw new Error('Previous assignment record was already closed.');
      }

      previousAssigneeName = prevAsg.employeeName;
      previousEmployeeId = prevAsg.employeeId;

      const userNote = params.transferRemarks?.trim() || '';
      const closeNote = userNote
        ? `Transferred to ${params.targetEmployee.fullName} (${params.targetEmployee.employeeCode}): ${userNote}`.slice(0, 500)
        : `Transferred to ${params.targetEmployee.fullName} (${params.targetEmployee.employeeCode}).`.slice(0, 500);
      const openNote = userNote
        ? `Transferred from ${prevAsg.employeeName} (${prevAsg.employeeCode}): ${userNote}`.slice(0, 500)
        : `Transferred from ${prevAsg.employeeName} (${prevAsg.employeeCode}).`.slice(0, 500);

      tx.update(prevAsgRef, {
        returned: true,
        returnDate: params.transferDate.trim(),
        returnCondition: params.conditionOnTransfer,
        returnRemarks: closeNote,
        returnedByAdminUid: actorUid,
        returnedByAdminName: actorName,
        returnedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const newPayload = cleanObject({
        assetId: asset.id,
        assetTag: asset.assetTag,
        assetName: asset.name,
        assetCategory: asset.category,
        assetBrand: asset.brand || undefined,
        assetModel: asset.model || undefined,
        serialNumber: asset.serialNumber || undefined,
        photoAssetId: asset.photoAssetId || undefined,
        companyId: asset.companyId,
        employeeId: params.targetEmployee.id,
        employeeUid: params.targetEmployee.uid || '',
        employeeCode: (params.targetEmployee.employeeCode || 'EMP').slice(0, 40),
        employeeName: params.targetEmployee.fullName.slice(0, 120),
        department: (params.targetEmployee.department || 'General').slice(0, 80),
        managerUid: params.targetEmployee.managerUid || undefined,
        assignedDate: params.transferDate.trim(),
        assignedByUid: actorUid,
        assignedByName: actorName,
        conditionOnAssign: params.conditionOnTransfer,
        assignRemarks: openNote,
        acknowledged: false,
        returned: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(newAssignmentRef, newPayload);
      tx.update(assetRef, {
        status: 'Assigned',
        condition: params.conditionOnTransfer,
        currentAssignmentId: newAssignmentId,
        assignedToEmployeeId: params.targetEmployee.id,
        assignedToEmployeeUid: params.targetEmployee.uid || '',
        assignedToEmployeeName: params.targetEmployee.fullName.slice(0, 120),
        assignedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });

      createdAssignment = {
        id: newAssignmentId,
        ...(newPayload as unknown as Omit<AssetAssignment, 'id'>),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });

    await writeAuditLog({
      actor: params.actor,
      action: 'ASSET_TRANSFERRED',
      entityType: 'CompanyAsset',
      entityId: params.assetId,
      previousValues: {
        employeeId: previousEmployeeId,
        employeeName: previousAssigneeName,
      },
      updatedValues: {
        assignmentId: newAssignmentId,
        employeeId: params.targetEmployee.id,
        employeeName: params.targetEmployee.fullName,
        transferDate: params.transferDate,
        conditionOnTransfer: params.conditionOnTransfer,
      },
      summary: `Transferred ${createdAssignment!.assetTag} (${createdAssignment!.assetName}) from ${previousAssigneeName} to ${params.targetEmployee.fullName} (${params.targetEmployee.employeeCode}).`,
    });

    return createdAssignment!;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') ||
        err.message.includes('Company mismatch') ||
        err.message.includes('must currently be Assigned') ||
        err.message.includes('already assigned') ||
        err.message.includes('already closed') ||
        err.message.includes('Cross-company') ||
        err.message.includes('Cannot transfer'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `assets/${params.assetId}`);
  }
}

export async function acknowledgeAssetAssignment(params: {
  assignmentId: string;
  actor: Employee;
}): Promise<void> {
  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const callerName = (params.actor.fullName || params.actor.email || 'Employee').trim().slice(0, 120);
  const nowIso = new Date().toISOString();
  const ref = doc(db, 'assetAssignments', params.assignmentId);

  let assignmentSnap: AssetAssignment | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Asset assignment record not found.');
      }
      const existing = { id: snap.id, ...(snap.data() as Omit<AssetAssignment, 'id'>) };
      assignmentSnap = existing;

      const isOwnerByUid = Boolean(callerUid) && existing.employeeUid === callerUid;
      const isOwnerByEmployeeId = Boolean(params.actor.id) && existing.employeeId === params.actor.id;
      if (!isOwnerByUid && !isOwnerByEmployeeId) {
        throw new Error('Only the assigned employee can confirm receipt of this asset.');
      }
      if (existing.returned) {
        throw new Error('This asset assignment has already been returned.');
      }
      if (existing.acknowledged) {
        throw new Error('Receipt of this asset has already been confirmed.');
      }

      tx.update(ref, {
        acknowledged: true,
        acknowledgedByUid: callerUid,
        acknowledgedByName: callerName,
        acknowledgedAtIso: nowIso,
        acknowledgedAt: serverTimestamp(),
        acknowledgmentStatement: ASSET_ACKNOWLEDGMENT_NOTICE.slice(0, 300),
        updatedAt: serverTimestamp(),
      });
    });

    const a = assignmentSnap as AssetAssignment | null;
    await writeAuditLog({
      actor: params.actor,
      action: 'ASSET_ACKNOWLEDGED',
      entityType: 'AssetAssignment',
      entityId: params.assignmentId,
      updatedValues: {
        assetId: a?.assetId,
        assetTag: a?.assetTag,
        acknowledgedAtIso: nowIso,
      },
      summary: `${callerName} confirmed custody receipt of asset ${a?.assetTag || params.assignmentId} (${a?.assetName || ''}).`,
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') ||
        err.message.includes('assigned employee') ||
        err.message.includes('already been'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `assetAssignments/${params.assignmentId}`);
  }
}

export async function returnAssignedAsset(params: {
  assignmentId: string;
  actor: Employee;
  canManageAssets: boolean;
  returnDate: string;
  returnCondition: AssetCondition;
  nextAssetStatus: Exclude<AssetStatus, 'Assigned'>;
  returnRemarks?: string;
}): Promise<void> {
  const isSuperAdmin = params.actor.role === 'super_admin';
  const isAllowedLeader = params.actor.role === 'team_leader' && params.canManageAssets;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('You do not have permission to process asset returns.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.returnDate.trim())) {
    throw new Error('Return date must be in YYYY-MM-DD format.');
  }

  const actorUid = auth.currentUser?.uid || params.actor.uid;
  const actorName = (params.actor.fullName || params.actor.email || 'Admin').trim().slice(0, 120);
  const actorCompanyId = normalizeCompanyId(params.actor.companyId);
  const assignmentRef = doc(db, 'assetAssignments', params.assignmentId);

  let assignmentSnap: AssetAssignment | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const asgSnap = await tx.get(assignmentRef);
      if (!asgSnap.exists()) {
        throw new Error('Asset assignment record not found.');
      }
      const existingAsg = { id: asgSnap.id, ...(asgSnap.data() as Omit<AssetAssignment, 'id'>) };
      assignmentSnap = existingAsg;

      if (!isSuperAdmin && existingAsg.companyId !== actorCompanyId) {
        throw new Error('Cross-company asset return processing is restricted to Super Admin.');
      }
      if (existingAsg.returned) {
        throw new Error('This asset assignment has already been marked returned.');
      }

      const assetRef = doc(db, 'assets', existingAsg.assetId);
      const assetSnap = await tx.get(assetRef);

      tx.update(assignmentRef, {
        returned: true,
        returnDate: params.returnDate.trim(),
        returnCondition: params.returnCondition,
        returnRemarks: params.returnRemarks?.trim().slice(0, 500) || '',
        returnedByAdminUid: actorUid,
        returnedByAdminName: actorName,
        returnedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (assetSnap.exists()) {
        tx.update(assetRef, {
          status: params.nextAssetStatus,
          condition: params.returnCondition,
          currentAssignmentId: deleteField(),
          assignedToEmployeeId: deleteField(),
          assignedToEmployeeUid: deleteField(),
          assignedToEmployeeName: deleteField(),
          assignedAtIso: deleteField(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    const a = assignmentSnap as AssetAssignment | null;
    await writeAuditLog({
      actor: params.actor,
      action: 'ASSET_RETURNED',
      entityType: 'AssetAssignment',
      entityId: params.assignmentId,
      previousValues: { returned: false, status: 'Assigned' },
      updatedValues: {
        returned: true,
        returnDate: params.returnDate,
        returnCondition: params.returnCondition,
        nextAssetStatus: params.nextAssetStatus,
      },
      summary: `Recorded return of ${a?.assetTag || ''} from ${a?.employeeName || 'employee'} -> Asset status: ${params.nextAssetStatus} (${params.returnCondition}).`,
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') ||
        err.message.includes('already been') ||
        err.message.includes('Cross-company'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `assetAssignments/${params.assignmentId}`);
  }
}

export const ASSET_IMPORT_TEMPLATE_CSV = [
  'Asset Tag,Asset Name,Category,Brand,Model,Serial Number,Company,Purchase Date,Purchase Value,Currency,Warranty Expiry,Condition,Status,Notes,Assigned Employee Code,Assignment Date,Condition On Assign,Assignment Notes',
  'AST-101,MacBook Pro 14 M3,Laptop,Apple,A2918,C02ZK123MD6R,TalentGrade,2026-01-15,185000,INR,2029-01-14,Good,Assigned,Issued with 70W USB-C adapter,TG-001,2026-01-16,Good,Handed over during onboarding',
  'AST-102,Ergonomic Mesh Chair,Furniture,Featherlite,Liberate,FL-CH-9082,TalentGrade,2026-02-01,14500,INR,,New,Available,In Mumbai stockroom,,,,',
].join('\n');

export function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v !== '')) {
    rows.push(row);
  }
  return rows;
}

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIAS_MAP: Record<string, string> = {
  assettag: 'assetTag',
  assetid: 'assetTag',
  inventoryid: 'assetTag',
  assettaginventoryid: 'assetTag',
  tag: 'assetTag',
  assetname: 'name',
  name: 'name',
  itemname: 'name',
  category: 'category',
  assetcategory: 'category',
  brand: 'brand',
  model: 'model',
  serialnumber: 'serialNumber',
  serial: 'serialNumber',
  sn: 'serialNumber',
  company: 'company',
  companyid: 'company',
  entity: 'company',
  purchasedate: 'purchaseDate',
  purchasevalue: 'purchaseCost',
  purchasecost: 'purchaseCost',
  cost: 'purchaseCost',
  value: 'purchaseCost',
  currency: 'currency',
  warrantyexpiry: 'warrantyExpiry',
  warranty: 'warrantyExpiry',
  condition: 'condition',
  assetcondition: 'condition',
  status: 'status',
  assetstatus: 'status',
  notes: 'notes',
  remarks: 'notes',
  assignedemployeecode: 'assignedEmployee',
  employeecode: 'assignedEmployee',
  employeeid: 'assignedEmployee',
  assignedto: 'assignedEmployee',
  assignedemployee: 'assignedEmployee',
  employeeemail: 'assignedEmployee',
  assignmentdate: 'assignedDate',
  assigneddate: 'assignedDate',
  conditiononassign: 'conditionOnAssign',
  conditionatassignment: 'conditionOnAssign',
  assignmentcondition: 'conditionOnAssign',
  assignmentnotes: 'assignRemarks',
  assignmentremarks: 'assignRemarks',
  handoverremarks: 'assignRemarks',
};

function matchEnumCaseInsensitive<T extends readonly string[]>(
  raw: string,
  allowed: T
): T[number] | undefined {
  const norm = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return allowed.find((item) => item.toLowerCase() === norm);
}

export interface ParsedAssetImportRow {
  rowNumber: number;
  valid: boolean;
  errors: string[];
  assetTag: string;
  name: string;
  category: AssetCategory;
  brand?: string;
  model?: string;
  serialNumber?: string;
  companyId: CompanyId;
  purchaseDate?: string;
  purchaseCost?: number;
  currency: SupportedCurrency;
  warrantyExpiry?: string;
  condition: AssetCondition;
  status: AssetStatus;
  notes?: string;
  matchedEmployee?: Employee;
  assignedDate?: string;
  conditionOnAssign?: AssetCondition;
  assignRemarks?: string;
}

export function parseAssetImportCsv(params: {
  csvText: string;
  defaultCompanyId: CompanyId;
  isSuperAdmin: boolean;
  employees: Employee[];
  existingAssets: CompanyAsset[];
  todayDate: string;
}): { rows: ParsedAssetImportRow[]; fatalError?: string } {
  const matrix = parseCsvRows(params.csvText);
  if (matrix.length < 2) {
    return {
      rows: [],
      fatalError: 'CSV must include a header row and at least one asset row.',
    };
  }

  const headers = matrix[0].map((h) => HEADER_ALIAS_MAP[normalizeHeaderKey(h)] || '');
  if (!headers.includes('assetTag') || !headers.includes('name')) {
    return {
      rows: [],
      fatalError: 'CSV header must contain "Asset Tag" and "Asset Name" columns.',
    };
  }

  const existingTags = new Set(
    params.existingAssets.map((a) => (a.assetTag || '').trim().toUpperCase()).filter(Boolean)
  );
  const existingSerials = new Set(
    params.existingAssets.map((a) => (a.serialNumber || '').trim().toLowerCase()).filter(Boolean)
  );
  const seenBatchTags = new Set<string>();
  const seenBatchSerials = new Set<string>();

  const rows: ParsedAssetImportRow[] = [];

  for (let idx = 1; idx < matrix.length; idx += 1) {
    const rawCells = matrix[idx];
    const rec: Record<string, string> = {};
    headers.forEach((key, colIdx) => {
      if (key && rawCells[colIdx] !== undefined) {
        rec[key] = rawCells[colIdx];
      }
    });

    const errors: string[] = [];
    const assetTag = (rec.assetTag || '').trim().toUpperCase();
    const name = (rec.name || '').trim();
    const serialNumber = (rec.serialNumber || '').trim() || undefined;

    if (!assetTag) errors.push('Missing Asset Tag');
    else if (assetTag.length > 60) errors.push('Asset Tag exceeds 60 characters');
    if (!name) errors.push('Missing Asset Name');
    else if (name.length > 120) errors.push('Asset Name exceeds 120 characters');

    if (assetTag) {
      if (existingTags.has(assetTag)) errors.push(`Asset Tag ${assetTag} already exists`);
      else if (seenBatchTags.has(assetTag)) errors.push(`Duplicate Asset Tag ${assetTag} in CSV`);
      seenBatchTags.add(assetTag);
    }
    if (serialNumber) {
      const serialNorm = serialNumber.toLowerCase();
      if (existingSerials.has(serialNorm)) errors.push(`Serial ${serialNumber} already exists`);
      else if (seenBatchSerials.has(serialNorm)) errors.push(`Duplicate Serial ${serialNumber} in CSV`);
      seenBatchSerials.add(serialNorm);
    }

    const rawCo = (rec.company || '').trim().toLowerCase();
    let companyId: CompanyId = params.defaultCompanyId;
    if (rawCo) {
      if (rawCo === 'talentgrade' || rawCo === 'tg' || rawCo.includes('talent')) {
        companyId = 'talentgrade';
      } else if (rawCo === 'mygrade' || rawCo === 'mg' || rawCo.includes('mygrade')) {
        companyId = 'mygrade';
      } else {
        errors.push(`Unknown Company "${rec.company}"`);
      }
    }
    if (!params.isSuperAdmin && companyId !== params.defaultCompanyId) {
      errors.push('Cannot import assets for another company');
    }

    const rawCategory = (rec.category || 'Other').trim();
    const matchedCat = matchEnumCaseInsensitive(rawCategory, ASSET_CATEGORIES);
    if (!matchedCat) errors.push(`Invalid category "${rawCategory}"`);
    const category: AssetCategory = matchedCat || 'Other';

    const rawCondition = (rec.condition || 'Good').trim();
    const matchedCond = matchEnumCaseInsensitive(rawCondition, ASSET_CONDITIONS);
    if (!matchedCond) errors.push(`Invalid condition "${rawCondition}"`);
    const condition: AssetCondition = matchedCond || 'Good';

    let purchaseCost: number | undefined;
    if ((rec.purchaseCost || '').trim()) {
      const n = Number(rec.purchaseCost.replace(/,/g, ''));
      if (Number.isNaN(n) || n < 0 || n > 100000000) {
        errors.push(`Invalid purchase value "${rec.purchaseCost}"`);
      } else {
        purchaseCost = Math.round(n * 100) / 100;
      }
    }

    const rawCurr = (rec.currency || 'INR').trim().toUpperCase();
    let currency: SupportedCurrency = rawCurr === 'AED' ? 'AED' : 'INR';
    if (rawCurr && rawCurr !== 'INR' && rawCurr !== 'AED') {
      errors.push(`Unsupported currency "${rec.currency}"`);
    }
    if (companyId === 'mygrade' && currency !== 'INR') {
      errors.push('MyGrade assets must use INR');
      currency = 'INR';
    }

    const purchaseDate = (rec.purchaseDate || '').trim() || undefined;
    if (purchaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      errors.push('Purchase date must be YYYY-MM-DD');
    }
    const warrantyExpiry = (rec.warrantyExpiry || '').trim() || undefined;
    if (warrantyExpiry && !/^\d{4}-\d{2}-\d{2}$/.test(warrantyExpiry)) {
      errors.push('Warranty expiry must be YYYY-MM-DD');
    }

    const assigneeLookup = (rec.assignedEmployee || '').trim();
    let matchedEmployee: Employee | undefined;
    if (assigneeLookup) {
      const lookupLower = assigneeLookup.toLowerCase();
      matchedEmployee = params.employees.find(
        (e) =>
          (e.employeeCode || '').trim().toLowerCase() === lookupLower ||
          (e.email || '').trim().toLowerCase() === lookupLower ||
          e.id.toLowerCase() === lookupLower
      );
      if (!matchedEmployee) {
        errors.push(`Employee "${assigneeLookup}" not found`);
      } else {
        if (matchedEmployee.status !== 'Active') {
          errors.push(`Employee ${matchedEmployee.fullName} is ${matchedEmployee.status}`);
        }
        if (normalizeCompanyId(matchedEmployee.companyId) !== companyId) {
          errors.push(`Company mismatch with employee ${matchedEmployee.fullName}`);
        }
      }
    }

    const rawStatus = (rec.status || (matchedEmployee ? 'Assigned' : 'Available')).trim();
    const matchedStatus = matchEnumCaseInsensitive(rawStatus, ASSET_STATUSES);
    if (!matchedStatus) {
      errors.push(`Invalid status "${rawStatus}"`);
    } else if (matchedStatus === 'Assigned' && !assigneeLookup) {
      errors.push('Status is Assigned but Assigned Employee Code is blank');
    }
    const status: AssetStatus = matchedEmployee ? 'Assigned' : matchedStatus || 'Available';

    const assignedDate = matchedEmployee
      ? (rec.assignedDate || '').trim() || params.todayDate
      : undefined;
    if (assignedDate && !/^\d{4}-\d{2}-\d{2}$/.test(assignedDate)) {
      errors.push('Assignment date must be YYYY-MM-DD');
    }

    let conditionOnAssign: AssetCondition | undefined;
    if (matchedEmployee) {
      const rawCondAssign = (rec.conditionOnAssign || '').trim();
      if (rawCondAssign) {
        const matchedCA = matchEnumCaseInsensitive(rawCondAssign, ASSET_CONDITIONS);
        if (!matchedCA) errors.push(`Invalid assignment condition "${rawCondAssign}"`);
        conditionOnAssign = matchedCA || condition;
      } else {
        conditionOnAssign = condition;
      }
    }

    rows.push({
      rowNumber: idx + 1,
      valid: errors.length === 0,
      errors,
      assetTag,
      name,
      category,
      brand: (rec.brand || '').trim().slice(0, 80) || undefined,
      model: (rec.model || '').trim().slice(0, 80) || undefined,
      serialNumber,
      companyId,
      purchaseDate,
      purchaseCost,
      currency,
      warrantyExpiry,
      condition,
      status,
      notes: (rec.notes || '').trim().slice(0, 500) || undefined,
      matchedEmployee,
      assignedDate,
      conditionOnAssign,
      assignRemarks: (rec.assignRemarks || '').trim().slice(0, 500) || undefined,
    });
  }

  return { rows };
}

export async function bulkImportAssets(params: {
  actor: Employee;
  canManageAssets: boolean;
  rows: ParsedAssetImportRow[];
  existingAssets: CompanyAsset[];
}): Promise<{
  importedCount: number;
  assignedCount: number;
  failed: Array<{ rowNumber: number; assetTag: string; error: string }>;
}> {
  const validRows = params.rows.filter((r) => r.valid);
  const runningAssets = [...params.existingAssets];
  let importedCount = 0;
  let assignedCount = 0;
  const failed: Array<{ rowNumber: number; assetTag: string; error: string }> = [];

  for (const row of validRows) {
    try {
      const created = await createCompanyAsset({
        actor: params.actor,
        canManageAssets: params.canManageAssets,
        assetTag: row.assetTag,
        name: row.name,
        category: row.category,
        brand: row.brand,
        model: row.model,
        serialNumber: row.serialNumber,
        purchaseDate: row.purchaseDate,
        purchaseCost: row.purchaseCost,
        currency: row.currency,
        warrantyExpiry: row.warrantyExpiry,
        condition: row.condition,
        status: row.status,
        companyId: row.companyId,
        notes: row.notes,
        initialAssignment:
          row.matchedEmployee && row.assignedDate
            ? {
                targetEmployee: row.matchedEmployee,
                assignedDate: row.assignedDate,
                conditionOnAssign: row.conditionOnAssign || row.condition,
                assignRemarks: row.assignRemarks,
              }
            : undefined,
        skipDuplicateQuery: runningAssets,
      });
      runningAssets.push(created);
      importedCount += 1;
      if (row.matchedEmployee) assignedCount += 1;
    } catch (err) {
      failed.push({
        rowNumber: row.rowNumber,
        assetTag: row.assetTag || `Row ${row.rowNumber}`,
        error: err instanceof Error ? err.message : 'Import failed',
      });
    }
  }

  return { importedCount, assignedCount, failed };
}
