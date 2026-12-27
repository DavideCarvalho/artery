Reads what [Yjs](https://yjs.dev) writes, without its JavaScript: the text of a document for a search, its
HTML for a message or a PDF, and the way back to an earlier copy of it. It is what
[artery.yjs.server](../artery-yjs-server/README.md) stands on.

```blood
Dep { name: "artery.yjs" }
```

## Read a document

```blood
let document = artery.yjs.read(bytes)?
let words = document.text("default")
let page = document.html("default")
```

`"default"` is the name the editor uses: Tiptap says `default`, Lexical `root`, and with
`doc.getText('notes')` it is `notes`. `document.names()` gives those that are there.

| Function | What it gives |
| --- | --- |
| `text(name)` | The words, a line for each paragraph. For Tiptap, ProseMirror, Lexical, Quill and a plain `Y.Text` |
| `html(name)` | HTML of what Tiptap or ProseMirror wrote. It has no script, whatever people put in |
| `tiptap(name)` | The JSON that Tiptap and ProseMirror take as content |
| `delta(name)` | `Y.Text.toDelta()`, which Quill takes |
| `map(name)`, `list(name)` | `toJSON()` of a `Y.Map` and a `Y.Array` |
| `nodes(name)` | What is there, as elements and texts for you to walk |

`html` knows the elements and marks of Tiptap's StarterKit, and tables, tasks, images, mentions, colors and
alignment. For one of your own, walk `nodes` and give the rest to `artery.yjs.html_of`.

## Go back

```blood
let update = artery.yjs.restored(document, version, writer)?
```

The update that takes `document` back to `version`, an earlier copy of it. Only what is different is
written, so those who have it open keep their place, and what they write at the same moment stays. `writer`
is a number at random under 4294967296. [artery.yjs.sql](../artery-yjs-sql/README.md) keeps versions and
does this for you.

## Join and compare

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

- To change a document there are `restored` and the updates a client made. It does not write a text or a
  value of yours in one.
- What is nested deeper than 200 is left out when reading. So are documents inside documents.
- Going back cannot join again an emoji that somebody cut in the middle.
- Version 1 of the format. Yjs writes version 2 only when asked to.
- When somebody edits in the middle of an emoji, Yjs itself ends with one text or another depending on the
  order of the changes. So does this.

## Tests

`blood test packages/artery-yjs`. It was also compared with yjs 13.6.33 on several thousand documents made at
random, with texts, maps, lists, XML and documents inside documents: joined, read, taken back and forward
again, also while somebody else wrote. The text of Lexical was compared with that of `@lexical/yjs`.

## Module layout

Package `artery-yjs` (implementation in `.blood`, `blocks.blood`, `document.blood`, `html.blood`, `place.blood`, `restore.blood`, `wire.blood`, `yjs.blood`; tests in `document_tests.blood`, `yjs_tests.blood`).
