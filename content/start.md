# Getting started

Blood is a stupidly fast language for building anything: memory-safe with
**typed effects** and **built-in verification**, no garbage collector, and a
native UI library. It compiles to native code and WebAssembly.

> **Early pre-alpha.** Cryptography and TLS are unaudited. Do not use them in
> production. Blood changes a lot between releases and makes no backward
> compatibility promises before 1.0.

## Install in a terminal

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh &&
  sh install.sh
export PATH="$HOME/.blood/bin:$PATH"

blood new hello && cd hello
blood test
blood run
```

| Platform | Needs |
| --- | --- |
| macOS 15+ on Apple Silicon | Xcode Command Line Tools |
| Linux x86-64 | glibc 2.27+, Clang 16+, an Intel Haswell or AMD Zen CPU or newer |
| Linux arm64 | glibc 2.27+, Clang 16+, an AWS Graviton2 or Raspberry Pi 5 CPU or newer |
| Windows 10/11 x86-64 | Experimental — see the Windows bootstrap guide in the repository |

To build for older CPUs, set `BLOOD_CPU=generic`. WebAssembly builds need
`wasm-ld`. On macOS and Linux, `blood update` installs the latest release, and
Blood downloads the compiler version a project pins if you don't have it.
Blood sends no usage data and never checks for updates by itself.

## Or hand it to your coding agent

Paste this prompt into your coding agent:

```text
Set up Blood from https://github.com/anomalyco/blood and read its skill.
```

The skill lives at [`skills/blood/SKILL.md`](https://github.com/anomalyco/blood/blob/HEAD/skills/blood/SKILL.md).
The same reference cards are built into the binary, offline: run
`blood guide`, `blood guide std`, or `blood guide <topic>`.

## Your first program

A project is a workspace of packages. `blood new hello` creates one package
with `workspace.blood`, `package.blood` and a source file. Add a test in a
sibling file named `*_tests.blood`:

```blood
namespace hello

pub fn greet(name: str) -> str {
    "hello, ${name}"
}

test "greets" {
    assert greet("blood") == "hello, blood"
}
```

```sh
blood test          # run the workspace tests
blood check         # type-check without running
blood run           # build and run the entry point
blood lint          # style and correctness lints
blood map 'hello.*' # list every public symbol in the package
```

## What you get out of the box

Blood is **batteries included**: native UI, HTTP, SQL, compression, data
formats and more ship from the same repository as the compiler, pinned to
your compiler version.

The framework follows the same rule. **Events and libraries are built in, not
bolted on**: there is no plugin to install to get a cache, a lock, a rate
limit, feature flags, authorization, sessions, durable workflows, payments or
an event bus. The framework emits an event for everything it does, and anyone
who wants to can read them.

- [The framework](/docs/framework/) — what "built in" means in practice.
- [Events](/docs/events/) — the bus at the centre of the framework.
- [Built-in modules](/docs/modules/) — every module, its namespace and its API.
- [Language](/docs/language/) — the whole language on one card.

## Next steps

Read the [Language](/docs/language/) card first, then
[Ownership & memory](/docs/ownership/) and [Effects & errors](/docs/effects/).
If you want to know what Blood deliberately does not have yet, read
[Traps](/docs/traps/).
