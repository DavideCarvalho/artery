# Documents that several people edit at once

```sh
blood build artery.examples.documents.main --release -o documents
./documents
```

It answers the client of Hocuspocus at `ws://localhost:3333/documents`:

```js
import * as Y from 'yjs'
import { HocuspocusProvider } from '@hocuspocus/provider'

const provider = new HocuspocusProvider({ url: 'ws://localhost:3333/documents', name: 'plan', token: 'ana' })
provider.document.getText('body').observe(() => console.log(provider.document.getText('body').toString()))
provider.document.getText('body').insert(0, 'Hello. ')
```

Run it in two terminals: each sees what the other writes. The token `reader` may only read, and names that
begin with `private/` are for `ana`. The documents are in `documents.db`: stop the server and start it again,
and they are there.

What the server does with a document by itself:

```sh
curl 'localhost:3333/text?document=plan&token=ana&name=body'
curl -X POST 'localhost:3333/versions?document=plan&token=ana&title=First'
curl 'localhost:3333/versions?document=plan&token=ana'
curl -X POST 'localhost:3333/restore?document=plan&token=ana&id=1'
```

`/html` gives what Tiptap wrote, as HTML. Whoever has the document open sees it go back.

To take this example out of the repository, give the package a name of your own: those that begin with
`artery.` are taken, and `blood pkg lock` refuses them.

Several servers: give each the same `DATABASE` and a `REDIS_URL`, such as `redis://127.0.0.1:6379`.
