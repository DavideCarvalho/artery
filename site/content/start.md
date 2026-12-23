# Getting started

[Artery](/docs/framework/) is the framework for [Blood](https://blood-lang.org):
26 modules built in — cache, locks, rate limits, sessions, HTTP, feature flags,
authorization, durable workflows, payments, media, CMS, collaboration, agents
and more — all written in Blood and all sharing one event bus where every action
emits an event anyone can read.

> **Early pre-alpha.** Artery targets Blood 0.0.19 and inherits its young
> cryptography: `artery.hash`, `artery.encryption` and `artery.crypto` sit on
> `std.crypto`, which is unaudited. Do not use them to protect production
> secrets yet.

## Install Blood

Artery runs on the Blood toolchain. If you don't have `blood` yet:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh &&
  sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
```

| Platform | Needs |
| --- | --- |
| macOS 15+ on Apple Silicon | Xcode Command Line Tools |
| Linux x86-64 | glibc 2.27+, Clang 16+, an Intel Haswell or AMD Zen CPU or newer |
| Linux arm64 | glibc 2.27+, Clang 16+, an AWS Graviton2 or Raspberry Pi 5 CPU or newer |
| Windows 10/11 x86-64 | Experimental — see the Windows bootstrap guide in the Blood repository |

To install Artery, clone the workspace:

```sh
git clone https://github.com/DavideCarvalho/artery.git
cd artery
blood test
```

## Layout

```text
workspace.blood       Workspace { members: ["packages/*"] }
packages/             one Blood package per module
  artery-cache/         artery.cache
  artery-http/          artery.http
  artery-diagnostics/   artery.diagnostics  (the event bus)
  ...                   26 packages in total
examples/tour/        the code shown on the landing page
site/                 this site — landing page + docs, zero dependencies
PORTING.md            Blood 0.0.19 rules and pitfalls used while building Artery
```

Every package is self-contained: `package.blood` (name and version), the
implementation in a `*.blood` file, sibling tests in `*_tests.blood`, and a
`README.md` that documents its public API, behaviour and deliberate omissions.

## Commands

Run everything from the workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"

blood check                             # type-check the whole workspace
blood test                              # run every module's tests (native)
blood test --engine vm                  # same suite on the VM engine
blood lint                              # linter across every module
blood test packages/artery-lock         # one module
blood test --engine vm packages/...     # VM engine (no clang needed)
```

Test suites that touch host cryptography or shared state are refused by the VM
engine (`host effects require native execution`) and run natively. The module
pages list the counts for both engines.

## What you get out of the box

Artery is **batteries included**, the Blood way. There is no plugin to install
to get a cache, a lock, a rate limit, feature flags, authorization, sessions,
HTTP routing, durable workflows, payments, media, CMS, collaboration or an
agent loop. Each module is a public package in the workspace, and every module
emits an event for what it does: anyone who wants to can read them.

- [What is Artery?](/docs/framework/) — the three rules every module follows.
- [Events](/docs/events/) — the bus at the centre of the framework.
- [Built-in modules](/docs/modules/) — every module, its namespace and its API.
- [Lock](/docs/modules/lock/) — the smallest complete module and a good first read.

## How the pieces fit

- **Value-first cores.** Modules are synchronous, in-process Blood packages with
  no hidden async or I/O. A module is something you call, pass through `needs`
  or store in a struct.
- **One event bus.** Every module emits `DiagnosticEvent` envelopes on
  `artery:<module>:<event>` (and `:start` / `:end` / `:error` for spans). Subscribe
  by module, event, phase or whole channel with a `Handler`.
- **Explicit inputs.** Time arrives as `now_ms: u64`; randomness, ids and seeds
  come from the caller; state lives in in-memory stores behind traits.
- **Typed failures.** Each module exposes one error enum, compatible with `fails`
  and `?` propagation.

## Or hand it to your coding agent

Paste this into your agent:

```text
Set up Blood from https://github.com/anomalyco/blood and read its skill.
Then clone https://github.com/DavideCarvalho/artery and read PORTING.md and the
package READMEs before changing any module.
```

Blood ships a skill file and offline guide cards, so an agent can work without
network access. From a terminal with Blood installed: `blood guide`,
`blood map 'artery.*'` and `blood check`.

## Next steps

Read [Events](/docs/events/) to see how modules talk to each other, then pick a
module from [Built-in modules](/docs/modules/). If you are porting or adding a
module, [PORTING.md](https://github.com/DavideCarvalho/artery/blob/main/PORTING.md)
records the Blood 0.0.19 rules that keep the workspace green.
