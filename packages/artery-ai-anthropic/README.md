# artery.ai.anthropic

Claude as `artery.ai.Model`, over the Messages API (`POST /v1/messages`). Turns, tool calls,
structured output, streaming, prompt caching and retries.

The default model, `claude-opus-5-6`, requires 30-day data retention. An organization on zero
data retention can set `model: "claude-sonnet-5-6"`, which does not require it.

Blood's TLS, which the key travels through, is early and unaudited: its own documentation says
not to use it in production. Decide that before you send a key through it.

## Install

It is not part of the `artery` package, because it needs the network. Your program needs this
package and `http`, which provides the client. In `package.blood`, then run `blood pkg lock`:

```blood
Package {
    name: "app"
    deps: [
        Dep { name: "artery.ai", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.0", path: "packages/artery-ai" } }
        Dep { name: "artery.ai.anthropic", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.0", path: "packages/artery-ai-anthropic" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
```

## Use

```blood
pub fn main() -> u8 {
    provide { tls.Unaudited, std.sys.Host, std.tasks.PoolTasks, http.DnsLookup, http.Client.Live } {
        let key = std.sys.Env.var_non_empty("ANTHROPIC_API_KEY") ?? ""
        provide { artery.ai.anthropic.Claude(artery.ai.anthropic.Config.new(key)) } {
            let request = artery.ai.ModelRequest.chat("Be brief.", [artery.ai.Message.user("Say hello.")], [])
            try {
                let _ = artery.ai.stream(request, { piece => {
                    if piece is .Text { text } {
                        std.sys.Stdio.write_out(text) ?? ()
                    }
                    true
                } })?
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

`run_agent` of `artery.agent` takes this model like any other. To move an app to or from
OpenAI, see [Changing provider](../artery-ai/README.md#changing-provider).

## API

```text
pub layer Claude(config: Config): artery.ai.Model needs { http.Client, std.sys.Clock }

Config.new(key: str) -> Config
Config.usable(config) -> bool         // a safe address, and a key unless it is this machine
ApiKey.new(value: str) -> ApiKey      // shows as ApiKey(***)
Effort: Low | Medium | High | Xhigh | Max
PROVIDER = "anthropic"                // Replay.provider
```

| `Config` field | Default | |
| --- | --- | --- |
| `key` | | `ApiKey` |
| `model` | `claude-opus-5-6` | |
| `base_url` | `https://api.anthropic.com` | `https`, or `http` to a loopback address |
| `max_output_tokens` | 16000 | Sent as `max_tokens`; the API requires it, so not 0. Thinking counts towards it. Raise it for long agent work, and stream |
| `reasoning_effort` | `.Some(.Medium)` | `output_config.effort`. `.None` for a model without it |
| `reasoning_summary` | `false` | Sends `thinking.display: "summarized"`; summaries arrive as `ModelDelta.Thinking` |
| `prompt_caching` | `true` | Automatic caching: an agent loop resends everything |
| `refusal_fallback` | `true` | See below |
| `strict_tools` | `true` | See below |
| `connect_timeout_ms` | 10000 | |
| `timeout_ms` | 600000 | One `complete` with its retries, or a whole stream |
| `idle_timeout_ms` | 120000 | The longest silence of a stream |
| `max_retries` | 2 | At most 2 |
| `retry_deadline_ms` | 120000 | No attempt starts later than this |
| `max_response_bytes` | 64 MiB | |

When `usable` is false, every call fails `AiError.Model` and nothing leaves the machine.

## The client

The layer needs `http.Client` and `std.sys.Clock`, and the client you provide does the network.
`http.Client.Live` and `http.Client.Reactor` hand out a stream as it arrives; `http.ClientFetch`
works too, but reads the whole answer before the first piece. `cancel`, and leaving the layer's
scope, close the body, which closes the connection of an unfinished answer. `next` blocks until a
piece arrives; a `cancel` made meanwhile from another task takes effect when it returns.

The client refuses cleartext and private addresses by default. For a stand-in on this machine
provide `http.Client.Reactor(http.ClientReactorConfig { allow_http: true, allow_private_ips: true })`.
Those switches apply to everything that client sends; this layer still sends `http` to a loopback
address only. Which addresses an `https` URL may resolve to is the client's policy, not the
layer's.

**Do not put `http.Client.Redirects` under this layer.** The key travels in `x-api-key`, and on a
redirect to another origin that middleware removes `Authorization` and cookies, not this header.
The clients above follow no redirect, and the layer reports one as `Status`.

## What it does

**Requests.** No `temperature`, `top_p`, `top_k`, thinking budget, forced `tool_choice` or
prefill is ever sent. Adaptive thinking is left as the model has it. When the messages end with the
model's own turn (as in the restatement `run_agent` makes for structured output), a short user
message is added. All results of one turn go in one user message, failures with `is_error`; a call
with no result is answered as unfinished, and a result with no call is dropped. A system message
after the first turn stays a system message where the API allows one, and is otherwise sent as user
text.

