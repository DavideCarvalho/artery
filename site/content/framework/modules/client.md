Calls other services. Declare the other side's API as you declare a controller, and the calls are
written for you.

They come with a time limit, new tries, a stop when the other side is down, and the trace of the
request that made them.

```blood
Dep { name: "artery.client", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
```

An app made by `artery new` has it. `artery make:client GitHub https://api.github.com` writes the
file below with a test, and wires it.

## An API

```blood
@derive(std.Json)
pub struct RepoPath {
    pub owner: str
    pub name: str
}

@derive(std.Json)
pub struct Repo {
    pub id: u64
    pub description: Option<str> = .None
}

@derive(artery.client.Api)
@artery.client.Api(name: "github")
pub service GitHub {
    @artery.get(path: "/repos/:owner/:name")
    fn repo(params: RepoPath) -> Repo fails { artery.client.CallError }
}
```

It is called from a controller as any service is:

```blood
layer ProjectsController: Projects needs { GitHub } {
    fn show(params: RepoPath) -> Repo fails { artery.Failure } {
        try { GitHub.repo(params)? } catch { error => fail error.as_failure() }
    }
}
```

`GitHub.Remote` is the layer that calls it. It goes with the controllers, in `routes.blood`. A job
provides it around what calls: `provide { GitHub.Remote } { .. }`.

| A parameter called | goes in |
| --- | --- |
| `params` | the path: a field for each `:name`, percent-encoded |
| `query` | the query string. `None` is left out and a list is repeated |
| `body` | the body, as JSON |
| `form` | the body, as a form |
| `headers` | headers: `x_request_id` is `x-request-id` |

| It answers | when |
| --- | --- |
| `T` | the JSON of a 2xx. Fields of the answer that `T` does not have are ignored |
| `Option<T>` | the same, and `None` for a 404 |
| nothing | any 2xx |
| `artery.client.Response` | any status: `status`, `header(name)`, `text()`, `json<T>()`, `body` |

A mistake in the declaration, such as a `:name` without a field, does not compile.

Without the `name`, the API's name is the service's in lower snake case: `GitHub` is `git_hub`.

## Its settings

One for each name, in `apis.blood` of a new app:

```blood
artery.client.Settings.new("github", "https://api.github.com").bearer(token).retry(1)
```

| | Unless you say | |
| --- | --- | --- |
| `timeout(ms)` | 10 s | for the whole call, all tries together |
| `retry(times)` | 2 | see below |
| `stop_after(failures, rest_ms)` | 10, 10 s | that many failures in a row, and for `rest_ms` calls fail at once with `Resting`. Then one goes through to see. 0 never stops |
| `at_most(calls)` | no limit | more at once fail with `Busy` |
| `bearer(token)`, `basic(user, password)`, `header(name, value)` | | in every call. A call's own header wins |
| `private()` | no | it is inside your network: a private address and plain `http` are allowed |
| `max_response_bytes` | 10 MB | a larger body is `Unreadable` |

The same limits can be written on the declaration, on the whole API or on one operation:

```blood
@derive(artery.client.Api)
@artery.client.resilient(timeout: 5000, retry: 1, stop_after: 5, rest: 30000)
pub service Billing {
    @artery.get(path: "/invoices/:id")
    @artery.client.resilient(timeout: 800, at_most: 4)
    fn invoice(params: InvoiceId) -> Invoice fails { artery.client.CallError }
}
```

The operation's win over the service's, and those over the settings. Times are in milliseconds. An
operation with a `stop_after` or an `at_most` of its own is counted apart from the rest of the API.

**What is tried again.** A call that got no answer, or 429, 502, 503 or 504, when doing it twice is
the same as once: GET, PUT, DELETE, or one with an `Idempotency-Key` header. A POST or PATCH is
repeated only when it never left, as when the connection was refused. It waits 200 ms, then 400,
up to 2 s, or what `Retry-After` asks for; when that does not fit in the time left, the answer is
given as it came.

**What counts as down.** No answer, and 5xx. A 404 or a 422 is an API that is well. The threads of
a process share the count; two processes do not.

`Apis.problems()` says what is wrong with the settings, for the app to print when it starts: an
address that is not https, two APIs with one name, a header that cannot be sent.

## When it fails

| `CallError` | |
| --- | --- |
| `Refused { status, body }` | it answered something else than 2xx |
| `TimedOut`, `Unreachable { why }` | no answer. It may have been done |
| `Resting`, `Busy` | not sent |
| `Unreadable { why }` | the answer is not what was declared |
| `Invalid { why }`, `NotConfigured` | a mistake in the program or its settings |

