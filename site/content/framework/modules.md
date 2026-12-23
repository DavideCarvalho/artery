# Artery modules

This is what "batteries included" means here. Everything below is part of Artery: one
version, tested together, no glue packages to look for. Each module is a self-contained Blood package
with a synchronous core, explicit `now_ms` clocks, in-memory stores you can
swap through a trait, and events on the shared [bus](/docs/events/).

Open a module page for its public API, behavior notes, test counts and the
exact list of what was intentionally left out.

{{MODULE_INDEX}}

## Reading these pages

Each module page follows the same structure:

- **Public API** — signatures as they exist in Blood (`blood map --sig '<ns>.*'`
  prints the live version).
- **Behaviour** — the details that matter: ordering, error variants, limits,
  round-tripping.
- **Deliberately left out** — transports, databases, dashboards, vendor SDKs and anything
  else that needs a host or a network, so you know exactly what is built in.
- **Module layout** — the files that make up the package (implementation and tests).

## Design rules shared by every module

| Rule | What it means in the API |
| --- | --- |
| **Synchronous core** | No hidden async, threads or I/O. Where something takes time, you pass `now_ms: u64`. |
| **Explicit randomness** | Nonces, seeds and ids come from the caller, so tests are deterministic. |
| **Traits for pluggable stores** | A contract (`Store`, `Disk`, `Driver`, `Repository`) plus an in-memory implementation; swap the implementation, keep the logic. |
| **Typed errors** | Each module has one error enum with `fail`-compatible variants and `?` propagation. |
| **Events built in** | Modules publish what they do on `artery:<module>:<event>`, through a service you [provide](/docs/events/). |
| **Honest omissions** | Redis and database stores of most modules, dashboards and vendor drivers are documented as left out rather than stubbed. |
