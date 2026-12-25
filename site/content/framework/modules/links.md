Links that expire and cannot be changed: to confirm an e-mail address, download a file or stop a
newsletter, without an account and without a table. The link carries its expiry and a signature
(HMAC-SHA256).

```blood
Dep { name: "artery.links", caps: [.Clock] }
```

`.Clock` is for the expiry. It depends on `artery` and `artery.http`.

It is for the routes of your app, opened by somebody who is not signed in. Private files of
`artery.media` have links of their own, `temporary_url(id, seconds)`, and the pictures and scripts
of your pages are public and need none.

## A whole program

```blood
namespace linksdemo

@derive(Copy, artery.Input)
struct FileId { id: u64 }

@derive(artery.Controller)
service Files {
    @artery.get(path: "/files/:id") fn show_file(params: FileId, ctx: artery.http.HttpContext) -> str fails { artery.Failure }
}

layer FilesController: Files needs { artery.links.Links } {
    fn show_file(params: FileId, ctx: artery.http.HttpContext) -> str fails { artery.Failure } {
        artery.links.require(ctx.request)?
        "file ${params.id}"
    }
}

pub fn main() -> u8 {
    provide { std.sys.Host } {
        let settings = artery.links.Settings { origin: "https://shop.example.com", keys: [std.sys.Env.var("AUTH_KEY") ?? ""] }
        if settings.problem() is .Some(problem) {
            std.sys.Stdio.eprintln(problem)
            return 1
        }
        provide { artery.links.Links.With(settings) } {
            // For an e-mail. It works for one hour.
            std.sys.Stdio.eprintln(artery.links.Links.sign_whole("/files/7", 3600))
        }
    }
    0
}
```

## The API

| | |
|---|---|
| `Settings { origin, keys }` | the app's address, and the keys: the first signs, all check |
| `Settings.problem()` | what is wrong with them, without showing a key, or `.None` |
| `Links.With(settings)` | the layer |
| `Links.ForTests` | the same with a known key, for tests |
| `Links.sign(path, seconds)` | `"/files/7?expires=..&signature=.."` |
| `Links.sign_whole(path, seconds)` | the same with `origin` in front |
| `Links.check(request)` | `.Good`, `.Expired` or `.Altered` |
| `require(request)` | fails `artery.Failure.Forbidden` (403), saying "expired" or "not valid" |
| `path_problem(path)` | why `sign` would answer `""`, or `.None` |

## Keys

A key has at least 32 bytes. `Links.With` stops the program when `Settings.problem` finds
something, so ask it first to print why. The key that signs is derived from yours with HKDF for
this purpose only, so the app's `AUTH_KEY` can be used.

To change the key, put the new one first and keep the old one until its links have expired.
Removing a key ends every link it signed.

## What can be signed

A path that starts with one `/`, with its query if it has one, written as it goes on the wire:
a space is `%20` and `é` is `%C3%A9`. `sign` answers `""`, which is no link, for a path with a
space, a control character, `#`, a letter beyond ASCII, one of `" < > \ ` { } | ^`, a `'` in the
query, a `.` or `..` part, or its own `expires` or `signature`. Encode what people typed before
you put it in a path. The longest is 8,064 bytes.

A link with an expiry past the end of time never expires in practice. `seconds: 0` is expired
at once.

## A link that does something

Mail scanners and chat previews open links. A `GET` must not delete, confirm or pay. Show a page
with a button that posts to the same signed address, and do the deed in the `POST`, which calls
`require` too:

```blood
@derive(artery.Controller)
service Removals {
    @artery.get(path: "/subscriptions/:id/stop") fn ask_to_stop(params: FileId, ctx: artery.http.HttpContext) -> artery.http.HttpResponse fails { artery.Failure }
    @artery.post(path: "/subscriptions/:id/stop") fn stop(params: FileId, ctx: artery.http.HttpContext) -> str fails { artery.Failure }
}

layer RemovalsController: Removals needs { artery.links.Links } {
    fn ask_to_stop(params: FileId, ctx: artery.http.HttpContext) -> artery.http.HttpResponse fails { artery.Failure } {
        artery.links.require(ctx.request)?
        // The form has no `action`, so it posts to the address it is on, signature and all.
        artery.http.HttpResponse.new().html("<form method=\"post\"><button>Stop these e-mails</button></form>")
    }
    fn stop(params: FileId, ctx: artery.http.HttpContext) -> str fails { artery.Failure } {
        artery.links.require(ctx.request)?
        "stopped"
    }
}
```

An app that checks a CSRF token on every `POST` must let this route through or add the token to
the form.

## Limits

- Whoever has the link can use it until it expires. It goes into browser history, proxy logs and
  forwarded e-mails.
- It can be used any number of times. For once only, record in your own table that it was used.
- A link cannot be withdrawn alone. Remove the key, or check your own state in the action.
- The origin is not signed. The same link works on every host that shares the key, so give each
  app and environment its own.
- The method is not signed: `GET`, `HEAD` and `POST` of one signed address all check. Every
  action on that path that calls `require` accepts it. A `_method` field in a form is accepted
  only when the signed query names the same method.
- What is signed is the path as `artery.http` decodes it and the query as sent. `/files/%37` is
  `/files/7`, to the router and to the signature.
- A link does not say who may follow it. Sign an id the person is allowed to see, and check
  whatever else the action needs.
- No events.

## Test

```sh
blood test packages/artery-links
blood lint packages/artery-links
```

## Module layout

Package `artery-links` (implementation in `links.blood`; tests in `links_tests.blood`).
