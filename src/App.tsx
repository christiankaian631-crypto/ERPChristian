import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  Database,
  LogIn,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ChemicalAtkView } from './components/ChemicalAtkView';
import { CityLedgerView } from './components/CityLedgerView';
import { ConsolidatedRecapView } from './components/ConsolidatedRecapView';
import { DailyRevenueView } from './components/DailyRevenueView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FilterBar } from './components/FilterBar';
import { InspectionView } from './components/InspectionView';
import { LogisticsDeductionView } from './components/LogisticsDeductionView';
import { OperationalIssueView } from './components/OperationalIssueView';
import { OverdueInspectionModal } from './components/OverdueInspectionModal';
import { OverviewView } from './components/OverviewView';
import { QualityAssuranceView } from './components/QualityAssuranceView';
import { SatisfactionView } from './components/SatisfactionView';
import { Sidebar } from './components/Sidebar';
import { StaffKpiView } from './components/StaffKpiView';
import { WorkingPlanView } from './components/WorkingPlanView';
import { auth, signInWithGoogle, signOutUser, testConnection } from './firebase';
import {
  createCityLedgerDoc,
  createDeductionDoc,
  createExpenseDoc,
  createInspectionDoc,
  createIssueDoc,
  createOutletDoc,
  createQaDoc,
  createRevenueDoc,
  createSatisfactionDoc,
  createStaffDoc,
  createStaffKpiDoc,
  createWorkingPlanDoc,
  deleteOutletCascade,
  deleteSubdoc,
  fetchOutletData,
  fetchUserOutlets,
  updateCityLedgerDoc,
  updateDeductionDoc,
  updateExpenseDoc,
  updateInspectionDoc,
  updateIssueDoc,
  updateQaDoc,
  updateRevenueDoc,
  updateSatisfactionDoc,
  updateStaffDoc,
  updateStaffKpiDoc,
  updateWorkingPlanDoc,
} from './services/firestoreErp';
import type {
  CityLedgerEntry,
  DailyRevenue,
  ErpDatabase,
  ExpenseEntry,
  InspectionItem,
  LogisticsDeductionEntry,
  NavSection,
  OperationalIssue,
  OutletRecord,
  PeriodFilter,
  QualityAssuranceEntry,
  SatisfactionEntry,
  StaffKpiEvaluation,
  StaffMember,
  WorkingPlanItem,
} from './types/erp';
import { getInspectionDeadlineInfo, matchesOutletFilter } from './utils/formatters';

const ACTIVE_OUTLET_STORAGE_KEY = 'rc_active_outlet';

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Ringkasan Eksekutif',
  revenue: 'Daily Revenue',
  expenses: 'Chemical & ATK',
  'logistics-deductions': 'Potongan Logistik',
  'city-ledger': 'City Ledger',
  'quality-assurance': 'Quality Assurance',
  satisfaction: 'Customer Satisfaction',
  issues: 'Operational Issue',
  inspections: 'Inspeksi Outlet',
  'working-plan': 'Working Plan (Senin–Minggu)',
  'staff-kpi': 'Manajemen Staff & Point KPI',
  recap: 'Rekap Terpadu Semua Fitur',
};

