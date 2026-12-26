The files of an app on a page at `/telescope/media`, and of the other apps it takes: totals, a
list with previews of pictures, filters, a file's facts and sizes, "Open" and delete. It looks
like the Telescope dashboard and lets in the same callers.

```blood
Dep { name: "artery.media.ui", caps: [.Clock] }
```

The list comes from `artery.media.MediaIndex`, which `artery.media.sql.SqlIndex` answers, so it
needs [`artery.media`](../artery-media) with its records in [a database](../artery-media-sql).

## Wiring, for one app

Ask it before `artery.telescope.ui.watch`, where `Media` and `MediaIndex` are provided:

```blood
namespace app

fn media_page(request: artery.http.HttpRequest, dashboard: artery.telescope.ui.Config) -> Option<artery.http.HttpResponse>
    needs { artery.media.Media, artery.media.MediaIndex } {
    artery.media.ui.answer(request, dashboard, [], { app, question => try artery.media.answer_for(app, question) })
}
```

```blood
if media_page(request, dashboard) is .Some(page) { return page }
```

Link it from the dashboard, and provide the index beside the records:

```blood
artery.telescope.ui.Config {
    access: .Password(secret),
    pages: [artery.telescope.ui.Page { path: artery.media.ui.PATH, label: "Media" }],
}
provide { artery.media.sql.SqlRecords, artery.media.sql.SqlIndex } { .. }
```

## The function

```blood
pub const PATH: str = "/telescope/media"
pub fn answer(
    request: artery.http.HttpRequest,
    dashboard: artery.telescope.ui.Config,
    apps: Vec<artery.apps.Shown>,
    ask: (str, artery.media.Question) -> Result<artery.media.Answer, artery.Failure>,
) -> Option<artery.http.HttpResponse>
```

`apps` are the other apps the page offers. `ask` gets the key of the app, `""` for this one. An
app that is not in `apps` is a 404 and never reaches `ask`. A file of another app is deleted only
when its `acts` is true.

## Routes

| Route | Answers |
| --- | --- |
| `GET /telescope/media` | the page |
| `GET api/apps` | the other apps |
| `GET api/files?owner_type=&owner_id=&collection=&after=&limit=` | a page of the list, newest first |
| `GET api/file?id=` | one file, its link and its sizes |
| `GET api/link?id=` | an address that works for 60 seconds |
| `POST api/delete?id=` | deletes the file and its sizes |

All take `?app=`. A `POST` must come from the page itself. A failure of `ask` keeps its status and
message; `Broken` says nothing of why. Owner ids are sent as text, since a script reads a number
above 2^53 wrong.

## Pictures

Only PNG, JPEG, GIF, WebP and AVIF are previewed, never SVG. A row asks for its preview when it
comes into view, and uses the smallest size of the picture that is ready.

The page may load pictures from its own site, from any `https` address (a bucket) and from
`http://localhost` or `http://127.0.0.1` (a disk for development). Plain `http` to another host
would send a private file's address in the clear: such a disk shows no previews.

## Limits

- Who may see the page may see and delete every file of the app and of the apps in `apps`. There
  are no per user rules.
- A picture without sizes is previewed from the whole file. Give a collection a small size when
  its pictures are large.
- There is no upload, no rename, no delete of many files at once and no search by name.
- Totals are of all the app's files, whatever the filters say.
- Each preview is a request for the file, and so a signed address.

## Tests

`blood test packages/artery-media-ui`: the routes with a made-up `ask`, and once over the real
library with SQLite and a folder.

## Module layout

Package `artery-media-ui` (implementation in `page.blood`, `ui.blood`; tests in `ui_tests.blood`, `wired_tests.blood`).
