Configuration of several apps, changed while they run.

- **Standalone**: an app keeps its own configuration, in [artery.config.sql](../artery-config-sql/README.md).
- **Control plane**: a central app keeps it for the others, which follow it. A change is there for the
  next request, with no deploy.
- **Federated**: each app keeps its own, and one dashboard changes any of them. The change is made in
  the app it is about.

A controller reads a value where it uses it, and it is the same code in each:

```blood
let from = artery.config.text("mail.from", "nobody@example.com")
let tries = artery.config.count("mail.tries", 3)
```

It needs `artery.config.Values`. The second argument is for when the key is not there, or is of another
kind. There are `text`, `count`, `number`, `flag`, and `read<T>` for a list or an object.

```blood
Dep { name: "artery.config.fleet", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

The settings are those of [artery.fleet](../artery-fleet/README.md), named `CONFIG_..`, with
`CONFIG_ENVIRONMENT` (`production`) and `CONFIG_LABEL` (`main`) to say which configuration of the app
it is. Both sides, in one program, are in [examples/hub](../../examples/hub).

## An app that follows

It has two things of its own: the address of the central app and its token.

```blood
let live = artery.config.fleet.Live.new()
let had = artery.config.fleet.pull(fleet, live, place)     // before it answers anybody
```

Each thread that answers has `artery.config.fleet.Following(live.share())`. One more thread, for the
whole process, keeps up:

```blood
artery.config.fleet.follow(fleet, live, place, artery.follow.Options {}, { => seat.closing() }, { version => () })
```

| How it knows | |
| --- | --- |
| It is told | It keeps an event stream open to the central app, and asks for the values when it hears of a change. What it hears is a number, never a value |
| It asks | Each `every_ms`, 15 s unless you say, also while the stream is open: a notice can be lost |

When the central app goes away, the app goes on with the values it had, and asks again until it is
back. `Live.heard()` says when it last answered, for a health page.

## The central app

Before its own routes:

```blood
let asked = artery.config.fleet.answer(fleet, request, { app, question => try change(store, app, question) })
if asked is .Some(response) { return response }
```

where `change` is `store.answer_for(app, question, now)` and, when that answers `Changed { version }`,
`artery.follow.tell(fleet, app, version)`. For the streams, serve with
`artery.server.serve_live_many`, with `artery.follow.rules(..)` around your rules, and publish
through `artery.server.Publishing.At(seat)`. Without that, the apps still ask.

With several processes, [artery.broadcast.redis](../artery-broadcast-redis/README.md) has what one tells
reach the apps that listen to the others.

| Token | What it may do |
| --- | --- |
| An app's | Read its own configuration with its secrets, and change it |
| `CONFIG_READ_TOKEN` | See the keys and the values of this app, but no secret |
| `CONFIG_ACT_TOKEN` | Change them too, and still see no secret |

## Addresses and keys of other apps

```blood
{ version =>
    for problem in apis.change(live.apis(fleet, in_the_code)) { std.sys.Stdio.eprintln(problem) }
}
```

As the last argument of `follow`, and once after `pull`: the APIs that the app calls are then where
the configuration says, in `apis.NAME.url` and the other keys of
[artery.client](../artery-client/README.md). The address of the central app itself is only taken from
its own settings. [artery.client.sealed.fleet](../artery-client-sealed-fleet/README.md) gives out the
keys to encrypt those calls.

## Limits

- An app that starts while the central app is away has no values, only what is written in the code.
- The values travel with the secrets of the app: the address must be `https`, unless it is this
  machine or `CONFIG_PRIVATE` is set. `artery.client.sealed` encrypts them too.
- What is made when the app starts, such as a pool of connections, does not change by itself yet.
- A configuration is at most 1 MB.

## Tests

```bash
blood test packages/artery-config-fleet
```

## Module layout

Package `artery-config-fleet` (implementation in `fleet.blood`, `live.blood`; tests in `fleet_tests.blood`).
