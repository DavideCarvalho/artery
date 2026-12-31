Route tests in a line, for tests only. A client asks your app's own routes, without a port, on
the database the test provides.

```blood
test "a post is written" {
    provide { std.sys.Random.Fixed, sql.sqlite.Memory, Testing } {
        let _ = artery.orm.migrate(migrations(.Sqlite))?
        let client = artery.testing.Client.new()
        client.as_user("ana@example.com")?
        let made = client.post("/posts", NewPost { title: "Hi", body: "There" })?
        let _ = made.status(201)?.has("title", "Hi")?
    }
}
```

`NewPost` derives `std.Json` besides `artery.Input`. A test ends with `()`, so bind the last
check to `_`.

## Setting it up

The app `artery new` writes has it in `support_tests.blood`. A value cannot hold a function in
Blood, so the client reaches the app through a service, and your test file provides its layer:

```blood
bundle Testing = { std.sys.Clock.Test, std.sys.Random.Live, artery.diagnostics.Events.Silent, TestApp }

layer TestApp: artery.testing.App needs { sql.Db, std.sys.Clock, std.sys.Random, artery.diagnostics.Events } {
    let docs: artery.Docs = documentation()
    let table: artery.http.RouteTable = routes(documentation())

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse { asked(table, docs, request) }
    fn say(text: str) { let _ = dbg(text.clone()) }
}
```

`asked` is your function: provide what a request needs, and dispatch. `client.as_user` needs a
layer of `artery.testing.SignIn` too (`cookie_for(email) -> str`), since only your app knows how
its accounts are made.

`package.blood`:

```blood
test_deps: [Dep { name: "artery.testing", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-testing" } }]
```

## The client

| | |
| --- | --- |
| `get(path)`, `delete(path)` | |
| `post(path, value)`, `put`, `patch` | the value as JSON |
| `send(method, path, body)` | the body as it is |
| `post_form(path, fields)`, `post_files(path, fields, [File.new(..)])` | as a browser sends a form |
| `with_header(name, value)` | from now on |
| `as_user(email)`, `forget()`, `cookie(name)` | cookies are kept between requests |
| `follow_redirects()` | off until asked; at most 10 |
| `inertia(version)` | ask as the Inertia client |

## The reply

Each check answers the reply again: `status(code)`, `has(path, value)`, `missing(path)`,
`count(path, n)`, `contains(text)`, `header(name, value)`, `redirects_to(address)`. A path is
`title`, `author.name`, `0.title`, or `""` for the whole body. `json<T>()` decodes the body and
`text(path)` reads one value.

`page()?.component("Notes/Index")?.prop("notes.0.title", "Hi")?` checks an Inertia page, from a
first visit's HTML or from the JSON of a visit.

## When a check fails

`blood test` shows only that a failure happened, so the check prints why first:

```
support_tests.blood:15: POST /posts
  expected status 200, got 201
  status: 201
  body: {"id":1,"title":"Hi","body":"There","created_at":0}
```

(It prints with the `say` of your `TestApp`, so the file and line are those of `say`, not your test's.)

## Not covered

No port, so nothing of the server: no chunked bodies, WebSockets, timeouts or size limits of the
server. What `server.blood` does around the routes (security headers, static files, Telescope) is
only there if your `asked` does it; the starter's does not. Cookies have no domain, path or
expiry beyond `Max-Age=0`.

## Module layout

Package `artery-testing` (implementation in `client.blood`, `reply.blood`; tests in `client_tests.blood`).
