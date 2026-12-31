# artery.payments.sql

Keeps `artery.payments` (customers, payments, refunds, subscriptions, invoices, disputes and
webhook event ids) in a SQL database, on `artery.orm` and Blood's `sql`. For an operation it
loads the rows into the library's `BillingStore`, runs the library's own rules and writes
back what changed.

Tested on SQLite, PostgreSQL, MySQL 8.4 and MariaDB 11.4. It has not run against a real payment
gateway. The gateway for
Stripe is [`artery.payments.stripe`](../artery-payments-stripe/README.md).

## Install

It is not part of the `artery` package. This `package.blood` adds it with SQLite; then
run `blood pkg lock`. Put the release you want in `tag`.

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.payments", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-payments" } }
        Dep { name: "artery.payments.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-payments-sql" }, caps: [.Clock] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
        Grant { via: ["artery.payments.sql", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
    ]
}
```

For PostgreSQL, use `sql.pg` in place of `sql.sqlite`, with the grants of Blood's `sql.pg`. A
gateway of your own that uses `http` needs that dependency and its grants too.

## On MySQL and MariaDB

With [`artery.mysql`](../artery-mysql) in place of `sql.sqlite`. The tables are made with
`artery.orm.migrate` (or `db:migrate`): `sql.migrate` refuses. This is a whole program:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.mysql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-mysql" }, caps: [.Clock, .Fs, .Net, .Random] }
        Dep { name: "artery.orm", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-orm" }, caps: [.Clock] }
        Dep { name: "artery.payments", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-payments" } }
        Dep { name: "artery.payments.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-payments-sql" }, caps: [.Clock] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
    ]
    grants: [
        Grant { via: ["artery.mysql", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["artery.mysql", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
```

```blood
namespace app

fn charge_once() -> ()
    needs { sql.Db, artery.payments.Gateway, artery.diagnostics.Events, std.sys.Stdio }
    fails { sql.Error, artery.orm.MigrationRefused, artery.orm.Rejected, artery.payments.sql.StoreError, artery.payments.PaymentError } {
    let tables = artery.payments.sql.migrations(1, sql.Db.dialect())
    let _ = artery.orm.migrate(artery.orm.with_library(tables, []))?

    let store = artery.payments.sql.SqlStore.new()
    let input = artery.payments.CreateCustomerInput { idempotency_key: .Some("signup:1"), ..artery.payments.CreateCustomerInput.new() }
    let customer = store.create_customer("memory", input, 1_768_478_400_000)?
    let payment = store.charge(
        "memory",
        customer.id,
        artery.payments.Money.new(2990, "brl"),
        artery.payments.ChargeOptions { idempotency_key: .Some("order:1001"), ..artery.payments.ChargeOptions.new() },
        1_768_478_400_000,
    )?
    std.sys.Stdio.eprintln("payment ${payment.id} of ${payment.amount.amount}")
}

fn run(url: str)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots, std.sys.Stdio, artery.diagnostics.Events }
    fails { sql.Error, artery.mysql.Error, artery.orm.MigrationRefused, artery.orm.Rejected, artery.payments.sql.StoreError, artery.payments.PaymentError } {
    provide {
        artery.mysql.Open(artery.mysql.Config.from_url(url)?),
        artery.payments.Gateway.Memory([artery.payments.MemoryGateway.new("memory")]),
    } { charge_once()? }
}

pub fn main() -> u8 {
    provide { tls.Unaudited, std.sys.Host, artery.diagnostics.Events.Silent } {
        let url = std.sys.Env.var("DATABASE_URL") ?? ""
        let ran: Option<()> = try run(url)
        if ran.is_some() { 0 } else { 1 }
    }
}
```

What differs there:

- A key of MySQL has a length. A provider's name has at most 64 characters, an idempotency key
  500, and a gateway's id, an event id, a customer id and a subscription id 255. A longer one
  fails `StoreError.TooLong` and nothing is written. SQLite and PostgreSQL take any length. Keep
  your gateway's ids within 255: one that is longer is refused after the gateway was asked, and
  the attempt stays open.
- Ids, keys and event ids are compared byte by byte, as on PostgreSQL.
- A number for a new row is taken with one statement more.
- Two writers that deadlock: the store starts its own transaction over. Do not wrap a call in a
  transaction of yours: what you cannot do anywhere for `charge`, you also cannot here for
  `apply_webhook` without running your transaction again when it fails `sql.Error`.

