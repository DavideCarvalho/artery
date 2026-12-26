# artery.http

Synchronous Blood port of the pure core of `@adonisjs/http-server`: routing,
request/response value objects, headers, query strings, cookies, redirects,
status helpers and a function-based middleware pipeline. The package is
uses only `std` and `artery.diagnostics`, and contains no sockets, event loop, async,
IoC container or wall-clock dependency.

## Files

| File | Purpose |
| --- | --- |
| `package.blood` | Package `artery.http` `0.21.0` |
| `http.blood` | `namespace artery.http` — complete implementation |
| `http_tests.blood` | 39 tests (event tests need the native engine) |
| `README.md` | API map, behaviour notes and omissions |

## Public API

### Errors

- `HttpError` — `MalformedUri`, `InvalidCookieName`, `InvalidCookieValue`,
  `InvalidCookieOption`
- `RouterError` — `DuplicateRoute`, `DuplicateName`, `DuplicateParam`,
  `MissingRoute`, `MissingParam`, `InvalidWildcard`,
  `UnnamedRouteInNamedGroup`, `InvalidResourceName`, `InvalidPattern`,
  `MissingMiddleware`

### Headers, query strings and params

- `Headers` — case-insensitive, insertion-ordered multi-value map:
  `new()`, `set`, `add`, `get`, `get_all`, `has`, `remove`, `len`, `names`.
- `QueryValue` — `Str(str) | List(Vec<QueryValue>) | Map(Map<str, QueryValue>)`
  with `as_str()`, `is_str()`.
- `QueryParams` — `new()`, `parse(str)`, `get`, `get_str`, `get_or`,
  `get_list`, `has`, `len`, `keys`, `set`, `set_value`, `remove`, `values`,
  `stringify()`, `merge()`. Parsing supports repeated keys, `k[]`, `k[n]`, nested
  `k[a][b]`, comma-separated values and `+` as space.
- URL helpers — `encode_component`, `percent_decode`, `decode_component`,
  `decode_uri`, `safe_decode_uri`, `decode_param`, `ParsedUrl`.
- `Params` — `new()`, `get`, `get_or`, `has`, `wildcard`, `wildcard_named`,
  `has_wildcard`, `set`, `set_wildcard`, `len`.
- `ParamMatcher` — `any()`, `number()`, `uuid()`, `slug()`, `matches(value)`.

### Cookies and dates

- `CookieOptions` — defaults `path="/"`, `http_only=true`, `same_site=Lax`;
  builders `max_age`, `domain`, `path`, `expires`, `http_only`, `secure`,
  `same_site`, `no_same_site`, `no_path`.
- `serialize_cookie(name, value, options)` — validates names (including
  `__Secure-`/`__Host-` rules) and emits attributes in the order `Max-Age`,
  `Domain`, `Path`, `Expires`, `HttpOnly`, `Secure`, `SameSite`.
  `Max-Age` is clamped to 34,560,000 seconds; `SameSite=None` requires `Secure`.
- `http_date(epoch_seconds)` — IMF-fixdate (`Thu, 01 Jan 1970 00:00:01 GMT`).
- `Cookies` — request cookie jar parsed from the `Cookie` header:
  `parse`, `get`, `get_or`, `has`, `set`, `remove`, `clear`, `len`, `names`,
  `all`.
- `encode_cookie_value` / `decode_cookie_value` — plain (unsigned) Adonis
  cookie encoding: unpadded base64url of `{"message": <json string>}`.

### Request

- `HttpRequest` — `create(method, url)`, `get(url)`, `post(url)`;
  immutable-style builders `with_header`, `with_added_header`, `with_param`,
  `with_params`, `with_body`, `with_raw_body`, `with_ip`, `with_ips`,
  `with_protocol`, `with_host`.
