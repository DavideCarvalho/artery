# artery.lock

Locks that every process shares and that survive a restart: [`artery.state`](../artery-state).

Blood port of `@adonisjs/lock` and the `@verrou/core` lock semantics it wraps.

Source: `lock` (`src/*.ts`) and
`node_modules/@verrou/core/build/src/{types/main,drivers/memory}.d.ts`.

## Ported API

| TypeScript / verrou | Blood |
| --- | --- |
| `LockStore.save/delete/forceDelete/exists/extend` | `MemoryStore.{save,delete,force_delete,exists,extend}` |
| `memoryStore()` | `MemoryStore.new()` |
| `Verrou` manager / `Lock` | `Manager` + `Lock` (`Manager.{new,with_default_ttl,acquire,release,force_release,is_locked,extend,with_lock}`) |
| `E_LOCK_NOT_OWNED` | `LockError.NotOwned` |
| `E_LOCK_STORAGE_ERROR` | `LockError.Storage` |
| TTL in ms / `null` | `Option<u64>` (`None` = no expiration) |

Time is passed explicitly (`now_ms: u64`) instead of reading a clock so tests are
deterministic.

## Behaviour notes

- Expired entries are dropped lazily on the next `save`, `delete`, `exists` or
  `extend` for the key.
- `delete` and `extend` fail with `LockError.NotOwned` when the caller is not
  the owner of a live lock.
- `with_lock` is synchronous (Blood has no async runtime here): it acquires,
  runs the callback, and releases; returns `None` when the key is busy.

## Omitted

Redis / database / DynamoDB drivers, the AdonisJS IoC provider, `defineConfig`
and retry/backoff acquisition (`attempts`/`delay`/`timeout`) — the manager's
`acquire` is a single non-blocking attempt.

## Tests

```sh
blood test packages/artery-lock
```
