A server for documents that several people edit at once, as in Google Docs. It speaks the protocol of
[Hocuspocus](https://tiptap.dev/docs/hocuspocus), so its own client works, and with it any editor that
has a Yjs binding: Tiptap, ProseMirror, Lexical, CodeMirror, Monaco, Quill.

```blood
Dep { name: "artery.yjs.server", caps: [.Random] }
```

In an app with pages in React, Vue or Svelte, `artery make:documents` writes all of this page for you, with
Tiptap as the editor: see [artery.cli](../artery-cli/README.md#documents-that-people-edit-together). What
follows is for another editor, or another kind of app.

## In the browser

```js
import { HocuspocusProvider } from '@hocuspocus/provider'

const provider = new HocuspocusProvider({ url: 'wss://shop.example/documents', name: 'plan', token })
```

`provider.document` is the `Y.Doc` to give the editor.

## In the app

```blood
if request.pathname() == "/documents" {
	return artery.yjs.server.answer(request, { token, document => who_may(token, document) })
}
```

```blood
fn who_may(token: str, document: str) -> Option<artery.yjs.server.Access> {
	if token == "ana" { .Some(.Write) } else { .None }
}
```

`.Write`, `.Read`, or `None` to refuse. It is asked when a document is opened and once a minute after, so
who loses the right is let go. The request has the cookies of the page: with `artery.login` you need no
token.

The socket has to take binary messages, and its path has to be said to `serve_live_many`:

```blood
live.socket_paths = ["/documents"]
live.socket.binary = true
live.socket.max_message = 4_194_304        // the largest paste, in bytes
```

The server's own thread answers the request that opens the socket, with the `Site` around
`serve_live_many`: there `artery.yjs.server.open_socket(request)` is enough.
[examples/documents](../../examples/documents) has all of it.

## Where they are kept

`Documents` has three operations, `load`, `add` and `mark`. [artery.yjs.sql](../artery-yjs-sql/README.md) keeps them
in a database, and `Documents.Memory` in memory, for tests. An update is kept before anybody hears of it
and before the client is told that it was, so what the client shows as saved is saved.

With several servers on one database, provide [artery.broadcast.redis](../artery-broadcast-redis/README.md)
in place of the broadcast in memory. When Redis cannot be reached people go on writing, and those on
another server see it within a minute.

## From the app

```blood
let document = artery.yjs.read(artery.yjs.server.Documents.load("plan")?)?
let words = document.text("default")
```

[artery.yjs](../artery-yjs/README.md) reads the text, the HTML and the JSON of a document.
`artery.yjs.server.send(name, update)` changes one, and whoever has it open sees it. Versions to go back to
are in [artery.yjs.sql](../artery-yjs-sql/README.md).

## What works

| | |
| --- | --- |
| Editing together | Each change reaches the others as it is made |
| Without a connection | What was written arrives when it is back, and joins what the others wrote |
| Presence | Names and cursors, gone at once when somebody leaves or drops |
| Readers | They see everything live, and what they write is refused |
| Going back | To a version, while people write |
| Many documents on one connection | Up to 32 |

## Limits

- Not there: the hooks of Hocuspocus, `stateless` messages and webhooks.
- `send` takes an update of Yjs. To write a text of yours in a document, have a client of Yjs make it.
- A change larger than the broadcast takes (64 KB in base64, `max_data`) has the others read the whole
  document again.
- The name of a document has at most 128 bytes, and one connection speaks for at most 64 people in each.
- Whether somebody may is asked once a minute, not at each letter.
- Only the first version of the update format, which is the one Hocuspocus uses.

## Events

`artery:yjs:refused` with `document`, and `artery:yjs:malformed`.

## Tests

`blood test packages/artery-yjs-server`. The client of Hocuspocus 4.11 was run against
`examples/documents`, from Node: two people, twelve at once, dropped connections, readers, the server killed
while they wrote, and two servers over Redis with one of them and then Redis killed. The editor Tiptap 3.35 was tried in two browsers. Three people saw
a document go back to a version while one of them wrote.

## Module layout

Package `artery-yjs-server` (implementation in `documents.blood`, `server.blood`; tests in `server_tests.blood`).
