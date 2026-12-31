What `artery.config.fleet` and `artery.flags.fleet` are made of: an app keeps up, while it runs, with
what a central app keeps for it. An app uses those. Use this one for a library of your own that is
shared through [artery.fleet](../artery-fleet/README.md).

```blood
Dep { name: "artery.follow", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

It is told of a change, and it asks from time to time, for a notice can be lost.

## The central app

```blood
if artery.follow.changes(fleet, request) is .Some(stream) { return stream }    // before the other questions
artery.follow.tell(fleet, app, version)                                        // after a change that worked
```

`GET /_notes/v1/changes` is then an event stream for a `fleet` of the kind `notes`, that an app opens
with its token. It needs `artery.server.serve_live_many`, `artery.follow.rules(..)` around the rules of
`artery.server.Realtime`, and `artery.server.Publishing.At(seat)` where `tell` is called. A notice has
the number of the version and nothing else.

With several processes, use [artery.broadcast.redis](../artery-broadcast-redis/README.md): what one tells
reaches the apps that listen to the others.

## The app that follows

```blood
provide { tls.Unaudited, artery.client.Names, http.Client.Reactor(artery.follow.transport(fleet)) } {
    artery.follow.follow(fleet, artery.follow.Options {}, { => seat.closing() }, { => look() })
}
```

`look` asks for what there is and keeps it. It is called at the start, when the central app says that
something changed, each `every_ms` (15 s), and when the stream is open again after it was cut. The
function returns when the app stops: give it a thread of its own, one for each process.

| When | What happens |
| --- | --- |
| The central app is away | It is asked again after 1 s, then 2, up to 30, and never less often than `every_ms` |
| It has no event streams | Asking is all there is |
| A line of the stream says nothing it knows | It is left |

## Tests

```bash
blood test packages/artery-follow
```

## Module layout

Package `artery-follow` (implementation in `follow.blood`, `hub.blood`; tests in `follow_tests.blood`).
