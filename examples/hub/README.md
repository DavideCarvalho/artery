# A hub, and an app that follows it

```sh
blood build artery.examples.hub.main --release -o hub
export TOKEN=$(head -c 32 /dev/urandom | base64)

CONFIG_KEY=$(head -c 32 /dev/urandom | base64) CONFIG_APPS="billing=$TOKEN" ./hub

CONFIG_CENTRAL_URL=http://localhost:3333 CONFIG_TOKEN=$TOKEN PORT=3334 ./hub      # in another terminal
```

```sh
curl localhost:3334
```

Open <http://localhost:3333/telescope/config?app=billing>, add the key `mail.from` with the text
`ana@example.com`, and ask again:

```sh
curl localhost:3334
```

Now the flags, at <http://localhost:3333/telescope/flags?app=billing>: ask, make the flag `new_checkout`,
turn it on, and ask again.

```sh
curl 'localhost:3334/checkout?user=7'
```

Two apps that talk: start one more, with its own token, on port 3336, and say in the page of `billing`
that `apis.shop.url` is `http://localhost:3336`. The code says 3335, where there is nothing.

```sh
curl localhost:3334/ask-shop                                                    # shop says: somebody
curl -X POST 'localhost:3333/seal?one=billing&other=shop' -d ''                 # twice, some seconds apart
curl localhost:3334/ask-shop                                                    # shop says: billing
```

And the database: the app keeps its notes in `app.db`. In the page, give `billing` the key
`database.url`, a secret, with another file or a `postgres://` address:

```sh
curl localhost:3334/notes -d 'a note'                                           # 1 notes, then 2, ..
curl localhost:3334/notes -d 'a note'                                           # 1 notes, on the other one
```

Each second answer has the new value, and the app was not started again. Stop the first program: the
app goes on. Keep `CONFIG_KEY`: without it the secrets do not open.

The pages open for this machine alone. `/seal` has no password: it is for trying it.
