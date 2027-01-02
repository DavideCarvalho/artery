# artery-crypto

Blood port of the Agora crypto server/client core from
`adonis-crypto` (core catalogues and capabilities,
`Envelope`, the in-memory key store, and the server-side operations).

> **Warning:** Blood's `std.crypto` implementation is **unaudited pre-alpha** software, and
> this package is an early port built on it. Do not use it to protect production secrets
> until both the language runtime's cryptography and this package have been independently
> reviewed.

**In an app, start at [artery.crypto.sql](../artery-crypto-sql/README.md)**: keys in the database, made at
random and encrypted under a master key, used with `artery.crypto.encrypt("pii", email, "users:7")?`.
[artery.crypto.fleet](../artery-crypto-fleet/README.md) shares them between apps, and
[artery.crypto.ui](../artery-crypto-ui/README.md) is their page. `vault.blood` has what those have in common.
The rest of this document is about `CryptoServer`, whose keys come from a seed and live in memory.

```blood
Dep { name: "artery.crypto", caps: [.Random] }
```

`.Random` is for nonces, one-time keys and data keys.

## If you used it before 0.21.1

**Up to 0.21.0, a server started again with the same seed repeated the nonces of the one before.**
They came from the seed and a counter that began at zero in every process. Two messages encrypted under
one key with the same nonce give away what they say, and let others forge messages under that key. The
data keys of `generate_data_key` and the one-time keys of `x25519` boxes came back in the same way.

It concerns you if you call `encrypt`, `rewrap`, `generate_data_key` or `Envelope.seal` of this package,
and a process has started more than once (or runs more than once) with one seed. Then:

1. Update, and let the package draw random bytes: `caps: [.Random]` in its `Dep`, or, with
   `artery.all`, `Grant { via: ["artery.all", "artery.crypto"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-crypto" }, caps: [.Random] }`. The compiler asks for
   `needs { std.sys.Random }` where those are called.
2. Make a key under a new name, and move each stored message to it: `rewrap(old, ciphertext, .Some(new), ..)`.
   Old messages still open. Encrypt again, with a new data key, what an old data key protected.
3. Stop accepting messages under the old key: they can be forged.
4. Treat what those messages said as possibly read, if others could copy them: change the passwords and
   tokens among them.

`artery.encryption` was never affected.

## Files

- `package.blood` — package `artery.crypto` (`0.32.1`).
- `crypto.blood` — implementation, namespace `artery.crypto`.
- `crypto_tests.blood`, `tools_tests.blood` — tests (64).
- `README.md` — this document.

## Quick test commands

