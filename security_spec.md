# Red Line ERP Security Specification

## 1. Data Invariants
1. Only authenticated users with `email_verified == true` and an active staff profile in `/users/{uid}` (or the bootstrapped admin email `redlinemosul@gmail.com`) may access store data.
2. Users cannot self-assign `role: "admin"` or `active: true` during profile creation unless their verified token email matches `redlinemosul@gmail.com`.
3. Every stock quantity change must be accompanied by an immutable `/stockMovements` record; sales, returns, purchases, stock movements, and audit logs cannot be deleted.
4. `createdAt` and `updatedAt` timestamps on write must match `request.time`.
5. `createdByUid` / `changedByUid` / `setByUid` / `closedByUid` / `userId` must strictly equal `request.auth.uid`.
6. Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Product Read**: `GET /products` with `auth = null`.
2. **Self-Assigned Admin Role**: `CREATE /users/attacker` with `{ uid: "attacker", email: "evil@x.com", role: "admin", active: true }`.
3. **Spoofed Admin Email (Unverified)**: `CREATE /users/spoof` with `token.email = "redlinemosul@gmail.com"`, `token.email_verified = false`.
4. **Shadow Field Injection on Product Create**: `CREATE /products/p1` including `isVerified: true` ghost field.
5. **Value Poisoning on Product Update**: `UPDATE /products/p1` setting `retailPriceIQD: "free"` (wrong type).
6. **ID Poisoning**: `CREATE /products/` with 200-char ID containing spaces/symbols.
7. **Sales Staff Deleting Invoices**: `DELETE /sales/s1` by user with `role: "sales"`.
8. **Sales Staff Reading Audit Logs**: `GET /auditLogs` by user with `role: "sales"`.
9. **Inventory Staff Creating Expenses**: `CREATE /expenses/e1` by user with `role: "inventory"`.
10. **Forged Timestamp**: `CREATE /expenses/e1` with client-backdated `createdAt`.
11. **Identity Spoofing on Stock Movement**: `CREATE /stockMovements/m1` with `createdByUid: "someone-else"`.
12. **Mutating Immutable Audit Log**: `UPDATE /auditLogs/a1` by any user (even admin).
