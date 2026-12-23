# artery.ai

What it takes to talk to a model: messages, conversations, the `Model` service, history trimming
and structured output. No loop and no tool execution; that is `artery.agent`.

Ported from `agora-agent/packages/adonis/src` (`types.ts` and the history and structured-output
helpers). Depends on `artery.diagnostics` and, for `Schema`, `ValidationIssue` and `ToolDef`,
on `artery.mcp`.

## Files

| File | Contents |
| --- | --- |
| `types.blood` | `Role`, `Message`, `MessageUsage`, `ToolCall`, `ToolResult`, `Conversation` |
| `model.blood` | `Model`, `Model.Scripted`, `ModelScript`, `ModelRequest`, `ModelTurn`, `AiError` |
| `history.blood` | `HistoryWindow`, dangling-call repair, tool-call settlement |
| `structured.blood` | JSON extraction, repair instruction, default prompt |

## Public API

```blood
AiError: Model | Unreachable | Timeout | Status { status: u16 } | BadAnswer
error_message(AiError) -> str

Role: System | User | Assistant | Tool
MessageUsage.new(input_tokens, output_tokens)
ToolCall.new(id, name, arguments)
ToolResult.ok(tool_call_id, name, output) / failed(tool_call_id, name, error)
Message.system / user / assistant(content)
Message.assistant_with_calls(content, calls) / tool_result(tool_call_id, name, output)
Conversation.new() / push / user / assistant / system / tool_result / len / is_empty / last

ModelRequest { system, messages, tools: Vec<artery.mcp.ToolDef>, output_schema, purpose }
ModelRequest.chat(system, messages, tools) / structured(system, messages, schema)
ModelTurn.new(text) / with_usage / with_calls / with_structured

pub service Model {
    fn name() -> str
    fn complete(request: ModelRequest) -> ModelTurn fails { AiError }
}
pub service ModelScript { push(turn) / requests() / remaining() }
pub layer Model.Scripted(turns: Vec<ModelTurn>): Model, ModelScript

estimate_message_tokens(message) -> u64
HistoryWindow { max_messages = 40, max_tokens = 0, keep_system = true }
HistoryWindow.select(w, messages) -> HistorySelection
ToolCallStatus: Executed | AutoExecuted | Failed | Rejected | Expired
ToolCallOutcome.new(call_id, status)
dangling_tool_call_ids(messages) -> Vec<str>
settle_dangling_tool_calls(messages, outcomes) -> Vec<Message>
UNFINISHED_TOOL_CALL / DECLINED_TOOL_CALL / EXPIRED_TOOL_CALL

DEFAULT_STRUCTURED_OUTPUT_INSTRUCTION
StructuredOutputFailure { issues, text, attempts }
extract_json(text) -> Option<std.json.Value>
repair_instruction(instruction, issues: Vec<artery.mcp.ValidationIssue>) -> str
```

## Behaviour notes

- **History**: `max_messages` and `max_tokens` both apply; whichever drops more wins; the newest
  message is always kept; leading system messages stay pinned outside the budget. A kept tail never
  starts on a tool message. `settle_dangling_tool_calls` fills missing results from known outcomes.
- **Structured output**: `extract_json` also reads fenced code blocks and JSON inside prose. The
  restate-and-repair loop itself is in `artery.agent`.
- A provider must send schemas with `Schema.to_json_schema`.

This package publishes no events.

## Testing with a scripted model

`Model.Scripted` answers the turns you queue, in order, and records every request. With no turn
left it fails `AiError.Model`; that request is recorded too. `ModelScript` reads what it saw.

```blood
test "a scripted model answers in order and remembers what it was asked" {
    provide { artery.ai.Model.Scripted([artery.ai.ModelTurn.new("hello")]) } {
        let request = artery.ai.ModelRequest.chat("be brief", [artery.ai.Message.user("hi")], [])
        let turn = artery.ai.Model.complete(request)?
        assert turn.text == "hello"
        assert artery.ai.ModelScript.requests()[0].system == "be brief"
        assert artery.ai.ModelScript.remaining() == 0
    }
}
```

## Writing a provider

**No provider for a real model is shipped.** You write one: a layer of `artery.ai.Model` that
declares what it needs. This one speaks text only, to an API in the shape of chat completions.

A real API is reached over `https`, and the TLS of Blood's `http` is early and unaudited: its own
documentation says not to use it in production. Decide that before you send a key through it.

