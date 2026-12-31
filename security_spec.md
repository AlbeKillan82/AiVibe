# Stash Firestore Security Specification

## Data Invariants
1. Every document under `/users/{userId}/items/{itemId}` belongs exclusively to `userId` and must store `ownerId == request.auth.uid == userId`.
2. Unauthenticated or unverified-email users (`email_verified != true`) cannot read or write any user items.
3. Document IDs (`userId`, `itemId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. No shadow fields are permitted on create (`keys().hasAll(...) && keys().hasOnly(...)`) or update (`affectedKeys().hasOnly(...)`).
5. `ownerId`, `sourceType`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. Every string field enforces strict `.size()` bounds matching `firebase-blueprint.json`, and arrays (`tags <= 8`, `highlights <= 6`) enforce size bounds plus first-element type/size validation.
7. List queries explicitly enforce `resource.data.ownerId == request.auth.uid` on the rule side.

## Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: No `request.auth` attempting `get`, `list`, `create`, `update`, or `delete`.
2. **Cross-user access**: User B (`uid_b`) reading or listing `/users/uid_a/items`.
3. **Spoofed ownerId on create**: User A creating `/users/uid_a/items/item1` with `ownerId: "uid_b"`.
4. **Unverified email write**: Authenticated user with `email_verified: false` creating or updating an item.
5. **Shadow field injection on create**: Payload includes an extra unexpected key like `isAdmin: true` or `verified: true`.
6. **Shadow field injection on update**: Update modifies `isAdmin: true` alongside `isPinned: true`.
7. **Owner mutation on update**: Update attempts to change `ownerId` from `uid_a` to `uid_b`.
8. **Forged timestamp**: Create or update supplies a client timestamp instead of `request.time`.
9. **Oversized string poisoning**: `title` with 141+ chars or `notes` with 2001+ chars or `summary` with 1001+ chars.
10. **Invalid enum category**: `category: "admin"` or `sourceType: "exploit"`.
11. **Array overflow / type poisoning**: `tags` with 9 items or `tags: [12345]`, or `highlights` with 7 items.
12. **ID poisoning**: Creating document with `itemId` longer than 128 chars or containing spaces/symbols.
