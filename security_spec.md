# Security Specification — Report Christian ERP

## 1. Data Invariants
1. **Strict Outlet Isolation**: No record may exist outside a valid parent `/outlets/{outletId}` document. Every subcollection document (`revenues`, `expenses`, `qualityAssurances`, `logisticsDeductions`, `cityLedgers`, `satisfactions`, `staff`, `staffKpis`, `issues`, `inspections`, `workingPlans`) must satisfy `incoming().outletId == outletId` and verify that the parent outlet exists and is owned by `request.auth.uid` (or `isAdmin()`).
2. **Verified Identity Ownership**: Every read, list, create, update, and delete operation requires `request.auth != null && request.auth.token.email_verified == true`. Every document's `ownerId` must equal `request.auth.uid` on creation and remain immutable forever (`incoming().ownerId == existing().ownerId`).
3. **Immutable Temporal Audit Trail**: `createdAt` must equal `request.time` on creation and never change on update (`incoming().createdAt == existing().createdAt`). `updatedAt` must equal `request.time` on every write.
4. **No Costly Lookups on List Queries**: `allow list` rules strictly evaluate `existing().ownerId == request.auth.uid` directly without calling `get()` or `exists()`, forcing clients to scope queries with `where('ownerId', '==', uid)`.
5. **Terminal State Locking**: Once `CityLedgerEntry.status == 'Lunas'`, `OperationalIssue.status == 'Resolved'`, `InspectionItem.status == 'Complete'`, or `WorkingPlanItem.status == 'Done'`, non-admin edits are rejected to prevent post-completion tampering.
6. **Zero Bloated Payloads & Strict Schemas**: Every string field enforces `.size() <= maxLength` and `isValidId` regex guards (`^[a-zA-Z0-9_\-]+$`), blocking ghost fields via `hasAll` + `hasOnly` and `affectedKeys().hasOnly()`.

---

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)

### Attack 1 — Shadow Ghost Field Injection (Create)
- **Target**: `/outlets/outlet-a/revenues/rev-1`
- **Payload**: `{ "ownerId": "uid-alice", "outletId": "outlet-a", "outlet": "Cabang A", "date": "2026-12-01", "revenue": 1500000, "cover": 20, "discount": 0, "notes": "", "isVerified": true, "createdAt": "<request.time>", "updatedAt": "<request.time>" }`
- **Why Denied**: Ghost field `isVerified` violates `keys().hasOnly(...)`.

### Attack 2 — Identity Spoofing (`ownerId` Forgery)
- **Target**: `/outlets/outlet-a`
- **Actor**: `uid-bob` (`email_verified: true`)
- **Payload**: `{ "name": "Cabang Bob", "ownerId": "uid-alice", "createdAt": "<request.time>", "updatedAt": "<request.time>" }`
- **Why Denied**: `incoming().ownerId == request.auth.uid` fails.

### Attack 3 — Unverified Email Token Spoof (Admin Bypass Attempt)
- **Target**: `/outlets/outlet-a`
- **Actor**: `{ "uid": "uid-evil", "token": { "email": "christiankaian631@gmail.com", "email_verified": false } }`
- **Payload**: `{ "name": "Spoofed", "ownerId": "uid-evil", "createdAt": "<request.time>", "updatedAt": "<request.time>" }`
- **Why Denied**: `isSignedIn()` requires `request.auth.token.email_verified == true`.

### Attack 4 — Cross-Outlet Parent Orphan Write
- **Target**: `/outlets/nonexistent-outlet/expenses/exp-1`
- **Actor**: `uid-alice`
- **Payload**: `{ "ownerId": "uid-alice", "outletId": "nonexistent-outlet", "outlet": "Fake", "date": "2026-12-01", "category": "ATK_OUTLET", "paymentMethod": "Petty Cash", "itemName": "Kertas", "qty": 1, "unit": "rim", "amount": 50000, "refNumber": "", "notes": "", "createdAt": "<request.time>", "updatedAt": "<request.time>" }`
- **Why Denied**: `isOutletAccessible(outletId)` checks `exists(/outlets/nonexistent-outlet)` -> fails.

### Attack 5 — ID Poisoning (Oversized / Invalid Characters in Document ID)
- **Target**: `/outlets/outlet$bad!..200chars/staff/stf-1`
- **Payload**: Valid `StaffMember` payload under poisoned path variable `{outletId}`.
- **Why Denied**: `isValidId(outletId)` rejects characters outside `^[a-zA-Z0-9_\-]+$` and length > 128.

### Attack 6 — Client Timestamp Backdating (`createdAt` Tampering)
- **Target**: `/outlets/outlet-a/qualityAssurances/qa-1`
- **Payload**: `{ "ownerId": "uid-alice", "outletId": "outlet-a", "outlet": "Cabang A", "date": "2026-12-01", "score": 95, "auditArea": "SOP", "auditor": "QA", "notes": "", "createdAt": "2020-01-01T00:00:00Z", "updatedAt": "<request.time>" }`
- **Why Denied**: `incoming().createdAt == request.time` rejects non-server timestamps.

### Attack 7 — Post-Terminal State Mutation (City Ledger `Lunas` Tampering)
- **Target**: `/outlets/outlet-a/cityLedgers/cl-1` (existing `status: "Lunas"`)
- **Actor**: `uid-alice` (standard non-admin owner)
- **Payload**: `{ ..., "amount": 1, "status": "Open", "updatedAt": "<request.time>" }`
- **Why Denied**: Terminal state gate `existing().status != 'Lunas'` blocks non-admin modification.

### Attack 8 — Value Poisoning on Score Boundary (`score > 100`)
- **Target**: `/outlets/outlet-a/staffKpis/kpi-1`
- **Payload**: `{ ..., "implementasiSos": 9999, "productKnowledge": 100, "preparation": 100, "closingSection": 100, "kpiScore": 9999, ... }`
- **Why Denied**: `isValidStaffKpiEvaluation` bounds numeric scores to `0..100`.

### Attack 9 — Base64 Blob Injection into Inspection Photo Field (Denial of Wallet)
- **Target**: `/outlets/outlet-a/inspections/insp-1`
- **Payload**: `{ ..., "photoDataUrl": "data:image/jpeg;base64,<50KB_STRING>", ... }`
- **Why Denied**: `data.photoDataUrl.size() <= 300` rejects oversized strings.

### Attack 10 — Blanket Cross-Tenant List Scraping
- **Target**: `LIST /outlets/outlet-a/revenues` without `where('ownerId', '==', uid)` filter (or owned by `uid-bob`)
- **Actor**: `uid-alice`
- **Why Denied**: `allow list: if isSignedIn() && existing().ownerId == request.auth.uid;` rejects any query that could return another user's docs.

### Attack 11 — Privileged Role / Admin Table Self-Registration
- **Target**: `CREATE /admins/uid-attacker`
- **Actor**: `uid-attacker`
- **Payload**: `{ "email": "attacker@example.com", "createdAt": "<request.time>" }`
- **Why Denied**: `isAdmin()` fails for `uid-attacker`.

### Attack 12 — Update ownerId Ownership Hijack
- **Target**: `UPDATE /outlets/outlet-a/workingPlans/wp-1`
- **Actor**: `uid-alice`
- **Payload**: `{ ..., "ownerId": "uid-bob", "updatedAt": "<request.time>" }`
- **Why Denied**: `incoming().ownerId == existing().ownerId` and `affectedKeys().hasOnly(...)` reject `ownerId` mutation.