```blood
/// `artery.ai.Model` over an HTTP chat API.
pub layer ChatModel(url: str, model: str, key: str): artery.ai.Model needs { http.Client } {
    fn name() -> str {
        "chat-api/$model"
    }
    fn complete(request: artery.ai.ModelRequest) -> artery.ai.ModelTurn fails { artery.ai.AiError } {
        chat(url, model, key, request)?
    }
}

/// One call. A plain function, so a layer that serves two models can call it for each.
pub fn chat(url: str, model: str, key: str, request: artery.ai.ModelRequest) -> artery.ai.ModelTurn
    needs { http.Client } fails { artery.ai.AiError } {
    let response = send(url, key, body_of(model, request))?
    if response.status < 200 || response.status >= 300 {
        fail artery.ai.AiError.Status { status: response.status }
    }
    read_turn(response.body)?
}

fn body_of(model: str, request: artery.ai.ModelRequest) -> str {
    let w = std.json.Writer.new()
    w.begin_object()
    w.field_str("model", model)
    w.key("messages")
    w.begin_array()
    write_message(mut w, "system", request.system)
    for message in request.messages {
        let role = match message.role {
            .System => "system",
            .User => "user",
            .Assistant => "assistant",
            .Tool => "tool",
        }
        write_message(mut w, role, message.content)
    }
    w.end_array()
    w.end_object()
    w.finish()
}

fn write_message(mut w: std.json.Writer, role: str, content: str) {
    w.begin_object()
    w.field_str("role", role)
    w.field_str("content", content)
    w.end_object()
}

/// A `ClientError` can hold the URL, the headers and the body, so it stops here.
fn send(url: str, key: str, body: str) -> http.ClientResponse
    needs { http.Client } fails { artery.ai.AiError } {
    try {
        let post = http.ClientRequest.post(url)
            .with_json_body(body)
            .with_timeout(http.ClientTimeout.streaming())
            .with_bearer(key)?
        http.Client.execute(post)?
    } catch {
        http.ClientError.Request { kind, .. } => match kind {
            http.RequestError.Timeout { .. } => fail artery.ai.AiError.Timeout,
            _ => fail artery.ai.AiError.Unreachable,
        },
        http.ClientError.Response { .. } => fail artery.ai.AiError.BadAnswer,
        _ => fail artery.ai.AiError.Model,
    }
}

fn read_turn(body: Vec<u8>) -> artery.ai.ModelTurn fails { artery.ai.AiError } {
    let text: Option<str> = try {
        let reply = std.json.Value.parse_bytes(body.view_of())?
        reply.get("choices")?.at(0)?.get("message")?.get("content")?.as_str()
    } catch {
        std.json.Bad { .. } => fail artery.ai.AiError.BadAnswer,
        std.NotFound { .. } => fail artery.ai.AiError.BadAnswer,
    }
    match text {
        .Some(text) => artery.ai.ModelTurn.new(text)
        .None => fail artery.ai.AiError.BadAnswer
    }
}
```

`package.blood` depends on `artery.ai` and on Blood's `http`, which asks for network access;
`blood pkg add http` prints the lines to paste. A program then provides an HTTP client, the model
on top of it, and reads the key from wherever it keeps secrets:

```blood
pub fn main() -> u8 {
    provide { http.Client.Host } {
        let key = std.sys.Env.var_non_empty("CHAT_API_KEY") ?? ""
        provide { ChatModel("https://chat.example/v1/chat/completions", "a-model", key) } {
            let request = artery.ai.ModelRequest.chat("be brief", [artery.ai.Message.user("hi")], [])
            try {
                let turn = artery.ai.Model.complete(request)?
                std.sys.Stdio.write_out(turn.text) ?? ()
                0
            } catch {
                e => {
                    std.sys.Stdio.write_out(artery.ai.error_message(e)) ?? ()
                    1
                }
            }
        }
    }
}
```

To use tools or structured output, the layer also has to:

- send `request.tools` and `request.output_schema`, with `Schema.to_json_schema`;
- send each `ToolResult` of an assistant message the way the API wants it (chat completions
  wants a `tool` message per result, after the assistant message with its `tool_calls`);
- return the calls the model asked for with `ModelTurn.with_calls`, and the token counts with
  `with_usage`, which the agent's token budget reads.

Keep the key, the URL and response bodies out of what you log. `AiError` has no text field, so it
cannot carry them.

## Two models in one program

A block has one `Model`. For two runs that use different models, provide a different layer around
each; an inner `provide` replaces the outer one for its block.

For two models **inside one run**, write one layer that chooses. `request.purpose` is `"chat"`
for the steps of the agent loop and `"structured"` for the call that restates the answer as JSON:

```blood
pub layer TwoModels(url: str, talker: str, formatter: str, key: str): artery.ai.Model
    needs { http.Client } {
    fn name() -> str {
        "chat-api/$talker+$formatter"
    }
    fn complete(request: artery.ai.ModelRequest) -> artery.ai.ModelTurn fails { artery.ai.AiError } {
        if request.purpose == "structured" {
            chat(url, formatter, key, request)?
        } else {
            chat(url, talker, key, request)?
        }
    }
}
```

## Changed in 0.7.0

Breaking, with no aliases: Blood is pre-alpha and so is this.

| Was | Now |
| --- | --- |
| `trait ModelProvider` | `service Model`, with `name()` |
| `ScriptedModel.new(turns)` | `provide { Model.Scripted(turns) } { .. }` |
| `model.push(turn)` / `requests()` / `remaining()` | `ModelScript.push(turn)` / `requests()` / `remaining()` |
| `AiError.Model` only | also `Unreachable`, `Timeout`, `Status`, `BadAnswer` |

The trait is gone because the functions of a trait cannot declare `needs`, so no provider could
reach the network.

## Tests

```sh
blood test packages/artery-ai
blood test --engine vm packages/artery-ai
```

The suite has 20 tests. The VM engine refuses the 4 that use `Model.Scripted`, as it refuses any
layer that keeps state; the other 16 pass on both. A test of yours that uses it runs natively.
