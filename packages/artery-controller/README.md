# artery.controller

A service becomes an HTTP API: each marked operation is a route, its parameters are read from
the request and checked with `artery.validate`, and what it returns is the answer. The same
derive describes every route, for documentation.

## Usage

```blood
@derive(std.Json)
struct Post { id: u64, title: str }

@derive(artery.validate.Input)
struct NewPost {
    @artery.validate.Input(trim: true, min: 3, max: 120) title: str
    @artery.validate.Input(max_items: 5) tags: Vec<str> = []
}

@derive(artery.validate.Input)
struct PostSlug { slug: str }

@derive(Copy, artery.validate.Input)
struct Page { @artery.validate.Input(min: 1) page: u64 = 1 }

@derive(artery.controller.Controller)
service Posts {
    /// The latest posts.
    @artery.controller.get(path: "/posts") fn index(query: Page) -> Vec<Post>
    @artery.controller.get(path: "/posts/:slug") fn show(params: PostSlug) -> Post fails { artery.controller.Failure }
    @artery.controller.post(path: "/posts", status: 201) fn store(body: NewPost) -> Post fails { artery.controller.Failure }
}
```

Implement the service with a layer, as any other:

```blood
service PostStore {
    fn find(slug: str) -> Result<Post, str>
}

layer PostStoreMemory: PostStore {
    fn find(slug: str) -> Result<Post, str> {
        if slug == "hello" { .Ok(Post { id: 1, title: "Hello" }) } else { .Err("disk on fire") }
    }
}

layer PostsLive: Posts needs { PostStore } {
    fn index(query: Page) -> Vec<Post> { [Post { id: query.page, title: "Hello" }] }
    fn show(params: PostSlug) -> Post fails { artery.controller.Failure } {
        if params.slug == "gone" { fail artery.controller.Failure.NotFound { message: "no such post" } }
        artery.controller.or_broken { => PostStore.find(params.slug) }?
    }
    fn store(body: NewPost) -> Post fails { artery.controller.Failure } { Post { id: 2, title: body.title.clone() } }
}
```

Then make the router once and answer through `dispatch_with`:

```blood
fn routes() -> artery.http.Router fails { artery.http.RouterError } {
    artery.controller.router([Posts.endpoints()])?
}

fn handle(ctx: artery.http.HttpContext) -> artery.http.HttpResponse needs { Posts } {
    Posts.handle(ctx) ?? artery.controller.not_found()
}

fn answer(router: artery.http.Router, request: artery.http.HttpRequest) -> artery.http.HttpResponse
    needs { Posts, artery.diagnostics.Events }
{
    router.dispatch_with(request) { ctx => handle(ctx) }.response.clone()
}
```

**Provide the layer for each request, inside its scope.** A layer sees the services that were
there when it was made. One made at startup does not know the request, and its events have no
trace:

```blood
provide { artery.context.Scope.With(context) } {
    provide { PostsLive } { router.dispatch_with(request) { ctx => handle(ctx) } }
}
```

Such a layer costs next to nothing. Give it what outlives a request, such as a rate limiter, as
an argument or as another service. `examples/blog` does both.

With more services, chain them:
`Posts.handle(ctx) ?? Users.handle(ctx) ?? artery.controller.not_found()`.
`handle` gives `None` when the matched route is not one of its own. Route names are
`posts.index`: the service's name in lower snake case, then the operation's.

## Actions

Mark an operation with `get`, `post`, `put`, `patch` or `delete`. Keys: `path` (the whole path,
with `:name` for a param), `status`, `summary`, `deprecated`, `tag` and `security` (the name of
the scheme a caller needs, for the documentation: it checks nothing). Operations without a
mark are left alone. The service itself takes no attributes, so there is no path prefix.

The name of a parameter says where it comes from:

| Name | Read from | Type |
| --- | --- | --- |
| `params` | the path | a struct with one field for each `:name` |
| `query` | the query string | a struct |
| `body` | the JSON body, not on `GET` or `DELETE` | any `artery.validate.Input` |
| `headers` | headers: the field `x_request_id` reads `x-request-id` | a struct |
| `cookies` | cookies | a struct |

A parameter of type `artery.http.HttpContext` gets the context, whatever its name.

In `params`, `query`, `headers` and `cookies`, a field is text, a number, a boolean or an enum
without fields, optional or not. In `query` and `headers` it may also be a `Vec` of those. Text
is turned into numbers and booleans there, and never in the body.

- A query list is `?tag=a&tag=b` or `tag[]=a`. A comma is part of the text. A key given twice
  for a field that takes one value is a problem. Unknown keys are ignored.
- A header sent twice is a list, so a field that takes one value refuses it. A header that
  holds a comma-separated list stays one text.
- Cookies are read as sent, apart from percent escapes. They are neither signed nor verified,
  so treat them as anything else a caller wrote.

## Forms and uploads

A parameter called `form` reads the text fields of an HTML form, urlencoded or multipart, into
a struct with `artery.validate.Input`, as `query` does. One called `files` reads the files of a
multipart form into a struct whose fields are `artery.http.Upload`, `Option<Upload>` or
`Vec<Upload>`. The field name is the input's name in the form.

```blood
@derive(artery.validate.Input)
struct NewPhoto { @artery.validate.Input(trim: true, min: 2) title: str }

struct PhotoFiles { photo: artery.http.Upload, others: Vec<artery.http.Upload> }

@derive(artery.controller.Controller)
service Photos {
    @artery.controller.post(path: "/photos", status: 201, max_file: 5000000, max_files: 4)
    fn store(form: NewPhoto, files: PhotoFiles) -> str
}
```

