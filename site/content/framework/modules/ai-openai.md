> Blood's TLS and cryptography are early and **unaudited**; its `http` package says not to use
> them in production. Your key and your conversations go through them. Decide that first.

## Install

It is not part of the `artery` package, because it needs the network. In `package.blood`, then run
`blood pkg lock`:

```blood
Package {
    name: "app"
    deps: [
        Dep { name: "artery.ai", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-ai" } }
        Dep { name: "artery.ai.openai", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-ai-openai" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
```

## Usage

```blood
/// One question, printed as it is written.
pub fn main() -> u8 {
    provide { tls.Unaudited, std.sys.Host, std.tasks.PoolTasks, http.DnsLookup, http.Client.Live } {
        let key = std.sys.Env.var_non_empty("OPENAI_API_KEY") ?? ""
        provide { artery.ai.openai.OpenAI(artery.ai.openai.Config.new(key)) } {
            let request = artery.ai.ModelRequest.chat("Be brief.", [artery.ai.Message.user("Why is the sky blue?")], [])
            try {
                let _ = artery.ai.stream(request) { piece =>
                    if piece is .Text { text } {
                        std.sys.Stdio.write_out(text) ?? ()
                    }
                    true
                }?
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

The layer needs `http.Client` and `std.sys.Clock`. `artery.agent.run_agent` runs over it as over
any `artery.ai.Model`.

A local server, with no key:

```blood
pub fn local() -> artery.ai.openai.Config {
    artery.ai.openai.Config {
        api: .Chat,
        base_url: "http://127.0.0.1:11434/v1",
        model: "llama3",
        ..artery.ai.openai.Config.new("")
    }
}
```

The client refuses cleartext and private addresses by default, so for that one provide
`http.Client.Reactor(http.ClientReactorConfig { allow_http: true, allow_private_ips: true })`
in place of `http.Client.Live`. Those two switches apply to everything that client sends.

## Config

`Config.new(key)`, then change fields.

| Field | Default | |
|---|---|---|
| `key` | | `ApiKey`. Shows as `ApiKey(***)` |
| `model` | `gpt-6.3-astra` | |
| `api` | `.Responses` | or `.Chat` |
| `base_url` | `https://api.openai.com/v1` | `https`, or `http` on a loopback address |
| `max_output_tokens` | 32,000 | Reasoning counts too. 0 leaves it to the API; Responses refuses under 16 |
| `reasoning_effort` | `.None` | `Off`, `Minimal`, `Low`, `Medium`, `High`, `Xhigh`, `Max` |
| `reasoning_model` | `.None` | Say it when the model's name does not |
| `reasoning_summary` | `false` | Summaries arrive as `Thinking` pieces (Responses) |
| `connect_timeout_ms` | 10,000 | |
| `timeout_ms` | 600,000 | A whole `complete`; a stream's first answer |
| `idle_timeout_ms` | 180,000 | Longest silence. A stream has no total limit |
| `max_retries` | 2 | |
| `retry_deadline_ms` | 120,000 | No attempt starts later than this |

**Model.** The default is what OpenAI's [model list](https://developers.openai.com/api/docs/models)
said to start with on **2026-12-23**: GPT-6.3 Astra, its flagship. The same page offers
`gpt-6.2-sol` to balance intelligence and cost, and `gpt-6-luna` for high volume.

**Effort** is sent only to models that take it: names starting `gpt-5`, `gpt-6`, `gpt-oss`,
`o1`, `o3`, `o4`, without `chat`. Which values a model accepts differs (GPT-6.2 refuses `none`,
for one); a value it refuses comes back as `Status { status: 400 }`.

**The URL** is checked before anything is sent: `https`, or `http` to `localhost`, `127.x.y.z`
or `[::1]`; no user info, query or fragment. Any other address needs a key. When the check
fails, every call fails `AiError.Model` and nothing leaves; `config.usable()` tells you first.

## What is stored where

