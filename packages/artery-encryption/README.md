# artery.encryption

Blood port of `@boringnode/encryption` (the encryption library used by
AdonisJS): authenticated encryption with AES-256-GCM and ChaCha20-Poly1305,
key rotation, purpose binding, JSON helpers, HMAC-SHA256 and a minimal
encrypter manager.

> **Warning:** this package calls Blood's `std.crypto` module (AES-GCM,
> ChaCha20-Poly1305, SHA-256/HKDF/HMAC, constant-time compare). Blood is
> pre-alpha and `std.crypto` is **unaudited**. Do not use this package in
> production.

Source: `/home/dudousxd/personal/oss/adonis/adonis-core/node_modules/@boringnode/encryption/build/`
(`aes_256_gcm.js`, `chunk-*.js`, HMAC and encrypter-manager modules).

## Ported API

| TypeScript | Blood |
| --- | --- |
| `Encrypter` driver (`aes-256-gcm`, `chacha20-poly1305`) | `Encryption`, `Algorithm.{Aes256Gcm,ChaCha20Poly1305}` |
| key/config errors `E_MISSING_ENCRYPTER_KEY`, `E_INSECURE_ENCRYPTER_KEY`, … | `EncryptionError` |
| `encrypt(value, purpose)` / `decrypt(payload, purpose)` | `Encryption.encrypt` / `Encryption.decrypt`, `encrypt_with_nonce` |
| raw/base64/hex key parsing | `Encryption.new`, `from_bytes`, `from_base64_keys`, `from_hex_keys`, `decode_key_base64`, `decode_key_hex` |
| key generation helpers | `generate_key_bytes`, `generate_key`, `generate_key_hex` |
| purpose-bound envelope | `purpose: Option<str>` bound inside the AEAD plaintext |
| `Hmac` | `Hmac.{new,from_bytes,generate,compare,verify}` |
| `EncryptionManager` | `EncryptionManager.{new,register,set_default,default_name,has,use,encrypt,…}` |

### Public types

```blood
pub enum EncryptionError {
    MissingEncrypterKey, InsecureEncrypterKey, MissingEncrypterKeys,
    MissingEncrypterId, InvalidEncrypterId, InvalidKey, InvalidPayload,
    InvalidPurpose, Tampered, CryptoFailure, NoDefaultEncrypter, EncrypterNotFound
}
pub enum Algorithm { Aes256Gcm, ChaCha20Poly1305 }
pub struct Encryption { pub algorithm: Algorithm, pub id: str, keys: Vec<KeyMaterial> }
pub struct Hmac { key: Vec<u8> }
pub struct EncryptionManager { default_name: Option<str>, encrypters: Map<str, Encryption> }
```

### Public functions

