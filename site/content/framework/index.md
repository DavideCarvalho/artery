# What is Artery?

Artery is **the framework for Blood** — built in, not bolted on. It follows
Blood's "batteries included" rule: events, configuration, feature flags, authorization, caching, locks, rate
limits, sessions, HTTP, durable workflows, payments, media, CMS, collaboration,
agents and local environments are **part of the framework** — not a menu of
third-party packages you assemble and version separately.

Everything is written in Blood, ships in the same workspace, and shares one
vocabulary: the event bus.

## Three rules

These are the rules Artery is built around. Rule 3 holds today. For rules 1 and
2 the bus and its readers exist, and wiring each module to publish on it is
[still in progress](/docs/events/).

1. **Events are the core, not a plugin.** Every module publishes typed events
   for everything it does — a cache hit, a lock taken, a route matched, a
   policy decision, a workflow step persisted, a charge settled. Emitting is a
   line in the module's own code path, not an instrumentation layer you switch
   on later.
2. **Anyone who wants to can read them.** There is no privileged observer.
   Diagnostics, Telescope, your audit log, a metrics collector and a test
   double are all just subscribers on the same bus, with the same event shape
   and the same filters.
3. **Deterministic cores, explicit inputs.** The modules are synchronous
   in-process cores with no hidden I/O. Time arrives as `now_ms: u64`,
   randomness comes from the caller, and anything host-shaped is a service you
   `provide` — so tests can replace the clock and replay the same events every
   time.

## How the pieces fit

{{FRAMEWORK_DIAGRAM}}

The **bus** carries every event. The **modules** are Artery's built-in
features; groups are shown for navigation only, all of them ship together.
**Readers** subscribe to the bus: the built-in diagnostics and Telescope
collect, sample, redact and alert; on top of that the durable engine, the agent
governance layer and the authorization cache consume the same stream; and so
can your code with a `Handler`.

## What ships built in

{{MODULE_GROUPS}}

Each module page is the reference for what Artery gives you: the public API,
behaviour notes, the test coverage, and an honest list of what is deliberately
left out (network transports, dashboards, external database stores, vendor SDKs
and other host-specific parts). Everything on these pages is written in Blood
and ships with the workspace; nothing needs to be wired up or versioned on its
own.

## Start with events

If you only read one page of the documentation, read
[Events](/docs/events/). It explains the wire format, how to subscribe, how to
record and replay, and lists every event each module publishes.

Or go straight to the modules — [Lock](/docs/modules/lock/) is the smallest
complete module and a good first read.