Run from the workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-crypto
blood test --engine vm packages/artery-crypto
blood check
blood lint packages/artery-crypto
```

The tests use explicit `now_ms` values and a fixed seed. Most draw from `std.sys.Random.Fixed`; those that
check that nothing repeats draw from the system, and run on the native engine only.

## What was ported

### Key types and capability helpers (`crypto-core`)

- `crypto_key_types()` / `CRYPTO_KEY_TYPES` equivalent: all 22 wire key types — the 4
  supported classical types (`aes256-gcm`, `x25519`, `ed25519`, `hmac-sha256`) and the 18
  NIST post-quantum types (`ml-kem-*`, `ml-dsa-*`, `slh-dsa-*`).
- `supported_key_types()`, `kem_key_types()`, `ml_dsa_key_types()`,
  `slh_dsa_key_types()`, `pq_signing_key_types()`, `pq_key_types()`,
  `encryption_key_types()`, `signing_key_types()`, `asymmetric_key_types()`, plus
  `is_*_key_type` predicates.
- `crypto_operations()` and `crypto_audit_operations()`.
- `crypto_scope(operation, key)`, `seal_scope(key)`, `capability_allows(granted, required)`
  (exact segments, `*` segment/remaining wildcard, and key-name prefix wildcards such as
  `crypto:encrypt:subject_*`), `missing_capability(granted, required)`.
- `is_valid_key_name` / `assert_key_name`.
- `KeyType` enum and `KeyType.from_str` / `KeyType.as_str`.
- `CryptoError` enum with `code()` and `status()` mappings matching the TypeScript error
  codes.

### Store and server

- `MemoryStore`: named versioned keys per partition/app, key metadata (`latest_version`,
  `min_decryption_version`, `deletion_allowed`, `exportable`, timestamps/actors,
  description, `deleted_at_ms`), per-version status (`latest`, `decryptable`, `retired`),
  audit trail, partition listing, rotate, policy update, delete. Deleted keys keep their
  name reserved, destroy all version material, and show up in listings with no versions.
- `CryptoServer`: in-process service holding a partition, actor, capabilities, store, a
  32-byte master seed. Keys are derived deterministically from the
  seed, partition, key name, version and type with SHA-256 domain separation, so a server
  recreated with the same seed/partition derives the same key material.
- Keys: `create_key`, `create_key_full` (takes a `KeyOptions` struct for description,
  `deletion_allowed`, `exportable`), `rotate_key`, `update_key_policy`, `delete_key`,
  `get_key`, `list_keys`, `has_key`, `export_key`, `public_key`, `jwks`.
- Operations: `encrypt`, `encrypt_with_nonce`, `decrypt`, `rewrap`, `generate_data_key`,
  `sign`, `sign_with_encoding`, `verify`, `verify_with_encoding`, `hmac`,
  `hmac_with_encoding`, `hmac_verify`, `constant_time_equal`.
- Capability checks mirror the TypeScript scopes: scoped key management/read
  (`crypto:keys:manage:<name>` / `crypto:keys:read:<name>` falling back to the unscoped
  capabilities), global manage for rotate/provide policy, four scopes for rewrap,
  datakey+encrypt+decrypt for data keys, and export+decrypt for key export.
- Every authorized/denied operation is audited in `MemoryStore` with operation, key,
  version, timestamp, actor, outcome (`ok`, `denied`, `error`), error code/message and
  context. Audit entries never contain plaintext or key material. `list_keys` / `has_key`
  are not audited, matching the TypeScript service.
- Input limits: AAD ≤ 512 bytes, context ≤ 200 bytes without control characters,
  plaintext ≤ 65536 bytes.
- `Envelope`: `Envelope.new(key)`, `Envelope.with_aad(key, aad)`,
  `Envelope.with_limits(key, max_age_sec, clock_skew_sec, aad)`,
  `Envelope.seal(e, mut server, body_json, now_ms, extra_aad)`,
  `Envelope.open(e, mut server, ciphertext, now_ms, extra_aad)`. Defaults are 300 s max
  age and 60 s clock skew, checked with the explicit `now_ms`/`iat` values. Errors map to
  `Malformed` (invalid/empty JSON document, wrong version, missing fields),
  `Stale` (age/skew exceeded) and `Invalid` (decrypt/tamper/AAD mismatch).

### Public API surface (signatures)

```blood
pub const CRYPTO_RESOURCE: str
pub const CRYPTO_SCOPES_KEYS_READ: str
pub const CRYPTO_SCOPES_KEYS_MANAGE: str
pub const CRYPTO_SCOPES_KEYS_EXPORT: str
pub const ENVELOPE_VERSION: str
pub const ENVELOPE_MAX_AGE_SEC: u64
pub const ENVELOPE_CLOCK_SKEW_SEC: u64
pub const MAX_AAD: u64
pub const MAX_CONTEXT: u64
pub const MAX_PLAINTEXT: u64

pub fn crypto_key_types() -> Vec<str>
pub fn supported_key_types() -> Vec<str>
pub fn kem_key_types() -> Vec<str>
pub fn ml_dsa_key_types() -> Vec<str>
pub fn slh_dsa_key_types() -> Vec<str>
pub fn pq_signing_key_types() -> Vec<str>
pub fn pq_key_types() -> Vec<str>
pub fn encryption_key_types() -> Vec<str>
pub fn signing_key_types() -> Vec<str>
pub fn asymmetric_key_types() -> Vec<str>
pub fn crypto_operations() -> Vec<str>
pub fn crypto_audit_operations() -> Vec<str>
pub fn is_crypto_key_type(value: str) -> bool
pub fn is_supported_key_type(value: str) -> bool
pub fn is_kem_key_type(value: str) -> bool
pub fn is_pq_signing_key_type(value: str) -> bool
pub fn is_encryption_key_type(value: str) -> bool
pub fn is_signing_key_type(value: str) -> bool
pub fn is_asymmetric_key_type(value: str) -> bool
pub fn crypto_scope(operation: str, key: str) -> str
pub fn seal_scope(key: str) -> str
pub fn capability_allows(granted: [str], required: str) -> bool
pub fn missing_capability(granted: [str], required: [str]) -> Option<str>
pub fn is_valid_key_name(value: str) -> bool
pub fn assert_key_name(value: str) -> str fails { CryptoError }

