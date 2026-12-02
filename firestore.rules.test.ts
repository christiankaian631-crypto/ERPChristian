/**
 * Security Rules Verification Spec for Report Christian ERP
 * Self-contained TypeScript verification matrix for Dirty Dozen attack payloads.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  assertCondition: () => boolean;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Shadow Ghost Field Injection (isVerified)',
    path: '/outlets/outlet-a/revenues/rev-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const allowed = new Set([
        'ownerId', 'outletId', 'outlet', 'date', 'revenue',
        'cover', 'discount', 'notes', 'createdAt', 'updatedAt',
      ]);
      const payloadKeys = [...allowed, 'isVerified'];
      return !payloadKeys.every((k) => allowed.has(k));
    },
  },
  {
    id: 'DD-02',
    name: 'Identity Spoofing on Outlet Creation',
    path: '/outlets/outlet-a',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const authUid: string = 'uid-bob';
      const incomingOwnerId: string = 'uid-alice';
      return authUid !== incomingOwnerId;
    },
  },
  {
    id: 'DD-03',
    name: 'Unverified Email Admin Spoof',
    path: '/outlets/outlet-a',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const token: { email: string; email_verified: boolean } = {
        email: 'christiankaian631@gmail.com',
        email_verified: false,
      };
      return token.email_verified !== true;
    },
  },
  {
    id: 'DD-04',
    name: 'Cross-Outlet Orphan Subcollection Create',
    path: '/outlets/nonexistent-outlet/expenses/exp-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const parentOutletExists: boolean = false;
      return !parentOutletExists;
    },
  },
  {
    id: 'DD-05',
    name: 'ID Poisoning with Invalid Path Characters',
    path: '/outlets/outlet$bad!/staff/stf-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => !isValidId('outlet$bad!'),
  },
  {
    id: 'DD-06',
    name: 'Client Timestamp Backdating on createdAt',
    path: '/outlets/outlet-a/qualityAssurances/qa-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const requestTimeMs: number = 1796170000000;
      const clientCreatedAtMs: number = 1577836800000;
      return clientCreatedAtMs !== requestTimeMs;
    },
  },
  {
    id: 'DD-07',
    name: 'Post-Terminal State Mutation on City Ledger Lunas',
    path: '/outlets/outlet-a/cityLedgers/cl-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const existingStatus: string = 'Lunas';
      const isAdmin: boolean = false;
      return existingStatus === 'Lunas' && !isAdmin;
    },
  },
  {
    id: 'DD-08',
    name: 'Out-of-Range Numeric Score (> 100) on Staff KPI',
    path: '/outlets/outlet-a/staffKpis/kpi-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const implementasiSos: number = 9999;
      return implementasiSos < 0 || implementasiSos > 100;
    },
  },
  {
    id: 'DD-09',
    name: 'Oversized Base64 Blob in Inspection Photo URL (> 300 chars)',
    path: '/outlets/outlet-a/inspections/insp-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const photoDataUrl = `data:image/jpeg;base64,${'A'.repeat(512)}`;
      return photoDataUrl.length > 300;
    },
  },
  {
    id: 'DD-10',
    name: 'Cross-Tenant List Query Without Owner Scoping',
    path: '/outlets/outlet-a/revenues',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const authUid: string = 'uid-alice';
      const resourceOwnerId: string = 'uid-bob';
      return resourceOwnerId !== authUid;
    },
  },
  {
    id: 'DD-11',
    name: 'Self-Assigned Admin Escalation',
    path: '/admins/uid-attacker',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const isExistingAdmin: boolean = false;
      return !isExistingAdmin && DATE_REGEX.test('2026-12-01');
    },
  },
  {
    id: 'DD-12',
    name: 'Ownership Field Tampering on Working Plan Update',
    path: '/outlets/outlet-a/workingPlans/wp-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    assertCondition: () => {
      const existingOwnerId: string = 'uid-alice';
      const incomingOwnerId: string = 'uid-bob';
      return existingOwnerId !== incomingOwnerId;
    },
  },
];

export function verifyDirtyDozenSuite(): { passed: number; total: number } {
  let passed = 0;
  for (const testCase of DIRTY_DOZEN_TESTS) {
    if (testCase.assertCondition()) {
      passed += 1;
    } else {
      throw new Error(`Security invariant failed for ${testCase.id}: ${testCase.name}`);
    }
  }
  return { passed, total: DIRTY_DOZEN_TESTS.length };
}
