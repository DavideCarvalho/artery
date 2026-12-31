# artery.login.oauth

Sign in with Google, GitHub or any OpenID Connect provider, on the accounts of
[`artery.login`](../artery-login/README.md). Authorization code with PKCE. It uses Blood's `tls`
package to check signatures, and `tls` and `std.crypto` are **unaudited**.

**It has never run against Google or GitHub.** It is tested against providers written for the tests.

## What you write

```blood
fn providers() -> artery.login.oauth.OAuth needs { std.sys.Env } {
    let found: Vec<artery.login.oauth.Provider> = []
    let google: str = std.sys.Env.var("GOOGLE_CLIENT_ID") ?? ""
    if !google.is_empty() { found.push(artery.login.oauth.google(google, std.sys.Env.var("GOOGLE_CLIENT_SECRET") ?? "")) }
    artery.login.oauth.OAuth { providers: found }
}
```

Call it in `main`, and provide `artery.login.oauth.SocialLogin.Live(oauth.again())` in each thread, over `Login.Full` and an `http.Client`,
and put `<a href="/auth/oauth/google">Sign in with Google</a>` on your page. At the provider,
register `<origin>/auth/oauth/<name>/callback`.

## Routes

| Route | What |
| --- | --- |
| `GET /auth/options` | the providers, `{providers: [{name, label}]}` |
| `GET /auth/oauth/:provider?next=/path` | 303 to the provider |
| `POST /auth/oauth/:provider/link` | `{password}`, signed in: `{url}` to send the browser to |
| `GET /auth/oauth/:provider/callback` | 303 to `next`, `second_path`, or a page with `#error=` |

Errors after `#error=`: `cancelled`, `expired` (too late, used already, or another browser),
`link_first`, `unverified` (the address, or the ID token), `refused`, `signed_out`, `wait`,
`failed` (the provider did not answer as it should).

`OAuth` also has `after` (`/`), `signin_path` (`/login`), `second_path` (`/second-step`) and
`account_path` (`/account`). The pages are yours; the starter has them in `account-pages/`.

## Providers

`google(id, secret)`, `github(id, secret)`, `discover(issuer, Registration { name, label,
client_id, client_secret })` for an OpenID Connect provider (call it once at start), or write a
`Provider` yourself. `name` is kept with each linked account: do not change it. A link is also
bound to the issuer, so pointing a name at another provider links nobody.

The client secret is sent in the form, or with `basic_auth` in the header. Addresses must be
`https`, or `http` to `localhost` or `127.0.0.1`. **`http.ClientFetch`'s default also refuses
plain http and private addresses**; a provider on your machine or inside your network needs
`allow_http` or `allow_private_ips`.

## Who gets in

* The provider's account is linked already: that account, then its second factor if it has one.
* Not linked, the address verified by the provider, and no account has it: a new account with no
  password. `SecurityConfig { open_signup: false }` refuses instead.
* Not linked and an account has the address: **not let in**. The person signs in to that account
  and links from there, giving its password.
* The address not verified: nothing is made and nothing opens.

Why not link by address, even a verified one: "verified" is the provider's word. A provider that
is careless, a company domain that changed hands, or an address given to a new employee would
each hand over the account. And why not an account somebody signed up and never confirmed:
whoever did it chose its password, and would keep a way in after you took it for yours. "Forgot
password" proves the address, sets a new password, and then linking works.

## What it defends, and how

* **Only the browser that started.** One random value in an `HttpOnly`, `__Host-` cookie gives
  `state`, `nonce` and the PKCE verifier (each a separate hash of it). A callback sent to somebody
  else does nothing (login and linking CSRF); a stolen or injected code fails at the provider.
* **Once.** The flow is a row that one callback takes; it lasts 10 minutes. One flow per browser:
  starting another in a second tab ends the first.
* **Mix-up.** The row says which provider was asked; `iss` in the callback, when sent, must match.
* **ID tokens.** RS256 or ES256 only (never `none` or HMAC), `crit` refused, issuer, audience and
  `azp`, expiry, age (15 minutes), `nonce`, and a subject. Keys are fetched at each sign in.
