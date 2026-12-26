Encrypts what apps say to each other through [artery.client](../artery-client/README.md), and signs it. Each call is sealed for the app that is called, so nothing between the two reads it, such as a proxy
that ends the TLS. The one that is called knows for sure who called.

It is optional. The declared APIs and the controllers stay as they are.

> **Warning:** it stands on Blood's `std.crypto`, which is **unaudited pre-alpha** software. Use it
> with `https`, and not in place of it.

```blood
Dep { name: "artery.client.sealed", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

`.Env` is for `Config.from_env`: leave it out if you fill `Config` yourself.

## The keys

Each app has a private half, which stays in it, and a public half, which the others have. Make them
once for each app:

```blood
let one = artery.client.sealed.new_identity()?       // one.private_key and one.public_key
```

`Config.from_env()` reads:

| Variable | What it is |
| --- | --- |
| `SEALED_KEY` | This app's private half |
| `SEALED_PEERS` | The apps it talks to, with their public halves: `billing=PUBLIC,shop=PUBLIC` |
| `SEALED_APIS` | When an API is not named as its app is: `billing-reports=billing` |
| `SEALED_ONLY` | Paths that refuse a call that is not sealed: `/internal,/_crypto` |

Print `Config.problems()` when the app starts, and stop if there are any. Without settings, nothing is
sealed.

## The app that calls

Around the code that calls, inside `Calls.Live`:

```blood
provide { artery.client.Calls.Live(apis.share()) } {
    provide { artery.client.sealed.Sealing(sealed) } { .. }
}
```

Calls to a peer are sealed, and those to any other API go as they went. **A call to a peer never goes
in the clear**: when it cannot be sealed, or its answer comes unsealed, it fails.

New tries, time limits and the stop when the other side is down work as before. Telescope shows the
route of each call, as always, and not what was in it.

## The app that is called

Around everything it answers, with one `Seen` for the whole process:

```blood
artery.client.sealed.receive(sealed, request, { id => seen.first(id) }, { inner => site(inner) })
```

`artery.client.sealed.caller(inner)` is the app that made the call, or `None` when it was not sealed.
Nobody can pretend it: a header that says so from outside is removed.

A layer that does this for `artery.server` is in [examples/fleet](../../examples/fleet).

## What is hidden

| Hidden | Seen |
| --- | --- |
| The method, the path, the query and the body | That one app called another, when, and how much it sent |
| The headers of the call and of the answer | The headers of `Settings`, such as `bearer(token)`, and those of the trace |
| The status, when it worked | The status, when it is 400 or more |

A call is refused when a byte of it changed, when it is more than two minutes old, or when it is for
another app. One that may not be done twice, such as a POST, is taken once.

## Change a key

1. On the app that changes: `SEALED_KEY=old|new`. It uses the old one, and opens what comes for either.
2. On each of the others: the peer is `new|old`. The first is the one they use.
3. On the app: `SEALED_KEY=new`. Then leave only `new` on the others.

Wait at each step until all of them have it. In this order calls go both ways the whole time. (The
README of 0.23.0 had `new|old` in the first step: with it, the calls that app makes fail until the
others have the new key.)

[artery.client.sealed.fleet](../artery-client-sealed-fleet/README.md) does this from a central app.

## Keys that change while the app runs

`Keys` holds the settings for all the threads. `SealingLive(keys.share())` takes the place of
`Sealing(sealed)`, and `receive(keys.current(), ..)` that of `receive(sealed, ..)`:

```blood
let keys = artery.client.sealed.Keys.new(artery.client.sealed.Config.from_env())
for problem in keys.change(other) { std.sys.Stdio.eprintln(problem) }        // from the next call on
```

## With the central app

`artery.durable.fleet`, `artery.media.fleet` and `artery.crypto.fleet` call through `artery.client`,
so what they say is sealed too. Their APIs are named `durable-central` and `durable-of-APP`, and so on:

```sh
SEALED_APIS=durable-central=hub,media-central=hub,crypto-central=hub
```

## Limits

- The clocks of the apps must be right, to two minutes.
- `Seen` is of one process. With several behind one address, a POST that somebody recorded could be
  sent again to another of them within two minutes: give `first` a place that all of them look at,
  such as a table with the id as its key.
- `Seen` starts empty: the same is true after a restart.
- Whoever takes an app's private half opens the calls to it that were recorded before, too.
- Both apps need Artery. It is not for browsers, nor for the APIs of others.
- Without a central app the keys are given to each app by hand.

## Tests

```bash
blood test packages/artery-client-sealed
```

## Module layout

Package `artery-client-sealed` (implementation in `calls.blood`, `keys.blood`, `live.blood`, `receive.blood`, `wire.blood`; tests in `sealed_tests.blood`).
