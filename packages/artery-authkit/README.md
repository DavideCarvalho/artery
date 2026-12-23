# artery.authkit

Pure, adapter-free cryptographic and protocol primitives ported from
`@adonis-agora/authkit` (TypeScript) to Blood 0.0.19.

- Package name: `artery.authkit`
- Namespace: `artery.authkit`
- No I/O, no clock reads, no database, no HTTP: callers pass entropy bytes (or
  use the explicit `generate_*` helpers that draw from `std.sys.Random`) and
  pass time as an explicit `now_ms: u64`.

## Files

| File | Contents |
| --- | --- |
| `package.blood` | Package manifest (`name: "artery.authkit"`, `version: "0.11.0"`). |
| `authkit.blood` | Errors, ASCII helpers, SHA-256 / HMAC-SHA256 / constant-time compare, base64url, opaque tokens, PATs, OTP unlock tokens, scope helpers, e-mail normalisation. |
| `pkce.blood` | PKCE S256/plain, verifier validation, state/nonce, device-flow user codes, device codes, device polling state machine. |
| `password.blood` | Password policy, common-password check, HIBP range helpers, pepper helpers, Argon2id PHC encode/decode/verify/rehash and the verify-with-peppers loop. |
| `pagination.blood` | Page/size normalisation and clamps, sort parsing, `encodeURIComponent`-compatible percent encoding, filter-client list query builders. |
| `lockout.blood` | Account lockout configuration and per-key failure / lock / backoff state machine. |
| `authkit_tests.blood`, `pkce_tests.blood`, `password_tests.blood`, `pagination_tests.blood`, `lockout_tests.blood` | 68 sibling tests. |

## Primitives ported

| Primitive | TypeScript source |
| --- | --- |
| PAT format, generation, parsing, redaction, hashing, constant-time verify, expiry, `lastUsedAt` throttle | `authkit-server/src/pat/pat_tokens.ts`, `pat/lucid_pat_store.ts` |
| Opaque token generation / storage hash / constant-time verify | `authkit-server/src/agents/delegation_service.ts` (`randomToken`), `host/otp_lockout.ts` (unlock token) |
| Scope parsing, formatting, token validation and exact membership | `authkit-server/src/agents/config.ts`, `host/oidc_bearer_guard.ts` |
| E-mail identity normalisation (trim + lowercase only) | `authkit-server/src/host/email_identifier.ts` |
| PKCE S256/plain, code verifier validation, state, nonce | `authkit-client/src/oidc_login.ts`, `authorization.ts` |
| Device flow user code, device code, poll decision state machine | `authkit-server/src/agents/delegation_service.ts` (`exchangeDeviceCode`, `newUserCode`) |
| Password policy, defaults, violations, i18n keys, params | `authkit-server/src/password/policy.ts` |
| Common-password check, HIBP k-anonymity helpers, pepper HMAC helpers, verify + lazy rehash loop | `authkit-server/src/password/common_passwords.ts`, `pwned.ts`, `password_manager.ts` |
| Argon2id PHC encode / decode / verify / needs-rehash | Argon2id PHC format used by the host Lucid hasher (implemented with `std.crypto.argon2id`) |
| Pagination clamps and offset/audit list query builders | `authkit-server/src/pagination.ts`, `authkit-sdk/src/list_query.ts` (`@adonis-agora/filter-client` wire format) |
| Account lockout configuration, progressive backoff and state machine | `authkit-server/src/host/account_lockout.ts`, `define_config.ts`, `host/runtime_toggles.ts` |

## Intentionally omitted

- OIDC / OAuth endpoints, discovery, token exchange and HTTP route handling.
- JWKS and asymmetric signing (JWT/JWS); only symmetric SHA-256/HMAC-SHA256 and
  Argon2id are included.
- Lucid / database adapters, repositories and row models (`lucidPatStore`,
  device row persistence, audit sink emission, limiter key strings and TTL).
