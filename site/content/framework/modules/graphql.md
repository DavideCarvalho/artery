## Usage

```blood
/// Something to read.
@derive(std.Json, artery.graphql.Type)
struct Post { id: i64, title: str, created_at: i64 }

@derive(std.Json, artery.graphql.Type)
struct Person { id: i64, name: str }

@derive(std.Json, artery.graphql.Type)
struct NewPost { title: str }

@derive(artery.graphql.Service)
service Blog {
    /// The newest posts.
    @artery.graphql.query fn posts() -> Vec<Post> fails { artery.Failure }
    @artery.graphql.mutation(roles: "editor") fn create_post(input: NewPost) -> Post fails { artery.Failure }
    @artery.graphql.field fn post_author(posts: Vec<Post>) -> Vec<Person> fails { artery.Failure }
}
```

Implement the service with a layer, as any other, and put it next to your controllers:

```blood
let router = artery.router([Users.endpoints(), Blog.endpoints()])?

router.dispatch_with(request) { ctx => Users.handle(ctx) ?? Blog.handle(ctx) ?? artery.not_found() }
```

It answers `POST /graphql`. For subscriptions, see below. `Blog.handle_as(ctx, viewer)` takes the `Viewer` your app signed in. Only a body that
says it is `application/json` is answered, so a form on another site cannot act for a person.
Without HTTP, or for other limits, use `Blog.graphql()`, `Blog.resolve` and `Api.execute`.

`examples/blog` serves one over HTTP with the ORM behind it.

## Subscriptions

