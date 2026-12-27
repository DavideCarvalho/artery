Reads and joins what [Yjs](https://yjs.dev) writes, without its JavaScript. It is what
[artery.yjs.server](../artery-yjs-server/README.md) stands on. Use it to keep Yjs documents in a way of your
own.

```blood
Dep { name: "artery.yjs" }
```

```blood
let document = artery.yjs.merge([document, update])?
let what_they_lack = artery.yjs.missing(document, their_state)?
```

| Function | Of Yjs | What it does |
| --- | --- | --- |
| `merge(updates)` | `mergeUpdates` | One update with what is in all, in any order and with parts that come twice |
| `state(document)` | `encodeStateVectorFromUpdate` | How far a document goes, in a few bytes |
| `missing(document, state)` | `diffUpdate` | What a document has and one with that state has not |
| `has(document, update)` | | Whether a document has all of an update already |
| `check(update)` | | Fails when the bytes are not an update |
| `empty()` | | A document with nothing in it |

All fail with `Malformed` for bytes that are not of Yjs. They are safe for bytes from anybody.

## Limits

- It does not read the text or the values of a document, nor change them.
- Version 1 of the format. Yjs writes version 2 only when asked to.
- When somebody edits in the middle of an emoji, Yjs itself ends with one text or another depending on the
  order of the changes. So does this.

## Tests

`blood test packages/artery-yjs`. It was also compared with yjs 13.6.33 on several thousand documents made at
random, with texts, maps, lists, XML and documents inside documents.

## Module layout

Package `artery-yjs` (implementation in `blocks.blood`, `wire.blood`, `yjs.blood`; tests in `yjs_tests.blood`).