## Usage

The gateway comes from `needs`: provide your layer (see
[Writing a gateway](../artery-payments/README.md#writing-a-gateway)), or `Gateway.Memory` to try it
out, and name the provider in each call.

```blood
provide {
    sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}),
    artery.diagnostics.Events.Silent,
    artery.payments.Gateway.Memory([artery.payments.MemoryGateway.new("memory")]),
} {
    let _ = sql.migrate(artery.payments.sql.migrations(1, sql.Db.dialect()))?

    let store = artery.payments.sql.SqlStore.new()
    let customer = store.create_customer("memory", input, now_ms)?
    let payment = store.charge(
        "memory",
        customer.id,
        artery.payments.Money.new(2990, "brl"),
        artery.payments.ChargeOptions { idempotency_key: .Some("order:1001"), ..artery.payments.ChargeOptions.new() },
        now_ms,
    )?
    let _ = store.refund("memory", payment.id, .None, "refund:1001", now_ms)?
}
```

The gateway layer must fail `Unavailable` whenever it cannot tell what happened, and the provider
behind it must honour idempotency keys. **An error other than a decline on the first ask closes the
key for good**: repeating it answers the same error, so a layer gives one only when nothing happened.
A name no layer serves fails `UnknownDriver` before anything is written.

A call whose stored record belongs to another provider fails `ProviderMismatch`. One database can
hold several providers: the settle job passes each attempt's own.

**Do not call `charge`, `refund`, `create_subscription`, `renew_due`, `settle`, `cancel`,
`resume`, `update_subscription` or `create_customer` inside a transaction.** The record made
before the gateway is asked has to be committed by then. The store cannot detect this.

## Public API

| Function | What it does |
| --- | --- |
| `migrations(first, dialect)`, `MIGRATION_COUNT` | The tables, for `sql.migrate` (MySQL: `artery.orm.migrate`) |
| `SqlStore.new()` | Fields `lease_ms` (60 s), `gateway_key_ttl_ms` (23 h), `subscriptions` (the mode config) |
| `create_customer`, `customer` | Customers |
| `charge`, `refund` | Money. Both require an idempotency key |
| `open_attempts`, `settle(provider, kind, key, now_ms)` | What a crash or a silent gateway left, for a job |
| `resolve_charge`, `resolve_refund`, `abandon` | Close an attempt by hand |
| `create_subscription`, `renew_due` | Subscriptions and renewals |
| `cancel`, `resume`, `update_subscription`, `extend`, `update_payment_method` | Changes |
| `receive_webhook`, `apply_webhook` | Events, once each |
| `payment`, `refunds_of`, `subscription`, `invoices`, `dispute` | Reads |
| `snapshot(request)` | A `BillingStore` for one of the payments MCP tools |

## Money and crashes

Every question to the gateway about money is first committed as an *attempt*: the key, the
whole request and a lease. The gateway is asked outside any transaction, and its answer is
committed with `done`.

| The process dies | Left behind | Repeating the call with the same key |
| --- | --- | --- |
| before the attempt is committed | nothing | starts it |
| before or while asking the gateway | `started` | after the lease: asks with the same key |
| after the answer, before committing it | `started` | after the lease: asks again, the gateway answers the same |
| after committing | `done` | answers from the database |

- While the lease holds, a second caller gets `StoreError.InProgress`.
- When the gateway answers `Unavailable` the lease is given back at once.
- The same key with another amount, currency, customer, method, payment method, external
  reference or provider is refused. A description may differ; the first one is kept.
- A declined charge is the key's answer. Use a new key to try again.
- Keys starting with `sub:` belong to the renewals.
- Amounts are `BIGINT` minor units with the currency, statuses the library's words.

**Refunds** reserve their amount under the payment's row lock before the gateway is asked, so
two partial refunds cannot add up to more than the payment. A refusal frees the reservation
only when nothing could have gone through: a decline, or a refusal of the very first ask. A
refusal of a later ask, or an unanswered one, keeps the amount reserved and the attempt open.
Only a `paid` payment can be refunded (`disputed` and `failed` ones cannot).

**Gateways forget idempotency keys.** An attempt older than `gateway_key_ttl_ms` is never
asked again: asking could charge twice. It fails `NeedsResolution`, and a subscription with
such a renewal is held. Look at the gateway, then call `resolve_charge` or `resolve_refund`
with what it did, or `abandon` if it did nothing. Set the time below your gateway's.

**Run a settle job.** Call `open_attempts` and `settle(a.provider, a.kind, a.key, now_ms)` each one that is not `stale`. An open
attempt is a charge or refund that was requested and may have happened. `settle` completes it,
also when the subscription was canceled meanwhile: if the gateway never got it, this is when
it charges. Check the gateway and `abandon` instead if it must not.

## Renewals

`renew_due(provider, now_ms, limit)` may run in several workers. Each subscription and period is
charged once, under `cycle_idempotency_key`. Each try after a recorded decline has its own key
(`:retry<n>`), so the gateway really tries again, also with a new card or price; a try without an
answer keeps its key. A worker that dies leaves an attempt that another takes over after the
lease. A charge that lands after the subscription was canceled records the period and leaves
it canceled. `extend` fails `InProgress` while a charge of the subscription is unanswered.

Workers whose `limit` is small may read the same rows and skip the ones another is working on,
so a pass can return fewer than `limit`, or none, with more still due.

## Webhooks

`receive_webhook(provider, ..)` checks the signature with the gateway and takes the event id from the signed
header. You parse the body into a `WebhookEffect`. The event id and its effect commit
together: a delivery that fails can be delivered again. The body is not stored.

- A payment status only moves forward (`artery.payments.advance_status`). A late `failed` or
  `pending` changes nothing. A won dispute is the one way from `disputed` back to `paid`.
- A refund that webhook and API call both report is counted once. Totals reported on a
  payment (`refunded_amount`) count against what is left to refund. A reported total is never
  lowered, so after a refund made at the gateway fails, the payment may keep less refundable
  than it really is.
- A canceled or ended gateway subscription does not come back. Subscription and invoice
  events older than what is stored are ignored; pass `occurred_at_ms`, or arrival order counts.
- A refund for a payment that is not stored yet fails `NotFound`, so the gateway redelivers.
- Payment events do not move managed subscriptions; only the attempt of a renewal does.

## Queries

Measured on SQLite and PostgreSQL, without begin and commit: a new charge 9 (customer by local id),
its repeat 3, a partial refund 14, opening a managed subscription 16, a renewal pass with one
due row 16, a webhook for a stored payment 5, a duplicate event 2, a tool list 2.

## MCP tools

```blood
artery.payments.call_payments_tool(store.snapshot(request)?, request)
```

The snapshot holds the one row asked for, or one page and the true total of the list. It is
good for that request only.

## Deliberately left out

Routing by payment method (name the provider you want; `PaymentsManager.driver` picks
one), `sync_payment`, gateway customer lookup, pruning of old attempts and events, and reading
webhook bodies. Gateway-owned `cancel`, `resume` and `update_subscription` keep no attempt:
repeat the call after a crash. A customer id at one provider is not checked against the
provider you charge with.

## Tests

```sh
blood test packages/artery-payments-sql
```

The same tests run on PostgreSQL once their `sql.sqlite` layers are replaced by `sql.pg.Open`.
On SQLite the parallel tests mostly take turns; on PostgreSQL the workers connect first and
start together.

On MySQL and MariaDB the whole suite runs with each test in a scratch database of its own:

```sh
ARTERY_MYSQL_URL_PAYMENTS='mysql://user:password@127.0.0.1:PORT/db?ssl-mode=disabled&allow-public-key-retrieval=true' \
ARTERY_MARIADB_URL_PAYMENTS='mariadb://user:password@127.0.0.1:PORT/db?ssl-mode=disabled' \
    python3 tools/payments-on-mysql.py
```

`blood test packages/artery-payments-sql` with the same variables also races threads in the
database of each address, whose payments tables it drops.

Six processes charging, refunding, delivering events and renewing against one database, with a
fake gateway that kept its own record, were also killed with `kill -9` about 650 times on each of
MySQL 8.4 and MariaDB 11.4: no charge was made twice or lost, no payment gave back more than was
paid, no period was billed twice and no event applied twice. The servers themselves were not
killed.
