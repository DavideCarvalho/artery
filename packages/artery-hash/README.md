# artery.hash

Blood port of `@adonisjs/hash` (drivers, `Hash`, `HashManager`) and its PHC
string format, compatible with `@phc/format`.

> **Warning:** this package calls Blood's `std.crypto` module (Argon2, SHA-256/HMAC,
> constant-time compare). Blood is pre-alpha and `std.crypto` is **unaudited**.
> Do not use this package in production.

Source: `/home/dudousxd/personal/oss/adonis/adonis-core/node_modules/@adonisjs/hash/build/`
(`src/drivers/{argon,scrypt,fake}.js`, `src/hash.js`, `src/hash_manager.js`) and
`@phc/format`.

## Ported API

| TypeScript / `@phc/format` | Blood |
| --- | --- |
| `format(phc)` / `parse(phc)` | `Phc.format(phc)` / `Phc.parse(text)` |
| `HashError` variants | `HashError.{InvalidPhc,InvalidConfig,InvalidSalt,UnsupportedVersion,CryptoFailure,NoDefaultHasher,HasherNotFound}` |
| `Argon` driver + config | `ArgonHasher`, `ArgonConfig`, `ArgonVariant` |
| `Scrypt` driver + config | `ScryptHasher`, `ScryptConfig` |
| `Fake` driver | `FakeHasher` |
| `Hash` wrapper (`verify`, `verifyAndRehash`) | `Hash`, `VerifyResult`, `Hash.verify_and_rehash` |
| `HashManager` registry + `fake()`/`restore()` | `HashManager`, `HashManager.fake`/`restore` |
| `hasher.make(password, salt)`, `makeRandom` | `make(h, password, salt)`, `make_random(h, password)` |

### Public types

```blood
pub enum HashError {
    InvalidPhc, InvalidConfig, InvalidSalt, UnsupportedVersion,
    CryptoFailure, NoDefaultHasher, HasherNotFound
}
pub struct PhcParam { pub name: str, pub value: str }
pub struct Phc { pub id: str, pub params: Vec<PhcParam>, pub salt: Vec<u8>, pub hash: Vec<u8>, pub version: Option<u64> }
pub enum ArgonVariant { Argon2d, Argon2i, Argon2id }
pub struct ArgonConfig { pub variant, pub version, pub iterations, pub memory, pub parallelism, pub salt_size, pub hash_length }
pub struct ArgonHasher { pub config: ArgonConfig }
pub struct ScryptConfig { pub cost, pub block_size, pub parallelization, pub salt_size, pub key_length, pub max_memory }
pub struct ScryptHasher { pub config: ScryptConfig }
pub struct FakeHasher {}
pub enum Hasher { Argon2(ArgonHasher), Scrypt(ScryptHasher), Fake(FakeHasher) }
pub struct VerifyResult { pub valid: bool, pub needs_rehash: bool, pub hash: Option<str> }
pub struct Hash { hasher: Hasher }
pub struct HashManager { default_name: Option<str>, hashers: Map<str, Hasher>, fake_enabled: bool }
```

### Public functions

