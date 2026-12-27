# artery.collaboration

For several people typing in one document at the same time, see
[artery.yjs.server](../artery-yjs-server/README.md), which works with the client of Hocuspocus.

Blood port of the core of `@adonis-agora/collaboration` (the collaboration
subsystem of Agora): document registry, fail-closed authorization policy,
HMAC-signed tokens, in-memory document storage with version history, anchored
comments, and presence rosters.

Source: `adonis-collaboration/packages/adonis/src/`
(`types.ts`, `documents.ts`, `versioning.ts`, `services/comment_service.ts`,
`services/presence_service.ts`, `storage/in_memory_storage.ts`,
`storage/shared.ts`, `auth/token.ts`).

All time-dependent operations take an explicit `now_ms: u64` (milliseconds
since the Unix epoch) instead of reading a clock, so behaviour is deterministic
and tests need no clock provider.

## Files

| File | Contents |
| --- | --- |
| `package.blood` | `Package { name: "artery.collaboration"  version: "0.26.0" }` |
| `types.blood` | `CollabError`, `Permission`, `TokenUser`, `ConnectionContext`, `ListOrder`, `ListPage`, pagination helpers, JSON helpers, constants |
| `documents.blood` | Document name/pattern validation, `DocumentRegistry` |
| `auth.blood` | JWT-style HS256 tokens, `TokenClaims`, `TokenError`, `AccessRule`, `AccessPolicy` |
| `comments.blood` | `CommentAnchor`, `Comment`, `CommentService`, `can_mutate_comment` |
| `presence.blood` | `PresenceMember`, `PresenceService` |
| `storage.blood` | `CollaborationStorage` trait, `InMemoryStorage`, version helpers |
| `collaboration_tests.blood` | 45 tests covering all of the above |
| `events_tests.blood` | 6 tests covering the published events (native engine only) |

## Ported API

| TypeScript | Blood |
| --- | --- |
| `CollabPermission`, permission constructors | `Permission` (`none`, `read_only`, `read_write`, `full`, `any`) |
| `CollabConnectionContext`, `CollabTokenUser` | `ConnectionContext` (`new`, `with_role`, `with_roles`, `with_claim`, `with_user`), `TokenUser` (`new`, `with_avatar_url`) |
| `ListPageOptions`, `CollabListOrder`, pagination constants | `ListPage`, `ListOrder`, `clamp_page_size`, `clamp_page_number`, `resolve_page`, `COLLAB_LIST_DEFAULT_SIZE` (50), `COLLAB_LIST_MAX_SIZE` (200) |
| `isValidDocumentName`, `isValidDocumentPattern`, pattern matching, `defineCollection`, document registry | `is_valid_document_name`, `is_valid_document_pattern`, `document_pattern_params`, `match_document_pattern`, `collection_pattern`, `DocumentRegistry` (`new`, `register`, `register_with_engine`, `register_collection`, `entries`, `patterns`, `resolve`, `params_for`, `len`, `is_empty`) |
| `TokenClaims`, `signToken`, `issueToken`, `verifyToken`, `verifyTokenWithScope`, scope checks | `TokenClaims` (`new`, `with_ttl`, `with_user`, `with_can_write`, `with_scopes`, `with_scope`), `sign_token`, `issue_token`, `verify_token_checked`, `verify_token`, `verify_token_checked_with_scope`, `verify_token_with_scope`, `TokenScope`, `token_context` |
| authorization rule policy (`AccessRule` / `AccessPolicy`) | `AccessRule` (`allow`, `deny`, `with_permission`, `with_roles_any`, `with_claim`, `with_effect`, `matches`), `AccessPolicy` (`new`, `add_rule`, `authorize`, `len`, `is_empty`), `RuleEffect` |
| comment anchor, `CommentService` | `CommentAnchor` (`text_range`, `canvas_object`, `timestamp`, `opaque`, `validate`, `is_valid`), `Comment` (`status`, `is_resolved`), `can_mutate_comment`, `CommentService` (`new`, `create`, `get`, `list`, `count`, `resolve`, `unresolve`, `reply`, `list_replies`, `delete`) |
| `CollaborationStorage`, `InMemoryStorage` | `CollaborationStorage` trait, `InMemoryStorage` (`new`, `with_limits`) with `load_document`, `document_meta`, `save_document`, `delete_document`, `create_version`, `list_versions`, `count_versions`, `get_version`, `get_version_state`, `rename_version`, `restore_version`, `prune_versions`; `DocumentMeta`, `StoredDocument`, `Version`, `seq_versions`, `restored_from_label` |
| `PresenceService`, `PresenceMember` | `PresenceService` (`new`, `with_limits`, `join`, `leave`, `heartbeat`, `touch`, `update_state`, `list`, `get`, `count_active`, `prune`), `PresenceMember` (`new`, `with_name`, `with_avatar_url`, `with_state`, `is_expired`, `is_active`), `PRESENCE_DEFAULT_TTL_MS` (60 000), `PRESENCE_DEFAULT_MAX_PEERS` (100) |
| JSON codec / serialization | `@derive(std.Json)` on all public models, `to_json<T>`, `from_json<T>`, `is_valid_json` |

