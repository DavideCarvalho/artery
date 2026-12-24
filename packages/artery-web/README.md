# artery.web

What a web app owes a browser: CORS, protection against cross-site requests (CSRF) and
security headers. A `Site` asks it twice, before its router and after.

## Use

```blood
if web.before(request) is .Some(early) { return early }   // preflight, or refused
web.after(request, response)                               // the headers, on every answer
```

`web` is a value your `Site` layer holds:

```blood
fn policy() -> artery.web.Web { artery.web.Web.new() }
// and in the layer:  let web: artery.web.Web = policy()
```

`before` needs `artery.http.Outlet`: it hands the server this request's headers, so an answer
sent in pieces (`artery.http.stream`), whose head leaves early, has them too. So the `Site`
declares `needs { artery.http.Outlet }`. Under `serve_many` it is `artery.server.Outlet.At(seat)`,
provided around the `Site` and your services; elsewhere provide `artery.http.Outlet.Whole`.
An `Outlet` of your own that sends pieces must implement `cover`.

## A whole program

Forms with a token, a file upload, and static files from `public/`:

```blood
namespace app

@derive(artery.Input)
struct NewPhoto {
    @artery.Input(trim: true, min: 2) title: str
}

struct PhotoFiles {
    photo: artery.http.Upload
}

@derive(artery.Controller)
service Photos {
    @artery.get(path: "/") fn page(request: artery.http.HttpContext) -> artery.http.HttpResponse
    @artery.post(path: "/photos", max_file: 5000000) fn upload(form: NewPhoto, files: PhotoFiles) -> str
}

layer PhotosController: Photos needs { std.sys.Random } {
    fn page(request: artery.http.HttpContext) -> artery.http.HttpResponse {
        let token = artery.web.form_token(request.request)
        let html = "<form method=post action=/photos enctype=multipart/form-data>${token.input()}<input name=title><input type=file name=photo><button>Send</button></form>"
        token.keep(artery.http.HttpResponse.new().html(html))
    }
    fn upload(form: NewPhoto, files: PhotoFiles) -> str { "${form.title}: ${files.photo.name}, ${files.photo.len()} bytes" }
}

fn routes() -> artery.http.RouteTable {
    let made: Option<artery.http.RouteTable> = try { artery.table([Photos.endpoints()])? }
    match move made {
        .Some(table) => move table
        .None => artery.http.RouteTable.new()
    }
}

fn policy() -> artery.web.Web { artery.web.Web.new().forms() }

fn assets() -> artery.server.Folder { artery.server.Folder.at("/assets", "public") }

layer Site: artery.server.Site needs { Photos, std.sys.Fs, artery.http.Outlet, artery.diagnostics.Events } {
    let table: artery.http.RouteTable = routes()
    let web: artery.web.Web = policy()
    let files: artery.server.Folder = assets()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        if web.before(request) is .Some(early) { return early }
        let response = files.answer(request) ?? table.dispatch_with(request) { ctx => Photos.handle(ctx) ?? artery.not_found() }.into_response()
        web.after(request, response)
    }
}

pub fn main() needs { std.sys.Fs, std.sys.Random, std.sys.Net, std.sys.Poll, std.sys.Clock, std.sys.Signals } fails { std.sys.IoError } {
    provide { artery.http.Outlet.Whole, artery.diagnostics.Events.Silent } {
        provide { PhotosController, Site } {
            artery.server.serve(3000, artery.server.Options { max_body: 6_000_000 }) { _ => () }?
        }
    }
}
```

