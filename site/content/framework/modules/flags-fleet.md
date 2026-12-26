Flags of several apps, turned while they run.

- **Standalone**: an app keeps its own flags, in [artery.flags.sql](../artery-flags-sql/README.md).
- **Control plane**: a central app keeps them for the others, which follow it. A flag that is turned is
  turned for the next request, with no deploy.
- **Federated**: each app keeps its own, and one dashboard turns the flags of any of them.

A controller asks where it matters, with the same code in each:

```blood
if artery.flags.is_on("new_checkout", user.id, false) { .. }
```

It needs `artery.flags.Flags`. The last argument is for when there is no such flag. The second is what
splits people when a flag is on for some: the same person always gets the same answer. `is_on_for`
takes more to decide by, and `choice` is for a flag with more than two answers.

```blood
Dep { name: "artery.flags.fleet", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

The settings are those of [artery.fleet](../artery-fleet/README.md), named `FLAGS_..`, with
`FLAGS_ENVIRONMENT` (`production`). Both sides, in one program, are in
[examples/hub](../../examples/hub). It is wired as
[artery.config.fleet](../artery-config-fleet/README.md) is: `Live`, `pull`, `follow` and `Following` in the
app that follows, `answer` and `artery.follow.tell` in the central one.

Decisions are made in the app, from memory: the central app is not asked for each, nor told who the
person is.

| Token | What it may do |
| --- | --- |
| An app's | Read its own flags and change them |
| `FLAGS_READ_TOKEN` | Read this app's flags, with the ids of the people that a flag names |
| `FLAGS_ACT_TOKEN` | Change them too |

A change says which version it saw: when somebody else changed that flag since, it is refused, with 409.

## Limits

- An app that starts while the central app is away has no flags: each is its fallback.
- The rules of an app are asked for whole, up to 10 MB.
- Following configuration and flags takes a thread for each.

## Tests

```bash
blood test packages/artery-flags-fleet
```

## Module layout

Package `artery-flags-fleet` (implementation in `fleet.blood`; tests in `fleet_tests.blood`).
