# blog

A small blog API: users, posts, comments and tags in a SQLite file. One controller on
`artery.controller`, with `artery.orm` behind it.

```sh
export BLOG_TOKEN=pat_$(openssl rand -hex 24) BLOG_GUEST_TOKEN=pat_$(openssl rand -hex 24)
blood build artery.examples.blog.main -o blog && ./blog
```

The first start creates `blog.db`, two users (Ada and Gus) and six posts.
`BLOG_TOKEN` is Ada's personal access token and `BLOG_GUEST_TOKEN`, which is
optional, is Gus's. Only their hashes are stored, and each start replaces them with
what the environment says. `DATABASE` (default `blog.db`) and `PORT` (default
`3333`) can be set too.

## Try it

```sh
json="Content-Type: application/json" ada="Authorization: Bearer $BLOG_TOKEN" gus="Authorization: Bearer $BLOG_GUEST_TOKEN"
curl 'localhost:3333/posts?tag=artery'
```

```json
{"data":[{"slug":"demo-post-6","title":"Demo post 6","author":"Ada","tags":["artery"],"comments":0},{"slug":"demo-post-4","title":"Demo post 4","author":"Ada","tags":["artery"],"comments":0},{"slug":"demo-post-2","title":"Demo post 2","author":"Ada","tags":["artery"],"comments":0}],"page":1,"last_page":1,"total":3}
```

```sh
curl -H "$json" -H "$ada" -d '{"title":"Hello, Blood!","body":"First words.","tags":["blood","news"]}' localhost:3333/posts
curl localhost:3333/posts/hello-blood
curl -H "$json" -H "$gus" -d '{"body":"Good one."}' localhost:3333/posts/hello-blood/comments
curl -H "$json" -H "$ada" -X PUT -d '{"title":"Hello again","body":"Edited.","tags":["news"]}' localhost:3333/posts/hello-blood
```

The last one answers with the new title under the old slug:

```json
{"slug":"hello-blood","title":"Hello again","body":"Edited.","published":true,"author":"Ada","tags":["news"],"comments":[{"author":"Gus","body":"Good one."}],"created_at":1798024905662,"updated_at":1798024905694}
```

```sh
curl -i -H "$gus" -X DELETE localhost:3333/posts/hello-blood   # 403, it is Ada's
curl -i -H "$ada" -X DELETE localhost:3333/posts/hello-blood   # 204, soft deleted
curl -H "$ada" -X POST localhost:3333/posts/hello-blood/restore
curl -si localhost:3333/posts | grep -i -e x-cache -e x-trace-id
```

The same posts answer to GraphQL. The schema comes from the types and operations in
`graph.blood`:

```sh
curl -d '{"query":"{ posts(tag: \"blood\") { total data { title author { name } comments { body } } } }"}' localhost:3333/graphql
```

Open http://localhost:3333/graphql in a browser for a playground. To write, put
`{"Authorization": "Bearer pat_..."}` in its headers.

Open http://localhost:3333/docs for the documentation of the routes, where you can also try
them. It is written from `controller.blood`: the types, the rules and the doc comments.
`/openapi.json` is the same for a program.

Every answer has an `x-trace-id`. `/traces/<id>` lists what the modules did for
that request. For a `POST /posts`:

```sh
curl -H "$ada" localhost:3333/traces/<id>
```

```json
["context:bound","http:request","http:matched","orm:created","orm:attached","http:response","context:released"]
```

## What it is doing

Open http://localhost:3333/telescope: the requests, what failed, the slowest routes, and each
request with what the modules did for it. It is `artery.telescope.ui`, around the answer in
`main.blood`. `/health` is left out.

It is open to whoever is at this machine (`access: .Local`), which is only right because the
blog listens nowhere else. Behind a proxy, ask for a password or your sign-in instead: see
[its README](../../packages/artery-telescope-ui/README.md#who-may-see-it).

## Routes

| Route | Token | What it does |
| --- | --- | --- |
| `GET /health` | no | `ok` |
| `GET /posts?page=1&tag=blood` | no | Published posts, five a page, with author, tags and comment count |
| `GET /posts/:slug` | drafts only | One post with its comments |
| `POST /posts` | yes | `{title, body, tags?, published?}` |
| `PUT /posts/:slug` | author | Same body; replaces the tags too |
| `DELETE /posts/:slug` | author | Soft delete |
| `POST /posts/:slug/restore` | author | Brings it back |
| `POST /posts/:slug/comments` | yes | `{body}`, three a minute for each user |
| `GET /docs`, `GET /openapi.json` | no | The documentation of the routes above |
| `GET /graphql` | no | A playground for it |
| `POST /graphql` | to write, and for drafts | The posts as a GraphQL API |
| `GET /traces/:id` | yes | What one request did |
| `GET /telescope` | from this machine | The dashboard |

Errors are `{"errors": [{"message": "..."}]}`. 422 lists everything wrong with the request at
once, each with where it is:

```json
{"errors":[{"in":"body","field":"title","rule":"min","message":"must have at least 3 characters"},{"in":"body","field":"body","rule":"required","message":"is required"}]}
```

The others: 400 a body that is not JSON, 401 no or wrong token, 403 somebody else's post, 404,
405, 409 the slug is taken (soft deleted posts keep theirs), 415 a body of another type, 429
with `retry-after`, and 500 with the cause on stderr only.

## What to read

| File | What is in it |
| --- | --- |
| `models.blood` | Models, hooks, relations, migrations, seeder and factory |
| `controller.blood` | The routes: what each takes and answers, and the layer that does it |
| `posts.blood` | Queries, pagination, eager loading, the `Atomic` block |
| `graph.blood` | The GraphQL types, operations and field resolvers |
| `main.blood` | Settings, the other routes and the server |

## Modules

- `artery.orm`: models with `before_save` hooks, soft delete, timestamps,
  `has_many`, `belongs_to` and `many_to_many`, pagination, schema helpers, a
  seeder and a factory. The list takes six queries whatever the page holds.
- `artery.graphql`: the GraphQL API, with one query for each relation of a whole list.
- `artery.controller` and `artery.validate`: the routes, and the rules of what they take.
- `artery.authkit`: personal access tokens.
- `artery.cache`: the list of posts, dropped by tag on every write.
- `artery.limiter`: comments.
- `artery.app`: Telescope, for the traces.
- `artery.telescope.ui`: the dashboard at `/telescope`, and the record of each request.
- `artery.http`, `artery.server` and `artery.context`: routes, the server and one
  trace for each request.

## Changing a model

`create_table` builds its SQL from the struct, and `sql.migrate` refuses a
migration whose SQL changed. On an existing database, adding a field to `Post`
stops the server at startup. Before you do, write the old `CREATE TABLE` out as a
plain `sql.Migration` and add the change as a new one. While trying things out,
delete `blog.db` instead.

## Tests

```sh
blood test examples/blog   # in-memory SQLite, native engine
examples/blog/try.sh       # a real server over HTTP, from the workspace root
```

## What it leaves out

It is an example, not something to run in production. It answers one request at a
time and has no TLS. Tokens never expire, there is no sign-up or login by
password, and anyone with a token may read any trace. The cache, the rate limit
and the traces live in memory and are lost on restart. Posts, comments and tokens
have no foreign keys, because `sql.Table` does not declare them; only the pivot
table does.
