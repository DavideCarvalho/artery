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

Several servers: give each the same `DATABASE` and a `REDIS_URL`, such as `redis://127.0.0.1:6379`.