pub enum CryptoError { Unauthenticated, CapabilityDenied, Invalid, KeyNotFound,
  VersionNotFound, VersionRetired, KeyExists, Deleted, Malformed, Stale,
  KeyTypeMismatch, UnsupportedKeyType, UnsupportedOperation, Unreadable, TooLarge,
  NotExportable, Conflict,
  RandomUnavailable }
pub fn CryptoError.code(e: CryptoError) -> str
pub fn CryptoError.status(e: CryptoError) -> u64

pub enum KeyType { Aes256Gcm, X25519, Ed25519, HmacSha256 }
pub fn KeyType.as_str(t: KeyType) -> str
pub fn KeyType.from_str(name: str) -> KeyType fails { CryptoError }

pub struct KeyVersionView { pub version: u64, pub created_at_ms: u64, pub status: str,
  pub kid: Option<str>, pub public_key: Option<str> }
pub struct KeyView { pub partition: str, pub name: str, pub key_type: str,
  pub description: Option<str>, pub latest_version: u64,
  pub min_decryption_version: u64, pub deletion_allowed: bool, pub exportable: bool,
  pub created_at_ms: u64, pub created_by: str, pub updated_at_ms: Option<u64>,
  pub updated_by: Option<str>, pub deleted_at_ms: Option<u64>,
  pub versions: Vec<KeyVersionView> }
pub struct AuditRecord { pub operation: str, pub partition: str, pub key: str,
  pub version: Option<u64>, pub at_ms: u64, pub actor: str, pub outcome: str,
  pub error: Option<str>, pub context: Option<str> }
pub struct KeyPolicy { pub description: Option<str>, pub clear_description: bool,
  pub min_decryption_version: Option<u64>, pub deletion_allowed: Option<bool>,
  pub exportable: Option<bool> }
pub fn KeyPolicy.new() -> KeyPolicy
pub struct KeyOptions { pub description: Option<str>, pub deletion_allowed: bool,
  pub exportable: bool }
pub fn KeyOptions.new() -> KeyOptions
pub struct KeyMeta { ... }
pub struct EncryptResult { pub key: str, pub version: u64, pub ciphertext: str }
pub struct DecryptResult { pub key: str, pub version: u64, pub plaintext: str }
pub struct SignResult { pub key: str, pub version: u64, pub kid: str, pub signature: str }
pub struct VerifyResult { pub key: str, pub valid: bool }
pub struct HmacResult { pub key: str, pub version: u64, pub hmac: str }
pub struct RewrapResult { pub key: str, pub version: u64, pub ciphertext: str }
pub struct DataKeyResult { pub key: str, pub version: u64,
  pub plaintext: Option<str>, pub wrapped: str }
pub struct DeleteResult { pub key: str, pub deleted: bool }
pub struct PublicKeyResult { pub key: str, pub key_type: str, pub version: u64,
  pub kid: str, pub x: str, pub jwk: str }
pub struct ExportKeyResult { pub key: str, pub key_type: str, pub version: u64,
  pub material: str, pub kid: Option<str> }

