# artery.ai

Ask a model for text, for text as it is written, or for a value of your own type, whoever makes
the model. The provider is a layer: [`artery.ai.anthropic`](../artery-ai-anthropic/README.md),
[`artery.ai.openai`](../artery-ai-openai/README.md), or one you write.

Tools and several steps are in [`artery.agent`](../artery-agent/README.md). Below the calls are
messages, conversations, history trimming and structured output, ported from
`agora-agent/packages/adonis/src`. Depends on `artery.diagnostics`, `artery.mcp` and
`artery.validate`.

## One call, one answer

The model comes from the layer, so changing provider is one line and nothing below changes.

```blood
fn why() -> str needs { artery.ai.Model } fails { artery.ai.AiError } {
    let answer = artery.ai.generate_text(artery.ai.Prompt { system: "Be brief.", prompt: "Why is blood red?" })?
    answer.text
}

fn as_it_is_written(show: str -> ()) -> artery.ai.TextResult needs { artery.ai.Model } fails { artery.ai.AiError } {
    artery.ai.stream_text(artery.ai.Prompt { prompt: "Why is blood red?" }) { piece => show(piece); true }?
}
```

A `Prompt` takes `prompt`, `messages`, or both: `prompt` is then the next message of the user.
A result has `text`, `usage`, `stop` and `messages`, the conversation to go on with. Look at
`stop`: `MaxTokens` means the text is cut and `Refused` that the model declined. When the
function given to `stream_text` answers `false`, the turn is canceled and the result has what had
arrived, `canceled` set, and no usage.

## A value of your own type

```blood
@derive(artery.validate.Input)
struct Recipe {
    /// What to call it.
    @artery.validate.Input(min: 3, max: 80) name: str
    @artery.validate.Input(min_items: 1) steps: Vec<str>
}

fn soup() -> str needs { artery.ai.Model } fails { artery.ai.ObjectError } {
    let made = artery.ai.generate_object<Recipe>(artery.ai.Prompt { prompt: "A soup.", repairs: 2 })?
    made.object.name.clone()
}
```

The model is given the JSON Schema of `Recipe` with its rules, and what it sends back is read
with the same rules, `check` function included. Every problem goes back to it at once for another
try, `repairs` times (1 by default), and the usage of all tries is added up. `made.messages` holds
the prompt and the accepted answer, without the repairs.

`ObjectError` says why there is no object: `Model { error }`, `Refused`, `Cut` (out of tokens,
never retried) or `Invalid { problems, attempts, usage }`, with the fields and rules that failed
and no values. A turn that was cut, declined or failed its schema is never answered as an object.
`object_error_message` writes it as a sentence.

