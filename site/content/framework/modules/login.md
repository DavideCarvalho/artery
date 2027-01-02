## What you write

```blood
// Who is signed in, or 401.
let user = artery.login.require(ctx)?
// And their password again, before what a session alone must not do (with `Login.Full`).
let token: str = artery.login.Login.config().token_of(ctx.request) ?? ""
let _ = try { artery.login.Security.prove(token, body.password)? } catch {
    error => fail artery.login.refusal(error)
}
```

A second factor, sessions, e-mail change and deleting are in
[their own section](#second-factor-sessions-e-mail-deleting), with
[remember this device](#remember-this-device); signing in with Google, GitHub or
OpenID Connect in [`artery.login.oauth`](../artery-login-oauth/README.md), whose README has a
complete program with all of it.

## Add it

```blood
layer App: artery.server.Site needs { artery.login.Accounts, Home, artery.diagnostics.Events } {
    // Add artery.login.Accounts.endpoints() to your routes, and artery.login.Accounts.handle(ctx) to your dispatch.
}

provide { artery.login.sql.SqlLogins, your_mailer } {
    provide { artery.login.Login.With(artery.login.Config.new("https://app.example"), hashing) } {
        provide { artery.login.Accounts.Live } { ... }
    }
}
```

In your own controllers, a layer that `needs { artery.login.Login }` can write:

```blood
let user = artery.login.require(ctx)?          // the User, or 401
let maybe = artery.login.current(ctx)          // Option<User>
```

`User` is `{ id: u64, email: str }`. Link your own tables to `id`. `require` only reads the
session. A route of yours that **changes** something must also refuse other sites:

```blood
if !artery.login.Login.config().allows(ctx.request) {
    fail artery.Failure.Forbidden { message: "send application/json from this app" }
}
```

## Routes

All take and answer JSON.

| Route | Body | Good answer |
| --- | --- | --- |
| `POST /auth/signup` | `email`, `password` | 202, the same for an address that has an account |
| `POST /auth/confirm` | `token`, `password` | 200, the user; signed in |
| `POST /auth/login` | `email`, `password` | 200, the user; signed in |
| `POST /auth/logout` | `{}` | 200; signed out |
| `GET /auth/me` | | 200, the user; or 401 |
| `POST /auth/password/forgot` | `email` | 202, the same with or without an account |
| `POST /auth/password/reset` | `token`, `password` | 200; signed in, signed out everywhere else |
| `POST /auth/password` | `current_password`, `password` | 200; a new session, signed out everywhere else |

Failures: 401 (wrong e-mail or password, or not confirmed; or not signed in), 403 (not your
origin, or not `application/json`), 409 (the password changed meanwhile), 422 (bad input, or a
link that no longer works), 429 with `Retry-After`, 500.

## Your pages

The e-mails link to `<origin>/confirm#token=...` and `<origin>/reset-password#token=...`
(`confirm_path`, `reset_path`). You write those two pages. The token is after `#`, so it
reaches no server log. The page reads it and posts it with the password:

```js
const token = new URLSearchParams(location.hash.slice(1)).get("token");
await fetch("/auth/confirm", { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ token, password }) });
```

Confirming asks for the password. Without that, somebody could sign up with your address and a
password of theirs, wait for you to click the link, and sign in.

## Your own e-mails

Each arrives as HTML and text. To send your words instead, rewrite the message before your
mailer: it says what it is in `kind`, carries its link in `link`, and `values` holds what else it
speaks of (`name`, the app's; `provider`; `address`). `artery.i18n` uses them to send these in the
reader's language.

| `kind` | Sent when | `link` |
| --- | --- | --- |
| `login.confirm` | somebody signs up | confirms the address |
| `login.taken` | somebody signs up with an address that has an account | sets a new password |
| `login.reset` | a password is forgotten | sets a new password |
| `login.stranger` | the same, for an address with no account | your origin |
| `login.changed` | a password was changed | your origin |
| `login.second_on`, `login.second_off` | a second factor is turned on or off | |
| `login.linked` | a provider's account is linked | |
| `login.email_asked` | a new address is asked for, to the old one | |
| `login.email_confirm` | the same, to the new one | confirms it |
| `login.email_taken`, `login.email_changed` | the new address is taken; the address changed | |
| `login.deleted` | an account is deleted | |
| `login.token_made` | an API token is made, with `Tokens.Announced` | your page of tokens |

```blood
fn worded(message: artery.mail.Message) -> artery.mail.Message {
    if message.kind != "login.confirm" { return message.clone() }
    artery.mail.layout("Welcome to Shop", [
        artery.mail.heading("One more step"),
        artery.mail.button("Confirm my address", message.link),
    ]).addressed_like(message)
}
```

In the starter, call it in `jobs/send_email.blood`: `SendEmail { message: worded(message) }`.

## What it defends, and how

- **Who has an account is not said.** Login, signup and forgot answer the same for a known and
  an unknown address, hash a password either way (login, signup) and send one e-mail either way
  (signup, forgot). An address with no account locks like any other. An account cannot sign in
  before it is confirmed, and is not told apart from a wrong password.
- **Time.** The work is about the same, not exactly: a known and an unknown address read and
  write slightly different rows, and an account hashed with other `memory_kib` or `iterations`
  takes its old time until its next sign in. A slow mailer is slow for both.
- **Sessions.** 256 random bits in `__Host-artery_session`, `HttpOnly; Secure; SameSite=Lax`; only
  the SHA-256 is stored. A new one at each sign in. It ends after 7 days unused or 30 days in all.
  `Secure` and `__Host-` are left out only when the origin is `http://localhost`, `127.0.0.1` or
  `[::1]`.
- **Links** work once (of two requests, one), expire (confirm 24 h, reset 1 h), are stored as
  SHA-256, and die when the password changes.
- **Other sites.** A request that changes something must say `application/json` and, when it sends
  an `Origin`, send yours.
- **Guessing.** Each try is counted before the password is checked. Five wrong ones for an account
  from one address make it wait 60 s, doubling up to an hour. With addresses known, 100 for one
  account from anywhere, and 100 requests from one address, per 15 minutes.
- **Mail.** At most 3 to one address in 15 minutes. A failure to send is not told to the caller,
  and publishes `login:mail_failed`. The account is kept: "forgot password" gets the person in.
- **Clock set back.** Sessions and links made "in the future" are refused (sessions work again
  when the clock catches up), and a lock lasts at most `max_lockout_sec` from now.

## Addresses, and why you should set `proxies`

`artery.server` does not know who is connected, so on its own there is **no per-address limit**:
a stranger can try one password on many accounts, or ask for mail to many addresses, as fast as
the hashing allows. And five wrong passwords make the account's owner wait too. The owner always
has a way in: "forgot password" signs in and lifts the lock, but the stranger can lock it again.

Behind a proxy of yours that appends to `X-Forwarded-For`, set `config.proxies = 1`. Do that only
if nobody can reach the app around the proxy, or they write the address they like. An IPv6 user
has many addresses, and each is counted apart.

## How many passwords at once

Each check takes `config.memory_kib` (19 MiB) and two passes, a few tens of milliseconds.
`hashing` limits how many run at once; the others wait. `std.sync.Semaphore.new(4)` is at most
76 MiB. Make it before the server starts and give the same one to every thread.

## Config

`Config.new(origin)` takes the origin as a browser writes it (`https://app.example`, no default
port). The fields: `from`, `name`, `confirm_path`, `reset_path`, `cookie`, `idle_sec`,
`lifetime_sec`, `confirm_sec`, `reset_sec`, `min_password` (8 characters; at most 1024 bytes),
`memory_kib`, `iterations`, `lockout` (`artery.authkit.LockoutConfig`), `account_attempts`,
`address_attempts`, `mails`, `mail_window_sec`, `proxies`.

E-mails are trimmed and `A-Z` is lowered; other letters are kept as written. Passwords are not
Unicode-normalized.

## Without HTTP

`Login` has the same operations: `user(token)`, `sign_up`, `sign_in`, `sign_out`,
`sign_out_everywhere(user_id)`, `forgot`, `reset`, `change_password`, `confirm`. They fail with
`LoginError`. `LoginStore` is the storage service: `LoginStore.Memory(MemoryLogins.new())` for
tests (call `close` on it at the end), [`artery.login.sql`](../artery-login-sql) for a database.

## A complete program

`package.blood`, then `blood pkg lock`:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery" } }
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.http", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-http" } }
        Dep { name: "artery.login", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-login" }, caps: [.Clock, .Random] }
        Dep { name: "artery.login.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-login-sql" }, caps: [.Clock, .Random] }
        Dep { name: "artery.mail", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-mail" } }
        Dep { name: "artery.server", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-server" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["artery.login", "artery.authkit"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-authkit" }, caps: [.Random] }
        Grant { via: ["artery.login", "artery.hash"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-hash" }, caps: [.Random] }
        Grant { via: ["artery.server", "http"], source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["artery.server", "http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["artery.server", "http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["artery.server", "http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
}
```

`main.blood`. It prints the e-mails instead of sending them; give it a real `artery.mail.Mailer`
for anything else.

```blood
namespace app

@derive(std.Json)
struct Hello { message: str }

/// The app's own routes.
@derive(artery.Controller)
service Home {
    /// For who is signed in.
    @artery.get(path: "/")
    fn greet(ctx: artery.http.HttpContext) -> Hello fails { artery.Failure }
}

layer HomeController: Home needs { artery.login.Login } {
    fn greet(ctx: artery.http.HttpContext) -> Hello fails { artery.Failure } {
        let user = artery.login.require(ctx)?
        Hello { message: "hello ${user.email}" }
    }
}

/// Prints each e-mail instead of sending it. For development.
layer Printed: artery.mail.Mailer needs { std.sys.Stdio } {
    fn send(message: artery.mail.Message) -> str fails { artery.mail.MailError } {
        artery.mail.check(message)?
        std.sys.Stdio.eprintln("To: ${message.to[0].email}\nSubject: ${message.subject}\n\n${message.text}")
        "<printed>"
    }
}

fn routes() -> artery.http.RouteTable {
    let made: Option<artery.http.RouteTable> = try artery.table([artery.login.Accounts.endpoints(), Home.endpoints()])
    // Two actions with one route: a mistake in the program.
    assert made.is_some()
    made ?? artery.http.RouteTable.new()
}

layer App: artery.server.Site needs { artery.login.Accounts, Home, artery.diagnostics.Events } {
    let routes: artery.http.RouteTable = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        routes.dispatch_with(request) { ctx =>
            artery.login.Accounts.handle(ctx) ?? Home.handle(ctx) ?? artery.not_found()
        }.response.clone()
    }
}

/// One thread of the server. `hashing` is shared by all of them.
fn work(seat: artery.server.Seat, database: str, origin: str, hashing: std.sync.Semaphore)
    needs { std.sys.Clock, std.sys.Random, std.sys.Stdio, std.sys.Fs }
{
    // Opening fails `Busy` while another thread is opening the same file.
    for _ in 0..100 {
        let ended: Result<(), sql.Error> = try attend(seat, database, origin, hashing)
        match ended {
            .Ok(_) => return
            .Err(.Busy) => std.sys.Clock.sleep(std.time.millis(20))
            .Err(_) => break
        }
    }
    std.sys.Stdio.eprintln("app: a thread could not open $database")
}

fn attend(seat: artery.server.Seat, database: str, origin: str, hashing: std.sync.Semaphore)
    needs { std.sys.Clock, std.sys.Random, std.sys.Stdio, std.sys.Fs } fails { sql.Error }
{
    provide { sql.sqlite.Open(database, sql.sqlite.OpenOptions { trusted: true }), artery.diagnostics.Events.Silent } {
        provide { artery.login.sql.SqlLogins, Printed } {
            provide { artery.login.Login.With(artery.login.Config.new(origin), hashing) } {
                provide { artery.login.Accounts.Live, HomeController } {
                    provide { App } { seat.attend() }
                }
            }
        }
    }
}

fn set_up(database: str) -> () needs { std.sys.Host } fails { sql.Error } {
    provide { sql.sqlite.Open(database, sql.sqlite.OpenOptions {}) } {
        let _ = sql.migrate(artery.login.sql.migrations(1, .Sqlite))?
    }
}

pub fn main() -> u8 fails { sql.Error } {
    provide { std.sys.Host, std.tasks.PoolTasks } {
        let database: str = std.sys.Env.var("DATABASE") ?? "app.db"
        let port = (std.num.parse_u64(std.sys.Env.var("PORT") ?? "3000") ?? 3000).to_u16()
        let origin: str = std.sys.Env.var("ORIGIN") ?? "http://localhost:$port"
        // At most 4 passwords are hashed at once, 19 MiB each.
        let hashing = std.sync.Semaphore.new(4)
        set_up(database)?
        try {
            artery.server.serve_many(port, artery.server.Options {}, artery.server.Crew { threads: 16 }, { port =>
                std.sys.Stdio.eprintln("app: http://localhost:$port")
            }, { seat => work(seat, database, origin, hashing) })?
            0
        } catch {
            std.sys.IoError { .. } => 1
            artery.server.CrewError.Threads { .. } => 2
            artery.server.CrewError.Deserted => 3
        }
    }
}
```

```sh
blood build -o app && ./app
curl -H 'content-type: application/json' -d '{"email":"ana@example.com","password":"correct horse"}' localhost:3000/auth/signup
# copy the token from the e-mail the server printed
curl -i -H 'content-type: application/json' -d '{"token":"al_...","password":"correct horse"}' localhost:3000/auth/confirm
# copy the artery_session cookie from the answer
curl -H 'cookie: artery_session=as_...' localhost:3000/
```

## Events

`login:signed_up`, `signed_in`, `signed_out`, `failed`, `confirmed`, `password_reset`,
`password_changed`, `mail_failed`, `purge_failed`, and with `Login.Full`: `second_enabled`,
`second_disabled`, `second_failed`, `recovery_used`, `email_change_asked`, `email_changed`,
`session_ended`, `deleted`, `linked`, `unlinked`, `provider_refused`, and for tokens
`token_created`, `token_revoked`, `tokens_revoked`, `token_note_failed`, and for remembered devices
`device_remembered`, `device_used`, `device_forgotten`, `devices_forgotten`, `device_not_kept`. At most a `user_id`: no e-mail, password or
token.

## API tokens

For a phone app or a script, which send `Authorization: Bearer ...` in place of the session
cookie. A route lets tokens in by naming the ability it needs:

```blood
let user = artery.login.require_ability(ctx, "notes:write")?
```

It answers the `User` for a live token that has the ability, or for a signed in session (a
session needs no ability). Otherwise 401, or 403 for a token without it, both with
`WWW-Authenticate: Bearer`. `require` and `current` still take sessions only, and so does every
route of this package.

Beside what you have for accounts, the app provides:

```blood
provide { artery.login.sql.SqlLogins, artery.login.sql.SqlSecurity, artery.login.sql.SqlTokens, your_mailer } {
    provide {
        artery.login.Login.Full(config, security, hashing),
        artery.login.Tokens.With(artery.login.TokenConfig { abilities: ["notes:read", "notes:write"] }),
    } { .. }
}
```

with `AccessTokens.endpoints()` among the routes, `AccessTokens.Live` and
`AccessTokens.handle(ctx)` beside the other controllers, and the table:
`artery.login.sql.token_migrations(first, dialect)`, numbered with the next number your app has
not used.

| Route | Body | Good answer |
| --- | --- | --- |
| `GET /auth/tokens` | | the tokens, and the abilities the app gives |
| `POST /auth/tokens` | `name`, `abilities`, `password`, `expires_in_days` if it should end | 201; `token`, which is not shown again |
| `DELETE /auth/tokens/:id` | | that one stops |
| `DELETE /auth/tokens` | | all stop |

These four take the session cookie only, and the ones that change something take
`content-type: application/json` from this app. Making a token asks what `Security.prove` asks:
the password, or for an account without one a sign in of the last `fresh_sec`. So the routes need
`Login.Full`. In code, `Tokens` does the same for a `user_id` you have checked: `create`, `list`,
`revoke`, `revoke_all`, `verify`, `sweep`.

`TokenConfig`: `prefix` (`art_`), `abilities` (with none listed, any name of letters, digits,
`_ - : .` is taken), `limit` (50 for an account), `end_with_password` (`true`).

* **The secret** is the prefix, 256 random bits and a checksum. Only its SHA-256 is kept, with
  the last four characters to tell tokens apart. A mistyped or foreign one is refused without
  asking the database. Nothing limits guesses, and nothing needs to: there are 2^256.
* **A request with `Bearer` is judged by the token alone.** A cookie beside it is not looked at,
  so a wrong token answers 401 also when the cookie is good. Another scheme, such as the `Basic`
  a browser adds by itself, leaves the session to speak. A token in the query string or in a
  cookie is not read.
* **Other sites.** On the session, `require_ability` refuses a `POST`, `PUT`, `PATCH` or `DELETE`
  that comes from elsewhere. A token needs no such check, and `artery.web` asks none of a request
  with `Bearer` and no cookie.
* **A new password, a reset or a new e-mail address ends the tokens**, as it ends sessions: it is
  what somebody does who fears another has got in. GitHub and Laravel Sanctum list no new
  password among what ends a token; `end_with_password: false` does the same. Deleting the
  account ends them whatever the setting. "Sign out everywhere" does not.
* **A second factor is not asked of a token**, and turning one on does not end those made before:
  look at the list, or call `revoke_all`.
* An ability only narrows. A token with `admin:write` in the hands of somebody who is no admin
  makes them none: check what the person may do as you do for a session.
* `used_ms` is written at most once a minute. Expired rows go when tokens are made, now and then,
  or with `Tokens.sweep()`. Rows of a deleted account stay until then and let nobody in.

### An e-mail for each new token

```blood
provide { artery.login.Login.Full(config, security, hashing), artery.login.Tokens.With(token_config) } {
    provide { artery.login.Tokens.Announced(artery.login.TokenNotice {}) } { .. }
}
```

Provide what uses `Tokens`, such as `AccessTokens.Live`, inside it. It needs the `LoginStore`
and the `Mailer` beside it. The account gets `login.token_made`: the token's name, its
abilities, when it was made (UTC), and a link to `TokenNotice.path` (`/account`) to revoke it.
Never the token, and no part of it.

* `TokenNotice { send: false }` sends nothing.
* At most `Config.mails` of these go to one address in `mail_window_sec` (3 in 15 minutes);
  further tokens are made without one. They are counted apart, so they cannot use up the
  e-mail of a forgotten password.
* A mailer or a store that fails here does not undo the token: `login:mail_failed`.
* `Tokens.create` in your own code sends it too.

GraphQL and MCP servers of an app use the same check: ask before you handle the request, and
answer the failure with `artery.failed`, which carries the header.

```blood
let who: Result<artery.login.User, artery.Failure> = try artery.login.require_ability(ctx, "notes:read")
match move who {
    .Ok(user) => viewer.id = .Some("${user.id}")
    .Err(failure) => return .Some(artery.failed(failure))
}
```

In `/docs`, give the route `security: "token"` and the document
`[artery.openapi.Scheme.bearer("token")]`.

## Second factor, sessions, e-mail, deleting

Provide `Login.Full(config, SecurityConfig { keys: [key] }, hashing)` in place of `Login.With`,
with a `SecurityStore` beside the `LoginStore` (`artery.login.sql.SqlSecurity`, and its migration;
`SecurityStore.Memory` for tests). It provides `Login` and `Security`. `AccountSecurity.Live` and
`AccountSecurity.endpoints()` add the routes. `key` is 32 random bytes in base64 from the
environment (`head -c 32 /dev/urandom | base64`); `valid_secret_key` checks it at start.

**Once anybody has a second factor, keep `Login.Full`.** `Login.With` does not ask for it.

| Route | Body | Good answer |
| --- | --- | --- |
| `POST /auth/second` | `code` | 200, the user; signed in |
| `GET /auth/security` | | e-mail, second factor, linked accounts, sessions |
| `POST /auth/second/setup` | `password` | the secret and its `otpauth:` link |
| `POST /auth/second/enable` | `code` | ten recovery codes; every other session ends |
| `POST /auth/second/disable` | `password`, `code` | off |
| `POST /auth/second/recovery` | `password`, `code` | ten new codes |
| `POST /auth/sessions/end` | `id` | that session ends |
| `POST /auth/sessions/end-others` | | every other one ends |
| `POST /auth/email` | `email`, `password` | 202; a link to the new address, a note to the old |
| `POST /auth/email/confirm` | `token`, signed in | 200; a new session, every other one ends |
| `POST /auth/account/delete` | `password` | gone |
| `POST /auth/unlink` | `provider`, `password` | the linked account is removed |

With a second factor on, `login`, `password/reset` and `confirm` answer **202** with the user and
a five minute cookie, and there is no session until `POST /auth/second`. Your page must tell 202
from 200. In code, those calls fail `LoginError.SecondStep { token, user }`.

`password` may be empty for an account without one (made by a provider); then the session must be
less than 10 minutes old (`fresh_sec`), or the answer is 403.

What it defends:

* **A code works once.** The step of an accepted code is kept; of many requests with one code, or
  one recovery code, one gets in.
* **Guessing.** Each code is counted before it is looked at: 5 for an account
  (`second_attempts`), then the waits of `lockout`. Somebody with your password can make you wait.
* **At rest.** The secret is AES-256-GCM encrypted and bound to its account; recovery codes (80
  random bits) are stored as SHA-256. A new key goes first in `keys`; old ones still read. A
  secret whose key is gone lets no code in (500): a recovery code still does.
* **No way round.** A password reset, a confirmation and a provider all stop at the second step.
  Lost authenticator and codes: `Security.remove_second(user_id)`, after you know who is asking.
* **E-mail change** needs the link **and** a session of that account, so a mistyped address gets
  nothing. A change of password cancels it. An address that has an account is answered the same.

Times are the server's clock, with one step (30 s) of tolerance for the phone.

### The QR code

`POST /auth/second/setup` also answers `secret_qr`: the `otpauth:` link as a QR code, in SVG
text, dark on light with its clear border also on a dark page. It is drawn here; the secret goes
to no other service, and it is in no event. Its name has `secret` in it so that Telescope's
redaction hides it. Show it as an image:

```js
img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(said.secret_qr)}`;
```

A page with a `Content-Security-Policy` must allow `data:` in `img-src`. For your own use,
`artery.login.qr_svg(text)` draws any text up to 2331 bytes (byte mode, level M).

## Remember this device

After a code, a person may tick a box, and for 30 days that browser needs the password alone.
It takes the place of the code only, never of the password, a link or a provider.

```blood
provide { artery.login.sql.SqlLogins, artery.login.sql.SqlSecurity, artery.login.sql.SqlDevices, your_mailer } {
    provide { artery.login.Login.Full(config, security, hashing) } {
        provide { artery.login.Devices.Remember(artery.login.DeviceConfig {}) } {
            provide { artery.login.Accounts.Live, artery.login.AccountSecurity.Live, artery.login.AccountDevices.Live } { .. }
        }
    }
}
```

Add `AccountDevices.endpoints()` to your routes, `AccountDevices.handle(ctx)` to your dispatch,
and the table: `artery.login.sql.device_migrations(first, dialect)`, numbered with the next
number your app has not used (`DeviceStore.Memory` for tests). `Devices.Remember` also provides
`Login` and `Security`: **provide what uses them inside it**, or ending the other sessions there
forgets no device.

| Route | Body | Good answer |
| --- | --- | --- |
| `POST /auth/second/device` | `code`, `remember` (false if left out) | as `/auth/second`; with `remember`, the device cookie |
| `POST /auth/second/remembered` | `{}` | `signed_in`, and `days` (0: offer no box) |
| `GET /auth/devices` | | `devices`, `days` |
| `POST /auth/devices/forget` | `id` | that one is forgotten |
| `POST /auth/devices/forget-all` | `{}` | all are |

A sign in still answers 202. Your page of the code first posts to `/auth/second/remembered`: with
`signed_in` the person is in; otherwise ask for the code, and show the box (off) when `days` is
not 0. The starter does this in `account-pages/remember.js`.

* The cookie, `__Host-artery_session_device`, is `HttpOnly; Secure; SameSite=Lax` and holds 256
  random bits; only their SHA-256 is kept. Signing out leaves it. A browser holds one, so of two
  accounts used in it, the one remembered last.
* All of an account's devices stop on a new password (changed or reset), a new e-mail address,
  the second factor turned off or on again, "end other sessions", `sign_out_everywhere` and
  deleting the account. Ending one session does not.
* A password, e-mail address or second factor changed, or an account deleted, by code that does
  not have this layer stops them too: each row is bound to the account's version and to the
  factor's secret. Its row, with the browser's name, stays until it expires and some device is
  remembered after that. **Ending other sessions without the layer forgets nothing.**
* `DeviceConfig`: `days` (30; 0 turns it off, also for devices remembered before; a lower number
  applies to them too), `limit` (20 for an account; the one used longest ago makes room).
* Somebody with a copy of the cookie still needs the password.

## Not there

Names for sessions, a list of common passwords, other languages for the e-mails.

Passkeys are in [`artery.login.passkeys`](../artery-login-passkeys/README.md). Their store,
`PasskeyStore`, is here, so that the SQL one needs nothing new.

## Upgrading to 0.13

* `LoginError` has new cases (`SecondStep`, `WrongCode`, `SignInAgain`, `LinkFirst`, `Unverified`,
  `Refused`): a `match` without `_` needs them.
* An account with no password (made by a provider) answers a password sign in like no account.
* `artery.Reply` has a `status` field and `with_status`.
* Nothing else to do for an app on `Login.With`: no new table or grant.

## Tests

```sh
blood test packages/artery-login
blood lint packages/artery-login
```

## Module layout

Package `artery-login` (implementation in `accounts.blood`, `config.blood`, `devices.blood`, `devices_http.blood`, `limits.blood`, `login.blood`, `mail.blood`, `memory.blood`, `passkey_session.blood`, `passkey_store.blood`, `qr.blood`, `security.blood`, `security_http.blood`, `security_store.blood`, `store.blood`, `token_mail.blood`, `tokens.blood`, `tokens_http.blood`, `tokens_store.blood`, `totp.blood`; tests in `accounts_tests.blood`, `devices_tests.blood`, `mail_tests.blood`, `qr_tests.blood`, `security_tests.blood`, `support_tests.blood`, `token_mail_tests.blood`, `tokens_tests.blood`).