pub fn MemoryStore.new() -> MemoryStore
pub fn MemoryStore.create_key(mut s, meta, secret, kid, public_key) -> () fails { CryptoError }
pub fn MemoryStore.has_key(s, partition, name) -> bool
pub fn MemoryStore.get_key(s, partition, name) -> Option<KeyView>
pub fn MemoryStore.list_keys(s, partition) -> Vec<KeyView>
pub fn MemoryStore.list_partitions(s) -> Vec<str>
pub fn MemoryStore.append_audit(mut s, record)
pub fn MemoryStore.audit_log(s) -> Vec<AuditRecord>
pub fn MemoryStore.audit_for_key(s, key) -> Vec<AuditRecord>
pub fn MemoryStore.rotate(mut s, partition, name, secret, kid, public_key, now_ms, actor)
  -> KeyView fails { CryptoError }
pub fn MemoryStore.update_policy(mut s, partition, name, policy, now_ms, actor)
  -> KeyView fails { CryptoError }
pub fn MemoryStore.delete_key(mut s, partition, name, now_ms, actor) -> () fails { CryptoError }

pub fn CryptoServer.new(partition: str, actor: str, capabilities: [str], seed: [u8; 32]) -> CryptoServer
pub fn CryptoServer.grant(mut s, capability) / clear_capabilities(mut s) / set_actor(mut s, actor)
pub fn CryptoServer.create_key(mut s, name, key_type, now_ms) -> KeyView fails { CryptoError }
pub fn CryptoServer.create_key_full(mut s, name, key_type, options: KeyOptions, now_ms)
  -> KeyView fails { CryptoError }
