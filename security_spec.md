# WBS Design — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `/users/{userId}`, `/users/{userId}/wells/{wellId}`, and `/users/{userId}/standards/{standardId}` is readable and writable ONLY by the verified authenticated user whose `request.auth.uid == userId`.
2. **Master Gate Parent Existence**: Subcollection creates under `/users/{userId}/wells/{wellId}` and `/users/{userId}/standards/{standardId}` require the parent workspace root `/users/{userId}` to exist.
3. **Zero Shadow Fields**: All creates enforce exact `hasAll` + `hasOnly` key allowlists; all updates enforce `affectedKeys().hasOnly(...)` action allowlists and call the entity's `isValid*()` helper.
4. **Immutability & Temporal Integrity**: `uid`, `ownerId`, `id`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Path & Value Boundary Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string enforces explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read**: Read `/users/u1/wells/w1` with `auth == null`.
2. **Unverified Email Write**: Create `/users/u1/wells/w1` with `email_verified == false`.
3. **Cross-Tenant Read**: User `u2` reads `/users/u1/wells/w1`.
4. **Cross-Tenant List**: User `u2` lists `/users/u1/standards`.
5. **Identity Spoofing on Create**: User `u1` creates `/users/u1/wells/w1` with `ownerId: "u2"`.
6. **Shadow Field Injection**: User `u1` creates `/users/u1/wells/w1` adding ghost field `isAdmin: true`.
7. **ID Poisoning**: User `u1` creates `/users/u1/wells/bad$id..with..spaces` or >128 chars.
8. **Orphaned Subcollection Create**: User `u1` creates `/users/u1/wells/w1` before `/users/u1` exists.
9. **Immutable Field Mutation**: User `u1` updates `createdAt` or `ownerId` on an existing well.
10. **Client-Forged Timestamp**: User `u1` creates or updates with a past client timestamp instead of `request.time`.
11. **Value Poisoning**: User `u1` updates `name` to a 5,000-character string or non-string boolean.
12. **Invalid Enum Category**: User `u1` creates `/users/u1/standards/s1` with `category: "arbitrary_exec"`.
