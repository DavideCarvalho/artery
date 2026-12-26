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

```sh
curl 'localhost:3334/checkout?user=7'
curl -X POST 'localhost:3333/turn?app=billing&flag=new_checkout&on=true' -d ''
curl 'localhost:3334/checkout?user=7'
```

Two apps that talk: start one more, with its own token, on port 3336, and say in the page of `billing`
that `apis.shop.url` is `http://localhost:3336`. The code says 3335, where there is nothing.

```sh
curl localhost:3334/ask-shop                                                    # shop says: somebody
curl -X POST 'localhost:3333/seal?one=billing&other=shop' -d ''                 # twice, some seconds apart
curl localhost:3334/ask-shop                                                    # shop says: billing
```

Each second answer has the new value, and the app was not started again. Stop the first program: the
app goes on. Keep `CONFIG_KEY`: without it the secrets do not open.

The page opens for this machine alone. `/turn` and `/seal` have no password: they are for
trying it.
