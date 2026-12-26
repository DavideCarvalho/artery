Encryption keys with names and versions, kept in the app's database. Each one is encrypted under a
master key that is not in the database.

> **Warning:** Blood's `std.crypto` is **unaudited pre-alpha** software, and so is this package. Do
> not protect production secrets with it until both have been independently reviewed.

```blood
Dep { name: "artery.crypto.sql", caps: [.Clock, .Random] }
```

It works on SQLite, PostgreSQL, MySQL and MariaDB.

## Use

```blood
let store = artery.crypto.sql.SqlStore.new(artery.crypto.sql.MasterKey.parse(master)?)
store.check()?                                       // the master key opens what the database has

provide { artery.crypto.sql.SqlKeys(store) } {
    let _ = artery.crypto.ensure_key("pii", .Aes256Gcm)?    // made the first time only
}
provide { artery.crypto.sql.SqlCrypto(store) } { .. }       // around the controllers
```

In a controller:

```blood
let sealed = artery.crypto.encrypt("pii", form.email, "users:${user.id}:email")?
let email = artery.crypto.decrypt("pii", user.email, "users:${user.id}:email")?
```

The third argument says what the text is. It is not secret, and a text only opens with the same one:
copied to the row of another user, it does not open.

| Function | Kind of key | What it does |
| --- | --- | --- |
| `encrypt`, `decrypt`, `encrypt_all`, `decrypt_all` | `Aes256Gcm`, `X25519` | One text, or up to 100 at once |
| `rewrap` | the same | Moves a text to the newest version of its key without showing it |
| `data_key` | `Aes256Gcm` | A new key for something large, such as a file |
| `sign`, `verify`, `public_keys` | `Ed25519` | A signature that anybody can check |
| `mac`, `check_mac` | `HmacSha256` | A code that only the holder of the key makes and checks |

These need `artery.crypto.Crypto`. Making, rotating and deleting keys needs `artery.crypto.Keys`:
`ensure_key`, `create_key`, `rotate_key`, `set_oldest`, `set_deletable`, `delete_key`. A controller
that asks only for `Crypto` cannot delete a key.

## With the public half alone

`X25519` and `Ed25519` keys have two halves. The private one stays in the vault; the public one may be
given to anybody, who then needs neither the vault nor a token:

```blood
let public = artery.crypto.public_keys("invoices")?[0].jwk            // give this away

let sealed = artery.crypto.seal_to(public, text, "invoice:7")?        // elsewhere; `decrypt` opens it here
let valid = artery.crypto.verify_with(public, message, signature)     // elsewhere; `sign` made it here
```

For a key that the server must not have, such as one of a person, `new_key_pair(.X25519)` makes both
halves. Keep `jwk`, and give `private_key` to that person: what is sealed to them opens with
`open_with`, and nobody else opens it, the server included. An `Ed25519` pair signs with `sign_with`.
A private half that is lost is lost.

These are functions of [artery.crypto](../artery-crypto/README.md). Give a public half away over a
channel that nobody can change: whoever swaps it receives what was meant for another.

## The tables

`artery.crypto.sql.migrations(first, sql.Db.dialect())`, joined with those of your app.

| Table | What it has |
| --- | --- |
| `artery_crypto_keys` | Names, kinds, versions and who changed them |
| `artery_crypto_versions` | The keys, encrypted under the master key |
| `artery_crypto_records` | What was done, when, with which key, and what was refused |

## The master key

`head -c 32 /dev/urandom | base64`, in the environment of the app, and in a safe place that is not
the backup of the database.

- **Lost, everything the keys encrypted is lost.** Nothing recovers it.
- Somebody with the master key and the database reads everything.

To change it, start the app with `new|old`, call `store.reseal()`, and then give `new` alone. The
data does not change: only the keys are encrypted again.

## Rotate a key

1. `rotate_key("pii", who)`: from now on the new version encrypts. Older versions still open.
2. `rewrap` each stored text, when you want to stop needing the old version.
3. `set_oldest("pii", 2, who)`: what version 1 encrypted no longer opens. It may be undone.

## Delete a key

`delete_key` is for good: whatever the key encrypted never opens again, in backups of the data too.
With one key for each customer, it erases that customer's data everywhere. A backup of the keys' own
table from before still has the key: keep those for a short time.

A key must be `deletable`, said when it is made or with `set_deletable`. Its name is not used again.

## Records

Each use of a key writes a record, and the answer waits for it. That is one more write for each
`encrypt` and `decrypt`, or one for a whole `decrypt_all`. `SqlStore.without_uses()` leaves out the
uses that worked; changes to keys and refusals are recorded still. `forget_records(before_ms)`
deletes the old ones: call it from a scheduled job.

A record never has the text, or what it was about. It says which app used the key, and not which user.

## Events

Under `crypto`: one for each operation, named after it (`encrypt`, `rotate`, ..), with `partition`,
`key`, `algorithm`, `version` and `texts`; and `refused`, with `operation` and `reason`.

## Limits

- Up to 65,536 bytes in a text, and 512 KB in all of one call. For more, use `data_key`.
- Encrypted columns cannot be searched or sorted: the same text is encrypted differently each time.
  To find a row by its e-mail, keep a `mac` of it in another column.
- Every call reads the key from the database. Nothing is cached, so a rotation or a deletion counts
  from the next call.
- Keys cannot be exported, and there are no RSA, P-256 or post-quantum kinds.
- There is no code for browsers yet. A public half is a standard JWK, and the format of a sealed text is
  in the README of `artery.crypto`.
- The keys of `CryptoServer` of `artery.crypto`, which come from a seed, are others: neither opens
  what the other encrypted.

## Several apps, and a page

[artery.crypto.fleet](../artery-crypto-fleet/README.md) has one app keep the keys of the others.
[artery.crypto.ui](../artery-crypto-ui/README.md) shows them at `/telescope/crypto`.

## Tests

```bash
blood test packages/artery-crypto-sql
```

With `PG_URL`, `ARTERY_MYSQL_URL_CRYPTO` and `ARTERY_MARIADB_URL_CRYPTO`, each an empty database, the
same tests run there.

## Module layout

Package `artery-crypto-sql` (implementation in `lists.blood`, `schema.blood`, `store.blood`; tests in `store_tests.blood`).
