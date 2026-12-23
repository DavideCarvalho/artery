# artery.inertia

The server side of the [Inertia.js](https://inertiajs.com) v3 protocol: page
objects, partial reloads, deferred, optional, merged and cached props, infinite
scroll, asset versioning and the first-visit HTML. Ported from
`@adonisjs/inertia` 5.0.6. Use it with the official React, Vue or Svelte client.

## Usage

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
| `Inertia.respond_ssr(page, head, body)` | The same, with markup your SSR process rendered |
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

Running the SSR bundle (it needs a JavaScript runtime), the Vite integration,
Edge tags, TypeScript page types, the `make:page` command, test client helpers
and the browser-side `Link`, `Form` and router helpers.

## Tests

```sh
blood test packages/artery-inertia
```
