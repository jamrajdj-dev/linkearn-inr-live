# LinkEarn Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Isolation**: Users can only read/write their own `users/{userId}`, `user_profiles/{userId}`, `login_history`, `notifications`, and `support_tickets` documents.
2. **Zero Self-Balance Editing**: Users cannot modify `availableBalancePaise`, `pendingEarningsPaise`, `approvedEarningsPaise`, `totalPaidPaise`, `referralEarningsPaise`, `role`, `isVerified`, or `accountStatus` on `users/{userId}` on create or update.
3. **Immutable Ledger & Audit**: `financial_ledger` and `audit_logs` are strictly append-only by admins (`allow update, delete: if false`).
4. **Public Link Resolution Without Enumeration**: Anyone can `get` an active `short_links/{shortCode}` document by exact ID, while `list` queries on `short_links` are strictly scoped to `resource.data.ownerId == request.auth.uid || isAdmin()`.
5. **Admin Authority**: Only verified `yamrajmodz22@gmail.com` (`email_verified == true`) or UIDs present in `/admins/{uid}` satisfy `isAdmin()`.
6. **Parent Integrity**: `support_replies` requires `exists()` on the parent `support_tickets/{ticketId}` and membership/ownership or admin status.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Privilege Escalation on Signup**: `POST /users/{uid}` with `role: "admin"` -> Denied (`data.role == 'publisher'`).
2. **Self-Balance Injection on Signup**: `POST /users/{uid}` with `availableBalancePaise: 500000` -> Denied (`data.availableBalancePaise == 0`).
3. **Balance Tampering on Profile Update**: `PATCH /users/{uid}` changing `availableBalancePaise` -> Denied (`affectedKeys().hasOnly(...)` excludes balances).
4. **Shadow Ghost Field Injection**: `PATCH /users/{uid}` with extra field `isSuperAdmin: true` -> Denied (`hasOnly` check fails).
5. **Email Spoofing Without Verification**: Auth token has `email: "yamrajmodz22@gmail.com"` and `email_verified: false` -> Denied (`email_verified == true` required).
6. **Short Link Ownership Hijack**: `POST /short_links/abc123` with `ownerId: "victim_uid"` -> Denied (`data.ownerId == request.auth.uid`).
7. **Unauthorized Short Link Scraping**: `LIST /short_links` without `where("ownerId", "==", uid)` -> Denied (`resource.data.ownerId == request.auth.uid`).
8. **Fake Ledger Credit by User**: `POST /financial_ledger/f1` by non-admin -> Denied (`isAdmin()`).
9. **Ledger Tampering by Admin**: `UPDATE /financial_ledger/f1` or `DELETE` -> Denied (`false`).
10. **Withdrawal Self-Approval**: `PATCH /withdrawal_requests/{id}` by owner setting `status: "paid"` -> Denied (users cannot update withdrawal status).
11. **Oversized ID Resource Poisoning**: `POST /short_links/<1500-char-id>` -> Denied (`isValidId` size <= 128).
12. **PII Cross-User Read**: `GET /user_profiles/other_uid` by non-admin -> Denied (`isOwner` or `isAdmin()`).