## Behaviour notes

### Tokens

- Wire format is the TS JWT: `base64url(header).base64url(payload).base64url(HMAC-SHA256(secret, header.payload))`,
  with `TOKEN_HEADER = {"alg":"HS256","typ":"JWT"}` and no padding.
- Payload fields are camelCase: `userId`, `docName`, optional `user`,
  optional `canWrite`, optional `scopes`, `iat` and `exp` in **seconds**
  (`iat = now_ms / 1000`). Unset optional fields are omitted from the JSON.
- Default TTL is `COLLAB_TOKEN_TTL_SECONDS = 300`. `with_ttl` and
  `issue_token` reject zero/overflowing TTL with `CollabError.InvalidTtl`.
- `verify_token_checked` distinguishes `Malformed`, `BadSignature`,
  `BadClaims`, `Expired`, `WrongDocument`, `MissingScope` and `NoSecret`;
  `verify_token` / `verify_token_with_scope` return `Option` and collapse every
  failure to `None`. Expiry is checked as `exp * 1000 < now_ms`, so a token is
  still valid at the exact expiry millisecond. Missing `userId`/`docName`, a
  zero `exp`, or an `exp` that would overflow milliseconds is `BadClaims`.
- `verify_token_checked_with_scope` / `verify_token_with_scope` take a
  `TokenScope` newtype rather than a bare `str`, so the scope cannot be
  swapped with the document name or the secret by mistake.

### Authorization policy

- `AccessPolicy.authorize(ctx, doc_name)` evaluates rules in insertion order;
  the **first** rule whose pattern and subject conditions match wins.
- A rule matches when its pattern matches the document (`"*"` is catch-all) and,
  if `roles_any` is set, the context has at least one of those roles, and every
  configured claim (`claims`) equals the context value.
- A matching `Deny` rule returns `Permission.none()`. **No matching rule also
  returns `Permission.none()`** — the policy is fail-closed.

### Documents and names

- Document names are `/`-separated segments; empty segments, leading/trailing
  slashes, `:param` segments or whitespace-only names are invalid. Patterns
  are names where a segment may be `:param`.

### Storage

- State is an opaque `str`; `save_document` starts revisions at 1, preserves
  `created_at` on updates, and when `expected_revision` is `Some` it must equal
  the current revision (0 for a missing document) or fails
  `RevisionConflict { expected, actual }` without writing.
- Version IDs are deterministic 64-hex SHA-256 digests of document, sequence,
  timestamp, creator and label (the TS drivers use UUIDs/engine heads; in both
  cases the ID is opaque). `Version.seq` is monotonic per document.
- `restore_version` records the replaced live state as a backup version labelled
  `restored from #<seq>` or `restored from #<seq> (<label>)` with
  `created_by = restored_by`, then saves the target snapshot (bumping the
  document revision). Restoring a backup can undo the restore.