function createEmptyDb(outlets: string[] = [], activeOutlet = ''): ErpDatabase {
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

function getSavedOutlet(): string {
  try {
    return localStorage.getItem(ACTIVE_OUTLET_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveOutletPreference(outlet: string): void {
  try {
    if (outlet) {
      localStorage.setItem(ACTIVE_OUTLET_STORAGE_KEY, outlet);
    } else {
      localStorage.removeItem(ACTIVE_OUTLET_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function parseFirestoreUiError(err: unknown): {
  isFatalPermissionOrQuota: boolean;
  readableMessage: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: string; operationType?: string };
    if (parsed && typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('quota exceeded') || lower.includes('permission')) {
        return { isFatalPermissionOrQuota: true, readableMessage: parsed.error };
      }
      return { isFatalPermissionOrQuota: false, readableMessage: parsed.error };
    }
  } catch {
    // Plain error message
  }
  return { isFatalPermissionOrQuota: false, readableMessage: raw };
}

function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [outletRecords, setOutletRecords] = useState<OutletRecord[]>([]);
  const [outletsLoaded, setOutletsLoaded] = useState(false);
  const [db, setDb] = useState<ErpDatabase>(() => createEmptyDb());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [overduePopupOpen, setOverduePopupOpen] = useState(false);

  const checkedOverdueOutlet = useRef<string>('');
  const skipNextOutletFetchId = useRef<string>('');

  const [filter, setFilter] = useState<PeriodFilter>(() => ({
    outlet: getSavedOutlet(),
    mode: 'all',
    date: '2026-12-01',
    month: 12,
    year: 2026,
    search: '',
  }));

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAuthError('');
      if (!nextUser) {
        setOutletRecords([]);
        setOutletsLoaded(false);
        setDb(createEmptyDb());
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const handleActionError = useCallback((err: unknown, fallbackMsg: string): never => {
    const info = parseFirestoreUiError(err);
    if (info.isFatalPermissionOrQuota) {
      setFatalError(err instanceof Error ? err : new Error(info.readableMessage));
    }
    throw new Error(info.readableMessage || fallbackMsg);
  }, []);

  const loadSelectedOutlet = useCallback(
    async (uid: string, record: OutletRecord | undefined, allRecords: OutletRecord[]) => {
      const names = allRecords.map((o) => o.name);
      if (!record) {
        saveOutletPreference('');
        setDb(createEmptyDb(names, ''));
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      try {
        saveOutletPreference(record.name);
        const data = await fetchOutletData(uid, record, names);
        setDb(data);
      } catch (err) {
        const info = parseFirestoreUiError(err);
        if (info.isFatalPermissionOrQuota) {
          setFatalError(err instanceof Error ? err : new Error(info.readableMessage));
        } else {
          setError(info.readableMessage || 'Gagal memuat data outlet dari Firebase.');
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // One-time load of outlet registry once authenticated user is ready (ZERO onSnapshot)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    let cancelled = false;
    setLoading(true);
    setOutletsLoaded(false);
    setError('');

    fetchUserOutlets(user.uid)
      .then((records) => {
        if (cancelled) return;
        setOutletRecords(records);
        const saved = getSavedOutlet();
        const chosen =
          records.find((r) => r.name.toLowerCase() === saved.toLowerCase()) ?? records[0];
        const nextOutletName = chosen?.name ?? '';
        saveOutletPreference(nextOutletName);
        setFilter((prev) =>
          prev.outlet === nextOutletName ? prev : { ...prev, outlet: nextOutletName }
        );
        setOutletsLoaded(true);
        if (!chosen) {
          setDb(createEmptyDb([], ''));
          setLoading(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const info = parseFirestoreUiError(err);
        if (info.isFatalPermissionOrQuota) {
          setFatalError(err instanceof Error ? err : new Error(info.readableMessage));
        } else {
          setError(info.readableMessage || 'Gagal memuat daftar outlet.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const activeOutletRecord = useMemo(
    () => outletRecords.find((o) => o.name.toLowerCase() === filter.outlet.trim().toLowerCase()),
    [outletRecords, filter.outlet]
  );

  // One-time fetch for ONLY the active outlet whenever activeOutletRecord changes
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !outletsLoaded) return;
    if (!activeOutletRecord) {
      setDb(createEmptyDb(outletRecords.map((o) => o.name), ''));
      setLoading(false);
      return;
    }
    if (skipNextOutletFetchId.current === activeOutletRecord.id) {
      skipNextOutletFetchId.current = '';
      setLoading(false);
      return;
    }
    loadSelectedOutlet(user.uid, activeOutletRecord, outletRecords);
  }, [authReady, user, outletsLoaded, activeOutletRecord, outletRecords, loadSelectedOutlet]);

  const handleManualSync = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    setLoading(true);
    setError('');
    try {
      const records = await fetchUserOutlets(user.uid);
      setOutletRecords(records);
      const target =
        records.find((r) => r.name.toLowerCase() === filter.outlet.trim().toLowerCase()) ??
        records[0];
      if (!target) {
        saveOutletPreference('');
        setFilter((prev) => ({ ...prev, outlet: '' }));
        setDb(createEmptyDb([], ''));
        setLoading(false);
        return;
      }
      if (target.name !== filter.outlet) {
        setFilter((prev) => ({ ...prev, outlet: target.name }));
      }
      await loadSelectedOutlet(user.uid, target, records);
    } catch (err) {
      const info = parseFirestoreUiError(err);
      if (info.isFatalPermissionOrQuota) {
        setFatalError(err instanceof Error ? err : new Error(info.readableMessage));
      } else {
        setError(info.readableMessage || 'Gagal menyinkronkan data dari Firebase.');
        setLoading(false);
      }
    }
  }, [user, filter.outlet, loadSelectedOutlet]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleFilterChange = (next: PeriodFilter) => {
    if (next.outlet !== filter.outlet) {
      saveOutletPreference(next.outlet);
    }
    setFilter(next);
  };

  const overdueInspections = useMemo(
    () =>
      db.inspections.filter(
        (item) =>
          matchesOutletFilter(item.outlet, filter.outlet) &&
          getInspectionDeadlineInfo(item).isOverdue
      ),
    [db.inspections, filter.outlet]
  );

  useEffect(() => {
    if (
      !loading &&
      filter.outlet &&
      checkedOverdueOutlet.current !== filter.outlet &&
      overdueInspections.length > 0
    ) {
      checkedOverdueOutlet.current = filter.outlet;
      setOverduePopupOpen(true);
    }
  }, [loading, filter.outlet, overdueInspections.length]);

  const availableYears = useMemo(() => {
    const years = new Set<number>([2025, 2026]);
    const collectYear = (dateStr?: string) => {
      if (!dateStr) return;
      const y = Number(dateStr.slice(0, 4));
      if (Number.isFinite(y) && y > 2000) years.add(y);
    };
    for (const r of db.revenues) collectYear(r.date);
    for (const e of db.expenses) collectYear(e.date);
    for (const q of db.qualityAssurances) collectYear(q.date);
    for (const d of db.logisticsDeductions) collectYear(d.date);
    for (const c of db.cityLedgers) collectYear(c.date);
    for (const s of db.satisfactions) collectYear(s.date);
    for (const k of db.staffKpis) collectYear(k.date);
    for (const i of db.issues) collectYear(i.date);
    for (const insp of db.inspections) collectYear(insp.inputDate);
    for (const wp of db.workingPlans) collectYear(wp.date);
    return Array.from(years).sort((a, b) => b - a);
  }, [db]);

  const scopedOutlets = useMemo(
    () => (filter.outlet ? [filter.outlet] : []),
    [filter.outlet]
  );

  const requireAuthAndOutlet = (): { uid: string; outlet: OutletRecord } => {
    if (!user || !user.emailVerified) {
      throw new Error('Silakan masuk dengan akun Google terlebih dahulu.');
    }
    if (!activeOutletRecord) {
      throw new Error('Outlet wajib dipilih terlebih dahulu.');
    }
    return { uid: user.uid, outlet: activeOutletRecord };
  };

  // --- Outlet handlers ---
  const addOutlet = async (name: string) => {
    if (!user || !user.emailVerified) {
      throw new Error('Silakan masuk terlebih dahulu.');
    }
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Nama outlet wajib diisi.');
    if (outletRecords.some((o) => o.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error('Outlet sudah terdaftar.');
    }
    try {
      const created = await createOutletDoc(user.uid, cleanName);
      const nextRecords = [...outletRecords, created].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      const nextNames = nextRecords.map((o) => o.name);
      skipNextOutletFetchId.current = created.id;
      saveOutletPreference(created.name);
      setOutletRecords(nextRecords);
      setDb(createEmptyDb(nextNames, created.name));
      setFilter((prev) => ({ ...prev, outlet: created.name }));
    } catch (err) {
      handleActionError(err, 'Gagal menambahkan outlet.');
    }
  };

  const deleteOutlet = async (name: string) => {
    if (!user || !user.emailVerified) {
      throw new Error('Silakan masuk terlebih dahulu.');
    }
    const target = outletRecords.find((o) => o.name.toLowerCase() === name.toLowerCase());
    if (!target) {
      throw new Error('Outlet tidak ditemukan.');
    }
    try {
      await deleteOutletCascade(user.uid, target.id);
      const nextRecords = outletRecords.filter((o) => o.id !== target.id);
      const nextNames = nextRecords.map((o) => o.name);
      const nextOutlet =
        filter.outlet.toLowerCase() === target.name.toLowerCase()
          ? nextRecords[0]?.name ?? ''
          : filter.outlet;
      saveOutletPreference(nextOutlet);
      setOutletRecords(nextRecords);
      if (nextOutlet !== filter.outlet) {
        setDb(createEmptyDb(nextNames, nextOutlet));
      } else {
        setDb((prev) => ({ ...prev, outlets: nextNames }));
      }
      setFilter((prev) => ({ ...prev, outlet: nextOutlet }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus outlet.');
    }
  };

  // --- Daily Revenue handlers ---
  const createRevenue = async (payload: Omit<DailyRevenue, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createRevenueDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, revenues: [created, ...prev.revenues] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data Daily Revenue.');
    }
  };

  const updateRevenue = async (id: string, payload: Omit<DailyRevenue, 'id' | 'createdAt'>) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.revenues.find((r) => r.id === id);
    if (!existing) throw new Error('Data Daily Revenue tidak ditemukan.');
    try {
      const updated = await updateRevenueDoc(outlet, id, payload, existing.createdAt);
      setDb((prev) => ({
        ...prev,
        revenues: prev.revenues.map((r) => (r.id === id ? updated : r)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data Daily Revenue.');
    }
  };

  const deleteRevenue = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'revenues', id);
      setDb((prev) => ({
        ...prev,
        revenues: prev.revenues.filter((r) => r.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data Daily Revenue.');
    }
  };

  // --- Chemical & ATK handlers ---
  const createExpense = async (
    payload: Omit<ExpenseEntry, 'id' | 'createdAt' | 'paymentMethod'>
  ) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createExpenseDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, expenses: [created, ...prev.expenses] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data Chemical & ATK.');
    }
  };

  const updateExpense = async (
    id: string,
    payload: Omit<ExpenseEntry, 'id' | 'createdAt' | 'paymentMethod'>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.expenses.find((e) => e.id === id);
    if (!existing) throw new Error('Data Chemical & ATK tidak ditemukan.');
    try {
      const updated = await updateExpenseDoc(outlet, id, payload, existing.createdAt);
      setDb((prev) => ({
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === id ? updated : e)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data Chemical & ATK.');
    }
  };

  const deleteExpense = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'expenses', id);
      setDb((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data Chemical & ATK.');
    }
  };

  // --- Quality Assurance handlers ---
  const createQa = async (payload: Omit<QualityAssuranceEntry, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createQaDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, qualityAssurances: [created, ...prev.qualityAssurances] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan nilai Quality Assurance.');
    }
  };

  const updateQa = async (
    id: string,
    payload: Partial<Omit<QualityAssuranceEntry, 'id' | 'createdAt'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.qualityAssurances.find((q) => q.id === id);
    if (!existing) throw new Error('Data Quality Assurance tidak ditemukan.');
    try {
      const updated = await updateQaDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        qualityAssurances: prev.qualityAssurances.map((q) => (q.id === id ? updated : q)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui nilai Quality Assurance.');
    }
  };

  const deleteQa = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'qualityAssurances', id);
      setDb((prev) => ({
        ...prev,
        qualityAssurances: prev.qualityAssurances.filter((q) => q.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus nilai Quality Assurance.');
    }
  };

  // --- Potongan Logistik handlers ---
  const createDeduction = async (payload: Omit<LogisticsDeductionEntry, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createDeductionDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, logisticsDeductions: [created, ...prev.logisticsDeductions] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data Potongan Logistik.');
    }
  };

  const updateDeduction = async (
    id: string,
    payload: Partial<Omit<LogisticsDeductionEntry, 'id' | 'createdAt'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.logisticsDeductions.find((d) => d.id === id);
    if (!existing) throw new Error('Data Potongan Logistik tidak ditemukan.');
    try {
      const updated = await updateDeductionDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        logisticsDeductions: prev.logisticsDeductions.map((d) => (d.id === id ? updated : d)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data Potongan Logistik.');
    }
  };

  const deleteDeduction = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'logisticsDeductions', id);
      setDb((prev) => ({
        ...prev,
        logisticsDeductions: prev.logisticsDeductions.filter((d) => d.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data Potongan Logistik.');
    }
  };

  // --- City Ledger handlers ---
  const createCityLedger = async (payload: Omit<CityLedgerEntry, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createCityLedgerDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, cityLedgers: [created, ...prev.cityLedgers] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data City Ledger.');
    }
  };

  const updateCityLedger = async (
    id: string,
    payload: Partial<Omit<CityLedgerEntry, 'id' | 'createdAt'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.cityLedgers.find((c) => c.id === id);
    if (!existing) throw new Error('Data City Ledger tidak ditemukan.');
    try {
      const updated = await updateCityLedgerDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        cityLedgers: prev.cityLedgers.map((c) => (c.id === id ? updated : c)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data City Ledger.');
    }
  };

  const deleteCityLedger = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'cityLedgers', id);
      setDb((prev) => ({
        ...prev,
        cityLedgers: prev.cityLedgers.filter((c) => c.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data City Ledger.');
    }
  };

  // --- Satisfaction handlers ---
  const createSatisfaction = async (payload: Omit<SatisfactionEntry, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createSatisfactionDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, satisfactions: [created, ...prev.satisfactions] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data Satisfaction.');
    }
  };

  const updateSatisfaction = async (
    id: string,
    payload: Partial<Omit<SatisfactionEntry, 'id' | 'createdAt'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.satisfactions.find((s) => s.id === id);
    if (!existing) throw new Error('Data Satisfaction tidak ditemukan.');
    try {
      const updated = await updateSatisfactionDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        satisfactions: prev.satisfactions.map((s) => (s.id === id ? updated : s)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data Satisfaction.');
    }
  };

  const deleteSatisfaction = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'satisfactions', id);
      setDb((prev) => ({
        ...prev,
        satisfactions: prev.satisfactions.filter((s) => s.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data Satisfaction.');
    }
  };

  // --- Staff handlers ---
  const createStaff = async (payload: Omit<StaffMember, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createStaffDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, staff: [created, ...prev.staff] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data Staff.');
    }
  };

  const updateStaff = async (
    id: string,
    payload: Partial<Omit<StaffMember, 'id' | 'createdAt'>>
  ) => {
    const { uid, outlet } = requireAuthAndOutlet();
    const existing = db.staff.find((s) => s.id === id);
    if (!existing) throw new Error('Data Staff tidak ditemukan.');
    try {
      const updated = await updateStaffDoc(uid, outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        staff: prev.staff.map((s) => (s.id === id ? updated : s)),
        staffKpis: prev.staffKpis.map((k) =>
          k.staffId === id
            ? { ...k, staffName: updated.name, staffRole: updated.role, outlet: updated.outlet }
            : k
        ),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data Staff.');
    }
  };

  const deleteStaff = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'staff', id);
      setDb((prev) => ({
        ...prev,
        staff: prev.staff.filter((s) => s.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data Staff.');
    }
  };

  // --- Staff KPI handlers ---
  const createStaffKpi = async (
    payload: Omit<StaffKpiEvaluation, 'id' | 'createdAt' | 'kpiScore'>
  ) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createStaffKpiDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, staffKpis: [created, ...prev.staffKpis] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data Point KPI Staff.');
    }
  };

  const updateStaffKpi = async (
    id: string,
    payload: Partial<Omit<StaffKpiEvaluation, 'id' | 'createdAt' | 'kpiScore'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.staffKpis.find((k) => k.id === id);
    if (!existing) throw new Error('Data Point KPI Staff tidak ditemukan.');
    try {
      const updated = await updateStaffKpiDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        staffKpis: prev.staffKpis.map((k) => (k.id === id ? updated : k)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data Point KPI Staff.');
    }
  };

  const deleteStaffKpi = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'staffKpis', id);
      setDb((prev) => ({
        ...prev,
        staffKpis: prev.staffKpis.filter((k) => k.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data Point KPI Staff.');
    }
  };

  // --- Operational Issue handlers ---
  const createIssue = async (payload: Omit<OperationalIssue, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createIssueDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, issues: [created, ...prev.issues] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan laporan Operational Issue.');
    }
  };

  const updateIssue = async (
    id: string,
    payload: Partial<Omit<OperationalIssue, 'id' | 'createdAt'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.issues.find((i) => i.id === id);
    if (!existing) throw new Error('Data Operational Issue tidak ditemukan.');
    try {
      const updated = await updateIssueDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        issues: prev.issues.map((i) => (i.id === id ? updated : i)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui laporan Operational Issue.');
    }
  };

  const deleteIssue = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'issues', id);
      setDb((prev) => ({
        ...prev,
        issues: prev.issues.filter((i) => i.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus laporan Operational Issue.');
    }
  };

  // --- Inspeksi handlers ---
  const createInspection = async (payload: Omit<InspectionItem, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createInspectionDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, inspections: [created, ...prev.inspections] }));
      if (getInspectionDeadlineInfo(created).isOverdue) {
        setOverduePopupOpen(true);
      }
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan data Inspeksi.');
    }
  };

  const updateInspection = async (
    id: string,
    payload: Partial<Omit<InspectionItem, 'id' | 'createdAt'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.inspections.find((i) => i.id === id);
    if (!existing) throw new Error('Data Inspeksi tidak ditemukan.');
    try {
      const updated = await updateInspectionDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        inspections: prev.inspections.map((i) => (i.id === id ? updated : i)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui data Inspeksi.');
    }
  };

  const deleteInspection = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'inspections', id);
      setDb((prev) => ({
        ...prev,
        inspections: prev.inspections.filter((i) => i.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus data Inspeksi.');
    }
  };

  // --- Working Plan handlers ---
  const createWorkingPlan = async (payload: Omit<WorkingPlanItem, 'id' | 'createdAt'>) => {
    const { uid, outlet } = requireAuthAndOutlet();
    try {
      const created = await createWorkingPlanDoc(uid, outlet, payload);
      setDb((prev) => ({ ...prev, workingPlans: [created, ...prev.workingPlans] }));
    } catch (err) {
      handleActionError(err, 'Gagal menyimpan agenda Working Plan.');
    }
  };

  const updateWorkingPlan = async (
    id: string,
    payload: Partial<Omit<WorkingPlanItem, 'id' | 'createdAt'>>
  ) => {
    const { outlet } = requireAuthAndOutlet();
    const existing = db.workingPlans.find((w) => w.id === id);
    if (!existing) throw new Error('Agenda Working Plan tidak ditemukan.');
    try {
      const updated = await updateWorkingPlanDoc(outlet, existing, payload);
      setDb((prev) => ({
        ...prev,
        workingPlans: prev.workingPlans.map((w) => (w.id === id ? updated : w)),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal memperbarui agenda Working Plan.');
    }
  };

  const deleteWorkingPlan = async (id: string) => {
    const { outlet } = requireAuthAndOutlet();
    try {
      await deleteSubdoc(outlet.id, 'workingPlans', id);
      setDb((prev) => ({
        ...prev,
        workingPlans: prev.workingPlans.filter((w) => w.id !== id),
      }));
    } catch (err) {
      handleActionError(err, 'Gagal menghapus agenda Working Plan.');
    }
  };

  const sidebarCounts = useMemo(
    () => ({
      revenues: db.revenues.filter((r) => matchesOutletFilter(r.outlet, filter.outlet)).length,
      expenses: db.expenses.filter((e) => matchesOutletFilter(e.outlet, filter.outlet)).length,
      deductions: db.logisticsDeductions.filter((d) =>
        matchesOutletFilter(d.outlet, filter.outlet)
      ).length,
      openCityLedger: db.cityLedgers.filter(
        (c) => matchesOutletFilter(c.outlet, filter.outlet) && c.status !== 'Lunas'
      ).length,
      qaCount: db.qualityAssurances.filter((q) =>
        matchesOutletFilter(q.outlet, filter.outlet)
      ).length,
      satisfactionCount: db.satisfactions.filter((s) =>
        matchesOutletFilter(s.outlet, filter.outlet)
      ).length,
      openIssues: db.issues.filter(
        (i) => matchesOutletFilter(i.outlet, filter.outlet) && i.status !== 'Resolved'
      ).length,
      overdueInspections: overdueInspections.length,
      activeInspections: db.inspections.filter(
        (i) => matchesOutletFilter(i.outlet, filter.outlet) && i.status !== 'Complete'
      ).length,
      pendingWorkingPlans: db.workingPlans.filter(
        (w) => matchesOutletFilter(w.outlet, filter.outlet) && w.status !== 'Done'
      ).length,
      staffCount: db.staff.filter((s) => matchesOutletFilter(s.outlet, filter.outlet)).length,
    }),
    [db, filter.outlet, overdueInspections.length]
  );

  // Loading auth session
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 flex items-center gap-3 shadow-xs">
          <RefreshCw className="h-5 w-5 text-blue-600 animate-spin" />
          <span className="text-sm font-medium text-slate-700">
            Menyiapkan sesi Firebase Report Christian...
          </span>
        </div>
      </div>
    );
  }

  // Google Sign-In Gate (only verified Google users can access per-outlet Firestore data)
  if (!user || !user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-7 shadow-sm space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Report Christian</h1>
              <p className="text-xs text-slate-500">Outlet ERP & Monitoring Operasional</p>
            </div>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-xs text-blue-900 space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
              Penyimpanan Terisolasi Per Outlet (Hemat Kuota Firebase)
            </div>
            <p className="text-blue-800 leading-relaxed">
              Setiap outlet disimpan terpisah di Firebase Firestore tanpa listener real-time (snapshot) dan tanpa proses AI, sehingga pembacaan data tetap hemat dan aman.
            </p>
          </div>

          {user && !user.emailVerified && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
              Email akun Google Anda belum terverifikasi. Silakan verifikasi email terlebih dahulu lalu masuk kembali.
            </div>
          )}

          {authError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">
              {authError}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {signingIn ? 'Membuka Login Google...' : 'Masuk dengan Akun Google'}
            </button>

            {user && !user.emailVerified && (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full h-9 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Ganti Akun
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-100/80 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        counts={sidebarCounts}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Report Christian</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              {filter.outlet && (
                <>
                  <span className="text-blue-700 font-medium hidden md:inline truncate max-w-[180px]">
                    {filter.outlet}
                  </span>
                  <span className="text-slate-300 hidden md:inline">/</span>
                </>
              )}
              <h1 className="font-semibold text-slate-900 truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {overdueInspections.length > 0 && (
              <button
                type="button"
                onClick={() => setOverduePopupOpen(true)}
                className="px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {overdueInspections.length} Inspeksi Terlambat
              </button>
            )}
            <button
              type="button"
              onClick={handleManualSync}
              disabled={loading}
              className="px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sinkronkan Data
            </button>
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <span className="hidden sm:inline text-xs text-slate-500 max-w-[150px] truncate" title={user.email ?? ''}>
                {user.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1.5 inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                title="Keluar dari akun"
                aria-label="Keluar dari akun"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          <FilterBar
            filter={filter}
            outlets={db.outlets}
            availableYears={availableYears}
            onChange={handleFilterChange}
            onAddOutlet={addOutlet}
            onDeleteOutlet={deleteOutlet}
            hideSearch={activeSection === 'overview' || activeSection === 'recap'}
          />

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center justify-between gap-4">
              <span className="text-sm text-red-700">{error}</span>
              <button
                type="button"
                onClick={handleManualSync}
                className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-6" aria-busy="true" aria-label="Memuat data ERP">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="h-24 bg-white border border-slate-200 rounded-lg p-4 space-y-2"
                  >
                    <div className="h-3 w-24 bg-slate-200 rounded" />
                    <div className="h-6 w-36 bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="h-4 w-48 bg-slate-200 rounded" />
                {[1, 2, 3, 4, 5].map((r) => (
                  <div key={r} className="h-10 bg-slate-100 rounded" />
                ))}
              </div>
            </div>
          ) : !filter.outlet ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
              <div className="mx-auto w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                <Building2 className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                Belum Ada Outlet Terpilih
              </h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Data setiap outlet disimpan terpisah di Firebase Firestore. Silakan tambahkan nama outlet di panel atas untuk membuka ruang kerja dan mulai menginput laporan.
              </p>
            </div>
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewView
                  revenues={db.revenues}
                  expenses={db.expenses}
                  qualityAssurances={db.qualityAssurances}
                  logisticsDeductions={db.logisticsDeductions}
                  cityLedgers={db.cityLedgers}
                  satisfactions={db.satisfactions}
                  staff={db.staff}
                  staffKpis={db.staffKpis}
                  issues={db.issues}
                  inspections={db.inspections}
                  workingPlans={db.workingPlans}
                  filter={filter}
                  onNavigate={setActiveSection}
                  onOpenOverduePopup={() => setOverduePopupOpen(true)}
                />
              )}
              {activeSection === 'revenue' && (
                <DailyRevenueView
                  revenues={db.revenues}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createRevenue}
                  onUpdate={updateRevenue}
                  onDelete={deleteRevenue}
                />
              )}
              {activeSection === 'expenses' && (
                <ChemicalAtkView
                  expenses={db.expenses}
                  revenues={db.revenues}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createExpense}
                  onUpdate={updateExpense}
                  onDelete={deleteExpense}
                />
              )}
              {activeSection === 'logistics-deductions' && (
                <LogisticsDeductionView
                  deductions={db.logisticsDeductions}
                  revenues={db.revenues}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createDeduction}
                  onUpdate={updateDeduction}
                  onDelete={deleteDeduction}
                />
              )}
              {activeSection === 'city-ledger' && (
                <CityLedgerView
                  entries={db.cityLedgers}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createCityLedger}
                  onUpdate={updateCityLedger}
                  onDelete={deleteCityLedger}
                />
              )}
              {activeSection === 'quality-assurance' && (
                <QualityAssuranceView
                  entries={db.qualityAssurances}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createQa}
                  onUpdate={updateQa}
                  onDelete={deleteQa}
                />
              )}
              {activeSection === 'satisfaction' && (
                <SatisfactionView
                  entries={db.satisfactions}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createSatisfaction}
                  onUpdate={updateSatisfaction}
                  onDelete={deleteSatisfaction}
                />
              )}
              {activeSection === 'issues' && (
                <OperationalIssueView
                  issues={db.issues}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createIssue}
                  onUpdate={updateIssue}
                  onDelete={deleteIssue}
                />
              )}
              {activeSection === 'inspections' && (
                <InspectionView
                  inspections={db.inspections}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createInspection}
                  onUpdate={updateInspection}
                  onDelete={deleteInspection}
                  onOpenOverduePopup={() => setOverduePopupOpen(true)}
                />
              )}
              {activeSection === 'working-plan' && (
                <WorkingPlanView
                  workingPlans={db.workingPlans}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreate={createWorkingPlan}
                  onUpdate={updateWorkingPlan}
                  onDelete={deleteWorkingPlan}
                />
              )}
              {activeSection === 'staff-kpi' && (
                <StaffKpiView
                  staff={db.staff}
                  staffKpis={db.staffKpis}
                  outlets={scopedOutlets}
                  filter={filter}
                  onCreateStaff={createStaff}
                  onUpdateStaff={updateStaff}
                  onDeleteStaff={deleteStaff}
                  onCreateKpi={createStaffKpi}
                  onUpdateKpi={updateStaffKpi}
                  onDeleteKpi={deleteStaffKpi}
                />
              )}
              {activeSection === 'recap' && (
                <ConsolidatedRecapView
                  revenues={db.revenues}
                  expenses={db.expenses}
                  qualityAssurances={db.qualityAssurances}
                  logisticsDeductions={db.logisticsDeductions}
                  cityLedgers={db.cityLedgers}
                  satisfactions={db.satisfactions}
                  staffKpis={db.staffKpis}
                  issues={db.issues}
                  inspections={db.inspections}
                  workingPlans={db.workingPlans}
                  filter={filter}
                />
              )}
            </>
          )}
        </main>
      </div>

      <OverdueInspectionModal
        open={overduePopupOpen}
        overdueItems={overdueInspections}
        onClose={() => setOverduePopupOpen(false)}
        onMarkComplete={async (id) => {
          await updateInspection(id, { status: 'Complete' });
        }}
        onGoToInspections={() => setActiveSection('inspections')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