- **At OpenAI:** responses are not stored as application state: every Responses request says
  `store: false`, as does a Chat request to OpenAI. OpenAI still keeps abuse monitoring logs,
  which may hold prompts and answers, for up to 30 days by default. Strict schemas are cached,
  and prompt caching applies. See [their data page](https://developers.openai.com/api/docs/guides/your-data).
- **With you:** the whole conversation, in your `Message`s. With nothing stored there, reasoning
  has to travel: each turn's output items, with the reasoning encrypted, are
  `ModelTurn.replay`, and go back byte for byte with the next request. **Keep `replay` when you
  store a conversation.** It holds what the model wrote; treat it as private.
- **In this package:** nothing after a call. It publishes no events and logs nothing.

## What the layer does with a conversation

- Tool results go right after the turn that asked, all of them together. Neither API has a flag
  for a failed call, so the output of one is `{"error": "..."}`.
- A history that was trimmed or edited stays valid: a result whose call is gone is left out, and
  a call with no result is answered as never completed.
- A replay from another provider, or one whose reasoning has no encrypted content, is rebuilt
  from the neutral fields. If OpenAI says it cannot read the reasoning
  (`invalid_encrypted_content`), the request is sent once more without any replay.
- OpenAI itself drops reasoning, without an error, when the model family changes, or (GPT-6.2
  and later) when the history before it changed.

## Schemas and names

Strict mode wants every object closed and every property required. An optional property is sent
as required and nullable, and the `null` is taken out of the arguments or the answer again.

A schema that cannot be said that way goes **without** strict (`strict: false`), as written:
maps and objects with no listed properties (`Schema.object()`), `any`, arrays without `items`,
types that hold themselves, enums on non-strings, more than 10 levels or too large. An object that
lists its properties is closed, and a rule strict mode has no word for, such as a default, is said
in the description. The model is
then only guided: tool arguments are validated by the agent loop as always, and a structured
answer that does not fit is `SchemaFailed`.

A structured answer whose schema is not an object is asked for as `{"value": ...}` and unwrapped.
Streamed `Text` pieces are what the model writes, wrapper and `null`s included; `structured` in
the finished turn is clean.

A tool name the API refuses (dots, over 64 characters) is rewritten with a hash on the way out
and put back on the way in.

## Stops and failures

| The API says | `ModelTurn.stop` |
|---|---|
| completed; `stop` | `Done`, or `ToolUse` with calls |
| a refusal; `content_filter`; a policy failure | `Refused` |
| incomplete `max_output_tokens`; `length` | `MaxTokens` |
| a structured answer that does not parse or fit | `SchemaFailed` |
| any other incomplete reason or `finish_reason` | `Other`, with no tool calls |

| Failure | `AiError` | Tried again |
|---|---|---|
| No connection, or it broke | `Unreachable` | yes; TLS failures not |
| Timeout | `Timeout` | only while connecting |
| 429 for too many requests, 503, 529 | `Busy` | yes |
| 429 for no credit, a spend or a usage limit | `Status { 429 }` | **no** |
| 408, 409, 500 and up | `Status` | yes |
| Other statuses | `Status` | no |
| Unreadable or over 16 MiB | `BadAnswer` | no |

`retry-after-ms`, `retry-after` (seconds or a date) and `x-should-retry: false` are honoured. A
wait that would pass `retry_deadline_ms` is not taken: you get `Busy` with `retry_after_s`.
A `complete` whose connection broke after the request went out is sent again, so it can be
billed twice. A stream is only repeated before it starts; after that a failure is final.

## Streaming

`begin`, `next` and `cancel` read server-sent events over the client's `open`, `read_body` and
`close_body`. `cancel`, and leaving the layer's scope, close the connection.

How live it is depends on the client: `http.Client.Live` and `http.Client.Reactor` hand out bytes
as they arrive. `http.ClientFetch` works too, but reads the whole answer before the first piece.

`usage.input_tokens` holds all input, cached included; `cache_read_tokens` and
`cache_write_tokens` are the parts of it.

## Chat mode

Only what `artery.ai.Model` needs, with no replay and no reasoning summaries. To OpenAI it sends
`max_completion_tokens` and `store: false`; to any other host `max_tokens` and no `store`. Use
`.Responses` for OpenAI: some of its current models take no function calls over Chat
Completions. How far other servers honour `strict`, `json_schema` and usage in streams is theirs.

## Deliberately left out

Images, audio and files; OpenAI's built-in tools, MCP and computer use; stored conversations,
`previous_response_id`, background responses, compaction and the WebSocket mode; `temperature`,
`top_p`, `tool_choice`, prompt cache keys, `safety_identifier`, organization and project
headers; `phase` on assistant messages rebuilt without a replay.

## Where the facts come from

Read on 2026-12-23: the [OpenAPI description](https://github.com/openai/openai-openapi) and the
guides on [models](https://developers.openai.com/api/docs/models),
[reasoning](https://developers.openai.com/api/docs/guides/reasoning),
[structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs),
[function calling](https://developers.openai.com/api/docs/guides/function-calling),
[streaming](https://developers.openai.com/api/docs/guides/streaming-responses),
[errors](https://developers.openai.com/api/docs/guides/error-codes) and
[rate limits](https://developers.openai.com/api/docs/guides/rate-limits).

**The tests run against a stand-in server written from those pages. Nothing here has talked to
OpenAI yet.**

## Tests

```sh
blood test packages/artery-ai-openai
blood test --engine vm packages/artery-ai-openai
blood lint packages/artery-ai-openai
```

35 tests run natively. The VM runs 31: the two that cut a stream at every byte and the one that
fills a 16 MiB line pass its memory budget.

## Module layout

Package `artery-ai-openai` (implementation in `config.blood`, `openai.blood`, `reply.blood`, `request.blood`, `schema.blood`, `stream.blood`; tests in `config_tests.blood`, `reply_tests.blood`, `request_tests.blood`, `schema_tests.blood`, `stream_tests.blood`, `typed_tests.blood`).