- `prune_versions(keep, doc_name, dry_run)` keeps the `keep` newest versions by
  `seq` per document; `keep = 0` removes all, `doc_name = None` prunes every
  document, and `dry_run` reports the count without removing.

### Comments

- Bodies must be non-empty after trimming; author `user_id`, document name,
  space and anchor are validated (`InvalidAnchor` / `InvalidRange { from, to }`).
- Anchors support four kinds with kebab-case JSON tags: `text-range`
  (`start <= end` and selected text), `canvas-object` (non-empty `shapeId` plus
  relative coordinates), `timestamp` (`end >= at` when given) and `opaque`
  (valid JSON).
- Comments are stored per document, ordered by `created_at` ascending (the
  `ListPage.order` chooses ascending or descending before pagination), and can
  be filtered by `space`. Comment IDs are deterministic 64-hex SHA-256 digests.
- Threads are one level deep: `reply` inherits the root's space and anchor,
  rejects replies to replies with `NestedReply`, and rejects missing parents
  with `CommentNotFound`. `list` includes replies; `list_replies` returns only
  direct replies. Deleting a root cascades to its direct replies.
- `Comment.status` returns `"open"` or `"resolved"`; `resolve`/`unresolve`
  stamp `resolved_at`/`updated_at`; `can_mutate_comment` allows the author or a
  holder of `canWrite`.

### Presence

- A presence lease expires when `now_ms - last_seen_at > ttl_ms` (default
  60 000 ms); at the exact TTL boundary the peer is still active.
- `join` refreshes an existing `connection_id` (preserving `joined_at`, updating
  metadata/state and timestamp) without consuming another slot; a new
  connection fails `PeerLimit` when active peers are at `max_peers` (default
  100). Expired peers do not count and are dropped.
- `heartbeat` / `touch` refresh a live lease and remove expired entries
  (returning `false`). `update_state` validates JSON, refreshes the lease, and
  returns `None` for a missing or expired connection. `list`, `get` and
  `count_active` filter expired peers non-destructively; `prune` removes them
  and returns the count.

## Events

Published through `artery.diagnostics.Events` under the module name `collaboration`. Functions that emit
declare `needs { artery.diagnostics.Events }`; `Events.Silent` drops everything.

| Event | When it fires | Fields |
| --- | --- | --- |
| `auth_denied` | A `verify_token*` function refused a token, or `AccessPolicy.authorize` granted nothing. | `document`, `source` (`token` / `rule`), `reason`, `user_id` (rules only) |
| `document_saved` | `InMemoryStorage.save_document` or `restore_version` advanced the revision. | `document`, `revision`, `size` |
| `revision_conflict` | `InMemoryStorage.save_document` got a stale expected revision. | `document`, `expected`, `actual` |
| `version_restored` | `InMemoryStorage.restore_version` succeeded, after its `document_saved`. | `document`, `version_id`, `revision`, `restored_by?` |
| `comment_created` | `CommentService.create` anchored a thread. Replies are not threads. | `document`, `comment_id`, `space`, `user_id`, `anchor` (kind) |
| `presence_joined` | `PresenceService.join` added or refreshed a connection. Heartbeats are silent. | `document`, `connection_id`, `user_id`, `refreshed` |
| `presence_expired` | A connection left, or an expired one was removed by `heartbeat`, `touch`, `update_state` or `prune`. | `document`, `connection_id`, `user_id`, `reason` (`left` / `expired`) |

Tokens, document state and comment text are never published. Blood traits cannot carry services, so
`InMemoryStorage` has its own `save_document` and `restore_version` that wrap the trait methods and
publish. Code generic over `CollaborationStorage` calls the trait methods and publishes nothing.

## Omitted

Yjs / Hocuspocus / Automerge drivers and the PartyKit Yjs provider, Redis
pub/sub and Redis storage, HTTP/WebSocket/Tuyau routes and controllers, the
React client, codegen, and the AdonisJS IoC provider. Comments and presence in
`InMemoryStorage` are exposed as `storage.comments` / `storage.presence`
rather than through the async storage interface.

## Tests

```sh
blood test packages/artery-collaboration
blood test --engine vm packages/artery-collaboration
```