`error.as_failure()` is the `artery.Failure` for a controller: 503 when it may work in a moment, and
500 otherwise. `"$error"` says what happened in words. Neither shows the other side's body, which
only `Refused.body` has.

For another answer when it is down, catch it: `GitHub.repo(params) ?? saved_repo(params)`.

## Without declaring it

```blood
let created = artery.client.post("billing", "/invoices").json(invoice).send()?.json<Created>()?
```

`get`, `post`, `put`, `patch`, `delete`, then `params`, `query`, `json`, `form`, `bytes`, `header`.

## In a test

`artery.client.Calls.Fake` answers what the test says and uses no network. A new app's `Testing`
has it.

```blood
artery.client.fake("github", "GET", "/repos/ana/shop", Repo { id: 7 })
artery.client.fake_status("github", "GET", "/repos/ana/gone", 404, "")
artery.client.fake_down("github", "GET", "/repos/ana/slow")
let sent = artery.client.Faked.sent()      // what was asked for, with its query and body
```

A call the test gave no answer for fails, and says which. The fake does not try again nor stop.
To replace one API whole, write a layer of it: `layer FakeGitHub: GitHub { .. }`.

## Tracing

`Calls.Traced`, provided inside `artery.context.Scope.With`, sends the `traceparent` of the request
in hand. An Artery app on the other side goes on with the same trace, so its Telescope shows its
part under the same id. With `artery.telescope.otlp`, set `OTEL_EXPORTER_OTLP_ENDPOINT` in both, and
Grafana, Datadog and the like show one tree across them. A new app has all of this wired.

Each call publishes `client:call` with `api`, `action`, `method`, `route`, `tries`, `us`, and
`status` or `why`. The route is as the code has it, `/repos/:owner/:name`: never the address, the
path that was sent, the query, a header or a body.

## Wiring it by hand

```blood
let apis = artery.client.Apis.new([artery.client.Settings.new("github", "https://api.github.com")])
defer apis.release()
provide { tls.Unaudited, artery.client.Names, http.ClientFetch(apis.transport()) } {
    provide { artery.client.Calls.Live(apis.share()) } {
        provide { GitHub.Remote } { .. }
    }
}
```

Make one `Apis` for the program and give each thread a `share` of it.

### In an app made before 0.21

`artery new` a second app and compare: `running.blood` and `apis.blood` are new, `app` is a
`Running` in the signatures of `database.blood`, `listen.blood`, `server.blood` and `workers.blood`,
and `Calls` is in the `needs` of `answer`, `respond`, `run_job` and the tests' `asked`.

## Between your own apps, encrypted

[artery.client.sealed](../artery-client-sealed/README.md) encrypts the calls to the apps you name, and
signs them. The declarations and the controllers do not change.

## Change an address while the app runs

```blood
for problem in apis.change(list) { std.sys.Stdio.eprintln(problem) }
```

From the next call on, all the threads use `list`: another address, another token, other limits. A call
that has begun ends as it began. An API with something wrong stays as it was, and so does one that
would need plain `http` or an address of this machine when none did as the app started.

`artery.client.configured(in_the_code, { key => .. })` makes that list from what is written in the code
and values kept elsewhere: `apis.NAME.url`, `.token`, `.timeout_ms`, `.retries` and `.at_most`. With a
central app, [artery.config.fleet](../artery-config-fleet/README.md) reads them: `live.apis(fleet, in_the_code)`.
A token goes to the address there is, so who can change the address can have the token.

## Limits

- Each call opens a connection. `Names` keeps the address of a service for 10 seconds. The first of a thread also reads the certificates of the system.
- HTTP/1.1. No streaming, no multipart, no cookies kept, and a redirect is `Refused` with its 3xx.
- A call holds its thread until it ends. Put a slow one in a job.
- `private()` or an API on this machine lets the client reach private addresses for all of them:
  the address each one has is still only the one in its settings.
- An address with a secret in it, such as a chat's webhook, is safe as the `base`: it is never
  recorded.

## Tests

```sh
blood test packages/artery-client
```

## Module layout

Package `artery-client` (implementation in `call.blood`, `derive.blood`, `fake.blood`, `live.blood`, `names.blood`, `settings.blood`; tests in `derive_tests.blood`, `live_tests.blood`, `names_tests.blood`, `resilient_tests.blood`).