- Accessors — `method()` (POST `_method` spoofing), `intended()`, `id()`,
  `url()`, `url_with(include_query)`, `pathname()`, `query_string()`,
  `complete_url()`, `header`, `header_or`, `header_all`, `headers`, `qs`,
  `query` parsing via `QueryParams`, `body`, `all`, `original`, `raw`,
  `input`, `input_or`, `input_str`, `input_list`, `param`, `param_or`,
  `params`, `only`, `except`, `cookies`, `raw_cookie`, `cookie`, `cookie_or`,
  `plain_cookie`, `ip`, `ips`, `protocol`, `secure`, `host`, `authority`,
  `hostname`, `subdomains`, `content_type`, `is`, `has_body`, `ajax`, `pjax`,
  `prefetch`, `accepts`.

### Response and statuses

- `HttpResponse` — `new()`, `status`, `safe_status`, `get_status`, `header`,
  `append`, `remove_header`, `get_header`, `get_headers`, `has_header`, `type`,
  `send`, `text`, `html`, `json<T: std.Json>`, `json_raw`, `location`,
  `redirect`, `redirect_with`, `set_cookie`, `cookie`, `plain_cookie`,
  `clear_cookie`, `get_body`, `body_text`, `body_kind`, `set_cookie_headers`,
  `snapshot`.
- Status helpers — `ok`, `created`, `accepted`, `no_content`,
  `moved_permanently`, `moved_temporarily`, `found`, `see_other`,
  `temporary_redirect`, `permanent_redirect`, `bad_request`, `unauthorized`,
  `forbidden`, `not_found`, `method_not_allowed`, `conflict`,
  `unprocessable_entity`, `too_many_requests`, `internal_server_error`,
  `not_implemented`.
- `ResponseStatus` constants and `status_reason(code)`.

### Router, groups, resources and dispatch

- `HttpContext` — `request`, `response`, `params`, `route`, `route_key`,
  `subdomains`, `state`; `param`, `param_or`, `set_state`, `get_state`,
  `push_trace`.
- `Route` — `get`, `post`, `put`, `patch`, `delete`, `options`, `head`,
  `query`, `any`, `new`; builders `as`, `with_name_prefix`, `where`, `prefix`,
  `use`; inspectors `get_name`, `get_pattern`, `get_methods`,
  `get_handler`, `has_method`, `final_pattern`, `middleware_chain`, `to_info`.
  Patterns support static segments, `:param`, `:param?`, `:param.suffix` and
  trailing wildcards `*` / `*splat`.
- `RouteGroup` — `new(routes)`, `prefix`, `as`, `use`, `where`, `materialize`,
  `routes`.
- `Resource` — `new(name, handler)`, `new_with(name, handler, shallow)`,
  `only`, `except`, `api_only`, `prefix`, `as`, `use`, `where`, `routes`.
  Builds the seven REST actions (`index`, `create`, `store`, `show`, `edit`,
  `update`, `destroy`) with nested-resource paths and names.
- `Router` — `new()`, `add`, `add_group`, `add_resource`, `middleware(name, fn)`,
  `use(tag)`, `commit`, `match`, `match_path`, `url_for`, `make_url`,
  `url_for_name`, `find_route`, `routes`, `route_count`, `has_route`,
  `dispatch`.
- `UrlParams` — `new()`, `set`, `set_wildcard`, `with_query`, `query_kv`.
- Handlers are `fn(HttpContext) -> HttpResponse`; middleware are
  `fn(mut HttpContext) -> Option<HttpResponse>`. Returning `Some(response)`
  short-circuits the pipeline. Middleware order is global tags, then group
  layers (outer to inner), then route tags.

## Bytes and multipart

- `HttpRequest.raw()` is the body when it is UTF-8 text. Other bodies are in the field
  `raw_bytes`. `body_bytes()` copies either; `with_body_bytes` and `set_body` set them.
- `HttpResponse.bytes(data)` answers any bytes, without copying them (`application/octet-stream`
  unless a type is set). `body_bytes()`, `body_len()` and `into_body()` read them.
  `ResponseBody` has the variant `Bytes`, so an exhaustive `match` on it needs that arm.
  `body_text()` of it is empty.
- `HttpRequest.multipart(limits)` reads `multipart/form-data` into `Multipart { fields, files }`,
  or fails `MultipartError` (`status()` gives 415, 400 or 413). `multipart_fields` reads the
  text fields only. `UploadLimits` bounds the body, a file, the number of files and fields, a
  field and a part's headers. `safe_file_name` makes a client's file name harmless.
