## Choose what to expose

Nothing is exposed until you list it. The lists can differ: what an agent may read need not
be in your REST API.

```blood
let exposed: Vec<artery.mcp.Toolset> = [artery.payments.payments_tools(), artery.flags.flags_tools()]
let gate = artery.mcp.ToolGate.new(exposed)
```

One function of yours passes a call to the library, with the store it needs:

```blood
fn library(stores: Stores, tool: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure> {
    if artery.payments.payments_tools().has(tool.name) {
        artery.payments.call_payments_tool(stores.billing, tool)
    } else {
        artery.flags.call_flags_tool(stores.ruleset, tool)
    }
}
```

## GraphQL

```blood
let api = Blog.graphql()                       // or artery.graphql.Api.new()
artery.api.add_to_graphql(mut api, exposed)

let answer = api.execute(request, options) { op, input =>
    artery.api.resolve(gate, op, input, caller, { tool => library(stores, tool) }) ?? (try Blog.resolve(op, input))
}
```

Each library is one field next to yours:

```graphql
{
  posts { title }
  payments { listPayments(status: "paid", limit: 10) { total items { id amount currency } } }
}
```

Types carry the name of their library (`PaymentsPayment`), so they do not clash with yours.
Test it with `assert api.check().is_empty()`.

## REST

```blood
if artery.api.answer_rest(gate, exposed, "/api", request, caller, { tool => library(stores, tool) }) is .Some(response) {
    return response
}
```

| Request | Answer |
| --- | --- |
| `GET /api/payments/list_payments?status=paid&limit=10` | The tool's JSON |
| `GET /api/openapi.json` | OpenAPI 3.1 for what this caller may call |

| Status | When |
| --- | --- |
| 400 | An argument is missing, unknown or of the wrong type |
| 401 | The caller has no id |
| 404 | There is no such tool, or this caller may not know there is |
| 422 | The library could not answer, for instance because the id does not exist |

The document is written by [`artery.openapi`](/docs/modules/openapi/). To put your own
operations in the same one, and to serve a page that reads it:

```blood
let all = artery.api.operations(gate, exposed, "/api", caller)
all.push(artery.openapi.Operation { method: "GET", path: "/posts", id: "posts.list_posts" })
let info = artery.openapi.Info { title: "Shop", version: "1" }
let document = artery.openapi.document(info, artery.api.security_schemes(), all)?
let page = artery.openapi.docs_page(.Scalar, "/openapi.json", "Shop")
```

Lists in the query string are `a,b`. Answers are sent with `cache-control: no-store`,
because they depend on who asks.

## MCP

`artery.mcp.McpServer.new(info, exposed)` serves the same list to agents.

## Who may ask

You authenticate; `caller` says who it is and with which roles. Every library has a role of
its own, such as `payments:read`. REST, GraphQL and MCP go through the same `ToolGate`, so
the roles, the checks on arguments and answers, the size limit and the masking of private
data are the same in all of them.

GraphQL shows the names of the fields to anybody who can read the schema, and refuses to
answer them. Set `api.schema.introspection = false` if the names should not show either.

## Deliberately left out

- **Writes.** Actions such as a refund need confirmation and an audit trail, so only read
  tools are served. An action never appears here, even when a gate allows actions.
- Rate limiting: do it in the route, for instance with `artery.limiter`.
- CORS headers. For a page that reads the document, see `artery.openapi.docs_page`.
- GraphQL for tools that do not declare what they answer. REST serves those too.

## Tests

```sh
blood test packages/artery-api
```

## Module layout

Package `artery-api` (implementation in `graphql.blood`, `rest.blood`; tests in `api_tests.blood`, `authz_tests.blood`, `config_tests.blood`, `crypto_tests.blood`, `derived_tests.blood`, `durable_tests.blood`, `flags_tests.blood`, `media_tests.blood`, `openapi_tests.blood`, `payments_tests.blood`, `telescope_tests.blood`, `together_tests.blood`).
