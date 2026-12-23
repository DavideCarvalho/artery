# artery.chat

The server side of [`useChat`](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot) of the Vercel AI SDK:
streamed answers, stored chats, and tools that ask the person first.

It speaks the UI message stream protocol (v1), checked against `ai@7.1.18` and
`@ai-sdk/react@4.0.214`.

The browser is not trusted. It chooses the chat id and the text of its message; the history, the
tool results and what an approval runs all come from the server's store.

## Install

For the program below, in `package.blood`; then run `blood pkg lock`:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.ai", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-ai" } }
        Dep { name: "artery.ai.anthropic", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-ai-anthropic" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "artery.chat", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-chat" }, caps: [.Random] }
        Dep { name: "artery.controller", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-controller" } }
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.http", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-http" } }
        Dep { name: "artery.mcp", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-mcp" } }
        Dep { name: "artery.server", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-server" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "artery.validate", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery-validate" } }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["http", "schedule"], caps: [.Clock] }
        Grant { via: ["http", "tls"], caps: [.Fs] }
        Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

## A complete program

The server:

```blood
namespace app

@derive(artery.validate.Input)
struct City { @artery.validate.Input(min: 2) name: str }

@derive(std.Json)
struct Forecast { city: str, rain: bool }

@derive(std.Json)
struct Ordered { city: str }

@derive(artery.mcp.Tools)
service Weather {
    /// Whether it rains in a city today.
    @artery.mcp.read fn forecast(input: City) -> Forecast
    /// Send an umbrella to a city. The person has to approve it.
    @artery.mcp.action fn send_umbrella(input: City) -> Ordered
}

layer Weather.Fixed: Weather {
    fn forecast(input: City) -> Forecast { Forecast { city: input.name.clone(), rain: true } }
    fn send_umbrella(input: City) -> Ordered { Ordered { city: input.name.clone() } }
}

/// Who is asking. Here a proxy that signs people in sets the header and removes any the browser
/// sent. Use your sessions or tokens: never anything the browser can choose.
priv fn signed_in(request: artery.http.HttpRequest) -> str {
    request.header("x-forwarded-user") ?? ""
}

/// The chat API. An app has its other controllers next to it.
@derive(artery.controller.Controller)
service Chats {
    /// Say something in a chat and read the answer as it is written.
    @artery.controller.post(path: "/api/chat")
    fn say(ctx: artery.http.HttpContext) -> artery.http.HttpResponse

    /// The messages of a chat, for a page that opens it again.
    @artery.controller.get(path: "/api/chat/:id")
    fn show(params: ChatId, ctx: artery.http.HttpContext) -> artery.http.HttpResponse
}

@derive(artery.validate.Input)
struct ChatId { id: str }

layer ChatsLive: Chats
    needs { Weather, artery.chat.ChatStore, artery.ai.Model, artery.http.Outlet, artery.diagnostics.Events, std.sys.Random, std.sys.Clock } {
    fn say(ctx: artery.http.HttpContext) -> artery.http.HttpResponse {
        let chat = artery.chat.Chat.new(signed_in(ctx.request), now_ms())
        chat.system = "You are brief and friendly."
        artery.chat.handle(ctx.request, chat, Weather.tools(), { call => Weather.call(call) })
    }

    fn show(params: ChatId, ctx: artery.http.HttpContext) -> artery.http.HttpResponse {
        artery.chat.history(artery.chat.Chat.new(signed_in(ctx.request), now_ms()), params.id)
    }
}

fn now_ms() -> u64 needs { std.sys.Clock } { (std.time.wall_ns() / 1_000_000).to_u64() }

fn routes() -> artery.http.RouteTable {
    let made: Option<artery.http.RouteTable> = try artery.controller.table([Chats.endpoints()])
    // Two actions with one route: a mistake in the program.
    assert made.is_some()
    made ?? artery.http.RouteTable.new()
}

layer Site: artery.server.Site needs { Chats, artery.diagnostics.Events } {
    let routes: artery.http.RouteTable = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        routes.dispatch_with(request) { ctx => Chats.handle(ctx) ?? artery.controller.not_found() }.response.clone()
    }
}

/// One thread of the server, with its own model and site. A named function, because layers
/// cannot be provided in a closure that runs in a thread.
fn work(seat: artery.server.Seat, chats: artery.chat.MemoryChats, key: str)
    needs { http.Client, std.sys.Clock, std.sys.Random }
{
    provide {
        artery.ai.anthropic.Claude(artery.ai.anthropic.Config.new(key)), artery.diagnostics.Events.Silent,
        artery.chat.ChatStore.Over(chats), artery.http.Outlet = artery.server.Outlet.At(seat), Weather.Fixed,
    } {
        provide { ChatsLive } { provide { Site } { seat.attend() } }
    }
}

pub fn main() -> u8 {
    let chats = artery.chat.MemoryChats.new()
    defer chats.close()
    provide { std.sys.Host, std.tasks.PoolTasks, http.DnsLookup, http.Client.Live } {
        let key = std.sys.Env.var_non_empty("ANTHROPIC_API_KEY") ?? ""
        try {
            artery.server.serve_many(3000, artery.server.Options {}, artery.server.Crew { threads: 64 }, { port =>
                std.sys.Stdio.eprintln("listening on $port")
            }, { seat => work(seat, chats, key) })?
            0
        } catch {
            _ => {
                std.sys.Stdio.eprintln("cannot serve")
                1
            }
        }
    }
}
```