```blood
// PHC
pub fn parse_decimal_u64(s: str) -> Option<u64>
pub fn Phc.parse(text: str) -> Phc fails { HashError }
pub fn Phc.format(phc: Phc) -> str fails { HashError }
pub fn Phc.param(p: Phc, name: str) -> Option<str>
pub fn Phc.param_u64(p: Phc, name: str) -> Option<u64>

// Argon2
pub fn ArgonVariant.phc_id(v: ArgonVariant) -> str
pub fn ArgonVariant.parse(id: str) -> Option<ArgonVariant>
pub fn ArgonConfig.default() -> ArgonConfig
pub fn ArgonHasher.new(config: ArgonConfig) -> ArgonHasher fails { HashError }
pub fn ArgonHasher.default() -> ArgonHasher
pub fn ArgonHasher.make(h: ArgonHasher, password: str, salt: [u8]) -> str needs { artery.diagnostics.Events } fails { HashError }
pub fn ArgonHasher.make_random(h: ArgonHasher, password: str) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { HashError, std.os.Errno }
pub fn ArgonHasher.verify(h: ArgonHasher, text: str, password: str) -> bool needs { artery.diagnostics.Events }
pub fn ArgonHasher.needs_rehash(h: ArgonHasher, text: str) -> bool needs { artery.diagnostics.Events }
pub fn ArgonHasher.is_valid(h: ArgonHasher, text: str) -> bool
pub fn ArgonHasher.is_valid_hash(h: ArgonHasher, text: str) -> bool

// Scrypt
pub fn scrypt_derive(password: [u8], salt: [u8], n: u64, r: u64, p: u64, dk_len: u64, max_memory: u64) -> Vec<u8> fails { HashError }
pub fn ScryptConfig.default() -> ScryptConfig
pub fn ScryptHasher.new(config: ScryptConfig) -> ScryptHasher fails { HashError }
pub fn ScryptHasher.default() -> ScryptHasher
pub fn ScryptHasher.make(h: ScryptHasher, password: str, salt: [u8]) -> str needs { artery.diagnostics.Events } fails { HashError }
pub fn ScryptHasher.make_random(h: ScryptHasher, password: str) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { HashError, std.os.Errno }
pub fn ScryptHasher.verify(h: ScryptHasher, text: str, password: str) -> bool needs { artery.diagnostics.Events }
pub fn ScryptHasher.needs_rehash(h: ScryptHasher, text: str) -> bool needs { artery.diagnostics.Events }
pub fn ScryptHasher.is_valid(h: ScryptHasher, text: str) -> bool
pub fn ScryptHasher.is_valid_hash(h: ScryptHasher, text: str) -> bool

// Fake + union
pub fn FakeHasher.new() -> FakeHasher
pub fn FakeHasher.make(h: FakeHasher, password: str, salt: [u8]) -> str needs { artery.diagnostics.Events }
pub fn FakeHasher.make_random(h: FakeHasher, password: str) -> str needs { artery.diagnostics.Events }
pub fn FakeHasher.verify(h: FakeHasher, text: str, password: str) -> bool needs { artery.diagnostics.Events }
pub fn FakeHasher.needs_rehash(h: FakeHasher, text: str) -> bool
pub fn FakeHasher.is_valid(h: FakeHasher, text: str) -> bool
pub fn Hasher.fake() -> Hasher
pub fn Hasher.argon2(config: ArgonConfig) -> Hasher fails { HashError }
pub fn Hasher.scrypt(config: ScryptConfig) -> Hasher fails { HashError }
pub fn Hasher.make(h: Hasher, password: str, salt: [u8]) -> str needs { artery.diagnostics.Events } fails { HashError }
pub fn Hasher.make_random(h: Hasher, password: str) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { HashError, std.os.Errno }
pub fn Hasher.verify(h: Hasher, text: str, password: str) -> bool needs { artery.diagnostics.Events }
pub fn Hasher.needs_rehash(h: Hasher, text: str) -> bool needs { artery.diagnostics.Events }
pub fn Hasher.is_valid(h: Hasher, text: str) -> bool
pub fn Hasher.is_valid_hash(h: Hasher, text: str) -> bool

// Hash adapter
pub fn Hash.new(hasher: Hasher) -> Hash
pub fn Hash.hasher(h: Hash) -> Hasher
pub fn Hash.is_valid(h: Hash, text: str) -> bool
pub fn Hash.is_valid_hash(h: Hash, text: str) -> bool
pub fn Hash.make(h: Hash, password: str, salt: [u8]) -> str needs { artery.diagnostics.Events } fails { HashError }
pub fn Hash.make_random(h: Hash, password: str) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { HashError, std.os.Errno }
pub fn Hash.verify(h: Hash, text: str, password: str) -> bool needs { artery.diagnostics.Events }
pub fn Hash.needs_rehash(h: Hash, text: str) -> bool needs { artery.diagnostics.Events }
pub fn Hash.verify_and_rehash(h: Hash, text: str, password: str, salt: [u8]) -> VerifyResult needs { artery.diagnostics.Events } fails { HashError }

// Manager
pub fn HashManager.new() -> HashManager
pub fn HashManager.fake(mut m: HashManager)
pub fn HashManager.restore(mut m: HashManager)
pub fn HashManager.is_fake(m: HashManager) -> bool
pub fn HashManager.register(mut m: HashManager, name: str, hasher: Hasher)
pub fn HashManager.set_default(mut m: HashManager, name: str)
pub fn HashManager.default_name(m: HashManager) -> Option<str>
pub fn HashManager.has(m: HashManager, name: str) -> bool
pub fn HashManager.use(m: HashManager, name: Option<str>) -> Hash fails { HashError }
pub fn HashManager.is_valid(m: HashManager, text: str) -> bool fails { HashError }
pub fn HashManager.make(m: HashManager, password: str, salt: [u8]) -> str needs { artery.diagnostics.Events } fails { HashError }
pub fn HashManager.make_random(m: HashManager, password: str) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { HashError, std.os.Errno }
pub fn HashManager.verify(m: HashManager, text: str, password: str) -> bool needs { artery.diagnostics.Events } fails { HashError }
pub fn HashManager.needs_rehash(m: HashManager, text: str) -> bool needs { artery.diagnostics.Events } fails { HashError }
pub fn HashManager.verify_and_rehash(m: HashManager, text: str, password: str, salt: [u8]) -> VerifyResult needs { artery.diagnostics.Events } fails { HashError }
```

## Algorithms and parameters