```blood
pub fn Algorithm.name(a: Algorithm) -> str
pub fn Algorithm.info(a: Algorithm, id: str) -> str

// Construction and key decoding
pub fn Encryption.new(algorithm: Algorithm, id: str, keys: Vec<str>) -> Encryption fails { EncryptionError }
pub fn Encryption.from_bytes(algorithm: Algorithm, id: str, keys: Vec<Vec<u8>>) -> Encryption fails { EncryptionError }
pub fn Encryption.aes_256_gcm(id: str, keys: Vec<str>) -> Encryption fails { EncryptionError }
pub fn Encryption.chacha20_poly1305(id: str, keys: Vec<str>) -> Encryption fails { EncryptionError }
pub fn Encryption.from_base64_keys(algorithm: Algorithm, id: str, keys: Vec<str>) -> Encryption fails { EncryptionError }
pub fn Encryption.from_hex_keys(algorithm: Algorithm, id: str, keys: Vec<str>) -> Encryption fails { EncryptionError }
pub fn decode_key_base64(encoded: str) -> Vec<u8> fails { EncryptionError }
pub fn decode_key_hex(encoded: str) -> Vec<u8> fails { EncryptionError }

// Key generation
pub fn generate_key_bytes(n: u64) -> Vec<u8> needs { std.sys.Random } fails { std.os.Errno }
pub fn generate_key() -> str needs { std.sys.Random } fails { std.os.Errno }
pub fn generate_key_hex() -> str needs { std.sys.Random } fails { std.os.Errno }

// Encrypt / decrypt
pub fn Encryption.encrypt(e: Encryption, plaintext: str, purpose: Option<str>) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { EncryptionError, std.os.Errno }
pub fn Encryption.encrypt_with_nonce(e: Encryption, plaintext: str, purpose: Option<str>, nonce: [u8; 12]) -> str needs { artery.diagnostics.Events } fails { EncryptionError }
pub fn Encryption.decrypt(e: Encryption, payload: str, purpose: Option<str>) -> str needs { artery.diagnostics.Events } fails { EncryptionError }
pub fn Encryption.encrypt_json<T: std.Json>(e: Encryption, value: T, purpose: Option<str>) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { EncryptionError, std.os.Errno }
pub fn Encryption.decrypt_json<T: std.Json>(e: Encryption, payload: str, purpose: Option<str>) -> T needs { artery.diagnostics.Events } fails { EncryptionError, std.json.Bad }

// HMAC
pub fn Hmac.new(key: str) -> Hmac
pub fn Hmac.from_bytes(key: [u8]) -> Hmac
pub fn Hmac.generate(h: Hmac, value: str) -> str
pub fn Hmac.compare(h: Hmac, value: str, existing: str) -> bool
pub fn Hmac.verify(h: Hmac, value: str, existing: str) -> bool

// Manager
pub fn EncryptionManager.new() -> EncryptionManager
pub fn EncryptionManager.register(mut m: EncryptionManager, name: str, encrypter: Encryption)
pub fn EncryptionManager.set_default(mut m: EncryptionManager, name: str)
pub fn EncryptionManager.default_name(m: EncryptionManager) -> Option<str>
pub fn EncryptionManager.has(m: EncryptionManager, name: str) -> bool
pub fn EncryptionManager.use(m: EncryptionManager, name: Option<str>) -> Encryption fails { EncryptionError }
pub fn EncryptionManager.encrypt(m: EncryptionManager, plaintext: str, purpose: Option<str>) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { EncryptionError, std.os.Errno }
pub fn EncryptionManager.encrypt_with_nonce(m: EncryptionManager, plaintext: str, purpose: Option<str>, nonce: [u8; 12]) -> str needs { artery.diagnostics.Events } fails { EncryptionError }
pub fn EncryptionManager.decrypt(m: EncryptionManager, payload: str, purpose: Option<str>) -> str needs { artery.diagnostics.Events } fails { EncryptionError }
pub fn EncryptionManager.encrypt_json<T: std.Json>(m: EncryptionManager, value: T, purpose: Option<str>) -> str needs { std.sys.Random, artery.diagnostics.Events } fails { EncryptionError, std.os.Errno }
pub fn EncryptionManager.decrypt_json<T: std.Json>(m: EncryptionManager, payload: str, purpose: Option<str>) -> T needs { artery.diagnostics.Events } fails { EncryptionError, std.json.Bad }
```

## Algorithms and parameters

- **AEADs**: `Algorithm.Aes256Gcm` uses `std.crypto.aes_gcm_seal` /
  `aes_gcm_open`; `Algorithm.ChaCha20Poly1305` uses
  `std.crypto.chacha20_poly1305_seal` / `chacha20_poly1305_open`.
  Both use a 32-byte key, 12-byte IV/nonce, 16-byte authentication tag and
  empty associated data (`b""`).
- **Key derivation** (matches `@boringnode/encryption`):
  - `base = SHA-256(raw secret bytes)`
  - `derived = HKDF-SHA256(ikm=base, salt="", info="<algorithm>:v1:<id>", length=32)`
    where `<algorithm>` is `aes-256-gcm` or `chacha20-poly1305`.
  - Versioned payloads (`v1:`) use `derived`; legacy unversioned payloads use
    `base`.
- **Wire format**:
  `id.v1:<base64url(cipher)>.<base64url(iv)>.<base64url(tag)>` using unpadded
  base64url. Legacy unversioned payloads (`id.<cipher>.<iv>.<tag>`) are accepted
  on decrypt with the base key.
- **Purpose binding**: the AEAD plaintext is
  `[purpose_len:u32 big-endian][purpose UTF-8][message UTF-8]`. `None` and
  `Some("")` encode identically. The purpose is authenticated by the AEAD; a
  successful open with a different purpose fails `InvalidPurpose`.