It needs these dependencies (add the Git `source` as in
[`artery.server`](../artery-server/README.md#install)):

```blood
deps: [
    Dep { name: "artery.broadcast" }
    Dep { name: "artery" }
    Dep { name: "artery.diagnostics" }
    Dep { name: "artery.http" }
    Dep { name: "artery.server", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    Dep { name: "artery.web", caps: [.Random] }
]
```

## While you work

```blood
artery.web.Web.new().dev(std.sys.Env.var("ARTERY_DEV"))
```

`artery dev` sets `ARTERY_DEV` to a new value at each start of the app. With it, every HTML
answer to a GET gets a script that reloads the page once the app answers with another value,
`/__artery/dev` and `/__artery/dev.js` are answered by `before`, the answer is not cached, and
a `Content-Security-Policy` that limits scripts or connections gets `'self'` added to both.
Without it, nothing is added and those paths are yours. Ask `before` first, as always. Telescope
does not record them. Pages served before `after` sees them, as Telescope's dashboard is, do not
reload.

## What is refused

A `POST`, `PUT`, `PATCH`, `DELETE` or any method but `GET`, `HEAD` and `OPTIONS` is answered
403 when it comes from another site. One kind is not looked at: a request with one
`Authorization: Bearer` header and no `Cookie` header at all. A browser attaches no such header by
itself, and a page of another site can only set it after a preflight this app allows, so a
script or a phone app with a token passes, `forms()` included. With any cookie, the rules are:

1. `Sec-Fetch-Site` of `same-origin` or `none` passes.
2. Otherwise a request with no `Origin` passes only if it has no `Sec-Fetch-Site` either
   (`curl`, a server calling you).
3. An `Origin` you `trust`, or one CORS lists (with `credentials`, or when the request has no
   cookie), passes. With CORS `*`, a request with a `Bearer` token and no cookie passes.
4. Without `Sec-Fetch-Site`, an `Origin` whose host and port equal `Host` passes.

The method is the one sent: a `_method` field changes nothing. `GET` is never checked, so a
`GET` must not change anything. WebSockets have their own origin check.

Behind a proxy that rewrites `Host`, old browsers without `Sec-Fetch-Site` are refused: add
`.trust("https://your.site")?`.

`exempt("/hooks/*")` turns the check off for paths other sites are meant to post to. Whoever
answers there must not act on cookies.

## Forms

`.forms()` also asks for a token on every `POST` a plain HTML form could send (urlencoded,
multipart, `text/plain` or no type). `form_token(request)` gives the visitor's token:
`token.input()` is the hidden field, `token.keep(response)` sets the cookie and marks the page
`no-store`. A script can send it as `x-csrf-token` instead. It needs `std.sys.Random`; on a
machine without randomness the token is empty and forms are refused.

The cookie is `__Host-csrf`, `Secure`, `HttpOnly`, `SameSite=Lax`; on `localhost`, `127.0.0.1`
and `[::1]` it is `csrf` without `Secure`. The token is not tied to a signed-in session.

## CORS

```blood
fn policy() -> artery.web.Web {
    let cors: Option<artery.web.Cors> = try { artery.web.Cors.new(["https://app.example.com"])?.credentials()? }
    let web = artery.web.Web.new()
    match move cors {
        .Some(found) => web.cors(found)
        .None => web
    }
}
```

Origins are `scheme://host[:port]` or `*`. `Cors.new` fails on anything else, and
`credentials()` fails with `*`. Preflights are answered by `before`, so the router's 405 never
sees them: 204 with what is allowed, or 403. Also `methods`, `headers` (`*` for any), `expose`
and `max_age`. Calling `Web.cors` again replaces the policy: there is one for the whole app.

## Headers

Added where the answer has none of that name:

| Header | Value |
| --- | --- |
| `x-content-type-options` | `nosniff` |
| `x-frame-options` | `DENY` |
| `referrer-policy` | `strict-origin-when-cross-origin` |
| `cross-origin-opener-policy` | `same-origin-allow-popups` |
| `content-security-policy` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` |

`Web.header(name, value)` adds one or replaces a default; an empty value drops it. The default
policy does not restrict scripts: set your own `content-security-policy` for that.
`hsts(seconds)` adds `Strict-Transport-Security`, which is off until you ask.

Answers the server makes itself, such as 413 for a body over `max_body`, never reach the
`Site` and have none of these.

## API

`Web.new`, `cors`, `trust`, `forms`, `exempt`, `header`, `hsts`, `before`, `after`;
`Cors.new`, `credentials`, `methods`, `headers`, `expose`, `max_age`; `WebError`;
`form_token`, `FormToken.value`, `input`, `keep`.
