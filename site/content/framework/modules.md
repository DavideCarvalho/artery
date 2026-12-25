# Everything in Artery

First what the framework does, then the [libraries](#group-libraries) that come with it. It is one
version, tested together, with no glue packages to look for. Under each are its parts: the databases
it can keep its data in, the providers it speaks to, and what it is made of. All publish events on
the shared [bus](/docs/events/).

Open a module page for its public API, behavior notes, test counts and the
exact list of what was intentionally left out.

{{MODULE_INDEX}}

## Reading these pages

Each module page follows the same structure:

- **Public API** — signatures as they exist in Blood (`blood map --sig '<ns>.*'`
  prints the live version).
- **Behaviour** — the details that matter: ordering, error variants, limits,
  round-tripping.
- **Deliberately left out** — so you know exactly what is built in.
- **Module layout** — the files that make up the package (implementation and tests).

## Design rules shared by every module

| Rule | What it means in the API |
| --- | --- |
| **No hidden I/O** | What reads a clock, a disk or the network says so in `needs`, and you `provide` it. A test provides a fake one. |
| **Stores you can change** | A contract (`LoginStore`, `Disk`, `Mailer`) with a layer in memory for tests and one that keeps things. Your controllers do not change. |
| **Typed errors** | Each module has one error enum with `fail`-compatible variants and `?` propagation. |
| **Events built in** | Modules publish what they do on `artery:<module>:<event>`, through a service you [provide](/docs/events/). |
| **Honest omissions** | What a module does not do, and what was never tried against a real service, is written on its page. |