The page, in React. Proxy `/api` to the server (with Vite, `server.proxy`).

```tsx
import { useEffect, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from 'ai';

const transport = new DefaultChatTransport({
  api: '/api/chat',
  // The server reads the last message only, so send no more than that.
  prepareSendMessagesRequest: ({ id, messages, trigger, messageId }) => ({
    body: { id, trigger, messageId, messages: messages.slice(-1) },
  }),
});

/** A chat that is still there after a reload. Keep `id` in the address. */
export function Chat({ id }: { id: string }) {
  const [stored, setStored] = useState<UIMessage[]>();
  useEffect(() => {
    fetch(`/api/chat/${encodeURIComponent(id)}`)
      .then(response => response.json())
      .then(setStored);
  }, [id]);
  return stored ? <Messages key={id} id={id} stored={stored} /> : <p>Loading…</p>;
}

function Messages({ id, stored }: { id: string; stored: UIMessage[] }) {
  const [input, setInput] = useState('');
  const { messages, sendMessage, addToolApprovalResponse, regenerate, stop, status, error } = useChat({
    id,
    messages: stored,
    transport,
    // Sends the answer to an approval as soon as it is given.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const busy = status === 'submitted' || status === 'streaming';

  return (
    <div>
      {messages.map(message => (
        <div key={message.id}>
          <strong>{message.role === 'user' ? 'You' : 'Assistant'}</strong>
          {message.parts.map((part, i) => {
            if (part.type === 'text') return <p key={i}>{part.text}</p>;
            if (part.type === 'reasoning') return <em key={i}>{part.text}</em>;
            if (!part.type.startsWith('tool-') || !('state' in part)) return null;
            const name = part.type.slice('tool-'.length);
            if (part.state === 'approval-requested') {
              return (
                <p key={i}>
                  Allow {name} with {JSON.stringify(part.input)}?{' '}
                  <button onClick={() => addToolApprovalResponse({ id: part.approval.id, approved: true })}>Yes</button>
                  <button onClick={() => addToolApprovalResponse({ id: part.approval.id, approved: false })}>No</button>
                </p>
              );
            }
            return (
              <p key={i}>
                {name}: {part.state}
                {part.state === 'output-error' ? ` (${part.errorText})` : null}
              </p>
            );
          })}
        </div>
      ))}
      {error ? <p role="alert">{error.message}</p> : null}
      <form
        onSubmit={event => {
          event.preventDefault();
          if (input.trim()) sendMessage({ text: input });
          setInput('');
        }}
      >
        <input value={input} onChange={event => setInput(event.target.value)} />
        <button disabled={busy}>Send</button>
        {busy ? (
          <button type="button" onClick={stop}>Stop</button>
        ) : (
          <button type="button" onClick={() => regenerate()} disabled={messages.length === 0}>Again</button>
        )}
      </form>
    </div>
  );
}
```

Each chat being answered keeps one thread, so `threads` is how many people can be answered at the
same time. `MemoryChats` is shared by all of them and lost when the program stops: to keep chats,
use [artery.chat.sql](../artery-chat-sql/README.md). [`examples/chat`](../../examples/chat) is a
program with a page, chats in SQLite and a demo model that needs no key.

Under `artery.server.serve`, provide `artery.http.Outlet.Whole` and `ChatStore.Memory`: it all
works, but the answer arrives at once when it is complete.

## What a request can do

Of the body, `handle` (through `read_request`) reads `id`, `trigger`, `messageId` and the last message:

