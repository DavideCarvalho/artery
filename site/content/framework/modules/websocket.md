## Install

It comes with `artery.server`. To depend on it directly, add
`Dep { name: "artery.websocket", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "...", path: "packages/artery-websocket" } }`.

## Usage

```blood
fn socket(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
    let who = session_user(request)   // your code, before anything is accepted
    let asked = artery.websocket.Socket.open().listen("rooms/lobby").as_principal(who)
    let socket = match artery.websocket.resume_after(request) {   // ?after=<id>
        .Some(after) => asked.resume(after)
        .None => asked
    }
    socket.response()
}
```

## Protocol

Text messages of JSON. A client sends:

| Message | Effect |
| --- | --- |
| `{"op":"subscribe","topic":t,"after":id?}` | Listen, if the rules allow it |
| `{"op":"unsubscribe","topic":t}` | Stop |
| `{"op":"publish","topic":t,"event":e,"data":d}` | Off unless the server sets `client_publish`, and then by the publish rules |
| `{"op":"message","data":d}` | Goes to the app's `Sockets.message` |

The server sends `event` (`topic`, `event`, `data`, `id`), `subscribed` (`topic`,
`id`), `unsubscribed`, `gap` (`topic`, `id`), `reply` (`data`) and `error` (`code`:
`bad_message`, `denied`, `refused`; `topic`).

## Close codes

| Code | When |
| --- | --- |
| 1001 | The server is stopping |
| 1002 | Unmasked, reserved or out-of-order frames |
| 1003 | A binary message, without `Limits.binary` |
| 1007 | Text that is not UTF-8 |
| 1008 | A ping flood that fills the queue |
| 1009 | A frame, message or number of fragments over the limit |
| 1013 | Too many sockets |

A peer too slow to take its messages is disconnected without a close frame, since
there is no room to send one.

## Limits

`Limits`: `max_frame` and `max_message` (64 KiB), `max_fragments` (1024),
`max_queue` (1 MiB), `ping_ms` (20 s), `pong_ms` (10 s), `close_ms` (2 s),
`write_ms` (10 s), and `binary` (off): whether binary messages are taken. They go to a
connection the app drives, as a `bytes` turn. `Realtime.max_sockets` (1000) bounds the connections.

## Origins

A browser sends cookies with a WebSocket opened by any site, so `Origin` is checked
in the handshake. By default only the server's own host and port (`Origin` against
`Host`) may connect, and requests without `Origin` (not browsers) are let in.
`Origins { allow: [...], required: true }` changes both. The check does not protect
against DNS rebinding: a server on a private network should check `Host` too.

## API

`Socket`, `requested`, `resume_after`, `handshake`, `accept_key`, `Origins`, `Conn`
(`receive`, `send`, `close`, `tick`, `wrote`, `stalled`, `finished`), `decode`,
`encode`, `encode_masked`, `parse`, `ClientMessage` and the `*_json` builders.

## Deliberately left out

Extensions (`permessage-deflate`), subprotocols, TLS (`wss` comes
from a proxy), a client, and a rate limit on incoming messages.

## Tests

```sh
blood test packages/artery-websocket
```

## Module layout

Package `artery-websocket` (implementation in `conn.blood`, `driven.blood`, `frame.blood`, `handshake.blood`, `protocol.blood`; tests in `websocket_tests.blood`).