- Sessions, cookies, middleware, admin API and HTTP request parsing.
- Argon2 hasher service wiring (the pure Argon2id PHC functions are exposed
  directly; salt generation is the caller's responsibility).
- Network HIBP fetch (`pwned.ts` HTTP call). Only the pure SHA-1 prefix/suffix
  and response-body matching helpers are ported.
- The embedded ~10k common-password dataset: `is_common_password` takes the
  list from the caller.
- Legacy hash verifier callback (e.g. bcrypt/legacy formats) and rehash write
  side effects: `verify_password_with_peppers` only returns `{ ok, rehash }`.
- Embedded OTel, localization catalogs (only stable i18n keys are
  returned), React UI, MCP/agents runtime.
- The host limiter's long TTL for the lockout `lock_count` key
  (`max_lockout_sec * 4`): the state value retains `lock_count` until the
  caller discards it.

## Behavior notes

- **Determinism**: every generator has a `*_from_entropy` core; the
  `generate_*` wrappers call `std.sys.Random.bytes(n)` and need
  `std.sys.Random` / fail with `std.os.Errno`. The Argon2id functions use a
  caller-supplied salt (minimum 8 bytes).
- **Time**: expiry and lockout take an explicit `now_ms: u64`. PAT expiry uses
  the strict TS rule `expires_at_ms < now_ms`; device-code expiry uses
  `now_ms >= expires_at_ms`.
- **ASCII-only case folding**: `ascii_lowercase`, `ascii_uppercase` and
  `normalize_email_identifier` only touch `A-Z` / `a-z`; non-ASCII bytes are
  left untouched (unlike JS `toLowerCase`).
- **Password policy length** counts Unicode scalar values (`str.chars()`); the
  TypeScript source counts UTF-16 code units. Violation order is length →
  uppercase → lowercase → number → symbol. Only ASCII letters/digits count as
  classes; everything else counts as a symbol.
- **Argon2id PHC** uses `$argon2id$v=19$m=<m>,t=<t>,p=<p>$<salt>$<hash>` with
  standard unpadded base64 for salt and hash, 32-byte tag by default. Invalid
  parameters (e.g. `iterations == 0`, salt shorter than 8 bytes) fail with
  `AuthkitError.InvalidArgon2Params`; malformed PHC strings decode to `None`
  and verify as `false`.
- **Pepper verification**: `resolve_peppers` appends the empty-string sentinel
  (`[current, ...old, ""]`). A match with the current pepper (or no configured
  pepper) uses `password_needs_rehash`; a match with an old pepper or the
  unpeppered legacy fallback forces `rehash: true`. Empty plaintext always
  returns `{ ok: false, rehash: false }`.
- **Errors**: the library error type is the `Discard` enum `AuthkitError`
  (`InvalidBase64`, `InvalidTokenFormat`, `InvalidPhcFormat`,
  `InvalidArgon2Params`).
- **Query encoding**: `percent_encode` is a byte-level `encodeURIComponent`
  equivalent implemented without runtime host effects, so the pagination tests
  also run on the VM engine. `offset_list_query` and `audit_list_query` match
  the `@adonis-agora/filter-client` wire format (`filter%5Btype%5D[]=...`,
  comma-encoded `sort`, `after` preferred over `before`) and return `""` when
  no parameter is present.
- **Lockout state**: callers hold one `LockoutState` per key (e.g. per
  `normalize_email_identifier(email)`). `record_failure` and `clear_failures`
  are methods on `LockoutState` with a `mut` receiver; a successful login calls
  `clear_failures()` and keeps `lock_count` so the next lock keeps the
  progressive backoff.

## Public API

### `authkit.blood`

```blood
pub enum AuthkitError { InvalidBase64, InvalidTokenFormat, InvalidPhcFormat, InvalidArgon2Params }

pub fn ascii_lowercase(s: str) -> str
pub fn ascii_uppercase(s: str) -> str
pub fn sha256_hex(value: str) -> str
pub fn ct_equals(a: str, b: str) -> bool
pub fn hmac_sha256_hex(key: str, data: str) -> str

pub fn base64url_encode(bytes: [u8]) -> str
pub fn base64url_decode(text: str) -> Vec<u8> fails { AuthkitError }

pub const OPAQUE_TOKEN_ENTROPY_BYTES: u64 = 32
pub fn token_from_entropy(prefix: str, entropy: [u8]) -> str
pub fn generate_opaque_token(prefix: str) -> str needs { std.sys.Random } fails { std.os.Errno }
pub fn hash_opaque_token(token: str) -> str
pub fn verify_opaque_token(token: str, stored_hash: str) -> bool needs { artery.diagnostics.Events }

pub const PAT_PREFIX: str = "pat_"
pub const PAT_ENTROPY_BYTES: u64 = 32
pub const PAT_MIN_BODY_LEN: u64 = 16
pub const MS_PER_DAY: u64 = 86_400_000
pub const PAT_LAST_USED_RESOLUTION_MS: u64 = 60_000
pub fn is_base64url_byte(b: u8) -> bool
pub fn pat_from_entropy(entropy: [u8]) -> str
pub fn generate_pat_token() -> str needs { std.sys.Random, artery.diagnostics.Events } fails { std.os.Errno }
pub fn is_valid_pat_format(token: str) -> bool
pub struct PatToken { pub raw: str, pub body: str }
pub fn parse_pat_token(token: str) -> PatToken needs { artery.diagnostics.Events } fails { AuthkitError }
pub fn redact_pat_token(token: str) -> str
pub fn hash_pat_token(token: str) -> str
pub fn pat_is_expired(expires_at_ms: Option<u64>, now_ms: u64) -> bool
pub fn pat_expiry_from_days(now_ms: u64, expires_in_days: Option<u64>) -> Option<u64>
pub fn pat_should_touch_last_used(last_used_at_ms: Option<u64>, now_ms: u64) -> bool
pub fn verify_pat_token(token: str, stored_hash: str, expires_at_ms: Option<u64>, now_ms: u64) -> bool needs { artery.diagnostics.Events }

pub const OTP_UNLOCK_PREFIX: str = "ou:"
pub struct OtpUnlockToken { pub raw: str, pub db_value: str }
pub fn otp_unlock_token_from_entropy(entropy: [u8]) -> OtpUnlockToken
pub fn generate_otp_unlock_token() -> OtpUnlockToken needs { std.sys.Random } fails { std.os.Errno }
pub fn raw_to_db_otp_unlock_token(raw: str) -> str
pub fn verify_otp_unlock_token(raw: str, stored_db_value: str) -> bool needs { artery.diagnostics.Events }

pub fn parse_scope(value: str) -> Vec<str>
pub fn format_scope(scopes: Vec<str>) -> str
pub fn is_valid_scope_token(token: str) -> bool
pub fn has_scope(granted: [str], required: str) -> bool
pub fn has_scopes(granted: [str], required: [str]) -> bool

pub fn normalize_email_identifier(raw: str) -> str
```

`redact_pat_token` keeps `pat_` and the last 4 characters of a valid token
(`pat_...dHh8`), and returns `pat_...` for anything invalid or too short to
mask. Hashing is lowercase SHA-256 hex; verification compares in constant time
via `ct_equals`.

### `pkce.blood`

```blood
pub enum PkceMethod { S256, Plain }
pub struct Pkce { pub verifier: str, pub challenge: str, pub method: PkceMethod }
pub const PKCE_ENTROPY_BYTES: u64 = 32
pub fn pkce_s256_challenge(verifier: str) -> str
pub fn pkce_challenge(verifier: str, method: PkceMethod) -> str
pub fn is_valid_code_verifier(verifier: str) -> bool
pub fn parse_pkce_method(value: str) -> Option<PkceMethod>
pub fn pkce_from_entropy(entropy: [u8]) -> Pkce
pub fn generate_pkce() -> Pkce needs { std.sys.Random } fails { std.os.Errno }
pub fn state_from_entropy(entropy: [u8]) -> str
pub fn nonce_from_entropy(entropy: [u8]) -> str
pub fn generate_state() -> str needs { std.sys.Random } fails { std.os.Errno }
pub fn generate_nonce() -> str needs { std.sys.Random } fails { std.os.Errno }

pub const USER_CODE_ALPHABET: str = "BCDFGHJKLMNPQRSTVWXZ"
pub const USER_CODE_LENGTH: u64 = 8
pub const DEVICE_CODE_ENTROPY_BYTES: u64 = 32
pub const DEVICE_CODE_GRANT_TYPE: str = "urn:ietf:params:oauth:grant-type:device_code"
pub fn user_code_from_indices(indices: [u64]) -> Option<str>
pub fn user_code_from_entropy(entropy: [u8]) -> Option<str>
pub fn generate_user_code() -> Option<str> needs { std.sys.Random } fails { std.os.Errno }
pub fn normalize_user_code(input: str) -> Option<str>
pub fn is_valid_user_code(code: str) -> bool

pub const DEVICE_CODE_PREFIX: str = "dc_"
pub fn device_code_from_entropy(entropy: [u8]) -> str
pub fn generate_device_code() -> str needs { std.sys.Random } fails { std.os.Errno }
pub fn hash_device_code(device_code: str) -> str

pub enum DeviceStatus { Pending, Approved, Denied, Consumed }
pub struct DeviceRecord {
    pub status: DeviceStatus,
    pub expires_at_ms: u64,
    pub interval_seconds: u64,
    pub last_polled_at_ms: Option<u64>,
    pub has_grant: bool,
}
pub enum DevicePollOutcome { Ready, AuthorizationPending, SlowDown, AccessDenied, ExpiredToken, InvalidGrant }
pub struct DevicePollDecision { pub outcome: DevicePollOutcome, pub mark_polled: bool, pub consume: bool }
pub fn evaluate_device_poll(record: DeviceRecord, now_ms: u64) -> DevicePollDecision
```

User codes use 8 indices from the 20-letter consonant alphabet formatted
`XXXX-XXXX`; `user_code_from_entropy` uses rejection sampling (bytes `< 240`,
`% 20`). `evaluate_device_poll` order: denied → consumed → expired
(`now_ms >= expires_at_ms`) → pending/`!has_grant` → ready. Pending polls set
`mark_polled`; `slow_down` when `now_ms < last_polled_at_ms` or less than
`interval_seconds * 1000` elapsed; `ready` sets `consume`.

### `password.blood`

```blood
pub struct PasswordPolicy {
    pub min_length: u64,
    pub require_uppercase: bool,
    pub require_lowercase: bool,
    pub require_numbers: bool,
    pub require_symbols: bool,
}
pub const DEFAULT_PASSWORD_MIN_LENGTH: u64 = 8
pub const DEFAULT_PWNED_TIMEOUT_MS: u64 = 2000
pub struct PasswordPolicyInput { pub min_length: Option<u64> = .None, pub require_uppercase: Option<bool> = .None, pub require_lowercase: Option<bool> = .None, pub require_numbers: Option<bool> = .None, pub require_symbols: Option<bool> = .None }
pub fn default_password_policy() -> PasswordPolicy
pub fn resolve_password_policy(input: PasswordPolicyInput) -> PasswordPolicy

pub enum CheckPwnedInput { Disabled, Enabled, Timeout { ms: u64 } }
pub struct PwnedCheckConfig { pub enabled: bool, pub timeout_ms: u64 }
pub fn resolve_check_pwned(input: CheckPwnedInput) -> PwnedCheckConfig
pub struct PasswordConfig { pub policy: PasswordPolicy, pub check_pwned: PwnedCheckConfig }
pub fn resolve_password_config(policy: PasswordPolicyInput, check_pwned: CheckPwnedInput) -> PasswordConfig

pub enum PasswordViolation { MinLength, Uppercase, Lowercase, Numbers, Symbols }
pub fn PasswordViolation.key(v: PasswordViolation) -> str
pub fn check_password_policy(password: str, policy: PasswordPolicy) -> Option<PasswordViolation>
pub struct PolicyViolationParams { pub min: Option<u64> }
pub fn policy_violation_params(violation: PasswordViolation, policy: PasswordPolicy) -> PolicyViolationParams

pub fn is_common_password(plain: str, common: [str]) -> bool
pub fn hibp_range_prefix(plain: str) -> str
pub fn hibp_range_suffix(plain: str) -> str
pub fn hibp_range_matches(body: str, suffix: str) -> bool

pub fn apply_pepper(plain: str, pepper: str) -> str
pub fn resolve_peppers(pepper: Option<Vec<str>>) -> Vec<str>
pub fn apply_current_pepper(plain: str, pepper: Option<Vec<str>>) -> str

pub struct Argon2idParams { pub mem_kib: u32, pub iterations: u32, pub parallelism: u32 }
pub const ARGON2ID_HASH_LEN: u64 = 32
pub fn argon2id_raw(password: str, salt: [u8], params: Argon2idParams, out_len: u64) -> Vec<u8> fails { AuthkitError }
pub fn argon2id_phc_encode(password: str, salt: [u8], params: Argon2idParams) -> str fails { AuthkitError }
pub fn argon2id_phc_encode_len(password: str, salt: [u8], params: Argon2idParams, out_len: u64) -> str fails { AuthkitError }
pub struct DecodedArgon2id { pub params: Argon2idParams, pub salt: Vec<u8>, pub hash: Vec<u8> }
pub fn decode_argon2id_phc(phc: str) -> Option<DecodedArgon2id>
pub fn argon2id_phc_verify(password: str, phc: str) -> bool
pub fn password_needs_rehash(phc: str, expected: Argon2idParams) -> bool
pub struct PasswordVerifyResult { pub ok: bool, pub rehash: bool }
pub fn verify_password_with_peppers(
    hashed_phc: str,
    plain: str,
    pepper: Option<Vec<str>>,
    expected: Argon2idParams,
) -> PasswordVerifyResult
```

`PasswordViolation.key` returns `password.policy.min_length`,
`password.policy.uppercase`, `password.policy.lowercase`,
`password.policy.numbers` and `password.policy.symbols`.
`hibp_range_prefix("password") == "5BAA6"`, suffix
`"1E4C9B93F3F0682250B6CF8331B7EE68FD8"`; `hibp_range_matches` skips count-0
padding lines and malformed lines.

### `pagination.blood`

```blood
pub const LIST_FIRST_PAGE: u64 = 1
pub const ADMIN_LIST_DEFAULT_SIZE: u64 = 100
pub const ADMIN_LIST_HTTP_DEFAULT_SIZE: u64 = 20
pub const ADMIN_LIST_MAX_SIZE: u64 = 200
pub fn resolve_list_page(page: Option<i64>) -> u64
pub fn normalize_list_size(size: Option<i64>, fallback: u64) -> u64
pub fn clamp_list_size(size: Option<i64>, fallback: u64) -> u64
pub fn clamp_http_list_size(size: Option<i64>) -> u64

pub struct SortField { pub field: str, pub desc: bool }
pub fn parse_sort(sort: str) -> Vec<SortField>
pub fn percent_encode(value: str) -> str

pub struct OffsetListParams {
    pub search: Option<str> = .None,
    pub sort: Option<str> = .None,
    pub page: Option<i64> = .None,
    pub size: Option<i64> = .None,
}
pub fn offset_list_query(params: OffsetListParams) -> str

pub struct AuditListParams {
    pub types: Vec<str> = [],
    pub subject: Option<str> = .None,
    pub after: Option<str> = .None,
    pub before: Option<str> = .None,
    pub first: Option<u64> = .None,
    pub last: Option<u64> = .None,
}
pub fn audit_list_query(params: AuditListParams) -> str
```

### `lockout.blood`

```blood
pub struct LockoutConfig {
    pub enabled: bool,
    pub max_attempts: u64,
    pub window_sec: u64,
    pub base_lockout_sec: u64,
    pub max_lockout_sec: u64,
}
pub struct LockoutConfigInput {
    pub enabled: Option<bool> = .None,
    pub max_attempts: Option<u64> = .None,
    pub window_sec: Option<u64> = .None,
    pub base_lockout_sec: Option<u64> = .None,
    pub max_lockout_sec: Option<u64> = .None,
}
pub fn default_lockout_config() -> LockoutConfig
pub fn resolve_lockout(input: LockoutConfigInput) -> LockoutConfig
pub fn compute_lockout_sec(lock_count: u64, config: LockoutConfig) -> u64

pub struct LockoutState {
    pub failures: u64,
    pub window_start_ms: u64,
    pub locked_until_ms: Option<u64>,
    pub lock_count: u64,
}
pub fn LockoutState.new() -> LockoutState
pub struct LockCheck { pub locked: bool, pub retry_after_sec: Option<u64> }
pub struct FailureOutcome {
    pub locked_now: bool,
    pub retry_after_sec: Option<u64>,
    pub lock_count: u64,
    pub failures: u64,
    pub locked_until_ms: Option<u64>,
}
pub fn lockout_retry_after_sec(now_ms: u64, until_ms: u64) -> u64
pub fn LockoutState.is_locked(s: LockoutState, config: LockoutConfig, now_ms: u64) -> LockCheck
pub fn LockoutState.record_failure(mut s: LockoutState, config: LockoutConfig, now_ms: u64) -> FailureOutcome needs { artery.diagnostics.Events }
pub fn LockoutState.clear_failures(mut s: LockoutState) -> () needs { artery.diagnostics.Events }
```

Defaults: enabled, 5 attempts in a 900 s sliding window, 60 s base lockout
doubling per lock (`base * 2^(lock_count - 1)`) capped at 3600 s. Reaching
`max_attempts` locks the account, increments `lock_count`, zeroes `failures`
and returns `locked_now: true`. Failures while locked are no-ops returning the
remaining `retry_after_sec`. A fresh failure at `now_ms >= window_start_ms +
window_sec * 1000` starts a new window.

## Events

Published through `artery.diagnostics.Events` under the lib name `authkit`. Functions
that emit declare `needs { artery.diagnostics.Events }`; provide `Events.Silent`
to drop them. No payload carries a token, its prefix or its hash.

| Event | When | Fields |
| --- | --- | --- |
| `token_issued` | `generate_pat_token` created a personal access token. | `kind` (`pat`) |
| `token_rejected` | `verify_pat_token`, `verify_opaque_token` or `verify_otp_unlock_token` returned `false`, or `parse_pat_token` failed. | `kind` (`pat`, `opaque`, `otp_unlock`) |
| `locked_out` | `LockoutState.record_failure` started a lock. | `lock_count`, `retry_after_sec` |
| `unlocked` | `record_failure` found the lock expired, or `clear_failures` removed one. | `reason` (`expired`, `cleared`), `lock_count` |

`token_rejected` does not say which check failed, because the functions return a
bare `bool`. The lockout state has no account key, so its events have none either.
An expiry is noticed on the next failure, not when it happens: `is_locked` only
reads. `token_revoked` is not published, because revoking happens in the caller's
store. `pat_from_entropy` and the scope helpers publish nothing.

## Tests

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-authkit
blood test --engine vm packages/artery-authkit
blood check
blood lint packages/artery-authkit
```

Expected: 68 tests pass natively, `blood check` ok, 0 lint findings. Under
`--engine vm` the 4 tests that record events are refused; the other 64 pass.
Argon2id tests use deliberately tiny parameters (`mem_kib: 8`, `iterations: 1`,
`parallelism: 1`) so they stay within the VM byte budget; production callers
should choose stronger parameters in `Argon2idParams`.
