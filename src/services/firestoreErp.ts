import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { getReadyDb, handleFirestoreError, OperationType } from '../firebase';
import type {
  CityLedgerEntry,
  CityLedgerStatus,
  DailyRevenue,
  ErpDatabase,
  ExpenseCategory,
  ExpenseEntry,
  InspectionItem,
  InspectionPriority,
  InspectionStatus,
  LogisticsDeductionEntry,
  OperationalIssue,
  OutletRecord,
  PaymentMethod,
  QualityAssuranceEntry,
  SatisfactionEntry,
  StaffKpiEvaluation,
  StaffMember,
  StaffRole,
  StaffStatus,
  WorkingPlanArea,
  WorkingPlanItem,
  WorkingPlanStatus,
} from '../types/erp';
import { getTodayIsoDate } from '../utils/formatters';

const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const CATEGORY_PAYMENT_MAP: Record<ExpenseCategory, PaymentMethod> = {
  ATK_OUTLET: 'Petty Cash',
  ATK_YM: 'RO',
  CHEMICAL_OUTLET: 'Petty Cash',
  CHEMICAL_YM: 'RO',
};

const VALID_CITY_LEDGER_STATUSES: CityLedgerStatus[] = ['Open', 'Sebagian', 'Lunas'];
const VALID_ISSUE_CATEGORIES = ['External Issue', 'Guest Comment Issue', 'Google Review Issue'] as const;
const VALID_ISSUE_STATUSES = ['Open', 'In Progress', 'Resolved'] as const;
const VALID_INSPECTION_PRIORITIES: InspectionPriority[] = ['URGENT', 'CRITICAL', 'NO_URGENT'];
const VALID_INSPECTION_STATUSES: InspectionStatus[] = ['Open', 'In Progress', 'Complete'];
const VALID_WORKING_PLAN_STATUSES: WorkingPlanStatus[] = ['Planned', 'In Progress', 'Done', 'Tertunda'];
const VALID_WORKING_PLAN_AREAS: WorkingPlanArea[] = [
  'Operasional',
  'Kitchen',
  'Service & Bar',
  'Maintenance & Kebersihan',
  'Administrasi & Stok',
];
const VALID_STAFF_ROLES: StaffRole[] = [
  'Restaurant Manager',
  'Restaurant Supervisor',
  'Restaurant Captain',
  'Cashier',
  'Greeter',
  'Checker',
  'Server',
];
const VALID_STAFF_STATUSES: StaffStatus[] = ['Aktif', 'Nonaktif'];

const SUBCOLLECTION_NAMES = [
  'revenues',
  'expenses',
  'qualityAssurances',
  'logisticsDeductions',
  'cityLedgers',
  'satisfactions',
  'staff',
  'staffKpis',
  'issues',
  'inspections',
  'workingPlans',
] as const;

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).replace(/[^a-zA-Z0-9]/g, 'x');
  return `${prefix}-${Date.now()}-${rand}`;
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampRequiredStr(val: unknown, maxLen: number, fallback: string): string {
  const clean = clampStr(val, maxLen);
  return clean.length > 0 ? clean : fallback.slice(0, maxLen);
}

function clampDate(val: unknown): string {
  const clean = String(val ?? '').trim().slice(0, 10);
  return DATE_PATTERN.test(clean) ? clean : getTodayIsoDate();
}

function clampOptionalDate(val: unknown): string {
  const clean = String(val ?? '').trim().slice(0, 10);
  return DATE_PATTERN.test(clean) ? clean : '';
}

function clampNonNeg(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, n);
}

function clampPositive(val: unknown, fallback = 1): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return n;
}

function clampScore(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

function toIsoString(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof ts === 'string' && ts) return ts;
  return new Date().toISOString();
}

