# artery.mcp

Tools, their input schemas, and a transport-free [MCP](https://modelcontextprotocol.io) server.

A library that offers tools depends on this package alone, never on a model or an agent.
Depends on `artery.diagnostics` and Blood's `jsonrpc`.

## Files

| File | Contents |
| --- | --- |
| `schema.blood` | `Schema` JSON-Schema subset, `validate_schema`, `validate_args` |
| `json_schema.blood` | `Schema.to_json_schema`, the standard form |
| `registry.blood` | `ToolKind`, `ToolDef`, `ToolRequest`, `ToolRegistry`, `ToolError` |
| `toolset.blood` | `Toolset`, `ToolFailure` |
| `server.blood` | `McpServer`, `McpServerInfo`, `McpConfig`, `Caller` |
| `json.blood` | `parse_json_opt` |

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
It needs `artery.diagnostics.Events` and `std.sys.Clock` (to time calls).

### From an HTTP route

This package does not depend on `artery.http`. A route does the transport's part:

1. Authenticate the request and build the `Caller`. This server trusts what it is given.
2. Check the `Origin` header against your allowed origins and answer 403 otherwise. MCP requires
   it against DNS rebinding.
3. If there is an `MCP-Protocol-Version` header and
   `artery.mcp.is_supported_protocol_version` rejects it, answer 400.
4. For `POST`, pass the body to `handle`. `.Some(json)` is a 200 with
   `Content-Type: application/json`; `.None` is a 202 with no body.
5. Answer `GET` and `DELETE` with 405: there is no event stream and no session.

## Protocol

Versions **2025-11-25**, **2025-06-18**, **2025-03-26** and **2024-11-05**. `initialize` echoes
the client's version when it is one of these and offers 2025-11-25 otherwise.

The current MCP revision, **2026-07-28**, is **not** supported. It drops `initialize` for
per-request metadata and `server/discover`. This server answers `server/discover` with "method
not found", which lets a client that speaks both eras fall back.

Implemented: `initialize`, `notifications/initialized` (and every notification, ignored), `ping`,
`tools/list`, `tools/call`. Only the `tools` capability is declared, without `listChanged`.
No session is kept, so a request is not refused for arriving before `initialize`.

| Case | Answer |
| --- | --- |
| Not JSON | `-32700` |
| Not a request, `id: null`, empty or oversized batch, oversized body | `-32600` |
| Unknown method | `-32601` |
| Unknown tool, bad `params`, bad cursor | `-32602` |
| Arguments that fail the schema, `ToolFailure`, oversized output | a result with `isError: true` |

A result is one text block holding what the tool returned. `structuredContent` and
`outputSchema` are not sent.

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
There is no rate limiting or timeout here; MCP asks servers to rate limit, so do it in the route.

## Events

Published under the module name `mcp`.

| Event | When it fires | Fields |
| --- | --- | --- |
| `tool_called` | A tool ran, from the server or a `ToolRegistry`. | `tool`, `ok`; from the server `duration_ms`; from an agent `run_id` or `proposal_id` |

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
Lengths count bytes, not characters. A served tool's input must be an object.

Use `to_json_schema` to send a schema to a peer: `std.json.encode` writes `min_length`,
`max_length` and `"type":"any"`, which JSON Schema does not know.

## Tests

```sh
blood test packages/artery-mcp
blood test --engine vm packages/artery-mcp   # tests that record events are refused
```