| The last message | What happens |
| --- | --- |
| Of the person | Its text parts become a new turn. Files and everything else are ignored |
| Of the assistant, with approvals answered | The answers are matched against what the chat asked for |
| Anything else | `BadRequest` |

- **A new message** closes every action still waiting. It never runs.
- **`regenerate`** answers the stored message again. The browser's copy of it is not used.
- **Editing** (`sendMessage` with `messageId`) drops that message and everything after it.
- Neither can drop a turn in which an approved action ran: `ActionAlreadyRan`.
- **The same message twice** is `Duplicate`: `regenerate` is how to ask again.

## Approvals

An action (an `@artery.mcp.action` tool, one with `confirm`, or one named in
`policy.require_confirmation`) does not run when the model calls it. The page gets
`tool-approval-request`, and `useChat` sends the answer in a second request. Then:

- The approval must be one this chat asked for, of the same actor and tenant. Its id is random.
- What runs is the stored call, with the stored arguments.
- The role and the policy are checked again, and an answer after `confirm_ttl_ms` is denied.
- **It runs at most once.** The yes is saved before the tool is called, with the version of the
  chat, so of two equal requests only one saves it. A repeat is told how things stand and runs
  nothing.
- **If the process dies** between saving the yes and saving the result, the action is not run
  again, ever. The chat says `UNKNOWN_OUTCOME` to the person and to the model: it may or may not
  have happened. If running it twice is harmless and running it never is not, the person can ask
  for it again and approve it again.
- A repeat that arrives while the action is still running is told the same. The stored chat has
  the result once it is there.

Tools that need no approval run while the model answers, and their results are saved with the
answer. They are not protected this way: make only harmless things run without approval.

## What the page is sent

The text, the reasoning summaries (`send_reasoning: false` leaves them out), and **the input and
output of every tool**. Return from a tool only what the person may see. The error of a failed tool
is shown as "The tool failed." unless `show_tool_errors` is set. When the model fails, the page
gets a fixed text, never the provider's.

## Limits

| What | Limit |
| --- | --- |
| Request body | `MAX_BODY_BYTES` (4 MiB). `artery.server` has its own `max_body`, 1 MiB by default |
| Text of a message | `MAX_TEXT_BYTES` (32 KiB) |
| Chat and message ids | 128 characters of `A-Z a-z 0-9 - _` |
| Turns of a chat | `Chat.max_turns` (200) |
| What the model is sent | `Chat.window` (the last 40 messages) |
| Steps and tokens | `Chat.policy.budgets` |

There is no limit on how many chats a person starts or how often they ask: use
[`artery.limiter`](../artery-limiter), and check the sign-in before reading the body.

## API

```text
handle(request: HttpRequest, chat: Chat, tools: Vec<ToolDef>, exec) -> HttpResponse
history(chat: Chat, id: str) -> HttpResponse
read_request(body: str) -> ChatRequest fails { ChatError }
respond(request, chat: Chat, tools: Vec<ToolDef>, exec) -> HttpResponse fails { ChatError }
    needs { ChatStore, artery.ai.Model, artery.http.Outlet, artery.diagnostics.Events, std.sys.Random }
load_chat(chat: Chat, id: str) -> Option<Conversation> needs { ChatStore } fails { ChatError }
messages(conversation) -> Vec<UiMessage>      UiMessage.to_json() / UiPart.to_json()
messages_json(conversation) -> str

Chat.new(actor_id, now_ms)   actor_roles, tenant_ref, system, policy, confirm_ttl_ms,
                             max_turns, window, send_reasoning, show_tool_errors
ChatError.status() / message() / response()

service ChatStore { load(id) -> Option<Conversation>; save(conversation) -> Saved | Conflict }
ChatStore.Memory             one thread
MemoryChats.new() / close    with ChatStore.Over(chats), shared by threads
encode_conversation / decode_conversation     for a store of your own

stream_head()                the head of the protocol
Writer.new(first_block)      start, start_step, text, reasoning, tool_input_start,
                             tool_input_available, tool_output_available, tool_output_error,
                             tool_output_denied, tool_approval_request, finish_step, finish,
                             error, abort, done
```

`Writer` is for an answer `respond` does not make, inside `artery.http.stream(stream_head())`.

A store of your own must compare the version and write in one atomic step. Without that, an
approved action can run twice.

## Left out

Files and images in messages, resuming a stream after a reload, data and source parts, message
metadata, tools that run in the browser, and streaming a tool's arguments piece by piece.
