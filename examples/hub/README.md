# A hub, and an app that follows it

```sh
blood build artery.examples.hub.main --release -o hub
export TOKEN=$(head -c 32 /dev/urandom | base64)

CONFIG_KEY=$(head -c 32 /dev/urandom | base64) CONFIG_APPS="billing=$TOKEN" ./hub

CONFIG_CENTRAL_URL=http://localhost:3333 CONFIG_TOKEN=$TOKEN PORT=3334 ./hub      # in another terminal
```

```sh
curl localhost:3334
curl -X POST 'localhost:3333/set?app=billing&key=mail.from' -d '"ana@example.com"'
curl localhost:3334
```

```sh
curl 'localhost:3334/checkout?user=7'
curl -X POST 'localhost:3333/turn?app=billing&flag=new_checkout&on=true' -d ''
curl 'localhost:3334/checkout?user=7'
```

Each second answer has the new value, and the app was not started again. Stop the first program: the
app goes on. Keep `CONFIG_KEY`: without it the secrets do not open.

`/set` and `/turn` have no password: they are here in place of a dashboard.