pub fn CryptoServer.rotate_key(mut s, name, now_ms) -> KeyView needs { artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.update_key_policy(mut s, name, policy, now_ms) -> KeyView fails { CryptoError }
pub fn CryptoServer.delete_key(mut s, name, now_ms) -> DeleteResult fails { CryptoError }
pub fn CryptoServer.get_key(mut s, name, now_ms) -> KeyView fails { CryptoError }
pub fn CryptoServer.list_keys(mut s, now_ms) -> Vec<KeyView> fails { CryptoError }
pub fn CryptoServer.has_key(mut s, name, now_ms) -> bool fails { CryptoError }
pub fn CryptoServer.export_key(mut s, name, version: Option<u64>, now_ms)
  -> ExportKeyResult fails { CryptoError }
pub fn CryptoServer.public_key(mut s, name, now_ms) -> PublicKeyResult fails { CryptoError }
pub fn CryptoServer.jwks(mut s, name, now_ms) -> Vec<PublicKeyResult> fails { CryptoError }
pub fn CryptoServer.encrypt(mut s, key, plaintext, aad, context, now_ms)
  -> EncryptResult needs { std.sys.Random, artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.encrypt_with_nonce(mut s, key, plaintext, aad, nonce: [u8; 12], context, now_ms)
  -> EncryptResult needs { std.sys.Random, artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.decrypt(mut s, key, ciphertext, aad, context, now_ms)
  -> DecryptResult needs { artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.rewrap(mut s, key, ciphertext, to_key: Option<str>, aad,
  to_aad: Option<str>, context, now_ms) -> RewrapResult needs { std.sys.Random } fails { CryptoError }
pub fn CryptoServer.generate_data_key(mut s, key, aad, include_plaintext: bool, context, now_ms)
  -> DataKeyResult needs { std.sys.Random } fails { CryptoError }
pub fn CryptoServer.sign(mut s, key, message, now_ms) -> SignResult needs { artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.sign_with_encoding(mut s, key, message, encoding, now_ms)
  -> SignResult needs { artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.verify(mut s, key, message, signature, now_ms)
  -> VerifyResult needs { artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.verify_with_encoding(mut s, key, message, encoding, now_ms, signature)
  -> VerifyResult needs { artery.diagnostics.Events } fails { CryptoError }
pub fn CryptoServer.hmac(mut s, key, message, now_ms) -> HmacResult fails { CryptoError }
pub fn CryptoServer.hmac_with_encoding(mut s, key, message, encoding, now_ms)
  -> HmacResult fails { CryptoError }
pub fn CryptoServer.hmac_verify(mut s, key, message, tag, now_ms) -> bool fails { CryptoError }
pub fn constant_time_equal(a: str, b: str) -> bool
pub fn CryptoServer.audit_log(s) -> Vec<AuditRecord>
pub fn CryptoServer.audit_for_key(s, key) -> Vec<AuditRecord>

pub struct Envelope { pub key: str, pub max_age_sec: u64, pub clock_skew_sec: u64,
  pub aad: Option<str> }
pub fn Envelope.new(key) / with_aad(key, aad) / with_limits(key, max_age_sec, clock_skew_sec, aad)
pub fn Envelope.seal(e, mut server, body_json, now_ms, extra_aad: Option<str>)
  -> str needs { std.sys.Random, artery.diagnostics.Events } fails { CryptoError }
pub fn Envelope.open(e, mut server, ciphertext, now_ms, extra_aad: Option<str>)
  -> str needs { artery.diagnostics.Events } fails { CryptoError }
```

## Algorithms and wire formats (actual implementation)

All primitives come from `std.crypto` and `std.enc.base64` (base64url, no padding).
Nothing here is simulated or stubbed: unsupported post-quantum types fail explicitly with
`UnsupportedKeyType`.

- **AES-256-GCM**: `std.crypto.aes_gcm_seal` / `aes_gcm_open` with the 32-byte derived
  key and a 12-byte nonce. Ciphertext wire format:
  `artery:ct1:<key>:<version>:<nonce_b64url>:<sealed_b64url>`.
  GCM AAD is the length-prefixed purpose string
  `["artery:ct1","<key>",<version>,<aad or null>]`. This differs from the AdonisJS
  ciphertext payload shape; it is an intentional Blood format documented here.
- **Nonces**: 12 bytes from `std.sys.Random` for each message, in `encrypt`, `rewrap`,
  `generate_data_key` and `Envelope.seal`. Nothing is encrypted when the system gives no random
  bytes (`RandomUnavailable`). Rotate a key before it has encrypted 2^32 messages (about four
  billion), the limit for random nonces. `encrypt_with_nonce` takes the caller's nonce and is for
  tests: a nonce used twice with one key and version gives both messages away.
- **Rewrap**: decrypts under the source key/version and re-encrypts under the destination
  key's latest version (or the same key with a new AAD); `to_key` naming the source key is
  rejected as `Invalid`.
- **Data keys**: `generate_data_key` takes 32 bytes from `std.sys.Random` and wraps them with the
  key's AES-256-GCM key;
  `include_plaintext` controls whether the raw base64url key is returned.
- **HMAC-SHA256**: `std.crypto.hmac_sha256` with the derived key, output base64url
  (`hmac_with_encoding` accepts `"utf8"` or `"base64url"` messages). `hmac_verify` compares
  in constant time via `std.crypto.ct_eq`.
- **Ed25519 signatures**: real `std.crypto.ed25519_public` /
  `ed25519_sign_slice` / `ed25519_verify_bytes`. Signature string format:
  `artery:sig1:<kid>:<base64url(64-byte signature)>`, where `kid` is the base64url SHA-256
  JWK thumbprint of the OKP public key. Verification scans every stored version and
  honors the key's rotation history; retired versions remain verifiable.
- **X25519 sealed boxes**: a one-time key of 32 bytes from `std.sys.Random`, `std.crypto.x25519_public` + `x25519_shared`,
  HKDF-SHA256 with info `["artery:pk1", kid, ephemeral_pub, recipient_pub]`, and
  AES-256-GCM. Wire format:
  `artery:pk1:<kid>:<ephX_b64url>:<iv_b64url>:<tag_b64url>:<body_b64url>`.
  `kid` is the OKP JWK thumbprint of the recipient public key; decryption finds the
  version by `kid`. AAD passed to GCM is `["artery:pk1", kid, <aad or null>]`.
- **Public keys/JWKS**: x25519 and ed25519 only; `public_key` returns the latest version's
  `kid`, base64url `x`, and an OKP JWK JSON string. `jwks` lists every version newest
  first. Non-asymmetric key types fail `KeyTypeMismatch`.
- **Key derivation**: `SHA-256` over the seed, the domain prefix `artery.crypto:v1:key:`, the partition, the name
  and the version. Only the named keys are derived. Keys are never stored in plaintext on disk.
- **Envelope**: JSON document `{"v":1,"iat":<seconds>,"aad":<string or absent>,"body":<raw JSON>}`
  encrypted with the configured key under AAD `artery:envelope:v1:<aad>` (or
  `artery:envelope:v1:` without AAD). `open` validates document JSON/version/fields,
  age ≤ `max_age_sec` and future skew ≤ `clock_skew_sec` using the caller's `now_ms`,
  checks the embedded `aad` matches the expected value, and returns the raw JSON `body`.

## Events

Published through `artery.diagnostics.Events` under the lib name `crypto`. Functions
that emit declare `needs { artery.diagnostics.Events }`, and those that encrypt `std.sys.Random` too; provide `Events.Silent`
to drop them. No payload carries messages, AAD, audit context,
ciphertexts, signatures or key material.

| Event | When | Fields |
| --- | --- | --- |
| `encrypted` | `encrypt` / `encrypt_with_nonce` succeeded (also inside `Envelope.seal`). | `partition`, `key`, `algorithm`, `version` |
| `decrypted` | `decrypt` succeeded (also inside `Envelope.open`). | `partition`, `key`, `algorithm`, `version` |
| `signed` | `sign` / `sign_with_encoding` succeeded. | `partition`, `key`, `algorithm`, `version` |
| `verified` | `verify` / `verify_with_encoding` reached a verdict. | `partition`, `key`, `algorithm`, `valid` |
| `key_rotated` | `rotate_key` made a new version the latest. | `partition`, `key`, `algorithm`, `version` (the new one) |
| `envelope_rejected` | `Envelope.open` failed. | `partition`, `key`, `reason` |

`algorithm` is the key type. `reason` is the returned error: `stale`, `malformed`
or `invalid`; a failed decrypt is always `invalid`, whatever its cause. A stale
envelope decrypts first, so it publishes `decrypted` and then `envelope_rejected`.
`rewrap`, `generate_data_key`, `hmac`, the other key operations and denied or
failed operations reach the audit trail only.

## Tools for agents

`tools.blood` offers a `MemoryStore` (`CryptoServer.store`), ported from the dev tools of `adonis-crypto`, to [`artery.mcp`](../artery-mcp/README.md). Every tool is
read-only and needs the role `crypto:read`; list tools take `page` and `limit` (default 20, at most
100) and return `{ items, next, total }`.

```blood
crypto_tools() -> artery.mcp.Toolset
call_crypto_tool(store: MemoryStore, now_ms: u64, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
```

| Tool | Arguments |
| --- | --- |
| `crypto_list_keys` | `app`, `search`, `page`, `limit` |
| `crypto_get_key` | `app`, `key` |
| `crypto_list_audit` | `app`, `key`, `operation`, `result`, `actor`, `page`, `limit` |
| `crypto_overview` | `app` |

- Keys show ids, versions, states and policy. Unlike the TypeScript, no public key is returned,
  and the audit leaves out the caller-written `context`. Actor e-mail addresses are masked.
- `crypto:read` covers every partition of the store. A host that must restrict a caller checks
  `request.input`'s `app` before calling.
- Reads go to the store, not through `CryptoServer`, so they add nothing to the audit trail.

## Intentional omissions

The following TypeScript `artery-crypto` pieces are intentionally **not** ported in this
wave (core library only):

- Client/transport layers: HTTP endpoints/controllers, Socket.IO, Redis pub/sub,
  durable workflow integration, subjects/messages, backfill, dashboard UI and assets.
- Post-quantum algorithms: all 18 PQ key types are known in the catalogue and rejected
  with `UnsupportedKeyType`; no ML-KEM/ML-DSA/SLH-DSA implementation is present.
- At-rest keyring/KMS encryption (`CRYPTO_KEYRING_KEY`, material codecs), SEAL partition
  provisioning, batch APIs, `cryptoFetch`, console/CLI commands,
  and Lucid/Redis-backed key stores (only `MemoryStore` is provided).
- The AdonisJS IoC container/provider wiring and HTTP request middleware; use
  `CryptoServer` directly with an explicit actor/capabilities/seed and `now_ms`.
- Exact AdonisJS ciphertext payload compatibility (this package uses the documented
  `artery:ct1` / `artery:pk1` formats above).