Subscriptions are real time: a client asks to be told, and gets a result each time something
happens. A subscription is a method like the others, fed by `artery.broadcast`. This is a whole
program. `package.blood`:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.15.0", path: "packages/artery" } }
        Dep { name: "artery.broadcast", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.15.0", path: "packages/artery-broadcast" } }
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.15.0", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.graphql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.15.0", path: "packages/artery-graphql" } }
        Dep { name: "artery.http", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.15.0", path: "packages/artery-http" } }
        Dep { name: "artery.server", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.15.0", path: "packages/artery-server" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["artery.server", "http"], caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["artery.server", "http", "schedule"], caps: [.Clock] }
        Grant { via: ["artery.server", "http", "tls"], caps: [.Fs] }
        Grant { via: ["artery.server", "http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

`main.blood`:

```blood
namespace app

@derive(std.Json, artery.graphql.Type)
struct Comment { post_id: i64, text: str }

@derive(artery.graphql.Service)
service Board {
    @artery.graphql.query fn hello() -> str fails { artery.Failure }
    @artery.graphql.mutation fn add_comment(post_id: i64, text: str) -> Comment fails { artery.Failure }

    @artery.graphql.subscription(topic: "posts/:post_id")
    fn comment_added(post_id: i64, event: Option<str>) -> Option<Comment> fails { artery.Failure }
}

layer BoardController: Board needs { artery.broadcast.Broadcast, artery.diagnostics.Events } {
    fn hello() -> str fails { artery.Failure } { "hello" }

    fn add_comment(post_id: i64, text: str) -> Comment fails { artery.Failure } {
        let comment = Comment { post_id, text: text.clone() }
        let _ = artery.broadcast.publish("posts/$post_id", "", std.json.encode(comment))
        comment
    }

    fn comment_added(post_id: i64, event: Option<str>) -> Option<Comment> fails { artery.Failure } {
        // Run when somebody subscribes, and again for every event: put the permission here.
        if post_id <= 0 { fail artery.Failure.NotFound { message: "no such post" } }
        let .Some(sent) = event else { return .None }
        let comment: Option<Comment> = try std.json.decode<Comment>(sent)
        comment
    }
}

fn answer(ctx: artery.http.HttpContext) -> artery.http.HttpResponse
    needs { artery.broadcast.Broadcast, artery.diagnostics.Events } {
    let response = provide { BoardController } { Board.handle(ctx) }
    response ?? artery.http.HttpResponse.new().not_found("")
}

fn routes() -> artery.http.RouteTable {
    let router = artery.http.Router.new()
    let added = try artery.add_to(mut router, [Board.endpoints()])
    let committed = try router.commit()
    let table: Option<artery.http.RouteTable> = try router.table()
    assert added.is_ok() && committed.is_ok() && table.is_some()
    table ?? artery.http.RouteTable.new()
}

layer App: artery.server.Site needs { artery.broadcast.Broadcast, artery.diagnostics.Events } {
    let table: artery.http.RouteTable = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        table.dispatch_with(request) { ctx => answer(ctx) }.into_response()
    }
}

pub fn main() -> u8 needs { std.sys.Host } fails { std.sys.IoError } {
    let live = artery.server.Realtime.new(artery.broadcast.Rules.new())
    let memory = artery.broadcast.Config { start_id: artery.server.start_id() }
    provide { artery.broadcast.Broadcast.Memory(memory), artery.diagnostics.Events.Silent, artery.server.Sockets.Quiet } {
        provide { App } {
            artery.server.serve_live(3000, artery.server.Options {}, live, { port =>
                std.sys.Stdio.eprintln("http://127.0.0.1:$port/graphql")
            })?
        }
    }
    0
}
```

Run it, open the address in a browser, and in the playground run
`subscription { commentAdded(postId: "1") { text } }`. From another tab,
`mutation { addComment(postId: "1", text: "hi") { text } }`.

### What the method does

- `topic` names what it listens to. `:post_id` is the parameter of that name, and `:viewer` is
  the id of who is asking. A value with a `/` in it, or one that is no topic, is refused.
- The last parameter is `event: Option<str>`, and it returns an `Option`. It is called with
  `.None` when somebody asks to listen, so it must change nothing then, and with what was
  published for each event. `.None` sends nothing.
- `authorized` and `roles` work as on a query.

### Who is asking

The server keeps no decision. For each message, event and check it runs your app again with the
request that opened the connection, so your code reads the session or token again and builds
the service for that person. So:

- Permissions are checked when subscribing and again for every event.
- Signing out ends it: if the connection is no longer the same person, the subscription ends.
  Quiet ones are checked every 30 seconds.
- A failure `NotFound`, `Forbidden` or `Unauthorized` ends the subscription. To skip one event,
  return `.None`. Other failures are sent with that result and it goes on.
- If your app answers such a request with something that is not GraphQL (a 401 of your own),
  the connection is closed. A 429 or 503 only loses that event, so a rate limiter in front
  counts events as requests.

A browser sends its cookies with the WebSocket. Another client says who it is with an
`Authorization` header or, for a WebSocket, `authorization` in the `connection_init` payload.

### The protocols

`POST /graphql` and `GET /graphql` on the same path:

- WebSocket, subprotocol `graphql-transport-ws` (the npm package `graphql-ws`). Queries and
  mutations work over it too.
- Server-sent events, `graphql-sse` in distinct connections mode (`Accept: text/event-stream`).
  A `GET` may not run a mutation. The single connection mode is not there.
- A browser's plain `GET` gets the playground.

`Board.endpoints()` adds the `GET` route when the service has a subscription; remove a route of
your own on `GET /graphql`. An app that picks by route name has two: `graphql.answer` and
`graphql.listen`.

### The server, and limits

The server must be `artery.server.serve_live`, or `serve_live_many` with `"/graphql"` in
`Realtime.socket_paths`. Every subscription is resolved on the thread that keeps the
connections, one after another: a slow method holds back all of them. With
`artery.broadcast.redis`, an event published on one server reaches subscribers on the others.

| Bound | Value |
|---|---|
| Subscriptions on one WebSocket | 32, and 64 KB of queries |
| WebSockets, event streams | `Realtime.max_sockets`, `max_streams`: 1,000 each |
| `connection_init` must arrive within | 10 seconds |
| A client that does not read | dropped past `socket.max_queue` or `stream_queue` |
| Depth, cost and items of a document | as for a query |

Delivery is at most once: nothing is replayed to a client that reconnects. It should subscribe
and then read what it has with a query. Over plain `serve` or `serve_many`, subscriptions do not
work. An app made by `artery new` is not wired for them.

## From Blood to GraphQL

| Blood | GraphQL |
| --- | --- |
| `created_at`, `create_post` | `createdAt`, `createPost` |
| `str`, `bool`, `i32`, `f64` | `String!`, `Boolean!`, `Int!`, `Float!` |
| `i64`, `u64` | `Int64!`, a scalar, because `Int` has 32 bits |
| `id`, `author_id`, `tag_ids` | `ID!`, whatever their type. They turn back into numbers on the way in |
| `Option<T>`, `Vec<T>` | the type without `!`, a list |
| `enum Stage { Draft, InReview }` | `DRAFT`, `IN_REVIEW` |
| A struct an operation takes | An input type, with `Input` at the end of its name |
| Doc comments | Descriptions |

`@artery.graphql.Type(..)` takes `name` on a type, and `name`, `hide`, `id` and `deprecated` on
a field. Operations take `name`, `deprecated`, `authorized` and `roles`.

Check the result in a test: `assert Blog.graphql().check().is_empty()`. Print it with
`Blog.graphql().schema.to_sdl()`.

## Fields without N+1

A field operation receives **all** the parents of a list at once and returns one answer for
each, in order. A page of posts with their authors is two calls, whatever its size. With the
ORM, load the relation for the whole list:

```blood
fn post_author(posts: Vec<Post>) -> Vec<Person> { .. Post.author().load(posts)? .. }
```

That is what DataLoader's batching is for, without a loader to set up. Its other half is
remembering: the author of the posts and the author of their comments are two fields, and
may be the same people. A `Loader` in the layer keeps what one request read, so that the
second field asks only for who is new:

```blood
let missing = people.with({ l => l.missing(ids) })
let rows = read_people(missing)?
people.with({ mut l => l.remember(missing, rows) })
people.with({ l => l.answers(ids) })
```

Make it with `shared_loader` in the state of a layer you provide for each request, never in
one that lives longer: it knows nothing of permissions or of changes made elsewhere.

`post_author` answers `author` of `Post`; use `name` when the operation is called something else.

## Failures and permissions

An operation fails with `artery.Failure`, as in a controller, so `Post.find_or_fail(id)?` works
here too: `NotFound` becomes the code `NOT_FOUND`. For a code of your own, fail with
`artery.graphql.Failure { message, code }` instead. The text goes to the client, and the derive refuses every other failure, so an internal error cannot leak by accident: decide
what the client may hear where you know it.

`authorized: true` needs a `Viewer` with an `id`, and `roles: "editor, admin"` one of the roles.
A failed field is `null`, and its error names every place it was for.

## Playground

`playground("/graphql")` is a page with GraphiQL: an editor that completes from your schema,
its documentation, variables and headers. Answer `GET` with it where you want one:

```blood
artery.http.HttpResponse.new()
    .header("content-type", "text/html; charset=utf-8")
    .send(artery.graphql.playground("/graphql"))
```

It is seldom for production. The page loads GraphiQL from jsDelivr in fixed versions and
checks each file against its hash, so it needs the network.

## Limits

A query is refused before anything runs when it is too deep (20) or too costly (10,000). A
response with more than `max_items` (100,000) list items is cut with an error, since the size
of a list without `first` or `limit` is only known once it is there. Set
`api.schema.introspection = false` to hide the schema.

## Deliberately left out

Interfaces and unions from derives, custom scalars from derives, persisted
queries, file uploads and an SDL parser. Fields run one after the other.

Checked against `graphql-js` 16: it accepts the introspection, finds it equal to the SDL, and
agreed on 18 sample queries, valid and not.

# The language on its own

Everything below also works with a schema built by hand.

| Area | Functions |
|---|---|
| Parsing | `parse(source)`, `parse_with(source, ParseOptions)`, `parse_value(source)`, `lex(source, max_tokens)`, `is_name(s)`, `Document.operation_index(name)` |
| Syntax tree | `Document`, `Operation`, `Fragment`, `Selection`, `Field`, `Literal`, `TypeRef`; `Field.response_key`, `Literal.to_str`, `TypeRef.{named, list, non_null, required, required_list, name, to_str, is_non_null, is_list}` |
| Schema | `Schema.{new, add, add_directive, validate, to_sdl, field, possible_types, root_name, has_type, is_leaf, is_composite, is_input_type, is_output_type}` |
| Validation | `validate(schema, document, ValidateOptions) -> Vec<GraphqlError>` |
| Coercion | `coerce_variables`, `coerce_arguments`, `coerce_literal`, `coerce_output`, `find_value`; values are `GqlValue` |
| Introspection | `introspect(schema) -> std.json.Value`; `schema.introspection = false` turns it off |
| Errors | `GraphqlError.{new, at, to_json}`, `error_response(errors)`, `SyntaxError.to_graphql_error` |

### Limits in full

| Option | Default | Bounds |
|---|---|---|
| `ParseOptions.max_source_bytes` | 200,000 | size of a document |
| `ParseOptions.max_tokens` | 15,000 | tokens |
| `ParseOptions.max_depth` | 64 (at most 256) | nesting of selections, values and list types |
| `ValidateOptions.max_depth` | 20 (at most 128) | field nesting with fragments expanded |
| `ValidateOptions.max_complexity` | 10,000 | see below |
| `ValidateOptions.max_definitions` | 200 | operations plus fragments |
| `ValidateOptions.max_merge_work` | 200,000 | work of the overlapping-fields rule |
| `ValidateOptions.max_errors` | 100 | errors returned |

Complexity: each field costs 1. A field given `first` or `limit` (in the document, or by the
argument's default) multiplies its own cost and everything under it by that number. This
applies whether or not the field's type is a list, so `users(first: 50) { edges { node } }`
counts 50 times. A variable is sized from `ValidateOptions.variables`, then from its declared
default, then as `default_list_size` (100). A field without either argument counts once, and
arguments with other names (`last`, `pageSize`) do not count.

Fragments are never expanded to check them: cycles, depth, complexity and field merging cost
time in proportion to the document. Document names are looked up in `std.Map`, which is
unseeded; the token limit bounds what colliding names can cost.

Error messages name the document's own fields, types and variables. They never include a
variable's value or a literal.

## Spec coverage

Validation covers section 5 for executable documents: operation names, the lone anonymous
operation, single subscription root, field existence, field merging, leaf selections, argument
names, uniqueness and requirements, fragment names, targets, type conditions, use, cycles and
possible spreads, values, input object fields, directives, and variables (unique, input types,
defined, used, allowed where they stand).

`Schema.validate` checks names, duplicates, roots, references, input against output types,
non-null wrapping, non-empty types, union members, interface implementation, default values,
directive definitions and non-null input cycles.

Differences and omissions:

- Only executable documents are parsed. Type system definitions and extensions are syntax
  errors, and there is no SDL parser.
- `@oneOf` and other additions after October 2021 are not there, `\u{...}` escapes included.
  Surrogate pairs in `\uXXXX` escapes are combined; a lone surrogate is refused.
- Any Unicode character is accepted in strings and comments, including those above U+FFFF.
- An `Int` variable must be written as an integer: `1.0` and `1e2` are refused.
- A custom scalar accepts any value on input and output; its owner must check it.
- A document with a fragment cycle reports no depth, complexity or merging errors, and one that
  is too deep reports no merging errors. They appear once the first problem is fixed.

## Tests

```sh
blood test packages/artery-graphql
blood test --engine vm packages/artery-graphql
blood lint packages/artery-graphql
```

## Module layout

Package `artery-graphql` (implementation in `.blood`, `api.blood`, `ast.blood`, `coerce.blood`, `derive.blood`, `errors.blood`, `execute.blood`, `handle.blood`, `introspection.blood`, `lexer.blood`, `loader.blood`, `meta.blood`, `overlap.blood`, `parser.blood`, `playground.blood`, `schema.blood`, `schema_validate.blood`, `sdl.blood`, `transport.blood`, `types.blood`, `validate.blood`; tests in `attack_tests.blood`, `coerce_tests.blood`, `derive_tests.blood`, `errors_tests.blood`, `execute_tests.blood`, `fixtures_tests.blood`, `fuzz_tests.blood`, `handle_tests.blood`, `introspection_tests.blood`, `loader_tests.blood`, `parser_tests.blood`, `playground_tests.blood`, `readme_tests.blood`, `schema_tests.blood`, `sdl_tests.blood`, `subscribe_tests.blood`, `validate_tests.blood`).
