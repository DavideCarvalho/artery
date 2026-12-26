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

Each second answer has the new value, and the app was not started again. Stop the first program: the
app goes on. Keep `CONFIG_KEY`: without it the secrets do not open.

The page opens for this machine alone. `/turn` has no password: it is here in place of a dashboard.
