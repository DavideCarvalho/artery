# Use Blood with your agent

Blood is designed to be driven by coding agents as much as by people. The
compiler ships with everything an agent needs to work offline: a skill file, a
built-in guide, machine-readable symbol maps and JSON diagnostics.

## The prompt

```text
Set up Blood from https://github.com/anomalyco/blood and read its skill.
```

That installs the toolchain, reads
[`skills/blood/SKILL.md`](https://github.com/anomalyco/blood/blob/HEAD/skills/blood/SKILL.md)
and loads the reference cards for the language and its traps.

## Reference cards, offline

The cards on this site are mirrors of `blood guide <topic>`. From any
terminal with Blood installed:

```sh
blood guide            # one-screen start
blood guide std        # everyday std signatures
blood guide language   # syntax, types, structs, enums, traits, generics
blood guide traps      # compiler traps and what Blood does not have yet
blood guide            # lists every topic
```

The source of truth is the repository's
[`docs/guide`](https://github.com/anomalyco/blood/tree/HEAD/docs/guide) folder;
this site's [language cards](/docs/language/) are synced from it.

## Tools an agent can call

| Command | What it answers |
| --- | --- |
| `blood check` | Does this compile? Reuses earlier results, so it is fast on edits. |
| `blood test` | Run tests; skips tests whose results can't have changed. |
| `blood map --sig 'std.*'` | What are the exact signatures? |
| `blood show --docs <symbol>` | Show one symbol with its docs. |
| `blood lint` | Style and correctness findings. |
| `blood --json check` | Typed JSON diagnostics (`ok` + sorted diagnostics). |
| `blood guide <topic>` | The offline reference card for a topic. |

## Tips that save agents time

- **Blood is strict about syntax.** `let` is mutable by default (never write
  `let mut`); parameters are read borrows unless marked `mut`/`move`; there
  are no closures stored in fields and no trait objects.
- **Read the skill before the language.** Blood has no imports, no `::`, no
  `as`, no `Some(x)` without a qualifier in untyped positions, and no
  lifetimes.
- **Run `blood test <file>` on the file you edited.** It narrows the scope to
  sibling tests and their one-hop callers.
- **Let the compiler teach.** Most traps have a diagnostic code you can look
  up in [Traps](/docs/traps/).

## This documentation site

The docs site is plain static HTML with a tiny Node build script, so an agent
can regenerate it after a content change:

```sh
node sync-content.mjs   # vendor guide cards + framework module pages
node build.mjs          # write dist/
node serve.mjs          # preview on http://localhost:4173
```
