# artery.broadcast

Who hears what: topics, publishing, authorization rules and a replay buffer. It does
no networking; `artery.server` delivers what is published to event streams and
WebSockets, and the code that publishes does not know which are which. It takes the
place of the channel layer of AdonisJS Transmit.

## Install

It comes with `artery.server`. To depend on it directly, add
`Dep { name: "artery.broadcast", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "...", path: "packages/artery-broadcast" } }`.

## Publishing

```blood
fn order_paid(id: str) -> () needs { artery.broadcast.Broadcast, artery.diagnostics.Events } {
    let _ = artery.broadcast.publish("orders/$id", "paid", "{\"total\":10}")
}
```

`data` is text; put JSON in it if you like. The answer is the event's id, or 0 when
it was refused.

## Rules

A topic is denied unless a rule allows it. The first matching rule decides.

```blood
artery.broadcast.Rules.new()
    .subscribe("news", .Public)
    .subscribe("rooms/:room", .SignedIn)
    .subscribe("users/:id", .Owner { param: "id" })   // principal == :id
    .subscribe("orders/:id", .Ask)                    // the server asks the app
    .publish("rooms/:room", .SignedIn)                // from a client
```

## API

| Name | What it is |
| --- | --- |
| `publish(topic, name, data) -> u64` | Publish from server code |
| `subscribe`, `unsubscribe`, `forget(member)` | For a server: a member is one connection |
| `denied(topic)`, `dropped(reason)` | Report a refusal or a cut-off listener |
| `Broadcast` | The service: `publish`, `listeners`, `join`, `leave`, `leave_all`, `replay`, `last_id`, `take` |
| `Broadcast.Memory(Config)` | The in-process hub |
| `Topics`, `Topics.listened(prefix)` | The topics with a listener, also provided by `Broadcast.Memory`: for a program that has to know whom to look for |
| `Broadcast.Silent` (default), `Broadcast.Recorded()` | Nothing, and for tests (`BroadcastLog.published()`) |
| `Rules`, `Access`, `Action`, `Verdict`, `match_topic`, `valid_topic` | Authorization |
| `Hub` (`new`, `publish`, `insert`, `restore`, `miss`, ..), `accepts` | For a store that shares events among processes |

`Config`: `replay` (100 events per topic), `replay_bytes` (256 KiB per topic),
`replay_topics` (1000), `max_data` (64 KiB), `topics_per_member` (64), `max_pending`
(1000 events), `start_id`.

## Behaviour

- Topics are `/`-separated segments of letters, digits and `_ - . : @ ~`, at most
  200 bytes. There are no wildcards.
- Ids increase over the whole hub. `replay(topics, after)` answers what came after
  an id, and `complete: false` when some of it is gone: pushed out of the buffer,
  in a forgotten topic, or from an id the hub never gave.
- Give `start_id` something that grows across restarts
  (`artery.server.start_id()` uses the wall clock), so that ids from the previous
  run are reported as a gap.
- The replay buffers can hold up to `replay_topics * replay_bytes` (256 MiB with
  the defaults). Lower one of them if your server publishes much data.
- A member with `max_pending` events waiting is reported in `take().lagged`.

## Events

`broadcast:published` (topic, listeners), `subscribed`, `unsubscribed`, `denied`
(topic) and `dropped` (reason). The data is never in them.

## Left out

Presence, wildcard topics, and keeping the replay buffer on disk. Sharing between processes is
[`artery.broadcast.redis`](../artery-broadcast-redis).

## Tests

```sh
blood test packages/artery-broadcast
```

With `--engine vm`, the tests that go through the layers are refused: the VM cannot
run their mutex. The hub's behaviour is tested without them.
