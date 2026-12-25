# What is Artery?

Artery is **the batteries-included framework for Blood**. An app needs a database layer,
a server, login, permissions, payments, a cache, background work and a way to see what
is going on. In Artery those are parts of one framework, not a list of packages to
choose, connect and update one by one.

Everything is written in Blood, lives in one repository and is released under one
version number.

## What ships built in

Two things. **The framework** is what an app needs every day: routes, a database, jobs, cache,
e-mail. **The libraries** are larger, have a name of their own, and also work alone in a project
that uses nothing else of Artery: AuthKit, Telescope, Durable, Media, Payments, Authz, Flags, CMS,
Collaboration and AI.

{{MODULE_GROUPS}}

Each module page is the reference: the public API, how it behaves, how it is tested, and
an honest list of what is left out.

## They work together

[App](/docs/modules/app/) links the modules through one configuration:

- An agent sees and calls only the tools its user has permission for.
- Payments go through a retry and circuit breaker policy, always with the same
  idempotency key.
- Feature flags and config are cached, and secrets never enter the cache.
- Whatever a request does, in any module, is recorded under one trace.

You can also use a single module or library by itself, without the rest.

## Three rules

1. **Batteries included.** If most apps need it, it belongs in the framework. What a
   module does not do yet is written on its page.
2. **Deterministic cores, explicit inputs.** Time, randomness and the network are
   arguments or services you `provide`, so a test can replace them and get the same
   result every time.
3. **Nothing happens in silence.** Every module [publishes an event](/docs/events/) for
   what it does: a cache hit, a denied permission, a charge. Logs, metrics, audit trails
   and tests read the same stream. When nobody
   listens, the event is never built.

## How the pieces fit

{{FRAMEWORK_DIAGRAM}}

The **modules** are the framework and its libraries, grouped here only to find them. The **bus**
carries what they publish.
**Readers** subscribe to the bus: the built-in diagnostics and Telescope
collect, sample, redact and alert, and so can your own code, with a `Handler` or
a layer of your own.

## Where to go next

- [Getting started](/docs/start/): a running app in three commands.
- [Command line](/docs/modules/cli/): what writes your models, controllers, jobs and pages.
- [Controller](/docs/modules/controller/) and [Inertia](/docs/modules/inertia/): routes, and pages for them.
- [Deploy](/docs/modules/deploy/): put it on a server.
- [ORM](/docs/modules/orm/): models, relations and transactions.
- [App](/docs/modules/app/): the configuration that links the modules.
- [Events](/docs/events/): how to read what they publish.
