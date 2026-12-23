# artery.sse

Server-sent events for browsers' `EventSource`: what a route returns to open a
stream, and the wire format. `artery.server` holds the connections.

## Install

It comes with `artery.server`. To depend on it directly, add
`Dep { name: "artery.sse", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "...", path: "packages/artery-sse" } }`.

## Usage

```blood
fn events(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
    let who = session_user(request)   // your code, before anything is accepted
    artery.sse.Stream.of(["users/$who"]).as_principal(who).response()
}
```

```js
const source = new EventSource("/events")
source.onmessage = e => console.log(JSON.parse(e.data))        // { topic, data }
source.addEventListener("paid", e => ...)                      // a named event
source.addEventListener("artery:gap", () => reloadEverything())
```

## API

| Name | What it is |
| --- | --- |
| `Stream.of(topics)`, `.as_principal(who)`, `.retry(ms)`, `.heartbeat(ms)` | The stream a route asks for (retry 3 s, heartbeat 15 s) |
| `Stream.response()` | The response to return. Headers and cookies added to it are sent with the stream |
| `requested(response)` | What a server reads |
| `resume_after(request)` | `Last-Event-ID`, or `?lastEventId=` |
| `encode`, `encode_start`, `encode_gap` | The wire format |

## Behaviour

- Every event has an `id`. A browser that reconnects sends the last one and gets
  what it missed, or `artery:gap` when that is no longer all there.
- A new stream is told the current id at once, so a reconnect before the first
  event still resumes.
- Data is sent as one line of JSON, so it cannot forge fields.
- Idle streams get a comment every `heartbeat` milliseconds.
- `EventSource` cannot set headers: authenticate with the session cookie, or a
  short-lived token in the query.
- Topics and the principal are checked when the stream opens, not again. Ending a
  session does not close its streams.
- Only `artery.server.serve_live` and `serve_live_many` open streams. Under plain `serve` the response
  goes out empty, with the `x-artery-sse` header in it.

## Left out

Transmit's `__transmit/subscribe` and `unsubscribe` endpoints: the topics of a
stream are fixed when it opens. To change them, open another, or use a WebSocket.

## Tests

```sh
blood test packages/artery-sse
```
