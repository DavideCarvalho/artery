# artery.mcp

Tools, their input schemas, and a transport-free [MCP](https://modelcontextprotocol.io) server.

A library that offers tools depends on this package alone, never on a model or an agent.
Depends on `artery.diagnostics`, `artery.validate` and Blood's `jsonrpc`.

## Files

| File | Contents |
| --- | --- |
| `schema.blood` | `Schema` JSON-Schema subset, `validate_schema`, `validate_args` |
| `json_schema.blood` | `Schema.to_json_schema`, the standard form |
| `registry.blood` | `ToolKind`, `ToolDef`, `ToolRequest`, `ToolRegistry`, `ToolError` |
| `toolset.blood` | `Toolset`, `ToolFailure` |
| `tools.blood`, `derive.blood` | `@derive(artery.mcp.Tools)`, `read`, `action`, `served` |
| `arguments.blood` | What library tools repeat: declaration, arguments, paging |
| `server.blood` | `McpServer`, `McpServerInfo`, `McpConfig`, `Caller`, the protocol revisions |
| `http.blood` | `McpServer.handle_http`, `McpHttpRequest`, `McpHttpReply`, `is_allowed_origin` |
| `json.blood` | `parse_json_opt` |

## Tools from a service

```blood
@derive(artery.validate.Input)
struct City {
    /// Which city.
    @artery.validate.Input(min: 2, max: 40, trim: true) name: str
}

@derive(artery.validate.Input)
struct Umbrella { @artery.validate.Input(one_of: "red,black") colour: str }

@derive(std.Json)
struct Forecast { rain: bool }

@derive(std.Json)
struct Order { colour: str, buyer: str }

@derive(artery.mcp.Tools)
service Weather {
    /// The weather in a city, now.
    @artery.mcp.read fn weather(input: City) -> Forecast fails { artery.mcp.ToolFailure }
    /// Order an umbrella. A person has to approve it.
    @artery.mcp.action(roles: "customer") fn order(input: Umbrella, request: artery.mcp.ToolRequest) -> Order
}

layer Weather.Fixed(): Weather {
    fn weather(input: City) -> Forecast fails { artery.mcp.ToolFailure } {
        if input.name == "Atlantis" { fail artery.mcp.ToolFailure.new("no such city") }
        Forecast { rain: true }
    }
    fn order(input: Umbrella, request: artery.mcp.ToolRequest) -> Order {
        Order { colour: input.colour.clone(), buyer: request.actor_id.clone() }
    }
}
```

This writes `Weather.tools() -> Vec<ToolDef>` and
`Weather.call(request) -> Result<str, str>`, which `artery.agent.run_agent`, `generate_text` and
`ToolRegistry.call` take.

- A marked operation takes at most one input, a struct that derives `artery.validate.Input`, and
  may also take the `artery.mcp.ToolRequest`: `actor_id`, `roles` and `tenant_ref` say who asks.
  A server fills them from its `Caller`, an agent run from its actor; a direct registry call
  leaves them empty.
- It answers any `std.Json` type and may fail with `artery.mcp.ToolFailure` only. An answer that
  is an object is declared as the tool's `output`.
- Its doc comment is the description and is required. Keys: `name`, `roles` (`"admin,support"`)
  and `confirm`. An `action` is always confirmed.
- The input's rules become the schema the model sees. The input is read with the same rules,
  `check` function included, and every problem is said at once, without the values.
- The descriptions of answers do not see `std.Json` attributes (`rename`, `rename_all`,
  `omit_empty`, `raw`). Do not use them on a tool's answer: an MCP server refuses an answer that
  does not fit what was declared.

An MCP server takes the same service. `Toolset.unprefixed` keeps the names as they are, and
`served` turns the failure's text into a `ToolFailure`:

```blood
fn answer_mcp(body: str, caller: artery.mcp.Caller) -> Option<str>
    needs { Weather, artery.diagnostics.Events } fails { artery.mcp.ToolError } {
    let server = artery.mcp.McpServer.new(
        artery.mcp.McpServerInfo { name: "weather", version: "1.0.0" },
        [artery.mcp.Toolset.unprefixed("Weather", Weather.tools())],
    )?
    server.handle(body, caller, { request => artery.mcp.served(Weather.call(request)) })
}
```

As for every server here, `order` is only served with `allow_actions`.

## Offering tools from a library

A library exposes two functions. `artery.config` (`tools.blood`) is the example to copy.

```blood
pub fn notes_tools() -> artery.mcp.Toolset {
    artery.mcp.Toolset {
        lib: "notes",
        title: "Notes",
        tools: [artery.mcp.ToolDef.read("count", "How many notes there are.", artery.mcp.Schema.object()).with_roles(["notes:read"])],
    }
}

pub fn call_notes_tool(
    notes: Vec<str>,
    request: artery.mcp.ToolRequest,
) -> Result<str, artery.mcp.ToolFailure> {
    match request.name {
        "notes_count" => .Ok("{\"count\":${notes.len()}}")
        _ => .Err(artery.mcp.ToolFailure.new("unknown notes tool"))
    }
}
```

- Add `needs { artery.diagnostics.Events }` to `call_<lib>_tool` when answering publishes
  something; the closure given to `handle` can call it either way. Lint refuses it otherwise.
- A tool is declared without the prefix and called `<lib>_<tool>` on the wire, which is what
  `ToolRequest.name` holds.
- Give every tool `roles`. A tool with none is open to every caller.
- Read `request.input`, which passed the schema. Keep secrets out of the output.

`arguments.blood` has what toolsets repeat:

```blood
read_tool(name, description, input: Schema, role) -> ToolDef
closed_input(properties: Vec<(str, Schema)>, required: Vec<str>) -> Schema
text_argument(input, name) -> Option<str>      // "" counts as absent
number_argument(input, name) -> Option<u64>
flag_argument(input, name) -> Option<bool>
tool_failure(message) -> Result<str, ToolFailure>
page_schema() / limit_schema() -> Schema
page_of(input, total) -> Page                  // { start, end, page, size, next }
write_paging(mut w, page, total)               // the `next` and `total` fields
mask_emails(text) -> str                       // "ana@x.com" -> "***@x.com"
```

## Serving them

```blood
let server = artery.mcp.McpServer.new(
    artery.mcp.McpServerInfo { name: "shop", version: "1.0.0" },
    [artery.config.config_tools(), notes_tools()],
)?

let caller = artery.mcp.Caller { id: "ana", roles: ["config:read", "notes:read"] }
let reply: Option<str> = server.handle(body, caller, { request =>
    if artery.config.config_tools().has(request.name) {
        artery.config.call_config_tool(store, request)
    } else {
        call_notes_tool(notes, request)
    }
})
```

`handle` takes one message or batch and returns the reply, or `.None` when nothing is owed.
It needs `artery.diagnostics.Events`.

### From an HTTP route

This package does not depend on `artery.http`. `handle_http` applies the rules of the
Streamable HTTP transport to plain strings, so a route only copies them in and the reply
out. This is the route of `examples/config-server`:

```blood
/// The MCP endpoint: the request's strings in, the reply's out.
fn serve_mcp(
    settings: Settings,
    mcp: artery.mcp.McpServer,
    store: artery.config.sql.SqlStore,
    request: artery.http.HttpRequest,
) -> artery.http.HttpResponse
    needs { sql.Db, std.sys.Stdio, artery.diagnostics.Events } {
    let call = artery.mcp.McpHttpRequest {
        method: request.method(),
        body: request.raw() ?? "",
        origin: request.header("origin"),
        accept: request.header("accept"),
        content_type: request.header("content-type"),
        protocol_version: request.header("mcp-protocol-version"),
        mcp_method: request.header("mcp-method"),
        mcp_name: request.header("mcp-name"),
    }
    let caller = artery.mcp.Caller { id: "api", roles: [artery.config.CONFIG_READ.clone()] }
    let reply = mcp.handle_http(call, settings.origins, caller, { asked => config_tool(store, asked) })
    let response = artery.http.HttpResponse.new().status(reply.status)
    if !reply.allow.is_empty() {
        response = response.header("allow", reply.allow)
    }
    if reply.content_type.is_empty() {
        response
    } else {
        response.header("content-type", reply.content_type).send(reply.body)
    }
}
```

Register it for every method (`artery.http.Route.any("/mcp", ..)`). Before it, the route:

1. Refuses a browser origin it does not know with `artery.mcp.is_allowed_origin`, so such a
   page is told nothing, not even that it lacks a token. `handle_http` checks it again.
2. Authenticates and answers 401 itself. This server trusts the `Caller` it is given.

Serve HTTP on this machine only, or behind a proxy with TLS. `handle_http` answers:

| Case | Status |
| --- | --- |
| A reply | 200 |
| A notification | 202, no body |
| Not JSON, not JSON-RPC, a header that does not match, a missing `_meta` field, an unknown revision | 400 |
| An `Origin` not allowed | 403 |
| An unknown method, in a 2026-07-28 request | 404 |
| Any method but `POST` | 405 with `Allow: POST` |
| `Accept` without `application/json` | 406 |
| A body over `max_body_bytes` | 413 |
| `Content-Type` other than `application/json` | 415 |

The checks of `Content-Type`, `Accept` and size are this server's own, not the specification's.

## Protocol

| Revision | How a client opens |
| --- | --- |
| **2026-07-28** | No handshake: each request names the revision in `params._meta` |
| **2025-11-25**, **2025-06-18**, **2025-03-26**, **2024-11-05** | `initialize` |

Both are served at once, and no session is kept. A request whose `params._meta` holds
`io.modelcontextprotocol/protocolVersion` follows 2026-07-28; any other follows the
handshake rules. `initialize` echoes the client's version when it is a handshake one and
offers 2025-11-25 otherwise.

**2026-07-28** serves `server/discover`, `tools/list` and `tools/call`. Each request needs
the version and `io.modelcontextprotocol/clientCapabilities` in `_meta`. Each result has
`resultType` and the server's info; discovery and the tool list also have `ttlMs: 0` and
`cacheScope: "private"`. Over HTTP, `MCP-Protocol-Version`, `Mcp-Method` and, for a call,
`Mcp-Name` must repeat what the body says.

**The handshake revisions** serve `initialize`, `ping`, `tools/list`, `tools/call`, and
ignore notifications. A request is not refused for arriving before `initialize`.

| Case | Answer |
| --- | --- |
| Not JSON | `-32700` |
| Not a request, `id: null`, empty or oversized batch, oversized body | `-32600` |
| Unknown method (`initialize` and `ping` too, in 2026-07-28) | `-32601` |
| Unknown tool, bad `params` or `_meta`, bad cursor | `-32602` |
| A header that does not match the body | `-32020` |
| A revision not served | `-32022`, with `supported` and `requested` |
| Arguments that fail the schema, `ToolFailure`, oversized output | a result with `isError: true` |

A result is one text block holding what the tool returned. A tool that declares its output
(`ToolDef.with_output`) also sends it as `structuredContent`, checked against that schema: an
answer that does not fit becomes an error. Only the `tools` capability is
declared, without `listChanged`.

### Not supported

- Event streams: `subscriptions/listen`, progress and log notifications, `GET`, resuming.
- Sessions (`Mcp-Session-Id`), which the handshake revisions make optional.
- The stdio transport, and the HTTP+SSE transport of 2024-11-05.
- Resources, prompts, completion, tasks, extensions, input requests from the server.
- `x-mcp-header`.
- MCP's OAuth authorization. The host authenticates however it likes.
- Rate limiting, which MCP requires of servers: do it in the route.

## Who may call what

A tool is listed and callable when it is enabled, the caller has one of its `roles` (or it has
none), and it is not an action. A hidden tool gets the same answer as one that does not exist.

`Action` and `confirm` tools are **not served** unless `McpConfig.allow_actions` is set, because
this server cannot ask a person to confirm. With it, they run as soon as the client calls them;
the confirmation is the client's job. They are annotated `destructiveHint: true`.

## Limits

`McpServer.with_config(McpConfig { .. })`:

| Field | Default | |
| --- | --- | --- |
| `max_body_bytes` | 262144 | checked before parsing |
| `max_output_bytes` | 262144 | per tool result; replaced by an error, never cut |
| `page_size` | 50 | tools per `tools/list` page |
| `max_batch_len` | 16 | messages per batch |
| `allow_actions` | false | |

A batch can therefore answer with up to `max_batch_len` results of `max_output_bytes` each.
There is no rate limiting or timeout here.

## Events

Published under the module name `mcp`.

| Event | When it fires | Fields |
| --- | --- | --- |
| `tool_called` | A tool ran, from the server or a `ToolRegistry`. | `tool`, `ok`; from an agent `run_id` or `proposal_id` |

Arguments, outputs, error messages, caller ids and tokens are never published. A refused call
(unknown tool, invalid arguments) publishes nothing.

## Registry

```blood
ToolDef.read / ToolDef.action(name, description, input) -> ToolDef
ToolDef.with_roles / with_enabled / with_confirm
ToolRegistry.new() / register(..) fails { ToolError } / unregister / has / get / len / all / definitions
ToolRegistry.call(name, args, exec: (ToolRequest) -> Result<str, str>) -> Result<str, str>
ToolRegistry.call_from(name, args, exec, origin: CallOrigin)
normalize_tool_output(output) -> str
ToolError: DuplicateTool | InvalidName | InvalidSchema
```

To give an agent a library's tools, register `toolset.definitions()`, which carry the wire names.

## Schema

Types `object`, `array`, `string`, `number`, `integer`, `boolean`, `null` and `any`, with
`properties`, `required`, `additionalProperties`, `items`, `enum`, numeric and length bounds.
Lengths count characters. A served tool's input must be an object.

Use `to_json_schema` to send a schema to a peer: `std.json.encode` writes `min_length`,
`max_length` and `"type":"any"`, which JSON Schema does not know.

`Schema.of<T>()` is the schema of a type that derives `artery.validate.Input`, with its limits,
formats, defaults and `$defs` for types that repeat or hold themselves.
`Schema.from_json_schema(value)` reads a JSON Schema; keywords outside the subset are kept in
`keywords` and written out again, but `validate_schema` does not check them. A custom `check`
function has no schema: only reading the input applies it.

```blood
@derive(artery.validate.Input)
struct Node { name: str, children: Vec<Node> = [] }

fn tree_schema() -> str { artery.mcp.Schema.of<Node>().to_json_schema() }
```

## Tests

```sh
blood test packages/artery-mcp
blood test --engine vm packages/artery-mcp   # tests that record events are refused
```
