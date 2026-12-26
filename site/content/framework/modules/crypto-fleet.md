Encryption keys of several apps.

- **Standalone**: an app keeps its keys in its own database. It needs none of this.
- **Control plane**: a central app keeps the keys of the others. No key ever leaves it: an app sends
  what is to be encrypted or opened, and gets the answer.
- **Federated**: each app keeps its own keys, and one dashboard looks after all of them. A rotation
  asked for there is done in the app that has the key.

The controllers are the same in each: `artery.crypto.encrypt("pii", email, "users:${user.id}")?`.

| Mode | Where the keys live | When another app is down |
| --- | --- | --- |
| Standalone | The app's database | Not affected |
| Control plane | The central app's database | The central app down: calls fail with 503, and nothing is encrypted or opened |
| Federated | Each app's database | Its page says that it is not answering |

```blood
Dep { name: "artery.crypto.fleet", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

The settings are those of [artery.fleet](../artery-fleet/README.md), named `CRYPTO_..`. A whole
program, in every mode, is in [examples/fleet](../../examples/fleet).

## An app whose keys are kept by the central one

```blood
let fleet = artery.crypto.fleet.from_env()            // CRYPTO_CENTRAL_URL and CRYPTO_TOKEN
let apis = artery.client.Apis.new(fleet.apis())       // and the app's own

provide { artery.crypto.fleet.CentralCrypto(fleet), artery.crypto.fleet.CentralKeys(fleet) } { .. }
```

It needs no master key. Its texts travel to the central app, so the address must be `https`, unless
it is this machine or `CRYPTO_PRIVATE` is set.

## The central app

Before its routes, with `store` of [artery.crypto.sql](../artery-crypto-sql/README.md):

```blood
let asked = artery.crypto.fleet.answer(fleet, request, { app, question => try store.answer_for(app, question) })
if asked is .Some(response) { return response }
```

| Token | What it may do |
| --- | --- |
| An app's | Use, make and rotate its own keys. A key of another app answers as one that is not there |
| `CRYPTO_READ_TOKEN` | See this app's keys and records |
| `CRYPTO_ACT_TOKEN` | Change this app's keys too, and delete one that is deletable |

An app cannot make a key deletable, so a stolen token of it cannot destroy a key that was protected.
It can read what the app can. No dashboard token uses a key: it never encrypts, opens or signs.

## One dashboard

```blood
artery.crypto.ui.answer(request, dashboard, fleet.others(), { app, question =>
    try artery.crypto.fleet.board(fleet, app, question, { of, asked => try store.answer_for(of, asked) })
})
```

A peer is only read, unless it gave its `CRYPTO_ACT_TOKEN` and is named in `CRYPTO_ACTS`.

In an app whose keys are at the central one, the last part is
`{ _, asked => try artery.crypto.Keys.ask(asked) }`.

## Limits

- Each call is a request to the central app. For a list, `decrypt_all` opens up to 100 texts in one.
- Moving keys from an app to the central one is not possible: decrypt there and encrypt here.

## Tests

```bash
blood test packages/artery-crypto-fleet
```

## Module layout

Package `artery-crypto-fleet` (implementation in `fleet.blood`; tests in `fleet_tests.blood`).
