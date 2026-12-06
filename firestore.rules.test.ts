// Firestore Security Rules Payload Verification Matrix (Phase 0 TDD Spec)
// Verifies the 12 adversarial payloads against the hardened ruleset invariants.

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read /users/u1', auth: null, op: 'get', path: '/users/u1', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user chat read', auth: { uid: 'u2' }, op: 'get', path: '/users/u1/chats/c1', expected: 'PERMISSION_DENIED' },
  { name: 'List /users email enumeration', auth: { uid: 'u1' }, op: 'list', path: '/users', expected: 'PERMISSION_DENIED' },
  { name: 'Profile uid spoofing on create', auth: { uid: 'u1' }, op: 'create', path: '/users/u1', data: { uid: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection (isAdmin)', auth: { uid: 'u1' }, op: 'create', path: '/users/u1', data: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Client-spoofed createdAt timestamp', auth: { uid: 'u1' }, op: 'create', path: '/users/u1', data: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Mutating immutable ownerUid on update', auth: { uid: 'u1' }, op: 'update', path: '/users/u1/chats/c1', data: { ownerUid: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: 'Oversized document ID poisoning', auth: { uid: 'u1' }, op: 'create', path: `/users/u1/chats/${'x'.repeat(300)}`, expected: 'PERMISSION_DENIED' },
  { name: 'Type poisoning favoriteReferences string', auth: { uid: 'u1' }, op: 'update', path: '/users/u1', data: { favoriteReferences: 'bad' }, expected: 'PERMISSION_DENIED' },
  { name: 'Unbounded messages array > 300', auth: { uid: 'u1' }, op: 'update', path: '/users/u1/chats/c1', data: { messagesLen: 301 }, expected: 'PERMISSION_DENIED' },
  { name: 'Invalid specialtyId enum', auth: { uid: 'u1' }, op: 'create', path: '/users/u1', data: { specialtyId: 'invalid_spec' }, expected: 'PERMISSION_DENIED' },
  { name: 'Orphan subcollection chat without /users/{uid}', auth: { uid: 'u_no_profile' }, op: 'create', path: '/users/u_no_profile/chats/c1', expected: 'PERMISSION_DENIED' },
] as const;