- **Key ring / rotation**: the first key encrypts; decrypt tries each key in
  order until one authenticates. All keys are validated (`>= 16` bytes; empty
  key -> `MissingEncrypterKey`, shorter -> `InsecureEncrypterKey`; empty key
  list -> `MissingEncrypterKeys`).
- **Id validation**: non-empty, not whitespace-only, and must not contain `.`.
  Empty id -> `MissingEncrypterId`; whitespace-only or dotted -> `InvalidEncrypterId`.
- **Key decoding**: `decode_key_base64` accepts strict standard/url-safe,
  padded or unpadded input; malformed input -> `InvalidKey`.
  `decode_key_hex` accepts even-length case-insensitive hex.
- **Nonce handling**: `encrypt` draws 12 bytes from `std.sys.Random`.
  `encrypt_with_nonce` is deterministic for test vectors and must never be used
  with the same key and nonce twice in production.
- **Decrypt errors**: malformed framing, wrong id, invalid base64url, wrong
  IV/tag length or invalid UTF-8 in the envelope -> `InvalidPayload`; valid
  authentication with a mismatched purpose -> `InvalidPurpose`; no key opens
  the payload -> `Tampered`.
- **JSON helpers**: `encrypt_json<T: std.Json>` / `decrypt_json<T: std.Json>`
  serialize with `std.json.encode` and decode with `std.json.decode`; invalid
  JSON fails `std.json.Bad`.
- **HMAC**: `Hmac.generate` returns unpadded base64url HMAC-SHA256
  (`std.crypto.hmac_sha256`); `Hmac.compare`/`verify` compare the encoded value
  in constant time with `std.crypto.ct_eq`.
- **Key generation**: `generate_key()` returns 32 random bytes as unpadded
  base64url (43 chars); `generate_key_hex()` returns 32 random bytes as 64
  lowercase hex characters; `generate_key_bytes(n)` returns `n` raw bytes.
- **EncryptionManager**: registry of named encrypters with a default name;
  `use(None)` resolves the default, missing default -> `NoDefaultEncrypter`,
  unknown name -> `EncrypterNotFound`. Named encrypters are cloned out on `use`.

## Omitted / differences

- No `aes-256-cbc` driver, no legacy CBC + HMAC scheme, and no AES-SIV.
- No TypeScript `MessageBuilder` JSON envelope or `expiresIn` TTL support; pass
  a purpose string and handle expiry in application code.
- No blind indexes.
- No config-object/IoC provider wiring (`defineConfig`, `EncryptionManager`
  from config); construct encrypters and register them explicitly.
- No fake encrypter mode in the manager.

## Events

Published through `artery.diagnostics.Events` under the lib name `encryption`. Functions
that emit declare `needs { artery.diagnostics.Events }`; provide `Events.Silent`
to drop them. No payload carries plaintext, wire payloads, nonces,
tags or keys.

| Event | When | Fields |
| --- | --- | --- |
| `encrypted` | `encrypt`, `encrypt_with_nonce` or `encrypt_json` sealed a message. | `algorithm`, `id`, `bytes` (plaintext size), `purpose` if given |
| `decrypted` | `decrypt` or `decrypt_json` opened a payload and the purpose matched. | `algorithm`, `id`, `bytes` (plaintext size), `purpose` if given |
| `rejected` | `decrypt` / `decrypt_json` failed. | `algorithm`, `id`, `bytes` (payload size), `purpose` if given, `reason` |
| `rejected` | The manager found no encrypter to decrypt with. | `bytes` (payload size), `reason` |

`purpose` is the one the caller passed. `reason` is the returned error:
`invalid_payload`, `invalid_purpose`, `tampered`, `no_default_encrypter` or
`encrypter_not_found`. Purposes are published, so do not put secrets in them.
`Hmac` and the key helpers publish nothing. These functions take no clock, so
events carry no time.

## Tests

```sh
blood test packages/artery-encryption
blood test --engine vm packages/artery-encryption
blood lint packages/artery-encryption
```

20 tests pass natively (0 refused), including deterministic Python-verified
AES-256-GCM/ChaCha20-Poly1305/HMAC vectors. Under `--engine vm`, tests touching
`std.crypto` or randomness are refused by the VM engine
(`host effects require native execution`); the remaining pure tests pass.
