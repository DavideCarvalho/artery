# Runs, files and keys of several apps

One program that closes months: a workflow that adds up, waits for somebody to approve, and sends.
It also keeps receipts, and seals notes. The environment says who keeps the runs, the files and the
keys, and the controllers in [months.blood](months.blood) and [notes.blood](notes.blood) are the same each time.

Build it from the root of the repository:

```sh
blood build artery.examples.fleet.main --release -o fleet
export MEDIA_SECRET=$(head -c 24 /dev/urandom | base64)
export CRYPTO_MASTER_KEY=$(head -c 32 /dev/urandom | base64)   # the same each time: keep it
```

## On its own

```sh
./fleet            # http://localhost:3333
./fleet work       # in another terminal, executes the runs
```

```sh
curl -d '{"month":"2026-12"}' -H 'content-type: application/json' localhost:3333/months
curl localhost:3333/months/run-1
curl -d '{"by":"Ana"}' -H 'content-type: application/json' localhost:3333/months/run-1/approve
curl -F file=@README.md localhost:3333/receipts
curl -d '{"about":"users:1","text":"hello"}' -H 'content-type: application/json' localhost:3333/notes/seal
```

The dashboards are at `/telescope/durable`, `/telescope/media` and `/telescope/crypto`.

## A central app, and one without a database

```sh
export TOKEN=$(head -c 32 /dev/urandom | base64)

DURABLE_APPS="billing=$TOKEN" MEDIA_APPS="billing=$TOKEN" CRYPTO_APPS="billing=$TOKEN" ./fleet

export DURABLE_CENTRAL_URL=http://localhost:3333 DURABLE_TOKEN=$TOKEN
export MEDIA_CENTRAL_URL=http://localhost:3333 MEDIA_TOKEN=$TOKEN
export CRYPTO_CENTRAL_URL=http://localhost:3333 CRYPTO_TOKEN=$TOKEN
PORT=3334 ./fleet          # each of these two in a terminal with the exports
./fleet work
```

Send the same requests to port 3334: the runs, the files and the keys are in the database and the folder
of the first. Stop the worker with `kill -9` in the middle of a step and start one with
`WORKER=worker-2`: it goes on with the run after 3 seconds.

## With the conversation encrypted

`./fleet identity` prints a private and a public half. Make one for each app, and give each the public
half of the other:

```sh
SEALED_KEY=$HUB_PRIVATE SEALED_PEERS=billing=$BILLING_PUBLIC SEALED_ONLY=/_durable,/_media,/_crypto ./fleet

export SEALED_KEY=$BILLING_PRIVATE SEALED_PEERS=hub=$HUB_PUBLIC
export SEALED_APIS=durable-central=hub,media-central=hub,crypto-central=hub
```

The rest is the same. The first now refuses a call to those paths that is not sealed.

## Federated

An app that keeps its own lets the dashboard of another look into it:

```sh
DURABLE_READ_TOKEN=$TOKEN MEDIA_READ_TOKEN=$TOKEN CRYPTO_READ_TOKEN=$TOKEN PORT=3335 DATABASE=crm.db FILES=crm ./fleet

DURABLE_PEERS="crm|CRM|http://localhost:3335|$TOKEN" MEDIA_PEERS="crm|CRM|http://localhost:3335|$TOKEN" CRYPTO_PEERS="crm|CRM|http://localhost:3335|$TOKEN" ./fleet
```

Pick CRM at the top of the dashboard of the second. With `DURABLE_ACT_TOKEN` in place of
`DURABLE_READ_TOKEN`, and `DURABLE_ACTS=crm` beside `DURABLE_PEERS`, it can also cancel and retry.