function sortByDateDesc<T extends { createdAt: string }>(
  items: T[],
  getDate: (item: T) => string
): T[] {
  return [...items].sort((a, b) => {
    const cmp = getDate(b).localeCompare(getDate(a));
    if (cmp !== 0) return cmp;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

async function listSubcollection(
  uid: string,
  outletId: string,
  subName: (typeof SUBCOLLECTION_NAMES)[number]
): Promise<Array<{ id: string; data: DocumentData }>> {
  const colPath = `outlets/${outletId}/${subName}`;
  try {
    const activeDb = await getReadyDb();
    const q = query(collection(activeDb, 'outlets', outletId, subName), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchUserOutlets(uid: string): Promise<OutletRecord[]> {
  try {
    const activeDb = await getReadyDb();
    const q = query(collection(activeDb, 'outlets'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        name: String(d.data().name ?? ''),
      }))
      .filter((o) => o.name.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'outlets');
  }
}

export async function createOutletDoc(uid: string, rawName: string): Promise<OutletRecord> {
  const name = clampStr(rawName, 80);
  if (!name) {
    throw new Error('Nama outlet wajib diisi.');
  }
  const id = makeId('out');
  const docPath = `outlets/${id}`;
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', id), {
      name,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, name };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteOutletCascade(uid: string, outletId: string): Promise<void> {
  const activeDb = await getReadyDb();
  // Delete subcollection documents FIRST while parent outlet still passes isOutletAccessible(outletId)
  for (const subName of SUBCOLLECTION_NAMES) {
    const colPath = `outlets/${outletId}/${subName}`;
    try {
      const q = query(collection(activeDb, 'outlets', outletId, subName), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      if (snap.empty) continue;
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(activeDb);
        const chunk = snap.docs.slice(i, i + 400);
        for (const docSnap of chunk) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colPath);
    }
  }

  const parentPath = `outlets/${outletId}`;
  try {
    await deleteDoc(doc(activeDb, 'outlets', outletId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, parentPath);
  }
}

// One-time isolated read ONLY for the single selected outlet (zero onSnapshot, zero cross-outlet read)
export async function fetchOutletData(
  uid: string,
  outletRecord: OutletRecord,
  allOutletNames: string[]
): Promise<ErpDatabase> {
  const outletId = outletRecord.id;
  const outletName = outletRecord.name;

  const [
    revDocs,
    expDocs,
    qaDocs,
    dedDocs,
    clDocs,
    satDocs,
    staffDocs,
    kpiDocs,
    issDocs,
    inspDocs,
    wpDocs,
  ] = await Promise.all([
    listSubcollection(uid, outletId, 'revenues'),
    listSubcollection(uid, outletId, 'expenses'),
    listSubcollection(uid, outletId, 'qualityAssurances'),
    listSubcollection(uid, outletId, 'logisticsDeductions'),
    listSubcollection(uid, outletId, 'cityLedgers'),
    listSubcollection(uid, outletId, 'satisfactions'),
    listSubcollection(uid, outletId, 'staff'),
    listSubcollection(uid, outletId, 'staffKpis'),
    listSubcollection(uid, outletId, 'issues'),
    listSubcollection(uid, outletId, 'inspections'),
    listSubcollection(uid, outletId, 'workingPlans'),
  ]);

  const revenues: DailyRevenue[] = sortByDateDesc(
    revDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      revenue: Number(data.revenue ?? 0),
      cover: Number(data.cover ?? 0),
      discount: Number(data.discount ?? 0),
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (r) => r.date
  );

  const expenses: ExpenseEntry[] = sortByDateDesc(
    expDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      category: data.category as ExpenseCategory,
      paymentMethod: data.paymentMethod as PaymentMethod,
      itemName: String(data.itemName ?? ''),
      qty: Number(data.qty ?? 1),
      unit: String(data.unit ?? 'pcs'),
      amount: Number(data.amount ?? 0),
      refNumber: String(data.refNumber ?? ''),
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (e) => e.date
  );

  const qualityAssurances: QualityAssuranceEntry[] = sortByDateDesc(
    qaDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      score: Number(data.score ?? 0),
      auditArea: String(data.auditArea ?? ''),
      auditor: String(data.auditor ?? ''),
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (q) => q.date
  );

  const logisticsDeductions: LogisticsDeductionEntry[] = sortByDateDesc(
    dedDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      itemName: String(data.itemName ?? ''),
      category: String(data.category ?? ''),
      refNumber: String(data.refNumber ?? ''),
      amount: Number(data.amount ?? 0),
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (d) => d.date
  );

  const cityLedgers: CityLedgerEntry[] = sortByDateDesc(
    clDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      companyName: String(data.companyName ?? ''),
      invoiceNumber: String(data.invoiceNumber ?? ''),
      dueDate: String(data.dueDate ?? ''),
      amount: Number(data.amount ?? 0),
      status: data.status as CityLedgerStatus,
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (c) => c.date
  );

  const satisfactions: SatisfactionEntry[] = sortByDateDesc(
    satDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      score: Number(data.score ?? 0),
      respondents: Number(data.respondents ?? 0),
      source: String(data.source ?? ''),
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (s) => s.date
  );

  const staff: StaffMember[] = [...staffDocs]
    .map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      name: String(data.name ?? ''),
      role: data.role as StaffRole,
      status: data.status as StaffStatus,
      joinDate: String(data.joinDate ?? ''),
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const staffKpis: StaffKpiEvaluation[] = sortByDateDesc(
    kpiDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      staffId: String(data.staffId ?? ''),
      staffName: String(data.staffName ?? ''),
      staffRole: data.staffRole as StaffRole,
      implementasiSos: Number(data.implementasiSos ?? 0),
      productKnowledge: Number(data.productKnowledge ?? 0),
      preparation: Number(data.preparation ?? 0),
      closingSection: Number(data.closingSection ?? 0),
      kpiScore: Number(data.kpiScore ?? 0),
      evaluator: String(data.evaluator ?? ''),
      notes: String(data.notes ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (k) => k.date
  );

  const issues: OperationalIssue[] = sortByDateDesc(
    issDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      category: data.category as OperationalIssue['category'],
      title: String(data.title ?? ''),
      detailIssue: String(data.detailIssue ?? ''),
      chronology: String(data.chronology ?? ''),
      analysis: String(data.analysis ?? ''),
      actionPlan: String(data.actionPlan ?? ''),
      preventive: String(data.preventive ?? ''),
      pic: String(data.pic ?? ''),
      status: data.status as OperationalIssue['status'],
      createdAt: toIsoString(data.createdAt),
    })),
    (i) => i.date
  );

  const inspections: InspectionItem[] = sortByDateDesc(
    inspDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      inputDate: String(data.inputDate ?? ''),
      findingItem: String(data.findingItem ?? ''),
      description: String(data.description ?? ''),
      priority: data.priority as InspectionPriority,
      status: data.status as InspectionStatus,
      pic: String(data.pic ?? ''),
      photoDataUrl: String(data.photoDataUrl ?? ''),
      photoName: String(data.photoName ?? ''),
      createdAt: toIsoString(data.createdAt),
    })),
    (i) => i.inputDate
  );

  const workingPlans: WorkingPlanItem[] = sortByDateDesc(
    wpDocs.map(({ id, data }) => ({
      id,
      outlet: String(data.outlet ?? outletName),
      date: String(data.date ?? ''),
      title: String(data.title ?? ''),
      description: String(data.description ?? ''),
      area: data.area as WorkingPlanArea,
      pic: String(data.pic ?? ''),
      status: data.status as WorkingPlanStatus,
      createdAt: toIsoString(data.createdAt),
    })),
    (w) => w.date
  );

  return {
    outlets: allOutletNames,
    activeOutlet: outletName,
    revenues,
    expenses,
    qualityAssurances,
    logisticsDeductions,
    cityLedgers,
    satisfactions,
    staff,
    staffKpis,
    issues,
    inspections,
    workingPlans,
  };
}

// --- DAILY REVENUE ---
export async function createRevenueDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<DailyRevenue, 'id' | 'createdAt'>
): Promise<DailyRevenue> {
  const id = makeId('rev');
  const docPath = `outlets/${outlet.id}/revenues/${id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    revenue: clampNonNeg(payload.revenue),
    cover: Math.round(clampNonNeg(payload.cover)),
    discount: clampNonNeg(payload.discount),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'revenues', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateRevenueDoc(
  outlet: OutletRecord,
  id: string,
  payload: Omit<DailyRevenue, 'id' | 'createdAt'>,
  currentCreatedAt: string
): Promise<DailyRevenue> {
  const docPath = `outlets/${outlet.id}/revenues/${id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    revenue: clampNonNeg(payload.revenue),
    cover: Math.round(clampNonNeg(payload.cover)),
    discount: clampNonNeg(payload.discount),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'revenues', id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: currentCreatedAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteSubdoc(
  outletId: string,
  subName: (typeof SUBCOLLECTION_NAMES)[number],
  id: string
): Promise<void> {
  const docPath = `outlets/${outletId}/${subName}/${id}`;
  try {
    const activeDb = await getReadyDb();
    await deleteDoc(doc(activeDb, 'outlets', outletId, subName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

// --- EXPENSE (CHEMICAL & ATK) ---
export async function createExpenseDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<ExpenseEntry, 'id' | 'createdAt' | 'paymentMethod'>
): Promise<ExpenseEntry> {
  const id = makeId('exp');
  const docPath = `outlets/${outlet.id}/expenses/${id}`;
  const category: ExpenseCategory = CATEGORY_PAYMENT_MAP[payload.category]
    ? payload.category
    : 'ATK_OUTLET';
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    category,
    paymentMethod: CATEGORY_PAYMENT_MAP[category],
    itemName: clampRequiredStr(payload.itemName, 120, 'Item'),
    qty: clampPositive(payload.qty, 1),
    unit: clampRequiredStr(payload.unit, 24, 'pcs'),
    amount: clampNonNeg(payload.amount),
    refNumber: clampStr(payload.refNumber, 64),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'expenses', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateExpenseDoc(
  outlet: OutletRecord,
  id: string,
  payload: Omit<ExpenseEntry, 'id' | 'createdAt' | 'paymentMethod'>,
  currentCreatedAt: string
): Promise<ExpenseEntry> {
  const docPath = `outlets/${outlet.id}/expenses/${id}`;
  const category: ExpenseCategory = CATEGORY_PAYMENT_MAP[payload.category]
    ? payload.category
    : 'ATK_OUTLET';
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    category,
    paymentMethod: CATEGORY_PAYMENT_MAP[category],
    itemName: clampRequiredStr(payload.itemName, 120, 'Item'),
    qty: clampPositive(payload.qty, 1),
    unit: clampRequiredStr(payload.unit, 24, 'pcs'),
    amount: clampNonNeg(payload.amount),
    refNumber: clampStr(payload.refNumber, 64),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'expenses', id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: currentCreatedAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- QUALITY ASSURANCE ---
export async function createQaDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<QualityAssuranceEntry, 'id' | 'createdAt'>
): Promise<QualityAssuranceEntry> {
  const id = makeId('qa');
  const docPath = `outlets/${outlet.id}/qualityAssurances/${id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    score: clampScore(payload.score),
    auditArea: clampRequiredStr(payload.auditArea, 80, 'Audit Lengkap Outlet'),
    auditor: clampRequiredStr(payload.auditor, 80, 'Tim QA'),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'qualityAssurances', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateQaDoc(
  outlet: OutletRecord,
  current: QualityAssuranceEntry,
  payload: Partial<Omit<QualityAssuranceEntry, 'id' | 'createdAt'>>
): Promise<QualityAssuranceEntry> {
  const docPath = `outlets/${outlet.id}/qualityAssurances/${current.id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
    date: clampDate(payload.date ?? current.date),
    score: payload.score !== undefined ? clampScore(payload.score) : current.score,
    auditArea: clampRequiredStr(payload.auditArea ?? current.auditArea, 80, 'Audit Lengkap Outlet'),
    auditor: clampRequiredStr(payload.auditor ?? current.auditor, 80, 'Tim QA'),
    notes: clampStr(payload.notes ?? current.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'qualityAssurances', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- POTONGAN LOGISTIK ---
export async function createDeductionDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<LogisticsDeductionEntry, 'id' | 'createdAt'>
): Promise<LogisticsDeductionEntry> {
  const id = makeId('log');
  const docPath = `outlets/${outlet.id}/logisticsDeductions/${id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    itemName: clampRequiredStr(payload.itemName, 120, 'Item Logistik'),
    category: clampRequiredStr(payload.category, 64, 'Selisih Stok'),
    refNumber: clampStr(payload.refNumber, 64),
    amount: clampNonNeg(payload.amount),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'logisticsDeductions', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateDeductionDoc(
  outlet: OutletRecord,
  current: LogisticsDeductionEntry,
  payload: Partial<Omit<LogisticsDeductionEntry, 'id' | 'createdAt'>>
): Promise<LogisticsDeductionEntry> {
  const docPath = `outlets/${outlet.id}/logisticsDeductions/${current.id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
    date: clampDate(payload.date ?? current.date),
    itemName: clampRequiredStr(payload.itemName ?? current.itemName, 120, 'Item Logistik'),
    category: clampRequiredStr(payload.category ?? current.category, 64, 'Selisih Stok'),
    refNumber: clampStr(payload.refNumber ?? current.refNumber, 64),
    amount: payload.amount !== undefined ? clampNonNeg(payload.amount) : current.amount,
    notes: clampStr(payload.notes ?? current.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'logisticsDeductions', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- CITY LEDGER ---
export async function createCityLedgerDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<CityLedgerEntry, 'id' | 'createdAt'>
): Promise<CityLedgerEntry> {
  const id = makeId('cl');
  const docPath = `outlets/${outlet.id}/cityLedgers/${id}`;
  const status: CityLedgerStatus = VALID_CITY_LEDGER_STATUSES.includes(payload.status)
    ? payload.status
    : 'Open';
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    companyName: clampRequiredStr(payload.companyName, 120, 'Klien'),
    invoiceNumber: clampStr(payload.invoiceNumber, 64),
    dueDate: clampOptionalDate(payload.dueDate),
    amount: clampNonNeg(payload.amount),
    status,
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'cityLedgers', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateCityLedgerDoc(
  outlet: OutletRecord,
  current: CityLedgerEntry,
  payload: Partial<Omit<CityLedgerEntry, 'id' | 'createdAt'>>
): Promise<CityLedgerEntry> {
  const docPath = `outlets/${outlet.id}/cityLedgers/${current.id}`;
  const nextStatus: CityLedgerStatus =
    payload.status && VALID_CITY_LEDGER_STATUSES.includes(payload.status)
      ? payload.status
      : current.status;

  const isStatusOnly =
    payload.status !== undefined &&
    payload.companyName === undefined &&
    payload.amount === undefined &&
    payload.date === undefined &&
    payload.invoiceNumber === undefined &&
    payload.dueDate === undefined &&
    payload.notes === undefined;

  try {
    const activeDb = await getReadyDb();
    if (isStatusOnly) {
      await updateDoc(doc(activeDb, 'outlets', outlet.id, 'cityLedgers', current.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      return { ...current, status: nextStatus };
    }

    const clean = {
      outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
      date: clampDate(payload.date ?? current.date),
      companyName: clampRequiredStr(payload.companyName ?? current.companyName, 120, 'Klien'),
      invoiceNumber: clampStr(payload.invoiceNumber ?? current.invoiceNumber, 64),
      dueDate: clampOptionalDate(payload.dueDate ?? current.dueDate),
      amount: payload.amount !== undefined ? clampNonNeg(payload.amount) : current.amount,
      status: nextStatus,
      notes: clampStr(payload.notes ?? current.notes, 500),
    };
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'cityLedgers', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- SATISFACTION ---
export async function createSatisfactionDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<SatisfactionEntry, 'id' | 'createdAt'>
): Promise<SatisfactionEntry> {
  const id = makeId('sat');
  const docPath = `outlets/${outlet.id}/satisfactions/${id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    score: clampScore(payload.score),
    respondents: Math.round(clampNonNeg(payload.respondents)),
    source: clampRequiredStr(payload.source, 64, 'Survey Outlet'),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'satisfactions', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateSatisfactionDoc(
  outlet: OutletRecord,
  current: SatisfactionEntry,
  payload: Partial<Omit<SatisfactionEntry, 'id' | 'createdAt'>>
): Promise<SatisfactionEntry> {
  const docPath = `outlets/${outlet.id}/satisfactions/${current.id}`;
  const clean = {
    outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
    date: clampDate(payload.date ?? current.date),
    score: payload.score !== undefined ? clampScore(payload.score) : current.score,
    respondents:
      payload.respondents !== undefined
        ? Math.round(clampNonNeg(payload.respondents))
        : current.respondents,
    source: clampRequiredStr(payload.source ?? current.source, 64, 'Survey Outlet'),
    notes: clampStr(payload.notes ?? current.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'satisfactions', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- STAFF MASTER ---
export async function createStaffDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<StaffMember, 'id' | 'createdAt'>
): Promise<StaffMember> {
  const id = makeId('stf');
  const docPath = `outlets/${outlet.id}/staff/${id}`;
  const role: StaffRole = VALID_STAFF_ROLES.includes(payload.role) ? payload.role : 'Server';
  const status: StaffStatus = VALID_STAFF_STATUSES.includes(payload.status) ? payload.status : 'Aktif';
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    name: clampRequiredStr(payload.name, 100, 'Staff'),
    role,
    status,
    joinDate: clampDate(payload.joinDate),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'staff', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateStaffDoc(
  uid: string,
  outlet: OutletRecord,
  current: StaffMember,
  payload: Partial<Omit<StaffMember, 'id' | 'createdAt'>>
): Promise<StaffMember> {
  const docPath = `outlets/${outlet.id}/staff/${current.id}`;
  const role: StaffRole =
    payload.role && VALID_STAFF_ROLES.includes(payload.role) ? payload.role : current.role;
  const status: StaffStatus =
    payload.status && VALID_STAFF_STATUSES.includes(payload.status)
      ? payload.status
      : current.status;
  const clean = {
    outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
    name: clampRequiredStr(payload.name ?? current.name, 100, current.name),
    role,
    status,
    joinDate: clampDate(payload.joinDate ?? current.joinDate),
    notes: clampStr(payload.notes ?? current.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'staff', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });

    // Keep denormalized staffName/staffRole in sync inside this outlet's staffKpis
    const kpiQuery = query(
      collection(activeDb, 'outlets', outlet.id, 'staffKpis'),
      where('ownerId', '==', uid),
      where('staffId', '==', current.id)
    );
    const kpiSnap = await getDocs(kpiQuery);
    if (!kpiSnap.empty) {
      for (let i = 0; i < kpiSnap.docs.length; i += 400) {
        const batch = writeBatch(activeDb);
        const chunk = kpiSnap.docs.slice(i, i + 400);
        for (const kDoc of chunk) {
          batch.update(kDoc.ref, {
            staffName: clean.name,
            staffRole: clean.role,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }

    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- STAFF KPI EVALUATION ---
export async function createStaffKpiDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<StaffKpiEvaluation, 'id' | 'createdAt' | 'kpiScore'>
): Promise<StaffKpiEvaluation> {
  const id = makeId('kpi');
  const docPath = `outlets/${outlet.id}/staffKpis/${id}`;
  const implementasiSos = clampScore(payload.implementasiSos);
  const productKnowledge = clampScore(payload.productKnowledge);
  const preparation = clampScore(payload.preparation);
  const closingSection = clampScore(payload.closingSection);
  const kpiScore =
    Math.round(((implementasiSos + productKnowledge + preparation + closingSection) / 4) * 100) / 100;

  const staffRole: StaffRole = VALID_STAFF_ROLES.includes(payload.staffRole)
    ? payload.staffRole
    : 'Server';

  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    staffId: clampStr(payload.staffId, 128),
    staffName: clampRequiredStr(payload.staffName, 100, 'Staff'),
    staffRole,
    implementasiSos,
    productKnowledge,
    preparation,
    closingSection,
    kpiScore,
    evaluator: clampRequiredStr(payload.evaluator, 80, 'Restaurant Manager'),
    notes: clampStr(payload.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'staffKpis', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateStaffKpiDoc(
  outlet: OutletRecord,
  current: StaffKpiEvaluation,
  payload: Partial<Omit<StaffKpiEvaluation, 'id' | 'createdAt' | 'kpiScore'>>
): Promise<StaffKpiEvaluation> {
  const docPath = `outlets/${outlet.id}/staffKpis/${current.id}`;
  const implementasiSos =
    payload.implementasiSos !== undefined
      ? clampScore(payload.implementasiSos)
      : current.implementasiSos;
  const productKnowledge =
    payload.productKnowledge !== undefined
      ? clampScore(payload.productKnowledge)
      : current.productKnowledge;
  const preparation =
    payload.preparation !== undefined ? clampScore(payload.preparation) : current.preparation;
  const closingSection =
    payload.closingSection !== undefined
      ? clampScore(payload.closingSection)
      : current.closingSection;
  const kpiScore =
    Math.round(((implementasiSos + productKnowledge + preparation + closingSection) / 4) * 100) / 100;

  const staffRole: StaffRole =
    payload.staffRole && VALID_STAFF_ROLES.includes(payload.staffRole)
      ? payload.staffRole
      : current.staffRole;

  const clean = {
    outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
    date: clampDate(payload.date ?? current.date),
    staffId: clampStr(payload.staffId ?? current.staffId, 128),
    staffName: clampRequiredStr(payload.staffName ?? current.staffName, 100, current.staffName),
    staffRole,
    implementasiSos,
    productKnowledge,
    preparation,
    closingSection,
    kpiScore,
    evaluator: clampRequiredStr(payload.evaluator ?? current.evaluator, 80, 'Restaurant Manager'),
    notes: clampStr(payload.notes ?? current.notes, 500),
  };
  try {
    const activeDb = await getReadyDb();
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'staffKpis', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- OPERATIONAL ISSUE ---
export async function createIssueDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<OperationalIssue, 'id' | 'createdAt'>
): Promise<OperationalIssue> {
  const id = makeId('iss');
  const docPath = `outlets/${outlet.id}/issues/${id}`;
  const category = VALID_ISSUE_CATEGORIES.includes(payload.category)
    ? payload.category
    : 'External Issue';
  const status = VALID_ISSUE_STATUSES.includes(payload.status) ? payload.status : 'Open';
  const detailIssue = clampRequiredStr(payload.detailIssue, 1500, '-');
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    category,
    title: clampRequiredStr(payload.title || detailIssue.slice(0, 64), 120, 'Issue Operasional'),
    detailIssue,
    chronology: clampRequiredStr(payload.chronology, 1500, '-'),
    analysis: clampRequiredStr(payload.analysis, 1500, '-'),
    actionPlan: clampRequiredStr(payload.actionPlan, 1500, '-'),
    preventive: clampRequiredStr(payload.preventive, 1500, '-'),
    pic: clampRequiredStr(payload.pic, 80, 'MOD Outlet'),
    status,
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'issues', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateIssueDoc(
  outlet: OutletRecord,
  current: OperationalIssue,
  payload: Partial<Omit<OperationalIssue, 'id' | 'createdAt'>>
): Promise<OperationalIssue> {
  const docPath = `outlets/${outlet.id}/issues/${current.id}`;
  const status =
    payload.status && VALID_ISSUE_STATUSES.includes(payload.status)
      ? payload.status
      : current.status;

  const isStatusOnly =
    payload.status !== undefined &&
    payload.title === undefined &&
    payload.detailIssue === undefined &&
    payload.chronology === undefined &&
    payload.analysis === undefined &&
    payload.actionPlan === undefined &&
    payload.preventive === undefined &&
    payload.category === undefined &&
    payload.date === undefined &&
    payload.pic === undefined;

  try {
    const activeDb = await getReadyDb();
    if (isStatusOnly) {
      await updateDoc(doc(activeDb, 'outlets', outlet.id, 'issues', current.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      return { ...current, status };
    }

    const category =
      payload.category && VALID_ISSUE_CATEGORIES.includes(payload.category)
        ? payload.category
        : current.category;
    const clean = {
      outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
      date: clampDate(payload.date ?? current.date),
      category,
      title: clampRequiredStr(payload.title ?? current.title, 120, 'Issue Operasional'),
      detailIssue: clampRequiredStr(payload.detailIssue ?? current.detailIssue, 1500, '-'),
      chronology: clampRequiredStr(payload.chronology ?? current.chronology, 1500, '-'),
      analysis: clampRequiredStr(payload.analysis ?? current.analysis, 1500, '-'),
      actionPlan: clampRequiredStr(payload.actionPlan ?? current.actionPlan, 1500, '-'),
      preventive: clampRequiredStr(payload.preventive ?? current.preventive, 1500, '-'),
      pic: clampRequiredStr(payload.pic ?? current.pic, 80, 'MOD Outlet'),
      status,
    };
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'issues', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- INSPECTION ---
export async function createInspectionDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<InspectionItem, 'id' | 'createdAt'>
): Promise<InspectionItem> {
  const id = makeId('insp');
  const docPath = `outlets/${outlet.id}/inspections/${id}`;
  const priority: InspectionPriority = VALID_INSPECTION_PRIORITIES.includes(payload.priority)
    ? payload.priority
    : 'URGENT';
  const status: InspectionStatus = VALID_INSPECTION_STATUSES.includes(payload.status)
    ? payload.status
    : 'Open';
  const photoDataUrl =
    payload.photoDataUrl && !payload.photoDataUrl.startsWith('data:')
      ? clampStr(payload.photoDataUrl, 300)
      : '';

  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    inputDate: clampDate(payload.inputDate),
    findingItem: clampRequiredStr(payload.findingItem, 160, 'Temuan Inspeksi'),
    description: clampRequiredStr(payload.description, 1500, '-'),
    priority,
    status,
    pic: clampRequiredStr(payload.pic, 80, 'Tim Inspeksi Outlet'),
    photoDataUrl,
    photoName: clampStr(payload.photoName, 120),
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'inspections', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateInspectionDoc(
  outlet: OutletRecord,
  current: InspectionItem,
  payload: Partial<Omit<InspectionItem, 'id' | 'createdAt'>>
): Promise<InspectionItem> {
  const docPath = `outlets/${outlet.id}/inspections/${current.id}`;
  const status: InspectionStatus =
    payload.status && VALID_INSPECTION_STATUSES.includes(payload.status)
      ? payload.status
      : current.status;

  const isStatusOnly =
    payload.status !== undefined &&
    payload.findingItem === undefined &&
    payload.description === undefined &&
    payload.priority === undefined &&
    payload.inputDate === undefined &&
    payload.pic === undefined &&
    payload.photoDataUrl === undefined &&
    payload.photoName === undefined;

  try {
    const activeDb = await getReadyDb();
    if (isStatusOnly) {
      await updateDoc(doc(activeDb, 'outlets', outlet.id, 'inspections', current.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      return { ...current, status };
    }

    const priority: InspectionPriority =
      payload.priority && VALID_INSPECTION_PRIORITIES.includes(payload.priority)
        ? payload.priority
        : current.priority;
    const rawUrl = payload.photoDataUrl !== undefined ? payload.photoDataUrl : current.photoDataUrl;
    const photoDataUrl =
      rawUrl && !rawUrl.startsWith('data:') ? clampStr(rawUrl, 300) : '';

    const clean = {
      outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
      inputDate: clampDate(payload.inputDate ?? current.inputDate),
      findingItem: clampRequiredStr(payload.findingItem ?? current.findingItem, 160, 'Temuan Inspeksi'),
      description: clampRequiredStr(payload.description ?? current.description, 1500, '-'),
      priority,
      status,
      pic: clampRequiredStr(payload.pic ?? current.pic, 80, 'Tim Inspeksi Outlet'),
      photoDataUrl,
      photoName: clampStr(payload.photoName ?? current.photoName, 120),
    };
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'inspections', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// --- WORKING PLAN ---
export async function createWorkingPlanDoc(
  uid: string,
  outlet: OutletRecord,
  payload: Omit<WorkingPlanItem, 'id' | 'createdAt'>
): Promise<WorkingPlanItem> {
  const id = makeId('wp');
  const docPath = `outlets/${outlet.id}/workingPlans/${id}`;
  const area: WorkingPlanArea = VALID_WORKING_PLAN_AREAS.includes(payload.area)
    ? payload.area
    : 'Operasional';
  const status: WorkingPlanStatus = VALID_WORKING_PLAN_STATUSES.includes(payload.status)
    ? payload.status
    : 'Planned';
  const clean = {
    outlet: clampRequiredStr(payload.outlet || outlet.name, 80, outlet.name),
    date: clampDate(payload.date),
    title: clampRequiredStr(payload.title, 160, 'Agenda Kerja'),
    description: clampStr(payload.description, 1000),
    area,
    pic: clampRequiredStr(payload.pic, 80, 'MOD Outlet'),
    status,
  };
  try {
    const activeDb = await getReadyDb();
    await setDoc(doc(activeDb, 'outlets', outlet.id, 'workingPlans', id), {
      ownerId: uid,
      outletId: outlet.id,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateWorkingPlanDoc(
  outlet: OutletRecord,
  current: WorkingPlanItem,
  payload: Partial<Omit<WorkingPlanItem, 'id' | 'createdAt'>>
): Promise<WorkingPlanItem> {
  const docPath = `outlets/${outlet.id}/workingPlans/${current.id}`;
  const status: WorkingPlanStatus =
    payload.status && VALID_WORKING_PLAN_STATUSES.includes(payload.status)
      ? payload.status
      : current.status;

  const isStatusOnly =
    payload.status !== undefined &&
    payload.title === undefined &&
    payload.description === undefined &&
    payload.area === undefined &&
    payload.date === undefined &&
    payload.pic === undefined;

  try {
    const activeDb = await getReadyDb();
    if (isStatusOnly) {
      await updateDoc(doc(activeDb, 'outlets', outlet.id, 'workingPlans', current.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      return { ...current, status };
    }

    const area: WorkingPlanArea =
      payload.area && VALID_WORKING_PLAN_AREAS.includes(payload.area) ? payload.area : current.area;
    const clean = {
      outlet: clampRequiredStr(payload.outlet ?? outlet.name, 80, outlet.name),
      date: clampDate(payload.date ?? current.date),
      title: clampRequiredStr(payload.title ?? current.title, 160, 'Agenda Kerja'),
      description: clampStr(payload.description ?? current.description, 1000),
      area,
      pic: clampRequiredStr(payload.pic ?? current.pic, 80, 'MOD Outlet'),
      status,
    };
    await updateDoc(doc(activeDb, 'outlets', outlet.id, 'workingPlans', current.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return { id: current.id, ...clean, createdAt: current.createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}
