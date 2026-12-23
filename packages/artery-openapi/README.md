# artery.openapi

Turns a list of operations into an OpenAPI 3.1 document, and serves a page to read and try it.
It writes what you give it: it does not look at your router or your types to find operations.

## Usage

```blood
fn operations() -> Vec<artery.openapi.Operation> fails { std.json.Bad } {
    let post = std.json.Value.parse("{\"type\":\"object\",\"properties\":{\"title\":{\"type\":\"string\"}}}")?
    let slug = std.json.Value.parse("{\"type\":\"string\"}")?
    [
        artery.openapi.Operation {
            method: "GET",
            path: "/posts/:slug",
            id: "posts.get_post",
            summary: "One post",
            tag: "Posts",
            parameters: [artery.openapi.Parameter { name: "slug", location: .Path, schema: slug }],
            answers: [artery.openapi.Answer { status: 200, schema: .Some(post) }, artery.openapi.Answer { status: 404 }],
            security: ["token"],
        },
    ]
}

fn description() -> str fails { std.json.Bad, artery.openapi.Invalid } {
    let info = artery.openapi.Info { title: "Blog", version: "1.0.0" }
    artery.openapi.document(info, [artery.openapi.Scheme.bearer("token")], operations()?)?
}
```

Then answer two requests, one with the document and one with the page:

```blood
fn docs(path: str, document: str) -> Option<artery.http.HttpResponse> {
    let url = "/openapi.json"
    let ui: artery.openapi.Ui = .Scalar
    if path == url {
        return .Some(artery.http.HttpResponse.new().json_raw(document))
    }
    if path == "/docs" {
        return .Some(artery.http.HttpResponse.new()
            .header("content-security-policy", artery.openapi.content_security_policy(ui, url, []))
            .html(artery.openapi.docs_page(ui, url, "Blog API")))
    }
    .None
}
```

Build the document once, at the start, so that a mistake stops the app there and not at the
first visit. The page and the document are for anybody you answer: put them behind your own
check if the API is not public.

## The document

| You write | The document says |
| --- | --- |
| `/posts/:slug`, `/posts/:id.json` | `/posts/{slug}`, `/posts/{id}.json` |
| `/posts/:page?` | `/posts/{page}`, required, with a note that it may be left out |
| `/files/*path`, `/files/*` | `/files/{path}`, `/files/{wildcard}`, marked `x-artery-wildcard`, with a note |
| `$$defs` in a schema, at its root | `components/schemas`, with the references rewritten |
| `$$ref: "#"` or `"#/properties/.."` | The whole schema becomes a component, named by its `title` or the operation |
| A list in a query parameter | `explode: false`, which is `a,b`; with `repeated`, `explode: true`, which is `?tag=a&tag=b` |
| `security: ["a", "b"]`, `roles` | Either scheme, each listing the roles |

- A `{name}` of a path that you declare no parameter for is described as a string.
- Two different schemas with one name become `Post` and `Post2`. Equal ones are one, whatever
  the order of their keys. A name keeps letters, digits, `.`, `-` and `_`.
- Paths come in the order they first appear and components by name, so the same list always
  gives the same text.
- OpenAPI has no optional path parameter and no wildcard. A generated client will always send
  the first, and may escape the `/` of the second.
- `document` fails with `artery.openapi.Invalid`, and `message()` says why: the same method and
  path twice, an id twice, two paths that differ only in the names of their parameters, an
  unknown method or security scheme, a path parameter the path does not have, a reference
  that would lead nowhere.

It does not check that a schema is valid JSON Schema, and it does not follow `$id`.

## The pages

| `Ui` | Loads | Sends requests |
| --- | --- | --- |
| `Scalar`, the one we recommend | Scalar API Reference 1.87.1 | Yes |
| `Swagger` | Swagger UI 5.36.0 | Yes |
| `Redoc` | Redoc 3.3.0 | No, it only shows |
| `Elements` | Stoplight Elements 9.0.30 | Yes |

Each file comes from jsDelivr with its sha384 written here, so the browser refuses another
one. The page needs the network. Requests sent from a page go to your API, with whatever was
typed in it. No page keeps a token for the next visit.

### What is turned off

| Page | Off |
| --- | --- |
| Scalar | Telemetry, "Ask AI", MCP, developer tools (share, deploy), the link to its online client, its request proxy, keeping tokens |
| Swagger UI | The validator of `validator.swagger.io`, options from the query string, keeping tokens |
| Redoc | Telemetry, which is on by default, and the actions that open the page in ChatGPT or Claude |
| Elements | Keeping tokens in `localStorage`, which it does with no option to stop it |

### What still leaves the browser

- Every page asks `cdn.jsdelivr.net` for its files, which sees the address of the visitor.
  No referrer is sent.
- Redoc also loads its logo from `cdn.redoc.ly`, and has no option to stop it. Remove that
  host from the policy to block it.
- Links that somebody clicks, such as "Powered by".
- Images and other things your descriptions point to. The policy allows none from elsewhere.

### Content-Security-Policy

`content_security_policy(ui, document_url, api_origins)` allows the files of that page, the
inline script by its hash, and requests to your own origin, to that of `document_url` and to
`api_origins`. Name there the `servers` of your document that are on another origin. Scripts
need no `unsafe-inline` and no `unsafe-eval`. Styles need `unsafe-inline`.

Under it Redoc is refused one thing: it tries `Function` to see whether it may start a worker
for its search, and searches without one. The browser notes that refusal once.

### Known limits of the pages

- Elements cannot make an example of a schema that refers to itself. It shows "Maximum call
  stack size exceeded" where the example goes, and puts that text in the body it would send.
- A wildcard path is one parameter to every page, and a page may escape its `/`.

## Tests

```sh
blood test packages/artery-openapi
```
