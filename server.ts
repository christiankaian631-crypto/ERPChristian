import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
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
} from './src/types/erp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const LEGACY_DATA_FILE = path.join(DATA_DIR, 'erp-store.json');
const OUTLETS_REGISTRY_FILE = path.join(DATA_DIR, 'outlets.json');
const OUTLETS_DATA_DIR = path.join(DATA_DIR, 'outlets');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

interface OutletDataStore {
  outlet: string;
  revenues: DailyRevenue[];
  expenses: ExpenseEntry[];
  qualityAssurances: QualityAssuranceEntry[];
  logisticsDeductions: LogisticsDeductionEntry[];
  cityLedgers: CityLedgerEntry[];
  satisfactions: SatisfactionEntry[];
  staff: StaffMember[];
  staffKpis: StaffKpiEvaluation[];
  issues: OperationalIssue[];
  inspections: InspectionItem[];
  workingPlans: WorkingPlanItem[];
}

const CATEGORY_PAYMENT_MAP: Record<ExpenseCategory, PaymentMethod> = {
  ATK_OUTLET: 'Petty Cash',
  ATK_YM: 'RO',
  CHEMICAL_OUTLET: 'Petty Cash',
  CHEMICAL_YM: 'RO',
};

const VALID_PRIORITIES: InspectionPriority[] = ['URGENT', 'CRITICAL', 'NO_URGENT'];
const VALID_INSPECTION_STATUSES: InspectionStatus[] = ['Open', 'In Progress', 'Complete'];
const VALID_PLAN_STATUSES: WorkingPlanStatus[] = ['Planned', 'In Progress', 'Done', 'Tertunda'];
const VALID_PLAN_AREAS: WorkingPlanArea[] = [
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
const VALID_CITY_LEDGER_STATUSES: CityLedgerStatus[] = ['Open', 'Sebagian', 'Lunas'];

function clampScore(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 100) / 100));
}

function getOutletStorageKey(outletName: string): string {
  const normalized = outletName.trim().toLowerCase();
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const hash = crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 8);
  return `${slug || 'outlet'}-${hash}`;
}

function getOutletFilePath(outletName: string): string {
  return path.join(OUTLETS_DATA_DIR, `${getOutletStorageKey(outletName)}.json`);
}

function createEmptyOutletData(outlet: string): OutletDataStore {
  return {
    outlet,
    revenues: [],
    expenses: [],
    qualityAssurances: [],
    logisticsDeductions: [],
    cityLedgers: [],
    satisfactions: [],
    staff: [],
    staffKpis: [],
    issues: [],
    inspections: [],
    workingPlans: [],
  };
}

