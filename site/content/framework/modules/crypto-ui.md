The keys of an app on a page at `/telescope/crypto`, and of the other apps it takes: a list, one
key with its versions, and the records of what was done with them. A key is made, rotated,
limited to its newer versions, allowed or protected from deletion, and deleted there. It looks
like the Telescope dashboard and lets in the same callers.

The page never uses a key: it does not encrypt, decrypt, sign or check, and no key material is in
any of its answers.

```blood
Dep { name: "artery.crypto.ui", caps: [.Clock, .Random] }
```

The questions are those of [`artery.crypto`](../artery-crypto), answered by
[`artery.crypto.sql`](../artery-crypto-sql) or by anything that answers the same.

## Wiring, for one app

Ask it before `artery.telescope.ui.watch`, where the store's database, a clock, randomness and
events are provided:

```blood
namespace app

fn crypto_page(store: artery.crypto.sql.SqlStore, request: artery.http.HttpRequest, dashboard: artery.telescope.ui.Config) -> Option<artery.http.HttpResponse>
    needs { sql.Db, std.sys.Clock, std.sys.Random, artery.diagnostics.Events } {
    artery.crypto.ui.answer(request, dashboard, [], { app, question => try store.answer_for(app, question) })
}
```

```blood
if crypto_page(store, request, dashboard) is .Some(page) { return page }
```

Link it from the dashboard:

```blood
artery.telescope.ui.Config {
    access: .Password(secret),
    pages: [artery.telescope.ui.Page { path: artery.crypto.ui.PATH, label: "Crypto" }],
}
```

## The function

```blood
pub const PATH: str = "/telescope/crypto"
pub fn answer(
    request: artery.http.HttpRequest,
    dashboard: artery.telescope.ui.Config,
    apps: Vec<artery.apps.Shown>,
    ask: (str, artery.crypto.Question) -> Result<artery.crypto.Answer, artery.Failure>,
) -> Option<artery.http.HttpResponse>
```

`apps` are the other apps the page offers. `ask` gets the key of the app, `""` for this one. An
app that is not in `apps` is a 404 and never reaches `ask`. A key of another app is changed only
when its `acts` is true.

## Routes

| Route | Answers |
| --- | --- |
| `GET /telescope/crypto` | the page (`?key=` opens one key, `?tab=records` the records) |
| `GET api/apps` | the other apps |
| `GET api/keys?prefix=&after=&limit=` | a page of the keys, by name |
| `GET api/key?name=` | one key and its versions |
| `GET api/records?key=&operation=&failed=&after=&limit=` | a page of the records, newest first |
| `POST api/create?name=&kind=&description=&deletable=` | a new key |
| `POST api/rotate?name=` | a new version of it |
| `POST api/oldest?name=&oldest=` | refuses what older versions encrypted |
| `POST api/deletable?name=&deletable=` | allows or forbids deletion |
| `POST api/delete?name=` | deletes it, for good |

All take `?app=`. A `POST` must come from the page itself. A failure of `ask` keeps its status and
message; `Broken` says nothing of why. A page has at most 100 keys or records.

## Changes

| Change | What it does |
| --- | --- |
| Rotate | New things use the new version, older things still open. |
| Refuse versions before N | What those versions encrypted stops opening until it is allowed again. |
| Delete | Final: everything the key encrypted never opens again. Offered only for a deletable key, and asks for its name. |

Every change from the page is recorded as made by `dashboard`: the dashboard does not tell who it
let in, and a name sent by the request is not taken.

## Limits

- Who may see the page may change and delete every key of the app, and of the apps in `apps` whose
  `acts` is true. There are no per user rules.
- The name typed before a delete is checked by the page only. A `POST` from the page's own origin
  needs none.
- A description is set when the key is made and cannot be edited. It goes in the address of the
  request, so a proxy may log it: put no secret in it.
- The newest 100 versions of a key are listed.
- The total counts the keys that are there, whatever the filter says. Deleted keys are listed, marked.
- The list and the records are read when asked. They do not refresh by themselves.

## Tests

`blood test packages/artery-crypto-ui`: the routes with a made-up `ask`, which fails on a question
that uses a key, and once over the real library with SQLite.

## Module layout

Package `artery-crypto-ui` (implementation in `page.blood`, `ui.blood`; tests in `ui_tests.blood`, `wired_tests.blood`).
