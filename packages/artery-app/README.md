# artery.app

How the modules of a program work together. The modules do not know about each
other; this one links them, and one configuration says how.

## Usage

```blood
let config = artery.app.AppConfig {
    flags_ttl_ms: 30_000
    payments: artery.resilience.wrap([
        artery.resilience.circuit_breaker("gateway", 5, 30_000, 1),
        artery.resilience.retry(3, artery.resilience.fixed_backoff(200)),
    ])
}
let request = artery.context.Context { trace_id: "t1", tenant_id: .Some("acme") }

provide {
    artery.diagnostics.Events.Silent,
    artery.app.App.Standalone(config),
    artery.context.Scope.With(request),
} {
    // Everything called here is recorded in Telescope under trace t1.
}
```

Replace `Events.Silent` with a reader of your own to get the events too. List
`App.Standalone` before the context, so events arrive stamped.

## With many threads

`App.Standalone` keeps its cache and recording inside the layer. Under
`artery.server.serve_many` each thread provides its own layers, so make the state once and
give each thread an `App.Over` it:

```blood
fn attend(seat: artery.server.Seat, state: artery.app.AppState) {
    provide { artery.diagnostics.Events.Silent } {
        provide { artery.app.App.Over(state), artery.server.Outlet.At(seat) } {
            provide { Shop } { seat.attend() }
        }
    }
}

// In main:
let state = artery.app.AppState.new(config)
defer state.release()
artery.server.serve_many(3333, artery.server.Options {}, artery.server.Crew {}, { _ => () }) { seat =>
    attend(seat, state)
}?
```

The layer borrows the state from a parameter of the function that provides it.

`state.recording()` is a hold on what Telescope records, for a thread that copies it elsewhere:
[`artery.telescope.fleet.run`](../artery-telescope-fleet) takes it.

## Configuration

| Field | Default | What it does |
| --- | --- | --- |
| `telescope_entries` | `1000` | Entries Telescope keeps. `0` turns recording off, of events and of `Recorder.record` |
| `sampling`, `redaction` | keep all, default redaction | Passed to Telescope |
| `mute` | none | `module:event` names Telescope does not record |
| `tool_permission_prefix` | `tools.` | An agent tool needs the permission `<prefix><tool>` |
| `payments` | no policy | How gateway calls are repeated and stopped |
| `flags_ttl_ms`, `config_ttl_ms` | `0` | How long loaded flags and config are reused. `0` loads every time |
| `cache_entries` | `1000` | Entries the app's cache keeps |

## Public API

### Agent with authorization

`run_agent_as(..., authz, user, options)` runs an agent for a user. The model sees,
and may call, only the tools the user has permission for. Your `Policy` still
applies on top, so permission never gives back a tool the policy denies.

The model is `artery.ai.Model`: provide a layer around the call, such as
`Model.Scripted` in a test. No provider for a real model is shipped;
[writing one](../artery-ai/README.md#writing-a-provider) is a layer of that service.

`execute_proposal_as(...)` checks again when an approved proposal runs, since the
user may have lost the permission in between. It must be the same user and tenant
the run was for. Otherwise it fails `Forbidden` and the proposal stays approved.

### Payments with resilience

`charge(...)` and `refund(...)` go through the `payments` policy.
They reach the gateway through `artery.payments.Gateway`, which you provide next to `App`.

- Only `PaymentError.Unavailable`, a gateway that did not answer, is repeated and
  counted by the breaker. A declined charge is an answer, so it is not.
- An idempotency key is required, and every attempt uses it. Without one the call
  fails `GuardError.MissingIdempotencyKey` before reaching the gateway.
- `wait` receives the delay before each repeat. Sleep there: nothing in Artery
  sleeps for you.
- Keep one `artery.resilience.State` for the life of the program. The breaker's
  memory is in it.

### Flags and config with the cache

`ruleset(name, now_ms) { => load }` returns the flag ruleset, loading its JSON when
the cache has none. A ruleset that does not decode or validate is never cached.
`forget_rulesets(now_ms)` makes the next read load again.

`config_values(scope, now_ms) { => load }` does the same for the values of a config
scope. Secrets, vault references and sealed values are left out of the result and
of the cache, even when `load` returns them. Read those from the config store.
`forget_config(now_ms)` makes the next read load again.

## Standalone, tenant and control plane

`App.Standalone` runs everything in one process with its own data. The Agora
libraries also run as a tenant that gets its data from a control plane. That needs
a network client and server, which Artery does not have yet. Code written against
the `App` service and the functions here will not change when those layers exist.

## Events

This module publishes nothing under its own name. What it links publishes as
usual: `authz:decided` for each tool checked, `resilience:retry`,
`payments:unavailable` and so on. A proposal refused for lack of permission is
`agent:tool_denied` with the reason `permission`.

## Tests

```sh
blood test packages/artery-app
```

They need the native engine.