function createEmptyResponse(outlets: string[], activeOutlet = ''): ErpDatabase {
  return {
    outlets,
    activeOutlet,
    revenues: [],
    expenses: [],
    qualityAssurances: [],
    logisticsDeductions: [],
    cityLedgers: [],
    satisfactions: [],
    staff: [],
    staffKpis: [],
    issues: [],
    inspections: [],
    workingPlans: [],
  };
}

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(OUTLETS_DATA_DIR)) fs.mkdirSync(OUTLETS_DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function savePhotoDataUrlToFile(outletName: string, dataUrl: string, origName = ''): string {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return '';

  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw === 'png' || extRaw === 'webp' || extRaw === 'gif' ? extRaw : 'jpg';
  const base64Data = match[2];
  const outletKey = getOutletStorageKey(outletName);
  const outletUploadDir = path.join(UPLOADS_DIR, outletKey);
  if (!fs.existsSync(outletUploadDir)) {
    fs.mkdirSync(outletUploadDir, { recursive: true });
  }

  const safeBase = origName
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const fileName = `${safeBase || 'foto'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const filePath = path.join(outletUploadDir, fileName);
  fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
  return `/uploads/${outletKey}/${fileName}`;
}

function removeUploadedFileIfLocal(photoUrl: string): void {
  if (!photoUrl || !photoUrl.startsWith('/uploads/')) return;
  const relative = photoUrl.replace(/^\/uploads\//, '');
  const resolved = path.resolve(UPLOADS_DIR, relative);
  if (resolved.startsWith(UPLOADS_DIR) && fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function writeOutletRegistry(outlets: string[]): void {
  ensureDirectories();
  fs.writeFileSync(OUTLETS_REGISTRY_FILE, JSON.stringify({ outlets }, null, 2), 'utf-8');
}

function writeOutletStore(outletName: string, store: OutletDataStore): void {
  ensureDirectories();
  fs.writeFileSync(getOutletFilePath(outletName), JSON.stringify(store, null, 2), 'utf-8');
}

function migrateLegacyMonolithicStore(): void {
  if (fs.existsSync(OUTLETS_REGISTRY_FILE)) return;
  ensureDirectories();

  if (!fs.existsSync(LEGACY_DATA_FILE)) {
    writeOutletRegistry([]);
    return;
  }

  try {
    const raw = fs.readFileSync(LEGACY_DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<ErpDatabase>;
    const outlets = Array.isArray(parsed.outlets)
      ? parsed.outlets.filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
      : [];

    writeOutletRegistry(outlets);

    for (const outletName of outlets) {
      const store = createEmptyOutletData(outletName);
      const match = (o?: string) => (o ?? '').trim().toLowerCase() === outletName.toLowerCase();

      store.revenues = (parsed.revenues ?? []).filter((r) => match(r.outlet));
      store.expenses = (parsed.expenses ?? []).filter((e) => match(e.outlet));
      store.qualityAssurances = (parsed.qualityAssurances ?? []).filter((q) => match(q.outlet));
      store.logisticsDeductions = (parsed.logisticsDeductions ?? []).filter((d) => match(d.outlet));
      store.cityLedgers = (parsed.cityLedgers ?? []).filter((c) => match(c.outlet));
      store.satisfactions = (parsed.satisfactions ?? []).filter((s) => match(s.outlet));
      store.staff = (parsed.staff ?? []).filter((s) => match(s.outlet));
      store.staffKpis = (parsed.staffKpis ?? []).filter((k) => match(k.outlet));
      store.issues = (parsed.issues ?? []).filter((i) => match(i.outlet));
      store.inspections = (parsed.inspections ?? [])
        .filter((i) => match(i.outlet))
        .map((i) => ({
          ...i,
          photoDataUrl: i.photoDataUrl?.startsWith('data:image/')
            ? savePhotoDataUrlToFile(outletName, i.photoDataUrl, i.photoName)
            : i.photoDataUrl ?? '',
        }));
      store.workingPlans = (parsed.workingPlans ?? []).filter((w) => match(w.outlet));

      writeOutletStore(outletName, store);
    }

    fs.unlinkSync(LEGACY_DATA_FILE);
  } catch {
    writeOutletRegistry([]);
  }
}

function readOutletsRegistry(): string[] {
  migrateLegacyMonolithicStore();
  try {
    const raw = fs.readFileSync(OUTLETS_REGISTRY_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as { outlets?: unknown };
    if (Array.isArray(parsed.outlets)) {
      return parsed.outlets.filter((o): o is string => typeof o === 'string' && o.trim().length > 0);
    }
    return [];
  } catch {
    return [];
  }
}

function resolveCanonicalOutlet(requestedOutlet: unknown): string | null {
  const clean = String(requestedOutlet ?? '').trim();
  if (!clean) return null;
  const outlets = readOutletsRegistry();
  const found = outlets.find((o) => o.toLowerCase() === clean.toLowerCase());
  return found ?? null;
}

function readOutletStore(outletName: string): OutletDataStore {
  ensureDirectories();
  const filePath = getOutletFilePath(outletName);
  if (!fs.existsSync(filePath)) {
    const empty = createEmptyOutletData(outletName);
    writeOutletStore(outletName, empty);
    return empty;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<OutletDataStore>;
    const ensureArr = <T>(val: unknown): T[] => (Array.isArray(val) ? (val as T[]) : []);
    return {
      outlet: outletName,
      revenues: ensureArr<DailyRevenue>(parsed.revenues),
      expenses: ensureArr<ExpenseEntry>(parsed.expenses),
      qualityAssurances: ensureArr<QualityAssuranceEntry>(parsed.qualityAssurances),
      logisticsDeductions: ensureArr<LogisticsDeductionEntry>(parsed.logisticsDeductions),
      cityLedgers: ensureArr<CityLedgerEntry>(parsed.cityLedgers),
      satisfactions: ensureArr<SatisfactionEntry>(parsed.satisfactions),
      staff: ensureArr<StaffMember>(parsed.staff),
      staffKpis: ensureArr<StaffKpiEvaluation>(parsed.staffKpis),
      issues: ensureArr<OperationalIssue>(parsed.issues),
      inspections: ensureArr<InspectionItem>(parsed.inspections),
      workingPlans: ensureArr<WorkingPlanItem>(parsed.workingPlans),
    };
  } catch {
    const empty = createEmptyOutletData(outletName);
    writeOutletStore(outletName, empty);
    return empty;
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function startServer() {
  ensureDirectories();
  migrateLegacyMonolithicStore();

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      storage: 'isolated-per-outlet',
      aiEnabled: false,
      snapshotListeners: false,
    });
  });

  // Read ONLY the requested outlet's isolated data (never returns a multi-outlet dump)
  app.get('/api/erp', (req, res) => {
    const outlets = readOutletsRegistry();
    if (outlets.length === 0) {
      res.json(createEmptyResponse([], ''));
      return;
    }

    const requested = String(req.query?.outlet ?? '').trim();
    const targetOutlet = requested
      ? outlets.find((o) => o.toLowerCase() === requested.toLowerCase()) ?? outlets[0]
      : outlets[0];

    const store = readOutletStore(targetOutlet);
    res.json({
      outlets,
      activeOutlet: targetOutlet,
      revenues: store.revenues,
      expenses: store.expenses,
      qualityAssurances: store.qualityAssurances,
      logisticsDeductions: store.logisticsDeductions,
      cityLedgers: store.cityLedgers,
      satisfactions: store.satisfactions,
      staff: store.staff,
      staffKpis: store.staffKpis,
      issues: store.issues,
      inspections: store.inspections,
      workingPlans: store.workingPlans,
    } satisfies ErpDatabase);
  });

  // --- OUTLETS ---
  app.get('/api/outlets', (_req, res) => {
    res.json({ outlets: readOutletsRegistry() });
  });

  app.post('/api/outlets', (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Nama outlet wajib diisi.' });
      return;
    }
    const outlets = readOutletsRegistry();
    if (outlets.some((o) => o.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: 'Outlet sudah terdaftar.' });
      return;
    }
    outlets.push(name);
    writeOutletRegistry(outlets);
    writeOutletStore(name, createEmptyOutletData(name));
    res.status(201).json({ outlets, added: name });
  });

  app.delete('/api/outlets', (req, res) => {
    const name = String(req.body?.name ?? req.query?.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Nama outlet wajib diisi.' });
      return;
    }
    const outlets = readOutletsRegistry();
    const target = outlets.find((o) => o.toLowerCase() === name.toLowerCase());
    if (!target) {
      res.status(404).json({ error: 'Outlet tidak ditemukan.' });
      return;
    }
    const next = outlets.filter((o) => o.toLowerCase() !== name.toLowerCase());
    writeOutletRegistry(next);

    // Delete isolated outlet JSON file and its uploads folder
    const outletFile = getOutletFilePath(target);
    if (fs.existsSync(outletFile)) {
      fs.unlinkSync(outletFile);
    }
    const outletUploadDir = path.join(UPLOADS_DIR, getOutletStorageKey(target));
    if (fs.existsSync(outletUploadDir)) {
      fs.rmSync(outletUploadDir, { recursive: true, force: true });
    }

    res.json({ outlets: next, removed: target });
  });

  // --- STATIC PHOTO UPLOAD (avoids storing base64 snapshots inside Firestore documents) ---
  app.post('/api/uploads', (req, res) => {
    const { outlet, fileName, dataUrl } = req.body ?? {};
    const targetOutlet = String(outlet ?? '').trim().slice(0, 80);
    if (!targetOutlet) {
      res.status(400).json({ error: 'Outlet valid wajib dipilih.' });
      return;
    }
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Format file foto tidak valid.' });
      return;
    }
    const url = savePhotoDataUrlToFile(targetOutlet, dataUrl, String(fileName ?? ''));
    if (!url) {
      res.status(400).json({ error: 'Gagal memproses gambar.' });
      return;
    }
    res.status(201).json({ url, name: String(fileName ?? '') });
  });

  // --- DAILY REVENUE CRUD ---
  app.post('/api/revenues', (req, res) => {
    const { outlet, date, revenue, cover, discount, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || typeof revenue !== 'number' || typeof cover !== 'number' || typeof discount !== 'number') {
      res.status(400).json({ error: 'Data Daily Revenue tidak valid.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: DailyRevenue = {
      id: makeId('rev'),
      outlet: canonicalOutlet,
      date: String(date),
      revenue: Math.max(0, Number(revenue)),
      cover: Math.max(0, Math.round(Number(cover))),
      discount: Math.max(0, Number(discount)),
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.revenues.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/revenues/:id', (req, res) => {
    const { id } = req.params;
    const { outlet, date, revenue, cover, discount, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.revenues.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data revenue tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.revenues[idx];
    const updated: DailyRevenue = {
      ...current,
      outlet: canonicalOutlet,
      date: date ? String(date) : current.date,
      revenue: typeof revenue === 'number' ? Math.max(0, revenue) : current.revenue,
      cover: typeof cover === 'number' ? Math.max(0, Math.round(cover)) : current.cover,
      discount: typeof discount === 'number' ? Math.max(0, discount) : current.discount,
      notes: notes !== undefined ? String(notes).trim() : current.notes,
    };
    store.revenues[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/revenues/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.revenues.filter((r) => r.id !== id);
    if (next.length === store.revenues.length) {
      res.status(404).json({ error: 'Data revenue tidak ditemukan pada outlet ini.' });
      return;
    }
    store.revenues = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- CHEMICAL & ATK EXPENSES CRUD ---
  app.post('/api/expenses', (req, res) => {
    const { outlet, date, category, itemName, qty, unit, amount, refNumber, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    const validCat = category as ExpenseCategory;
    if (!date || !CATEGORY_PAYMENT_MAP[validCat] || !itemName || typeof amount !== 'number') {
      res.status(400).json({ error: 'Data Chemical & ATK tidak valid.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: ExpenseEntry = {
      id: makeId('exp'),
      outlet: canonicalOutlet,
      date: String(date),
      category: validCat,
      paymentMethod: CATEGORY_PAYMENT_MAP[validCat],
      itemName: String(itemName).trim(),
      qty: typeof qty === 'number' && qty > 0 ? qty : 1,
      unit: String(unit ?? 'pcs').trim() || 'pcs',
      amount: Math.max(0, Number(amount)),
      refNumber: String(refNumber ?? '').trim(),
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.expenses.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/expenses/:id', (req, res) => {
    const { id } = req.params;
    const { outlet, date, category, itemName, qty, unit, amount, refNumber, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.expenses.findIndex((e) => e.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data pengeluaran tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.expenses[idx];
    const nextCategory: ExpenseCategory =
      category && CATEGORY_PAYMENT_MAP[category as ExpenseCategory]
        ? (category as ExpenseCategory)
        : current.category;
    const updated: ExpenseEntry = {
      ...current,
      outlet: canonicalOutlet,
      date: date ? String(date) : current.date,
      category: nextCategory,
      paymentMethod: CATEGORY_PAYMENT_MAP[nextCategory],
      itemName: itemName !== undefined ? String(itemName).trim() : current.itemName,
      qty: typeof qty === 'number' && qty > 0 ? qty : current.qty,
      unit: unit !== undefined ? String(unit).trim() || 'pcs' : current.unit,
      amount: typeof amount === 'number' ? Math.max(0, amount) : current.amount,
      refNumber: refNumber !== undefined ? String(refNumber).trim() : current.refNumber,
      notes: notes !== undefined ? String(notes).trim() : current.notes,
    };
    store.expenses[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/expenses/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.expenses.filter((e) => e.id !== id);
    if (next.length === store.expenses.length) {
      res.status(404).json({ error: 'Data pengeluaran tidak ditemukan pada outlet ini.' });
      return;
    }
    store.expenses = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- OPERATIONAL ISSUE CRUD ---
  app.post('/api/issues', (req, res) => {
    const {
      outlet,
      date,
      category,
      title,
      detailIssue,
      chronology,
      analysis,
      actionPlan,
      preventive,
      pic,
      status,
    } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || !category || !detailIssue || !chronology || !analysis || !actionPlan || !preventive) {
      res.status(400).json({ error: 'Semua kolom utama Operational Issue wajib diisi.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: OperationalIssue = {
      id: makeId('iss'),
      outlet: canonicalOutlet,
      date: String(date),
      category,
      title: String(title ?? '').trim() || String(detailIssue).slice(0, 64),
      detailIssue: String(detailIssue).trim(),
      chronology: String(chronology).trim(),
      analysis: String(analysis).trim(),
      actionPlan: String(actionPlan).trim(),
      preventive: String(preventive).trim(),
      pic: String(pic ?? '').trim() || 'MOD Outlet',
      status: status || 'Open',
      createdAt: new Date().toISOString(),
    };
    store.issues.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/issues/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.issues.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data Operational Issue tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.issues[idx];
    const updated: OperationalIssue = {
      ...current,
      outlet: canonicalOutlet,
      date: body.date ? String(body.date) : current.date,
      category: body.category ?? current.category,
      title: body.title !== undefined ? String(body.title).trim() : current.title,
      detailIssue: body.detailIssue !== undefined ? String(body.detailIssue).trim() : current.detailIssue,
      chronology: body.chronology !== undefined ? String(body.chronology).trim() : current.chronology,
      analysis: body.analysis !== undefined ? String(body.analysis).trim() : current.analysis,
      actionPlan: body.actionPlan !== undefined ? String(body.actionPlan).trim() : current.actionPlan,
      preventive: body.preventive !== undefined ? String(body.preventive).trim() : current.preventive,
      pic: body.pic !== undefined ? String(body.pic).trim() : current.pic,
      status: body.status ?? current.status,
    };
    store.issues[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/issues/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.issues.filter((i) => i.id !== id);
    if (next.length === store.issues.length) {
      res.status(404).json({ error: 'Data Operational Issue tidak ditemukan pada outlet ini.' });
      return;
    }
    store.issues = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- INSPEKSI CRUD ---
  app.post('/api/inspections', (req, res) => {
    const {
      outlet,
      inputDate,
      findingItem,
      description,
      priority,
      status,
      pic,
      photoDataUrl,
      photoName,
    } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (
      !inputDate ||
      !findingItem ||
      !description ||
      !VALID_PRIORITIES.includes(priority as InspectionPriority)
    ) {
      res.status(400).json({ error: 'Tanggal Input, Item Temuan, Keterangan, dan Prioritas wajib diisi.' });
      return;
    }
    const rawPhoto = String(photoDataUrl ?? '');
    const storedPhotoUrl = rawPhoto.startsWith('data:image/')
      ? savePhotoDataUrlToFile(canonicalOutlet, rawPhoto, String(photoName ?? ''))
      : rawPhoto;

    const store = readOutletStore(canonicalOutlet);
    const item: InspectionItem = {
      id: makeId('insp'),
      outlet: canonicalOutlet,
      inputDate: String(inputDate),
      findingItem: String(findingItem).trim(),
      description: String(description).trim(),
      priority: priority as InspectionPriority,
      status: VALID_INSPECTION_STATUSES.includes(status as InspectionStatus)
        ? (status as InspectionStatus)
        : 'Open',
      pic: String(pic ?? '').trim() || 'Tim Inspeksi Outlet',
      photoDataUrl: storedPhotoUrl,
      photoName: String(photoName ?? ''),
      createdAt: new Date().toISOString(),
    };
    store.inspections.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/inspections/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.inspections.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data Inspeksi tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.inspections[idx];
    let nextPhotoUrl = current.photoDataUrl;
    if (body.photoDataUrl !== undefined) {
      const incoming = String(body.photoDataUrl ?? '');
      if (incoming.startsWith('data:image/')) {
        removeUploadedFileIfLocal(current.photoDataUrl);
        nextPhotoUrl = savePhotoDataUrlToFile(
          canonicalOutlet,
          incoming,
          String(body.photoName ?? current.photoName)
        );
      } else {
        if (incoming !== current.photoDataUrl) {
          removeUploadedFileIfLocal(current.photoDataUrl);
        }
        nextPhotoUrl = incoming;
      }
    }

    const updated: InspectionItem = {
      ...current,
      outlet: canonicalOutlet,
      inputDate: body.inputDate ? String(body.inputDate) : current.inputDate,
      findingItem:
        body.findingItem !== undefined ? String(body.findingItem).trim() : current.findingItem,
      description:
        body.description !== undefined ? String(body.description).trim() : current.description,
      priority: VALID_PRIORITIES.includes(body.priority as InspectionPriority)
        ? (body.priority as InspectionPriority)
        : current.priority,
      status: VALID_INSPECTION_STATUSES.includes(body.status as InspectionStatus)
        ? (body.status as InspectionStatus)
        : current.status,
      pic: body.pic !== undefined ? String(body.pic).trim() : current.pic,
      photoDataUrl: nextPhotoUrl,
      photoName: body.photoName !== undefined ? String(body.photoName) : current.photoName,
    };
    store.inspections[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/inspections/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const target = store.inspections.find((i) => i.id === id);
    if (!target) {
      res.status(404).json({ error: 'Data Inspeksi tidak ditemukan pada outlet ini.' });
      return;
    }
    removeUploadedFileIfLocal(target.photoDataUrl);
    store.inspections = store.inspections.filter((i) => i.id !== id);
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- WORKING PLAN (AGENDA KERJA MINGGUAN SENIN-MINGGU) CRUD ---
  app.post('/api/working-plans', (req, res) => {
    const { outlet, date, title, description, area, pic, status } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || !title) {
      res.status(400).json({ error: 'Tanggal dan Agenda Kerja wajib diisi.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: WorkingPlanItem = {
      id: makeId('wp'),
      outlet: canonicalOutlet,
      date: String(date),
      title: String(title).trim(),
      description: String(description ?? '').trim(),
      area: VALID_PLAN_AREAS.includes(area as WorkingPlanArea)
        ? (area as WorkingPlanArea)
        : 'Operasional',
      pic: String(pic ?? '').trim() || 'MOD Outlet',
      status: VALID_PLAN_STATUSES.includes(status as WorkingPlanStatus)
        ? (status as WorkingPlanStatus)
        : 'Planned',
      createdAt: new Date().toISOString(),
    };
    store.workingPlans.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/working-plans/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.workingPlans.findIndex((w) => w.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Agenda Working Plan tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.workingPlans[idx];
    const updated: WorkingPlanItem = {
      ...current,
      outlet: canonicalOutlet,
      date: body.date ? String(body.date) : current.date,
      title: body.title !== undefined ? String(body.title).trim() : current.title,
      description:
        body.description !== undefined ? String(body.description).trim() : current.description,
      area: VALID_PLAN_AREAS.includes(body.area as WorkingPlanArea)
        ? (body.area as WorkingPlanArea)
        : current.area,
      pic: body.pic !== undefined ? String(body.pic).trim() : current.pic,
      status: VALID_PLAN_STATUSES.includes(body.status as WorkingPlanStatus)
        ? (body.status as WorkingPlanStatus)
        : current.status,
    };
    store.workingPlans[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/working-plans/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.workingPlans.filter((w) => w.id !== id);
    if (next.length === store.workingPlans.length) {
      res.status(404).json({ error: 'Agenda Working Plan tidak ditemukan pada outlet ini.' });
      return;
    }
    store.workingPlans = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- QUALITY ASSURANCE CRUD ---
  app.post('/api/quality-assurances', (req, res) => {
    const { outlet, date, score, auditArea, auditor, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || typeof score !== 'number') {
      res.status(400).json({ error: 'Tanggal dan Nilai Quality Assurance wajib diisi.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: QualityAssuranceEntry = {
      id: makeId('qa'),
      outlet: canonicalOutlet,
      date: String(date),
      score: clampScore(score),
      auditArea: String(auditArea ?? '').trim() || 'Audit Lengkap Outlet',
      auditor: String(auditor ?? '').trim() || 'Tim QA',
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.qualityAssurances.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/quality-assurances/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.qualityAssurances.findIndex((q) => q.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data Quality Assurance tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.qualityAssurances[idx];
    const updated: QualityAssuranceEntry = {
      ...current,
      outlet: canonicalOutlet,
      date: body.date ? String(body.date) : current.date,
      score: typeof body.score === 'number' ? clampScore(body.score) : current.score,
      auditArea: body.auditArea !== undefined ? String(body.auditArea).trim() : current.auditArea,
      auditor: body.auditor !== undefined ? String(body.auditor).trim() : current.auditor,
      notes: body.notes !== undefined ? String(body.notes).trim() : current.notes,
    };
    store.qualityAssurances[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/quality-assurances/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.qualityAssurances.filter((q) => q.id !== id);
    if (next.length === store.qualityAssurances.length) {
      res.status(404).json({ error: 'Data Quality Assurance tidak ditemukan pada outlet ini.' });
      return;
    }
    store.qualityAssurances = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- POTONGAN LOGISTIK CRUD ---
  app.post('/api/logistics-deductions', (req, res) => {
    const { outlet, date, itemName, category, refNumber, amount, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || !itemName || typeof amount !== 'number') {
      res.status(400).json({ error: 'Tanggal, Item/Keterangan, dan Nilai Potongan Logistik wajib diisi.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: LogisticsDeductionEntry = {
      id: makeId('log'),
      outlet: canonicalOutlet,
      date: String(date),
      itemName: String(itemName).trim(),
      category: String(category ?? '').trim() || 'Selisih Stok',
      refNumber: String(refNumber ?? '').trim(),
      amount: Math.max(0, Number(amount)),
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.logisticsDeductions.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/logistics-deductions/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.logisticsDeductions.findIndex((l) => l.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data Potongan Logistik tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.logisticsDeductions[idx];
    const updated: LogisticsDeductionEntry = {
      ...current,
      outlet: canonicalOutlet,
      date: body.date ? String(body.date) : current.date,
      itemName: body.itemName !== undefined ? String(body.itemName).trim() : current.itemName,
      category: body.category !== undefined ? String(body.category).trim() : current.category,
      refNumber: body.refNumber !== undefined ? String(body.refNumber).trim() : current.refNumber,
      amount: typeof body.amount === 'number' ? Math.max(0, body.amount) : current.amount,
      notes: body.notes !== undefined ? String(body.notes).trim() : current.notes,
    };
    store.logisticsDeductions[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/logistics-deductions/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.logisticsDeductions.filter((l) => l.id !== id);
    if (next.length === store.logisticsDeductions.length) {
      res.status(404).json({ error: 'Data Potongan Logistik tidak ditemukan pada outlet ini.' });
      return;
    }
    store.logisticsDeductions = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- CITY LEDGER CRUD ---
  app.post('/api/city-ledgers', (req, res) => {
    const { outlet, date, companyName, invoiceNumber, dueDate, amount, status, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || !companyName || typeof amount !== 'number') {
      res.status(400).json({ error: 'Tanggal, Nama Perusahaan/Klien, dan Nominal City Ledger wajib diisi.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: CityLedgerEntry = {
      id: makeId('cl'),
      outlet: canonicalOutlet,
      date: String(date),
      companyName: String(companyName).trim(),
      invoiceNumber: String(invoiceNumber ?? '').trim(),
      dueDate: String(dueDate ?? '').trim(),
      amount: Math.max(0, Number(amount)),
      status: VALID_CITY_LEDGER_STATUSES.includes(status as CityLedgerStatus)
        ? (status as CityLedgerStatus)
        : 'Open',
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.cityLedgers.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/city-ledgers/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.cityLedgers.findIndex((c) => c.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data City Ledger tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.cityLedgers[idx];
    const updated: CityLedgerEntry = {
      ...current,
      outlet: canonicalOutlet,
      date: body.date ? String(body.date) : current.date,
      companyName: body.companyName !== undefined ? String(body.companyName).trim() : current.companyName,
      invoiceNumber:
        body.invoiceNumber !== undefined ? String(body.invoiceNumber).trim() : current.invoiceNumber,
      dueDate: body.dueDate !== undefined ? String(body.dueDate).trim() : current.dueDate,
      amount: typeof body.amount === 'number' ? Math.max(0, body.amount) : current.amount,
      status: VALID_CITY_LEDGER_STATUSES.includes(body.status as CityLedgerStatus)
        ? (body.status as CityLedgerStatus)
        : current.status,
      notes: body.notes !== undefined ? String(body.notes).trim() : current.notes,
    };
    store.cityLedgers[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/city-ledgers/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.cityLedgers.filter((c) => c.id !== id);
    if (next.length === store.cityLedgers.length) {
      res.status(404).json({ error: 'Data City Ledger tidak ditemukan pada outlet ini.' });
      return;
    }
    store.cityLedgers = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- SATISFACTION CRUD ---
  app.post('/api/satisfactions', (req, res) => {
    const { outlet, date, score, respondents, source, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || typeof score !== 'number') {
      res.status(400).json({ error: 'Tanggal dan Nilai Satisfaction wajib diisi.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: SatisfactionEntry = {
      id: makeId('sat'),
      outlet: canonicalOutlet,
      date: String(date),
      score: clampScore(score),
      respondents: typeof respondents === 'number' && respondents >= 0 ? Math.round(respondents) : 1,
      source: String(source ?? '').trim() || 'Survey Outlet',
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.satisfactions.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/satisfactions/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.satisfactions.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data Satisfaction tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.satisfactions[idx];
    const updated: SatisfactionEntry = {
      ...current,
      outlet: canonicalOutlet,
      date: body.date ? String(body.date) : current.date,
      score: typeof body.score === 'number' ? clampScore(body.score) : current.score,
      respondents:
        typeof body.respondents === 'number' && body.respondents >= 0
          ? Math.round(body.respondents)
          : current.respondents,
      source: body.source !== undefined ? String(body.source).trim() : current.source,
      notes: body.notes !== undefined ? String(body.notes).trim() : current.notes,
    };
    store.satisfactions[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/satisfactions/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.satisfactions.filter((s) => s.id !== id);
    if (next.length === store.satisfactions.length) {
      res.status(404).json({ error: 'Data Satisfaction tidak ditemukan pada outlet ini.' });
      return;
    }
    store.satisfactions = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- MAN NAMA & JABATAN STAFF CRUD ---
  app.post('/api/staff', (req, res) => {
    const { outlet, name, role, status, joinDate, notes } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!name || !VALID_STAFF_ROLES.includes(role as StaffRole)) {
      res.status(400).json({ error: 'Nama Staff dan Jabatan wajib diisi dengan benar.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const item: StaffMember = {
      id: makeId('stf'),
      outlet: canonicalOutlet,
      name: String(name).trim(),
      role: role as StaffRole,
      status: VALID_STAFF_STATUSES.includes(status as StaffStatus)
        ? (status as StaffStatus)
        : 'Aktif',
      joinDate: String(joinDate ?? '').trim() || new Date().toISOString().slice(0, 10),
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.staff.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/staff/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.staff.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data Staff tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.staff[idx];
    const updated: StaffMember = {
      ...current,
      outlet: canonicalOutlet,
      name: body.name !== undefined ? String(body.name).trim() : current.name,
      role: VALID_STAFF_ROLES.includes(body.role as StaffRole)
        ? (body.role as StaffRole)
        : current.role,
      status: VALID_STAFF_STATUSES.includes(body.status as StaffStatus)
        ? (body.status as StaffStatus)
        : current.status,
      joinDate: body.joinDate !== undefined ? String(body.joinDate).trim() : current.joinDate,
      notes: body.notes !== undefined ? String(body.notes).trim() : current.notes,
    };
    store.staff[idx] = updated;
    store.staffKpis = store.staffKpis.map((k) =>
      k.staffId === id
        ? { ...k, staffName: updated.name, staffRole: updated.role, outlet: canonicalOutlet }
        : k
    );
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/staff/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.staff.filter((s) => s.id !== id);
    if (next.length === store.staff.length) {
      res.status(404).json({ error: 'Data Staff tidak ditemukan pada outlet ini.' });
      return;
    }
    store.staff = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  // --- POINT NILAI STAFF & KPI CRUD ---
  app.post('/api/staff-kpis', (req, res) => {
    const {
      outlet,
      date,
      staffId,
      staffName,
      staffRole,
      implementasiSos,
      productKnowledge,
      preparation,
      closingSection,
      evaluator,
      notes,
    } = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib dipilih. Tambahkan outlet terlebih dahulu.' });
      return;
    }
    if (!date || !staffName || !VALID_STAFF_ROLES.includes(staffRole as StaffRole)) {
      res.status(400).json({ error: 'Tanggal, Nama Staff, dan Jabatan wajib diisi.' });
      return;
    }
    const sos = clampScore(implementasiSos);
    const pk = clampScore(productKnowledge);
    const prep = clampScore(preparation);
    const closing = clampScore(closingSection);
    const kpiScore = Math.round(((sos + pk + prep + closing) / 4) * 100) / 100;

    const store = readOutletStore(canonicalOutlet);
    const item: StaffKpiEvaluation = {
      id: makeId('kpi'),
      outlet: canonicalOutlet,
      date: String(date),
      staffId: String(staffId ?? '').trim(),
      staffName: String(staffName).trim(),
      staffRole: staffRole as StaffRole,
      implementasiSos: sos,
      productKnowledge: pk,
      preparation: prep,
      closingSection: closing,
      kpiScore,
      evaluator: String(evaluator ?? '').trim() || 'Restaurant Manager',
      notes: String(notes ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.staffKpis.unshift(item);
    writeOutletStore(canonicalOutlet, store);
    res.status(201).json(item);
  });

  app.put('/api/staff-kpis/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const canonicalOutlet = resolveCanonicalOutlet(body.outlet ?? req.query?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const idx = store.staffKpis.findIndex((k) => k.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data Point KPI Staff tidak ditemukan pada outlet ini.' });
      return;
    }
    const current = store.staffKpis[idx];
    const sos =
      typeof body.implementasiSos === 'number'
        ? clampScore(body.implementasiSos)
        : current.implementasiSos;
    const pk =
      typeof body.productKnowledge === 'number'
        ? clampScore(body.productKnowledge)
        : current.productKnowledge;
    const prep =
      typeof body.preparation === 'number' ? clampScore(body.preparation) : current.preparation;
    const closing =
      typeof body.closingSection === 'number'
        ? clampScore(body.closingSection)
        : current.closingSection;
    const kpiScore = Math.round(((sos + pk + prep + closing) / 4) * 100) / 100;

    const updated: StaffKpiEvaluation = {
      ...current,
      outlet: canonicalOutlet,
      date: body.date ? String(body.date) : current.date,
      staffId: body.staffId !== undefined ? String(body.staffId).trim() : current.staffId,
      staffName: body.staffName !== undefined ? String(body.staffName).trim() : current.staffName,
      staffRole: VALID_STAFF_ROLES.includes(body.staffRole as StaffRole)
        ? (body.staffRole as StaffRole)
        : current.staffRole,
      implementasiSos: sos,
      productKnowledge: pk,
      preparation: prep,
      closingSection: closing,
      kpiScore,
      evaluator: body.evaluator !== undefined ? String(body.evaluator).trim() : current.evaluator,
      notes: body.notes !== undefined ? String(body.notes).trim() : current.notes,
    };
    store.staffKpis[idx] = updated;
    writeOutletStore(canonicalOutlet, store);
    res.json(updated);
  });

  app.delete('/api/staff-kpis/:id', (req, res) => {
    const { id } = req.params;
    const canonicalOutlet = resolveCanonicalOutlet(req.query?.outlet ?? req.body?.outlet);
    if (!canonicalOutlet) {
      res.status(400).json({ error: 'Outlet wajib disertakan.' });
      return;
    }
    const store = readOutletStore(canonicalOutlet);
    const next = store.staffKpis.filter((k) => k.id !== id);
    if (next.length === store.staffKpis.length) {
      res.status(404).json({ error: 'Data Point KPI Staff tidak ditemukan pada outlet ini.' });
      return;
    }
    store.staffKpis = next;
    writeOutletStore(canonicalOutlet, store);
    res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Report Christian server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
