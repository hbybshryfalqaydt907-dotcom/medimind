# MediMind Firestore Security Specification

## 1. Data Invariants
1. A user profile document at `/users/{userId}` can ONLY be read, created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId`, and `uid` inside the document must match `userId` and stay immutable.
2. No user can list `/users` to enumerate or scrape other students' emails or study profiles (`allow list: if false` on `/users`).
3. Every subcollection document (`chats`, `pdfs`, `lectures`, `exams`) under `/users/{userId}/...` requires `request.auth.uid == userId`, `ownerUid == request.auth.uid`, valid ID format (`^[a-zA-Z0-9_\-]+$`, max 128 chars), strict field allowlists via `keys().hasAll(...)` / `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`, strict `.size()` limits on all strings and lists, immutable `createdAt`/`ownerUid`, and server-enforced `request.time` timestamps.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write to `/users/u1` or `/users/u1/chats/c1`.
2. Cross-user read or write (`auth.uid = u2` accessing `/users/u1/chats/c1`).
3. `list` query on `/users` attempting to enumerate student emails.
4. Profile creation setting `uid` to a different user (`auth.uid = u1`, `data.uid = u2`).
5. Shadow field injection on profile create/update (adding `{ isAdmin: true }` or `{ role: "admin" }`).
6. Client-spoofed `createdAt` or `updatedAt` timestamp (not equal to `request.time`).
7. Updating immutable `createdAt` or `ownerUid` on an existing chat or lecture document.
8. Oversized ID injection (1,500-char `chatId` or invalid characters `../admin`).
9. Type-poisoning on update (`favoriteReferences: "not-a-list"` or `isDark: "yes"`).
10. Unbounded array poisoning (`messages` with > 300 entries or `favoriteReferences` > 50 entries).
11. Unvalidated value poisoning in `specialtyId` (e.g., `"hacker_specialty"`) or `scorePercent: 999`.
12. Creating an orphan subcollection doc before `/users/{userId}` exists or deleting/overwriting another user's PDF doc.