- `DispatchResult.into_response()` gives the answer without copying its body.
- `Outlet.cover(headers)` and `covered(head, headers)` put headers on an answer sent in pieces.
  A `head` given to `stream` must be text.

## Handlers that use other modules

A handler stored on a route is a plain function pointer, so it cannot reach your
cache or call a module that publishes events. Name the route and answer it with
`Router.dispatch_with` instead:

```blood
router.add(Route.get("/orders/:id", by_name).as("orders.show"))
router.commit()?

let result = router.dispatch_with(request) { ctx => match ctx.route_name() {
    "orders.show" => show_order(mut cache, ctx, now_ms)
    _ => HttpResponse.new().not_found("")
} }
```

`Router.table()` gives the routes as a `RouteTable`: plain data, with `dispatch_with` and without
handlers or middleware. A layer in a thread of `artery.server.serve_many` can keep it whatever
else the thread uses, which is not so for a `Router`.

`artery.http.stream` answers in pieces, from any handler: see `outlet.blood`.

The closure can use every service and value of its caller. Matching, middleware,
404 and 405 work as in `dispatch`.

## Events

Published through `artery.diagnostics.Events` (channel `artery:http:<event>`). Functions that
publish declare `needs { artery.diagnostics.Events }`; provide `Events.Silent` to ignore them.

| Event | When | Fields |
| --- | --- | --- |
| `request` | `Router.dispatch` or `dispatch_with` received a request | `method` |
| `matched` | a route matched | `method`, `route` (route key), `params` (names, comma separated), `name` if the route has one |
| `unmatched` | no route matched (404 or 405) | `method`, `status`; `path` on 404, `allowed` on 405 |
| `response` | a response was produced, by the handler, a middleware or the router | `method`, `status` |

Param values are never published, since a path segment can be a credential such as a reset
token. On 405 the path is left out for the same reason. The 404 `path` has no query string.
Only `Router.dispatch` and `dispatch_with` publish; `Router.match` is a pure lookup. Events have no timestamp or
duration because `dispatch` takes no clock. There is no `error` event: handlers return an
`HttpResponse` and cannot fail.

## Behaviour notes

- Matching priority is static > param > optional > wildcard, compared token by
  token; exact termination beats a trailing optional/wildcard. Ties preserve
  registration order (the TS matchit adapter orders by registration as well,
  but this port implements its own deterministic specificity comparison).
- `Router.dispatch` handles method matching, `HEAD` → `GET` fallback, URL
  parameter decoding, middleware execution. Missing routes yield a minimal 404;
  method mismatches yield a minimal 405 with an `Allow` header.
- `commit()` validates duplicate routes/names/params, middleware registration,
  wildcard placement and pattern syntax.
- `safe_decode_uri` splits the pathname/query at the first `?`, `#` or (when
  enabled) `;`, and decodes unreserved percent bytes while preserving reserved
  bytes that JavaScript `decodeURI` keeps encoded.
- `QueryParams.parse` reads the first 1,000 values and ignores a key with more than 8
  brackets. An index of more than 18 digits is a name.
- Request `url()` includes the query string; `pathname()` is the decoded path.

## Deliberately omitted

- The HTTP kernel/server runtime: sockets, Node `http` integration, streaming
  bodies, Server-Sent Events and bodyparser middleware.
- Exception handler formatting and the Adonis error page renderer; this module
  returns plain typed errors (`HttpError`, `RouterError`) and minimal 404/405
  responses.
- IoC container providers, Health checks, `Router` route-store persistence,
  route finder/client helpers, and runtime config loading.
- Lucid models, session/auth/cors/shield middleware implementations, and any
  database or cache driver.
- Cookie signing and encryption (`@adonisjs/encryption` / secret keys); only
  plain base64url JSON cookie values are encoded/decoded here.
- Tracing/metrics and async or host-effect helpers (percent encoding is
  implemented manually so the same code runs on the VM engine).
