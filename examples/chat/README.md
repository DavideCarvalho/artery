# chat

A chat in the browser with [`useChat`](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot), answered by
[`artery.chat`](../../packages/artery-chat) a few words at a time. The model can look up the
weather, and it can send an umbrella once you allow it.

```sh
(cd examples/chat/page && npm install && npm run build)
blood build artery.examples.chat.main -o chat && ./chat
```

Run it from the workspace root and open `http://127.0.0.1:3333`. No key is needed: a small demo
model answers. With `ANTHROPIC_API_KEY` set, Claude does.

| Setting | |
| --- | --- |
| `PORT` | 3333 |
| `CHAT_DB` | The SQLite file with the chats, `chat.db` |
| `CHAT_PAGE` | The built page, `examples/chat/page/dist` |

`main.blood` serves with `artery.server.serve_many`: 64 threads, each with its own database
connection and model. A chat keeps one of them while it is being answered.

`./examples/chat/try.sh` builds it and checks it with `curl`; it does not need npm.

It is an example. A visitor is a random cookie, there is no limit on how much one may ask, and
there is no TLS.