With tools and several steps, use
[`artery.agent.generate_text`](../artery-agent/README.md#a-prompt-and-tools).

## Files

| File | Contents |
| --- | --- |
| `types.blood` | `Role`, `Message`, `MessageUsage`, `Replay`, `ToolCall`, `ToolResult`, `Conversation` |
| `model.blood` | `Model`, `Model.Scripted`, `ModelScript`, `ModelRequest`, `ModelTurn`, `ModelDelta`, `StopReason`, `stream`, `AiError` |
| `generate.blood` | `Prompt`, `generate_text`, `stream_text`, `generate_object` |
| `history.blood` | `HistoryWindow`, dangling-call repair, tool-call settlement |
| `structured.blood` | JSON extraction, repair instruction, default prompt |

## Public API

```blood
AiError: Model | Unreachable | Timeout | Busy { retry_after_s: u64 } | Status { status: u16 } | BadAnswer
error_message(AiError) -> str

Role: System | User | Assistant | Tool
MessageUsage.new(input_tokens, output_tokens)   // also cache_read_tokens, cache_write_tokens
Replay { provider, content }                   // Message.replay
ToolCall.new(id, name, arguments)
ToolResult.ok(tool_call_id, name, output) / failed(tool_call_id, name, error)
Message.system / user / assistant(content)
Message.assistant_with_calls(content, calls) / tool_result(tool_call_id, name, output)
Conversation.new() / push / user / assistant / system / tool_result / len / is_empty / last

ModelRequest { system, messages, tools: Vec<artery.mcp.ToolDef>, output_schema, purpose }
ModelRequest.chat(system, messages, tools) / structured(system, messages, schema)
ModelTurn { text, tool_calls, usage, structured, stop, replay }
ModelTurn.new(text) / with_usage / with_calls / with_structured / message
StopReason: Done | ToolUse | MaxTokens | Refused | SchemaFailed | Other
ModelDelta: Text { text } | Thinking { text } | ToolCall { id, name } | Finished { turn }

pub service Model {
    fn name() -> str
    fn complete(request: ModelRequest) -> ModelTurn fails { AiError }
    fn begin(request: ModelRequest) -> u64 fails { AiError }
    fn next(turn: u64) -> ModelDelta fails { AiError }
    fn cancel(turn: u64)
}
stream(request, on: ModelDelta -> bool) -> Option<ModelTurn> needs { Model } fails { AiError }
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
- **Reading a turn as it is written**: `begin` answers a number, `next` the pieces, the last being
  `Finished` with the whole turn, the same one `complete` would answer. `cancel` closes it.
  `stream` does this and calls `on` for every piece but the last; when `on` answers `false` the turn
  is canceled and the answer is `None`.
- **Stop reasons**: a turn that was cut (`MaxTokens`), declined (`Refused`) or failed its schema
  (`SchemaFailed`) says so, and the agent loop runs no tool of it.
- **Replay**: a provider may need its own turn back exactly, such as signed reasoning.
  `ModelTurn.message()` carries it; keep `Message.replay` when you store a conversation. Another
  provider ignores it.
- **Busy**: rate limits and overload. Wait `retry_after_s`, or as long as you like when it is 0.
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

## Providers

Two are shipped, each its own package because it needs the network:

- [`artery.ai.anthropic`](../artery-ai-anthropic/README.md): Claude.
- [`artery.ai.openai`](../artery-ai-openai/README.md): OpenAI.

## Changing provider

`artery.ai.anthropic.Claude` and `artery.ai.openai.OpenAI` need the same two services,
`http.Client` and `std.sys.Clock`, so an app changes provider by changing one line. This program
takes it from a flag, `app claude` or `app openai`, and nothing else differs:

```blood
namespace app

fn exec(_call: artery.mcp.ToolRequest) -> Result<str, str> {
    .Ok("\"21 degrees\"")
}

fn tools() -> artery.mcp.ToolRegistry fails { artery.mcp.ToolError } {
    let registry = artery.mcp.ToolRegistry.new()
    let fields: Map<str, artery.mcp.Schema> = Map.new()
    fields.insert("city", artery.mcp.Schema.string())
    registry.register(artery.mcp.ToolDef.read("weather", "The weather of a city now.", artery.mcp.Schema.closed_object(fields, ["city"])))?
    registry
}

/// All the app knows about its model.
fn answer() -> str needs { artery.ai.Model } {
    provide { artery.diagnostics.Events.Silent } {
        try {
            let book = artery.agent.ProposalBook.new()
            let config = artery.agent.LoopConfig.new()
            let result = artery.agent.run_agent(tools()?, exec, mut book, "What is the weather in Lisbon?", config, artery.agent.Policy.new(), 0)?
            "${artery.ai.Model.name()} (${result.metrics.tool_calls} tool calls): ${result.text}"
        } catch {
            _ => "${artery.ai.Model.name()} failed",
        }
    }
}

pub fn main() -> u8 {
    provide { std.sys.Host } {
        let args = std.os.args()
        let claude = args.len() > 0 && args[0] == "claude"
        let key: str = std.sys.Env.var_non_empty(if claude { "ANTHROPIC_API_KEY" } else { "OPENAI_API_KEY" }) ?? ""
        provide { std.tasks.PoolTasks, http.DnsLookup, http.Client.Live } {
            let line = if claude {
                provide { artery.ai.anthropic.Claude(artery.ai.anthropic.Config.new(key)) } { answer() }
            } else {
                provide { artery.ai.openai.OpenAI(artery.ai.openai.Config.new(key)) } { answer() }
            }
            std.sys.Stdio.write_out("$line\n") ?? ()
        }
        0
    }
}
```

Besides both providers the app depends on `artery.agent`, `artery.mcp`, `artery.diagnostics` and
`http`. The two `Config`s share the names `key`, `model`, `base_url`, `max_output_tokens`,
`reasoning_effort`, `reasoning_summary`, `connect_timeout_ms`, `timeout_ms`, `idle_timeout_ms`,
`max_retries` and `retry_deadline_ms`; defaults, effort values and the rest are in each package's
README. One difference matters for long answers: `timeout_ms` limits a whole Claude stream, but
only the wait for the first answer of an OpenAI stream.

## Writing a provider

For another API you write a layer of `artery.ai.Model` that declares what it needs. This one speaks
text only, to an API in the shape of chat completions. It does not stream: `begin` waits for the
whole answer and `next` gives it in one piece.

A real API is reached over `https`, and the TLS of Blood's `http` is early and unaudited: its own
documentation says not to use it in production. Decide that before you send a key through it.

```blood
/// `artery.ai.Model` over an HTTP chat API.
pub layer ChatModel(url: str, model: str, key: str): artery.ai.Model needs { http.Client } {
    let waiting: std.sync.Mutex<Waiting> = waiting_cell()

    fn name() -> str {
        "chat-api/$model"
    }
    fn complete(request: artery.ai.ModelRequest) -> artery.ai.ModelTurn fails { artery.ai.AiError } {
        chat(url, model, key, request)?
    }
    fn begin(request: artery.ai.ModelRequest) -> u64 fails { artery.ai.AiError } {
        let turn = chat(url, model, key, request)?
        waiting.with({ mut w => w.hold(turn) })
    }
    fn next(turn: u64) -> artery.ai.ModelDelta fails { artery.ai.AiError } {
        let found: Option<artery.ai.ModelTurn> = waiting.with({ mut w => w.turns.remove(turn) })
        match found {
            .Some(whole) => artery.ai.ModelDelta.Finished { turn: whole.clone() }
            .None => fail artery.ai.AiError.Model
        }
    }
    fn cancel(turn: u64) {
        waiting.with({ mut w => { let _ = w.turns.remove(turn) } })
    }
}

/// The turns answered and not yet read.
struct Waiting {
    turns: Map<u64, artery.ai.ModelTurn>
    started: u64
}

fn waiting_cell() -> std.sync.Mutex<Waiting> {
    std.sync.Mutex.new(Waiting { turns: Map.new(), started: 0 })
}

fn Waiting.hold(mut w: Waiting, turn: artery.ai.ModelTurn) -> u64 {
    w.started += 1
    w.turns.insert(w.started, turn.clone())
    w.started
}

/// One call. A plain function, so a layer that serves two models can call it for each.
pub fn chat(url: str, model: str, key: str, request: artery.ai.ModelRequest) -> artery.ai.ModelTurn
    needs { http.Client } fails { artery.ai.AiError } {
    let response = send(url, key, body_of(model, request))?
    if response.status == 429 {
        fail artery.ai.AiError.Busy { retry_after_s: 0 }
    }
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
- send back `message.replay` when its `provider` is yours, and say why a turn stopped;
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
    let waiting: std.sync.Mutex<Waiting> = waiting_cell()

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
    fn begin(request: artery.ai.ModelRequest) -> u64 fails { artery.ai.AiError } {
        let model = if request.purpose == "structured" { formatter.clone() } else { talker.clone() }
        let turn = chat(url, model, key, request)?
        waiting.with({ mut w => w.hold(turn) })
    }
    fn next(turn: u64) -> artery.ai.ModelDelta fails { artery.ai.AiError } {
        let found: Option<artery.ai.ModelTurn> = waiting.with({ mut w => w.turns.remove(turn) })
        match found {
            .Some(whole) => artery.ai.ModelDelta.Finished { turn: whole.clone() }
            .None => fail artery.ai.AiError.Model
        }
    }
    fn cancel(turn: u64) {
        waiting.with({ mut w => { let _ = w.turns.remove(turn) } })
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

The suite has 22 tests. The VM engine refuses the 5 that provide `Model.Scripted`, as it refuses
any layer that keeps state; the other 17 pass on both. A test of yours that uses it runs natively.