**Tools.** A name the API refuses (anything but letters, digits, `_` and `-`, at most 128) is sent
under another spelling and read back under its own. A tool whose input schema the API can enforce
is `strict`: every object closed, arrays with one item type, no free-form values. Others are sent
as they are. When the history has tool calls and the request offers no tool, their names are
declared and `tool_choice` is `none`.

**Structured output.** `output_config.format`, with objects closed, references written out, and the
rules the API does not take (numeric bounds, list limits, defaults) said in the description;
`generate_object` and `run_agent` still check them. A nullable enum is written as `anyOf`. A schema the
API cannot enforce, such as an object with arbitrary keys, is asked for in the system prompt
instead and read from the text. Check `ModelTurn.structured`.

**Stop reasons.** `end_turn` and `stop_sequence` are `Done`; `tool_use` is `ToolUse`; `max_tokens`
and `model_context_window_exceeded` are `MaxTokens`; `refusal` is `Refused`, with the partial text
thrown away; `schema_enforcement_failed` is `SchemaFailed`, with no replay; `pause_turn` and
anything unknown are `Other`, with no tool call.

**Usage.** `input_tokens` is all input: uncached, written to the cache and read from it. When the
response lists several attempts (`usage.iterations`), they are added up.

**Errors and retries.** 429 and 529 are `Busy`, with the pause the API asked for. Connection
failures, 408, 409, 429 and 500 and up are retried at most twice, and `x-should-retry` is obeyed.
The pause is `retry-after-ms`, or `retry-after` in seconds or as a date; without one, 0.5 and then
1 second, each with up to 250 ms of jitter. No attempt starts after `retry_deadline_ms` or
`timeout_ms`: a longer pause is handed to you instead of slept on. A timeout is retried only when
no connection was made. A stream is retried only before it opens: once `begin` has answered, a
failure is the failure of the turn. A `complete` whose connection broke after the request went out
is sent again, so it can be billed twice. No error carries text from the API or from the client,
so the key cannot travel in one.

## Refusal fallback

On by default, as Anthropic recommends. The request carries `fallbacks: "default"` and the
`server-side-fallback-2026-07-01` beta header: when a safety classifier declines, the API runs the
same request on another model it chooses by the kind of refusal, inside the same call. Know this
before leaving it on:

- the answer may come from a less capable model, and `ModelTurn` does not say which;
- each attempt is billed, and the other model does not read the first one's thinking;
- some refusals are never retried, and a request with a schema may not be;
- it is a beta. A platform or proxy without it, or an older model, can refuse the field.

`refusal_fallback: false` leaves it out, and a refusal is then `Refused`.

## Changing the history

Claude signs its thinking together with everything before it: the system prompt, the tools and the
earlier messages. On current models, sending a thinking block after any of that changed is a 400
error. `HistoryWindow`, an edited system prompt or a new tool all change it.

So each replay keeps a digest of what its turn was made after. When that no longer matches, the
turn is sent back without its thinking blocks, and everything else in it unchanged. The model then
works without that earlier reasoning; turns made from then on keep theirs. If the API still says a
block "is bound to a different conversation", the request is sent once more with no thinking at
all. No beta is involved.

This also means that trimming the history costs reasoning, and prompt cache, every time it moves.
Trim rarely and in large steps.

`ModelTurn.replay.content` is `{"after": digest, "blocks": content}`, where `content` is the
response's own array. Store it as it is and do not edit it.

## What is missing

- Images, documents, citations and server tools (web search, code execution). `pause_turn` is
  only mapped, not continued.
- Amazon Bedrock and Google Cloud, which use other addresses and credentials.
- Batches, token counting, the Files API, compaction, context editing and the `drop_block` beta.
- Stop sequences, `tool_choice`, the 1-hour cache, and settings per request.
- The refusal category, the request id and the model that answered.
- Events through `artery.diagnostics`.
- Proxies. Blood dials IPv4 only.

## Tests

```sh
blood test packages/artery-ai-anthropic
blood lint packages/artery-ai-anthropic
```

26 tests, offline. Under `--engine vm`, 21 run; the VM refuses 5 (two that cut a stream at every
byte exceed its memory cap, and three need the host). Nothing here has been run against the real
API: the behaviour follows its documentation and a strict fake server.

## Sources

Read on 2026-12-23: [create a message](https://platform.claude.com/docs/en/api/messages/create),
[streaming](https://platform.claude.com/docs/en/build-with-claude/streaming),
[errors](https://platform.claude.com/docs/en/api/errors),
[prefix checks on thinking](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks),
[structured output rules](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules),
[strict tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use),
[stop reasons](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons),
[server-side fallback](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/server-side-fallback),
[prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching),
[data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention),
[models](https://platform.claude.com/docs/en/about-claude/models/overview).
