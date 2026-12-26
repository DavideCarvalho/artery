Makes the keys for [encrypted calls](../artery-client-sealed/README.md) in a central app, gives them out
and changes them later. No app is started again.

Each app gets its keys in its [configuration](../artery-config-fleet/README.md), in steps, so that no
call between two apps fails on the way.

```blood
Dep { name: "artery.client.sealed.fleet", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
```

## In the central app

```blood
let done = artery.client.sealed.fleet.introduce([("billing", "shop")], artery.config.Place {}, { app, question =>
    try change(app, question)          // the same that answers `artery.config.fleet.answer`
})?
```

Each call takes the next step, and `true` says that there was nothing left to do. Wait between two
calls until the apps have what changed, such as a minute: a scheduled task that calls it each minute
is enough, also for an app that is added later.

| Step | What changes |
| --- | --- |
| 1 | Both get a key and the public half of the other. They still call in the clear. |
| 2 | They seal. |

`renew("billing", ["shop", "crm"], place, ask)` gives an app another key, in four steps of the same
kind. The call that answers `true` is the last: one more begins another change.

## In the apps

```blood
let keys = artery.client.sealed.Keys.new(artery.client.sealed.Config {})
```

At the start and after each change (the last argument of `artery.config.fleet.follow`):

```blood
for problem in keys.change(artery.client.sealed.configured(artery.client.sealed.Config {}, { key => live.text(key) })) {
    std.sys.Stdio.eprintln(problem)
}
```

Seal with `SealingLive(keys.share())`, and open with `receive(keys.current(), ..)`.
[examples/hub](../../examples/hub) has all of it.

## What it writes

| Key | What it is |
| --- | --- |
| `sealed.key` | The private half of the app. A secret: encrypted in the database, and never shown. |
| `sealed.peers` | The apps it talks to, with their public halves |
| `sealed.not_yet` | Those it still calls in the clear |

## Limits

- The central app has the private half of every app. Who takes the central app and its key can read
  what they say. When that is too much, give the keys out by hand.
- It does not know whether an app is following. One that is cut off from the central app during a
  step is not understood by the others until it is back.
- The name of an API and that of its app are the same, unless `sealed.apis` says otherwise.
- The central app is not one of the apps by itself: to seal with it, give it a name in the pairs and
  read its own configuration in the same way.

## Tests

```bash
blood test packages/artery-client-sealed-fleet
```

## Module layout

Package `artery-client-sealed-fleet` (implementation in `fleet.blood`; tests in `fleet_tests.blood`).
