# artery.login.passkeys

Sign in with a fingerprint, a face or a device PIN, for the accounts of
[`artery.login`](../artery-login/README.md). It asks for no e-mail and no password.

It is the server side of Web Authentication (WebAuthn Level 2 and 3): ES256 and RS256.

The signatures are checked by Blood's `tls`, which is **pre-alpha and unaudited**, and needs `.Fs`.
That is why this is a package of its own.

**A passkey counts as both factors.** It always checks who holds it (user verification), so an
account with a second factor on is **not** asked for the code when it signs in with a passkey.

## What you write

Three lines beside the other controllers of `artery.login`, over `Login.Full`:

```blood
artery.login.passkeys.Passkeys.endpoints(),                     // in the router
artery.login.passkeys.Passkeys.Live,                            // among the layers
?? artery.login.passkeys.Passkeys.handle(ctx)                   // among the handlers
```

The layer `needs` `Login`, `Security`, `LoginStore`, `PasskeyStore`, `artery.mail.Mailer`,
`Clock`, `Random` and `Events`. In `package.blood`:

```blood
Dep { name: "artery.login.passkeys", caps: [.Clock, .Fs, .Random] }
```

The store is `artery.login.sql.SqlPasskeys`, or `artery.login.PasskeyStore.Memory(logins)` for
tests. Its table is a migration of its own, with **the next number your app has not used**, after
`artery.login.sql.migrations`:

```blood
for step in artery.login.sql.passkey_migrations(7, dialect) { library.push(step.clone()) }
```

The browser's half is one script with no dependency, `account-pages/passkeys.js` of an app made by
`artery new` (in `examples/starter`). Copy it. It wants `#passkey` with a button on the sign in
page, an e-mail field with `autocomplete="username webauthn"`, and on the account page
`#passkeys`, `#passkey-list` and the form `#add-passkey`. An app made before gets all of it by
copying those parts of the two pages, the script, the `passkey` words of `messages/`, and the
lines above.

## Routes

All take and answer JSON. Byte strings are base64url without padding.

| Route | Body | Good answer |
| --- | --- | --- |
| `GET /auth/passkeys` | | `{passkeys: [{id, name, created_ms, used_ms, synced}]}` |
| `POST /auth/passkeys/options/add` | `{password}` | `{challenge, rp_id, rp_name, user_id, user_name, exclude}` and a cookie |
| `POST /auth/passkeys` | `{name, id, client_data, attestation}` | 201, the passkey |
| `POST /auth/passkeys/rename` | `{id, name}` | `{message}` |
| `POST /auth/passkeys/remove` | `{id, password}` | `{message}` |
| `POST /auth/passkeys/options/login` | `{}` | `{challenge, rp_id}` and a cookie |
| `POST /auth/passkeys/login` | `{id, client_data, authenticator_data, signature, user_handle}` | the `User` and the session cookie |

Adding and removing ask for the password, as `Security.prove` does (an account with none needs a
session of the last ten minutes). Renaming asks for the session only. Every `POST` refuses what
another site's page can send, as the other routes of `artery.login` do.

**Every sign in that fails answers the same**: 401, `that passkey did not work`, for an unknown
credential, a wrong signature, an expired challenge or an account that is not confirmed. The reason
goes in the `passkey_failed` event.

## What is checked

Registration (§7.1) and sign in (§7.2):

* `type`; the challenge (32 random bytes, taken once, within 5 minutes, bound to the browser that
  asked by an `HttpOnly`, `SameSite=Strict` cookie, apart for adding and for signing in);
* the origin, exactly `Config.origin`; `crossOrigin` not true and no `topOrigin`;
* the hash of the RP ID, which is the host of `Config.origin`;
* user present and user verified; "backed up" only with "backup eligible", which does not change
  after registration;
* at registration: ES256 or RS256 (2048 to 8192 bits, exponent 65537 or more), a key on the curve
  with no other member, a credential id of at most 1023 bytes that no account has;
* at sign in: the signature over the authenticator data and the hash of the client data, with DER
  read strictly; the user handle, which must be there and be the account's;
* the signature counter. **One that does not go forward is refused** (`why: Counter`): the
  authenticator may have been copied. Synced passkeys always send 0, which is taken for as long as
  the passkey never counted.

Attestation is asked as `none`, and whatever statement comes is dropped: nothing about the model of
the authenticator is known or believed. Extensions are not asked for and not used. The CBOR reader
is small and strict, and takes only what CTAP2 writes.

## Decisions

* **An account that is not confirmed** cannot add a passkey (it has no session) and cannot sign in
  with one.
* **A new password, by change or by reset, keeps the passkeys**, as it keeps the second factor and
  linked providers. A passkey does not depend on the password, and a reset proves only that
  somebody reads the mail. The account page lists them, and an e-mail says when one is added: who
  resets after somebody got in should remove what they do not know there.
* **The last way to sign in stays**: with no password and no provider linked, the last passkey
  cannot be removed. Unlinking the only provider of an account with no password is refused even
  if it has a passkey.
* At most 20 passkeys an account; a name is one line of up to 100 characters.

## Deleting an account

Its passkeys go with it, by any path that deletes the row of `artery_users`: a foreign key on
PostgreSQL, MySQL and MariaDB, a trigger on SQLite, and `SecurityStore.Memory` in memory. A
`SecurityStore` of your own with a `PasskeyStore` of your own must delete them itself.

## Events and e-mails

`login`: `passkey_added`, `passkey_removed`, `passkey_refused` (`why`), `passkey_failed` (`why`),
and `signed_in`. E-mails of kind `login.passkey_added` and `login.passkey_removed`, with the values
`name` and `passkey`; `artery.i18n` words them in Portuguese.

## Signing in by other means

`artery.login.sign_in_proven(config, user_id, version, old)` makes the session for a proof of
**both** factors that your code checked. It asks for no code, so never call it for less.

## Limits

* The RP ID is the host of `Config.origin` and cannot be set to a parent domain. A browser takes no
  IP address as one: use `localhost` in development, not `127.0.0.1`.
* One cookie for a sign in: with two sign in pages open in one browser, the older one's autofill
  fails once.
* A challenge row is written each time a sign in page offers passkeys. They expire in 5 minutes and
  are dropped now and then. An address may open ten times `address_attempts` of them in a window,
  counted apart from the tries to sign in, and only when the address is known (see `proxies`).
* The routes of this package are not in the OpenAPI document of the starter, like the other account
  routes.

## Tests

```sh
blood test packages/artery-login-passkeys   # the vectors of the specification, a software authenticator, fuzzing
blood lint packages/artery-login-passkeys
```
