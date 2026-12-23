# artery.ai

What it takes to talk to a model: messages, conversations, the provider trait, history trimming
and structured output. No loop and no tool execution; that is `artery.agent`.

Ported from `agora-agent/packages/adonis/src` (`types.ts` and the history and structured-output
helpers). Depends on `artery.diagnostics` and, for `Schema`, `ValidationIssue` and `ToolDef`,
on `artery.mcp`.

## Files

| File | Contents |
| --- | --- |
| `types.blood` | `Role`, `Message`, `MessageUsage`, `ToolCall`, `ToolResult`, `Conversation` |
| `model.blood` | `ModelProvider`, `ModelRequest`, `ModelTurn`, `ScriptedModel`, `AiError` |
| `history.blood` | `HistoryWindow`, dangling-call repair, tool-call settlement |
| `structured.blood` | JSON extraction, repair instruction, default prompt |

## Public API

```blood
AiError: Model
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

pub trait ModelProvider {
    fn complete(mut model: Self, request: ModelRequest) -> ModelTurn fails { AiError }
}
ScriptedModel.new(turns) / push / requests / remaining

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

This package publishes no events and ships no real provider.

**A provider for a real model cannot be written yet.** `ModelProvider` is a trait, and the
functions of a trait cannot declare `needs` in Blood, so `complete` cannot reach the network.
It will become a service. Until then, use it with `ScriptedModel`.

## Tests

```sh
blood test packages/artery-ai
blood test --engine vm packages/artery-ai
```
