## The table

`artery_chats(id, owner, version, data)`. `owner` is a hash of the tenant and the actor, `id` is
that hash and the chat id, and `data` is the chat as JSON, with the text of the messages and the
inputs and results of the tools. Protect and delete it as you would the messages: nothing here
removes a chat.

A save is one `INSERT ... ON CONFLICT DO NOTHING` or one `UPDATE ... WHERE version = ?`, which is
what makes an approved action run once across processes. Do not provide the layer inside a
transaction of your own: the approval must be committed before the action runs.

## Tests

`blood test packages/artery-chat-sql` runs on SQLite. With `PG_URL` set to a **scratch** database,
whose tables the tests drop, it also runs on PostgreSQL:

```sh
PG_URL=postgres://user:password@127.0.0.1:5432/scratch blood test packages/artery-chat-sql
```

## Module layout

Package `artery-chat-sql` (implementation in `schema.blood`, `store.blood`; tests in `pg_tests.blood`, `store_tests.blood`).