* **No open redirect.** `next` must be a path of this app; it is checked when it comes back too.
* **Linking** takes the session that asked and its password (or a sign in of the last 10 minutes
  for an account with none), and sends an e-mail.

On failure: if the provider is slow or down, the person lands on the sign in page with `failed`,
and no account is touched. A process stopped between making an account and linking it leaves an
account that the next sign in completes.

GitHub has no ID token: the number and the primary verified address are read from its API.

## Not there

Tokens of the provider are not kept (no calls to Google's or GitHub's APIs later), no
`form_post`, no logout at the provider, no `userinfo` (the address must be in the ID token), no
caching of keys.

## A complete program

`package.blood`, then `blood pkg lock`:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery" } }
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.http", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-http" } }
        Dep { name: "artery.login", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-login" }, caps: [.Clock, .Random] }
        Dep { name: "artery.login.oauth", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-login-oauth" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "artery.login.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-login-sql" }, caps: [.Clock, .Random] }
        Dep { name: "artery.mail", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-mail" } }
        Dep { name: "artery.server", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-server" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["artery.login", "artery.authkit"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-authkit" }, caps: [.Random] }
        Grant { via: ["artery.login", "artery.hash"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-hash" }, caps: [.Random] }
        Grant { via: ["artery.login.oauth", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
}
```

`main.blood`, with a route of its own that asks for the password again:

```blood
namespace app

@derive(artery.Input)
struct Password {
    password: str = ""
}

@derive(std.Json)
struct Made {
    owner: str
}

/// The app's own routes.
@derive(artery.Controller)
service Keys {
    /// Something a session alone must not be enough for.
    @artery.post(path: "/keys", status: 201)
    fn create_key(body: Password, ctx: artery.http.HttpContext) -> Made fails { artery.Failure }
}

layer KeysController: Keys needs { artery.login.Login, artery.login.Security } {
    fn create_key(body: Password, ctx: artery.http.HttpContext) -> Made fails { artery.Failure } {
        let config = artery.login.Login.config()
        // A route that changes something refuses other sites.
        if !config.allows(ctx.request) { fail artery.Failure.Forbidden { message: "send application/json from this app" } }
        // Who is signed in, and their password again.
        let user = try { artery.login.Security.prove(config.token_of(ctx.request) ?? "", body.password)? } catch {
            error => fail artery.login.refusal(error)
        }
        Made { owner: user.email.clone() }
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

fn providers() -> artery.login.oauth.OAuth needs { std.sys.Env } {
    let found: Vec<artery.login.oauth.Provider> = []
    let google: str = std.sys.Env.var("GOOGLE_CLIENT_ID") ?? ""
    if !google.is_empty() { found.push(artery.login.oauth.google(google, std.sys.Env.var("GOOGLE_CLIENT_SECRET") ?? "")) }
    let github: str = std.sys.Env.var("GITHUB_CLIENT_ID") ?? ""
    if !github.is_empty() { found.push(artery.login.oauth.github(github, std.sys.Env.var("GITHUB_CLIENT_SECRET") ?? "")) }
    artery.login.oauth.OAuth { providers: found }
}

fn routes() -> artery.http.RouteTable {
    let made: Option<artery.http.RouteTable> = try artery.table([
        artery.login.Accounts.endpoints(), artery.login.AccountSecurity.endpoints(),
        artery.login.oauth.SocialLogin.endpoints(), Keys.endpoints(),
    ])
    // Two actions with one route: a mistake in the program.
    assert made.is_some()
    made ?? artery.http.RouteTable.new()
}

layer App: artery.server.Site
    needs { artery.login.Accounts, artery.login.AccountSecurity, artery.login.oauth.SocialLogin, Keys, artery.diagnostics.Events }
{
    let routes: artery.http.RouteTable = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        routes.dispatch_with(request) { ctx =>
            artery.login.Accounts.handle(ctx) ?? artery.login.AccountSecurity.handle(ctx)
                ?? artery.login.oauth.SocialLogin.handle(ctx) ?? Keys.handle(ctx) ?? artery.not_found()
        }.response.clone()
    }
}

/// What a thread of the server is made with.
struct Setup {
    database: str
    origin: str
    key: str
    oauth: artery.login.oauth.OAuth
}

/// One thread of the server. `hashing` is shared by all of them.
fn work(seat: artery.server.Seat, setup: Setup, hashing: std.sync.Semaphore)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.TlsRoots, std.sys.Clock, std.sys.Random, std.sys.Stdio, std.sys.Fs }
{
    // Opening fails `Busy` while another thread is opening the same file.
    for _ in 0..100 {
        let ended: Result<(), sql.Error> = try attend(seat, setup, hashing)
        match ended {
            .Ok(_) => return
            .Err(.Busy) => std.sys.Clock.sleep(std.time.millis(20))
            .Err(_) => break
        }
    }
    std.sys.Stdio.eprintln("app: a thread could not open ${setup.database}")
}

fn attend(seat: artery.server.Seat, setup: Setup, hashing: std.sync.Semaphore)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.TlsRoots, std.sys.Clock, std.sys.Random, std.sys.Stdio, std.sys.Fs }
    fails { sql.Error }
{
    let security = artery.login.SecurityConfig {}
    security.keys.push(setup.key.clone())
    provide { sql.sqlite.Open(setup.database, sql.sqlite.OpenOptions { trusted: true }), artery.diagnostics.Events.Silent } {
        provide { artery.login.sql.SqlLogins, artery.login.sql.SqlSecurity, Printed } {
            // `Full`, not `With`: it asks for the second factor.
            provide { artery.login.Login.Full(artery.login.Config.new(setup.origin), security, hashing) } {
                // How the app calls the providers: https to public addresses only.
                provide { http.DnsLookup, http.ClientFetch(http.ClientFetchConfig.default()) } {
                    provide { artery.login.Accounts.Live, artery.login.AccountSecurity.Live, artery.login.oauth.SocialLogin.Live(setup.oauth.again()), KeysController } {
                        provide { App } { seat.attend() }
                    }
                }
            }
        }
    }
}

fn set_up(database: str) -> () needs { tls.Tls, std.sys.Host } fails { sql.Error } {
    provide { sql.sqlite.Open(database, sql.sqlite.OpenOptions {}) } {
        let all = artery.login.sql.migrations(1, .Sqlite)
        // 2: the next number this app has not used.
        for step in artery.login.sql.security_migrations(2, .Sqlite) { all.push(step.clone()) }
        let _ = sql.migrate(all)?
    }
}

pub fn main() -> u8 fails { sql.Error } {
    provide { tls.Unaudited, std.sys.Host, std.tasks.PoolTasks } {
        let port = (std.num.parse_u64(std.sys.Env.var("PORT") ?? "3000") ?? 3000).to_u16()
        let setup = Setup {
            database: std.sys.Env.var("DATABASE") ?? "app.db"
            origin: std.sys.Env.var("ORIGIN") ?? "http://localhost:$port"
            // head -c 32 /dev/urandom | base64
            key: std.sys.Env.var("AUTH_KEY") ?? ""
            // Read here: a thread of the server cannot read the environment.
            oauth: providers()
        }
        if !artery.login.valid_secret_key(setup.key) {
            std.sys.Stdio.eprintln("app: set AUTH_KEY to 32 bytes in base64")
            return 1
        }
        // At most 4 passwords are hashed at once, 19 MiB each.
        let hashing = std.sync.Semaphore.new(4)
        set_up(setup.database)?
        try {
            artery.server.serve_many(port, artery.server.Options {}, artery.server.Crew { threads: 16 }, { port =>
                std.sys.Stdio.eprintln("app: http://localhost:$port")
            }, { seat => work(seat, setup, hashing) })?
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
AUTH_KEY=$(head -c 32 /dev/urandom | base64) GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... ./app
```

## Without HTTP

`check_id_token(token, jwks, Expected { issuer, client_id, nonce, now_sec })` checks an ID token.
`Security.enter(identity, old)` and `Security.link(token, identity)` take an identity **you have
checked**.

## Tests

```sh
blood test packages/artery-login-oauth
```