An `Upload` has `field`, `name`, `claimed_type`, `data` and `len()`. `name` is safe to use as a
file name (no folders, no leading dot, at most 100 bytes) but may repeat: do not overwrite with
it. `claimed_type` is what the client says, so check `data` when it matters.

A file over `max_file` (5 MiB) or more than `max_files` (10) answers 413, a missing file 422
(`in: files`), a form that cannot be read 400, another content type 415. The server's
`max_body` (1 MiB) bounds the whole request, so raise it. The OpenAPI document describes
`multipart/form-data` with binary files. Do not take `body` in the same action.

A browser form needs protection from other sites: see [`artery.web`](../artery-web/README.md).

## Answers

| The action returns | Answer |
| --- | --- |
| a value with `std.Json` | JSON, with `status` or 200 |
| `()` | no body, `status` or 204 |
| `Option<T>` | `T` as above, and 404 for `None` |
| `artery.controller.Reply<T>` | `T` as above, with the headers you put on it |
| `artery.http.HttpResponse` | as it is, and `status` is refused |

An action may fail only with `artery.controller.Failure`: `NotFound` (404), `Forbidden` (403),
`Unauthorized` (401), `Conflict` (409), `Unprocessable` (422), `TooMany` (429), each with a
`message` the caller reads (`TooMany` also takes `retry_after`, in seconds), and `Broken` (500), where the caller reads only "something went
wrong". `or_broken` turns any failure of a call into `Broken`. It drops the cause, so log it
inside the closure if you need it.

Errors are `{"errors":[..]}`. A request that is not valid answers 422 with the problems of
every source, at most 100:

```json
{"errors":[{"in":"body","field":"tags[2]","rule":"type","message":"must be text"}]}
```

A body that is not JSON answers 400, an empty one included. One that says it is another type
answers 415, and one over `MAX_BODY_BYTES` (1 MiB) answers 413. The list then also holds what
was wrong elsewhere. A body without a `Content-Type` is read as JSON. No message repeats a
value.

## Routes

`router(lists)` gives a committed router. It refuses two endpoints with the same method and
path, whatever their params are called. A `GET` also answers `HEAD`.

`table(lists)` gives the same routes as an `artery.http.RouteTable`, which is plain data. Use it
in the `Site` of `artery.server.serve_many`; it has `dispatch_with` and no middleware.

For a router you already have, or for middleware:

```blood
fn guarded() -> artery.http.Router fails { artery.http.RouterError } {
    let router = artery.http.Router.new()
    router.middleware("auth") { ctx =>
        if ctx.request.header("authorization") is .Some(_) { .None }
        else { .Some(artery.http.HttpResponse.new().status(401)) }
    }
    router.add_group(artery.http.RouteGroup.new(artery.controller.routes([Posts.endpoints()])).use("auth"))?
    router.commit()?
    router
}
```

`add_to(router, lists)` adds them without a group; call `commit` after. A prefix or a name
prefix on the group changes what the endpoints say or what `handle` recognizes, so write the
whole path in the action instead.

## Documentation

`Docs` writes the OpenAPI 3.1 document of your controllers and serves it with a page to read and
try it. You write nothing for it: paths, inputs with their rules, answers, failures and doc
comments come from the services.

```blood
fn documentation() -> artery.controller.Docs fails { artery.openapi.Invalid } {
    let info = artery.openapi.Info { title: "Blog", version: "1.0.0" }
    artery.controller.Docs.new(info, [], artery.controller.operations([Posts.endpoints()]))?
}
```

`docs.add_to(mut router)` adds `/docs` and `/openapi.json`, and `docs.handle(ctx)` answers them.
Change `path`, `document_path` or `ui` on the value: `.Scalar` (the default), `.Swagger`,
`.Redoc` or `.Elements`. [`artery.openapi`](../artery-openapi/README.md) says what each page
loads and sends. To put the libraries of Artery in the same document, join
`artery.api.operations(..)` to the list. For an action that needs a token, give the action
`security: "token"` and the document `[artery.openapi.Scheme.bearer("token")]`.

Two actions such as `GET /posts/:slug` and `PUT /posts/:id` are one path to OpenAPI. The router
takes them, and `Docs.new` fails and says so: give the param one name.

**Anybody can read both.** If your API is not public, check the caller before `docs.handle`.

## Describing the API

`<Service>.endpoints()` needs no layer. An `Endpoint` has `method`, `path`, `action`,
`service`, `doc`, `summary`, `status` (0 for an `HttpResponse`), `deprecated`, `security`, `tag` (the
service's name unless given), `inputs` (source, JSON Schema, required), `answer` (JSON Schema
or `None`), `fails` and `missing`. Its methods are `id()`, `body()`, `parameters()` (name, in,
required, schema, description) and `failures()` (the statuses it can answer besides `status`).

The schemas of inputs carry the rules, as `artery.validate.json_schema` writes them. The schema
of an answer is read from the type, so no derive is needed for it, with enums, `Option`, `Vec`,
`Map` and `$defs` for structs that repeat or hold themselves. Know what it cannot see:

- **Renames and omissions**: `@std.Json(rename: ..)` and the other `std.Json` attributes are
  not visible. The schema has the Blood names and lists every field as required.
- **Docs** of the fields of an answer are not visible.
- A type with a hand-written `std.Json` is described by its fields, which may be wrong.
  `std.json.Value` and other types of the standard library are "anything".

## What it does not do

No path prefix, wildcards, streaming uploads, content negotiation or CSRF protection of its
own. An app that trusts cookies uses [`artery.web`](../artery-web/README.md).
Attributes on parameters are ignored by Blood.

A query string is read up to 1,000 values, and a body up to 1 MiB.

No events: `artery.http` already publishes each request, match and response.

## Tests

```sh
blood test packages/artery-controller
blood test --engine vm packages/artery-controller
blood lint packages/artery-controller
```