- **Argon2** uses `std.crypto.argon2` and emits
  `$argon2{id,i,d}$v=19$m=<memory>,t=<iterations>,p=<parallelism>$<salt>$<hash>`
  with unpadded base64 (`StandardNoPad`).
  - `ArgonConfig.default()`: `argon2id`, version `19`, `t=3`, `m=65536` KiB,
    `p=4`, salt `16` bytes, hash `32` bytes.
  - Validation: `iterations >= 2`, `parallelism` in `1..=2^24-1`,
    `memory >= 8 * parallelism`, `salt_size` in `8..=1024`, `hash_length` in
    `4..=2^32-1`, `version` is `16` or `19`.
  - `make` only produces version `19`; a version-16 config is accepted but
    `make` fails `UnsupportedVersion`, and verification of version-16 hashes
    returns `false` (`needs_rehash` reports `true`).
  - `verify` recomputes with the variant, parameters, salt and hash length read
    from the PHC string, then compares with `std.crypto.ct_eq`.
  - `needs_rehash` compares version, variant, `m`, `t` and `p` against config.
- **Scrypt** is implemented in pure Blood over `std.crypto.hmac_sha256`
  (PBKDF2-HMAC-SHA256 with `c=1`, Salsa20/8, BlockMix, ROMix) and emits
  `$scrypt$n=<cost>,r=<block_size>,p=<parallelization>$<salt>$<hash>`.
  - `ScryptConfig.default()`: `N=16384`, `r=8`, `p=1`, salt `16` bytes,
    `key_length=64`, `max_memory=33554432` bytes (32 MiB).
  - Validation: `cost` a power of two in `[2, 2^32-1]`, `block_size` in
    `1..=2^32-1`, `parallelization` in `1..=(2^32*32)/(128*r)`,
    `salt_size` in `8..=1024`, `key_length` in `64..=128`,
    `max_memory <= 2^32-1` and large enough for `128*r*cost + 1` bytes.
  - `scrypt_derive` and `verify` enforce the memory limit; exceeding it returns
    `CryptoFailure` / `false`.
  - `verify` uses `std.crypto.ct_eq`; non-power-of-two costs and malformed
    strings return `false`.
- **PHC parser/formatter**: strict byte-range parser for
  `$id[$v=N][$name=value,...]$salt$hash`. Rejects empty fields, malformed ids
  (`[a-z0-9-]+`), bad parameter syntax, non-decimal/unknown version fields,
  invalid base64, and duplicate parameter names; a repeated parameter updates
  the first occurrence in place. `Phc.param`/`param_u64` look up parameters by
  name. `parse_decimal_u64` is strict (digits only, overflow-checked).
- **FakeHasher**: deterministic in-memory driver — `make`/`make_random` return
  the password, `verify` is string equality, `needs_rehash` is `false`,
  `is_valid` is `true`.
- **HashManager**: named registry with a default, `fake()` switches every
  `use()` to the fake driver, `restore()` returns to registered drivers.
  `VerifyResult` is returned by `Hash.verify_and_rehash`: invalid passwords give
  `{ valid: false, needs_rehash: false, hash: None }`; valid up-to-date hashes
  give `{ valid: true, needs_rehash: false, hash: None }`; valid outdated hashes
  are rehashed with the supplied salt.

## Omitted / differences

- No `bcrypt` driver.
- No Argon2 version-16 hash generation (only detection/verification policy).
- No pepper/secret or associated-data configuration (Argon2 secret/AAD are
  always empty).
- No asynchronous APIs, IoC container binding, `defineConfig`
  or Adonis service provider; configure drivers and the manager explicitly.
- `FakeHasher` has no `fails` or `needs { std.sys.Random }` row because it can
  never fail and draws no randomness.

## Events

Published through `artery.diagnostics.Events` under the lib name `hash`. Functions
that emit declare `needs { artery.diagnostics.Events }`; provide `Events.Silent`
to drop them. No payload carries a password, salt, hash or PHC string.

| Event | When | Fields |
| --- | --- | --- |
| `hashed` | `make` / `make_random` produced a hash (also the rehash in `verify_and_rehash`). | `algorithm` |
| `verified` | `verify` finished. A malformed hash and a wrong password publish the same event. | `algorithm`, `valid` |
| `rehash_needed` | `needs_rehash` returned `true` (also inside `verify_and_rehash`). | `algorithm` |

`algorithm` is the configured driver (`argon2id`, `argon2i`, `argon2d`, `scrypt`,
`fake`), not the one named in the stored hash. `scrypt_derive` and the PHC helpers
publish nothing. These functions take no clock, so events carry no time.

## Tests

```sh
blood test packages/artery-hash
blood test --engine vm packages/artery-hash
blood lint packages/artery-hash
```

32 tests pass natively (0 refused). Under `--engine vm`, tests touching
`std.crypto`, randomness or host effects are refused by the VM engine
(`host effects require native execution`); the remaining pure tests pass.
