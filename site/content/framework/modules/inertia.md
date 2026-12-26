Pages in React, Vue or Svelte, fed by your controllers, through the
[Inertia.js](https://inertiajs.com) v3 protocol. This is the controller somebody writes:

```blood
@derive(std.Json)
struct NotesPage { notes: Vec<Note> }

layer NotesController: Notes needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } {
    fn list_notes() -> artery.http.HttpResponse fails { artery.Failure } {
        artery.inertia.render("Notes/Index", NotesPage { notes: Note.newest(50)? })
    }

    fn create_note(body: NewNote) -> artery.http.HttpResponse fails { artery.Failure } {
        let _ = Note.create(Note { title: body.title.clone(), body: body.body.clone() })?
        artery.inertia.redirect_with("/notes", "Note saved.")
    }
}
```

`artery new shop --inertia react` (or `vue`, `svelte`; with or without `--postgres`) writes an
app set up this way, with its pages, Vite and a lock file.

[artery.inertia.ssr](../artery-inertia-ssr/README.md) draws the first visit of a page on the server (SSR). A new app has it wired.

## In an app

A `Front` turns what controllers answer into what the browser asked for. The `Site` gives it
every answer:

```blood
let pages: artery.inertia.Front = artery.inertia.Front.new("Shop", artery.inertia.Vite.built(manifest))
// ...
web.after(request, pages.answer(request, response))
```

| `Front.answer` gets | The browser gets |
| --- | --- |
| A page of `render` | Inertia's JSON, or on a first visit a whole document with the scripts, the styles and a `Content-Security-Policy` |
| `redirect`, `redirect_with` | A 303, and the message in `page.flash.message` on the next page only |
| A refusal of an Inertia form (400, 401, 409, 413, 415, 422, 429, any error) | A 303 back, with `errors.<field>` (or `errors.form`) on the next page |
| JSON answered to an Inertia form, such as that of `/auth/login` | A 303 back, keeping its cookies, with its `message` flashed |
| A read (GET) that answers 401 | A 303 to `/login` (`Front.sign_in`) |
| A read that answers 403, 404 or 500, to Inertia or to a browser | The `Error` page (`Front.errors_page`) with `status` and `message` |
| Anything else, such as an API's answers | Unchanged |

A read by a browser means one whose `Accept` has `text/html`: that includes somebody opening a
JSON route that answers 401 in the address bar, who is sent to the sign in page.

Errors and messages travel to the next page in a cookie, `artery_flash`, read once. It is not
signed: somebody can only change what their own browser shows, as text.

Props every page needs, such as who is signed in:

```blood
let shown = pages.problems(request, move response)      // so the error page gets them too
let dressed = artery.inertia.share(move shown, Shared { user })
pages.answer(request, move dressed)
```

`is_page(response)` says whether there is anything to share with, before asking the database.

## Scripts: Vite

| | |
| --- | --- |
| `Vite.dev(url)` | Loads from Vite's server, with React's refresh preamble for a `.tsx` or `.jsx` entry |
| `Vite.built(manifest)` | Loads the files of `vite build` from the text of `.vite/manifest.json`: hashed names, the page's CSS, `modulepreload` of what it imports. The asset version is the md5 of the manifest |
| `.entry("pages/app.ts")` | The file that starts the client, `pages/app.tsx` without it |
| `.base("/build/")` | Where the built files are served, `/build/` without it |

`built` with an empty or broken manifest gives a page that says to run `artery build`. Serve
`public/` with `artery.server.Folder.at("/", "public").immutable("build/assets")`.

A first visit is sent with its own `Content-Security-Policy`: everything from the app itself,
and `style-src 'unsafe-inline'`, which Inertia's progress bar needs. With a Vite server, the
server and inline scripts are allowed too. A policy your app sets on a page is replaced by it.

## Without `Front`

## The protocol by hand

```blood
fn users_index(request: artery.http.HttpRequest, now_ms: u64) -> artery.http.HttpResponse
    needs { artery.diagnostics.Events } fails { InertiaError } {
    let inertia = Inertia.new(request, Config.new("build-42"))
    inertia.share(Prop.text("locale", "en"))

    let props: Vec<Prop> = [
        Prop.lazy("users"),
        Prop.deferred("stats").rescued(),
        Prop.optional("audit"),
    ]
    let page = inertia.render("Users/Index", move props, now_ms) { key => load(key) }?
    inertia.finish(page, now_ms)
}
```

`load` is your function from a prop key to `Option<std.json.Value>`. It is only
called for the props this response needs: `users` on a normal visit, `stats` on
the follow-up request the client makes, `audit` when a partial reload names it.

`finish` goes last on every response, redirects included.

## Public API

### Props

| Constructor | Sent |
| --- | --- |
| `Prop.value(key, json)`, `Prop.text(key, text)`, `Prop.of(key, value)` | On visits, and on partial reloads that ask for it |
| `Prop.lazy(key)` | The same, computed by the resolver |
| `Prop.always(key, json)` | On every response |
| `Prop.optional(key)` | Only on partial reloads that ask for it |
| `Prop.deferred(key)` | In a follow-up request, right after the first render |
| `Prop.scroll(key)` | As a page of an infinite-scroll list |

| Modifier | Effect |
| --- | --- |
| `.in_group(name)` | Fetch deferred props of a group together. Defers a scroll prop |
| `.rescued()` | A failed deferred prop is listed in `rescuedProps` instead of failing the response |
| `.merged()`, `.prepended()`, `.deep_merged()` | Combine with the value the client holds |
| `.matched_on(field)` | Update merged items in place when this field matches |
| `.cached(Once { key, expires_in_ms, expires_at_ms, fresh })` | The client keeps the prop across visits |
| `.with_value(json)`, `.with_cursor(cursor)` | Give the value or the scroll cursor up front |

### Requests and responses

| Function | What it does |
| --- | --- |
| `Inertia.new(request, config)` | Read the Inertia headers of a request |
| `Inertia.share(prop)` | Add a prop to every page. A page prop with the same key wins |
| `Inertia.page(component, props, now_ms, resolve)` | Build the page object |
| `Inertia.respond(page)` | JSON for Inertia visits, HTML for a first visit |
| `Inertia.respond_ssr(page, head, body)` | The same, with markup your SSR process rendered. In an app, `Front.answer_drawn` does it |
| `Inertia.render(...)` | `page` followed by `respond` |
| `Inertia.finish(response, now_ms)` | Apply `Vary`, 303 redirects and the stale-client reload |
| `Inertia.errors(messages, all)` | The `errors` prop, wrapped in the requested error bag |
| `Inertia.flash(json)`, `clear_history()`, `encrypt_history(on)` | Top-level page fields |
| `Inertia.location(url)` | Redirect with a full page visit |
| `Inertia.is_stale()` | Whether the client runs an older build |
| `Config.new(version)` | Set `root_view`, `root_id` and `encrypt_history` on the result |
| `manifest_version(manifest)` | Asset version from the text of a build manifest |

## Behaviour

- A partial reload only applies when its component matches the one rendered.
  `except` wins over `only`.
- A cached prop the client already holds is announced in `onceProps` but not
  computed, unless it is `fresh` or a partial reload asks for it.
- `reset` drops the merge labels of a prop, so the client replaces its value.
- A scroll prop without a cursor reads `metadata.currentPage`, `lastPage`,
  `firstPage` and `pageName` from its value, and fails with `NoCursor` when
  `currentPage` is missing.
- A stale client on a GET gets a 409 with the location and the new version. Check
  `is_stale` before consuming flash data, because the page will be asked for again.
- The page JSON in the first-visit HTML escapes `<` and `/`, so a prop cannot
  close the script. Markup passed to `respond_ssr` is inserted as it is.

## Events

| Event | When | Fields |
| --- | --- | --- |
| `artery:inertia:rendered` | A page object was built | `component`, `partial`, `props` |
| `artery:inertia:prop_rescued` | A rescued deferred prop had no value | `component`, `prop` |
| `artery:inertia:version_mismatch` | A stale client was told to reload | `path`, `client`, `server` |

Prop values and query strings are never published.

## Differences from the AdonisJS adapter

- Blood closures cannot be stored, so props name a key and one resolver
  computes them, instead of each prop carrying its own function.
- The resolver returns `None` to fail. Log the cause inside it.
- `finish` adds to an existing `Vary` header instead of replacing it.
- The session is not read here. To clear history after a redirect, store
  `CLEAR_HISTORY_SESSION_KEY` yourself and call `clear_history` on the next request.

## Deliberately left out

Edge tags, test client helpers and
the browser-side `Link`, `Form` and router helpers, which are the official client's.

## Tests

```sh
blood test packages/artery-inertia
```

## Language

The document's `lang` is the `Content-Language` of the answer, `en` without one. `artery.i18n.answered`
sets it.

## Module layout

Package `artery-inertia` (implementation in `front.blood`, `inertia.blood`, `props.blood`, `vite.blood`; tests in `front_tests.blood`, `inertia_tests.blood`).
