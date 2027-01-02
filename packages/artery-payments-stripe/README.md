# artery.payments.stripe

Stripe as the `"stripe"` gateway of [`artery.payments`](../artery-payments/README.md).

**It has never run against Stripe.** It is tested against a fake server written from Stripe's
OpenAPI description, and its requests against `stripe-mock`. Try it with a test key and test cards
before any real money. That is why it refuses live keys unless you say `allow_live`.

The key travels through Blood's TLS, which is early and unaudited: its own documentation says not
to use it in production. Decide that before you send a key through it.

Based on API version `2026-09-30.endive` (sent with every request), read on 2026-12-23 from
[stripe/openapi](https://github.com/stripe/openapi) (`openapi/spec3.json`, commit `cd84b00`),
[idempotent requests](https://docs.stripe.com/api/idempotent_requests),
[error handling](https://docs.stripe.com/error-low-level),
[webhooks](https://docs.stripe.com/webhooks) and
[currencies](https://docs.stripe.com/currencies).

## Install

It is not part of the `artery` package. This `package.blood` adds it with the SQL store on SQLite;
then run `blood pkg lock`. Put the release you want in `tag`.

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.payments", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-payments" } }
        Dep { name: "artery.payments.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-payments-sql" }, caps: [.Clock] }
        Dep { name: "artery.payments.stripe", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-payments-stripe" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
        Grant { via: ["artery.payments.sql", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
    ]
}
```

## Use

```blood
namespace app

fn now_ms() -> u64 needs { std.sys.Clock } {
    (std.time.wall_ns() / 1_000_000).to_u64()
}

/// Charge a saved card once, however often this runs.
fn checkout(store: artery.payments.sql.SqlStore, customer_id: str, payment_method_id: str) -> ()
    needs { sql.Db, artery.payments.Gateway, artery.diagnostics.Events, std.sys.Clock, std.sys.Stdio }
    fails { sql.Error, artery.payments.sql.StoreError, artery.payments.PaymentError } {
    let options = artery.payments.ChargeOptions {
        idempotency_key: .Some("order:1001")
        payment_method_id: .Some(payment_method_id.clone())
        ..artery.payments.ChargeOptions.new()
    }
    let payment = store.charge("stripe", customer_id, artery.payments.Money.new(2990, "brl"), options, now_ms())?
    match payment.status {
        .Paid => std.sys.Stdio.eprintln("paid ${payment.gateway_id}")
        // 3-D Secure: give `artery.payments.stripe.client_secret` to Stripe.js. A webhook tells
        // when it is paid.
        .Pending => std.sys.Stdio.eprintln("waiting for the customer: ${payment.gateway_id}")
        _ => std.sys.Stdio.eprintln("not paid: ${payment.status.as_str()}")
    }
}

/// What a webhook route does with the raw body and the `Stripe-Signature` header. Answer 200
/// when this returns, and an error status when it fails, so that Stripe delivers again.
fn webhook(store: artery.payments.sql.SqlStore, config: artery.payments.stripe.Config, raw_body: str, signature: str) -> ()
    needs { sql.Db, artery.diagnostics.Events, std.sys.Clock }
    fails { sql.Error, artery.payments.sql.StoreError, artery.payments.PaymentError } {
    let delivery = artery.payments.stripe.read_webhook(config, raw_body, signature, now_ms())?
    let effect: artery.payments.sql.WebhookEffect = match delivery.effect {
        .Payment { payment } => .Payment { payment: payment.clone() }
        .Refund { refund } => .Refund { refund: refund.clone() }
        .Dispute { dispute } => .Dispute { dispute: dispute.clone() }
        .Invoice { invoice } => .Invoice { invoice: invoice.clone() }
        .Subscription { subscription } => .Subscription { subscription: subscription.clone() }
        .Ignored => .Nothing
    }
    let _ = store.apply_webhook(delivery.event(), effect, now_ms())?
}

pub fn main() -> u8 needs { std.sys.Host } {
    provide { tls.Unaudited, http.DnsLookup, http.ClientFetch(http.ClientFetchConfig.default()), artery.diagnostics.Events.Silent } {
        let key = std.sys.Env.var_non_empty("STRIPE_SECRET_KEY") ?? ""
        let secret = std.sys.Env.var_non_empty("STRIPE_WEBHOOK_SECRET") ?? ""
        let config = artery.payments.stripe.Config {
            key_namespace: "shop"
            ..artery.payments.stripe.Config.new(key).with_webhook_secret(secret)
        }
        if config.problem() is .Some(problem) {
            std.sys.Stdio.eprintln(problem)
            return 1u8
        }
        try {
            provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}) } {
                provide { artery.payments.Gateway.None, artery.payments.stripe.Stripe(config) } {
                    let _ = sql.migrate(artery.payments.sql.migrations(1, sql.Db.dialect()))?
                    let store = artery.payments.sql.SqlStore.new()
                    let customer = store.create_customer("stripe", artery.payments.CreateCustomerInput {
                        idempotency_key: .Some("signup:42")
                        email: .Some("ana@example.com")
                        ..artery.payments.CreateCustomerInput.new()
                    }, now_ms())?
                    checkout(store, customer.id, "pm_card_visa")?
                    webhook(store, config, "{}", "t=0,v1=0") catch {
                        artery.payments.PaymentError.WebhookInvalid => {}
                        _ => ?
                    }
                }
            }
            0u8
        } catch {
            _ => {
                std.sys.Stdio.eprintln("failed")
                1u8
            }
        }
    }
}
```

Webhooks go to `apply_webhook`, as above, **not** to `SqlStore.receive_webhook`: Stripe signs the
body, not an id header, and `read_webhook` takes the event id from the signed body.
`Gateway.verify_webhook` checks a signature too, with `headers.signature` set to the
`Stripe-Signature` header.

## Money

| What happens | What you get |
|---|---|
| Card declined (402) | a `Failed` payment with the intent's id |
| No answer, timeout, cut or unreadable answer, 5xx, 429, 409 | `Unavailable`, after retries with the same key |
| 401 or 403 (wrong or rotated key) | `Unavailable`: the request says nothing about the payment |
| A key already used with other parameters | `Unavailable` |
| Stripe refuses the request | `NotFound`, `InvalidAmount`, `RefundExceedsPayment`, `NotActive`, or `NotConfigured` for the rest. Nothing happened |

Stripe's own code and parameter for a refusal are published as the event `payments` /
`gateway_refused`. The message is not, since it can quote an address.

**Idempotency keys.** Every `POST` sends `Idempotency-Key: artery-<operation>-<sha256>`, made of
`key_namespace` and your key. `charge`, `refund` and `create_subscription` without a key fail
`CapabilityUnsupported` (so `PaymentsManager` needs keys here). A customer without a key, and
cancel, resume and update (which get none from `Gateway`), use a key of their own per call.

**Stripe forgets a key after 24 hours.** A repeat after that is a new charge.
`artery.payments.sql` stops repeating after 23 h (`NeedsResolution`). `PaymentsManager` and
`managed.blood` without a database keep no such limit: do not repeat an `Unavailable` charge of
theirs a day later without looking first.

**409, key in use.** Another request with this key is still running. The layer retries, then
answers `Unavailable`; ask again later with the same key.

**A saved 500.** Stripe answers some keys with the same 500 until it forgets them, whatever the
request did. Look, then close the attempt:

```blood
match artery.payments.stripe.find_charge(config, .Some(customer_gateway_id), key)? {
    .Some(payment) => { let _ = store.resolve_charge(key, payment, now_ms)? }
    // Stripe lists none. Wait some minutes before believing it.
    .None => store.abandon("charge", key, now_ms)?
}
```

`find_refund(config, payment_gateway_id, key)` does the same for `resolve_refund`. Both match the
`artery_key` metadata, so they need the same `key_namespace`.

**Give every database its own `key_namespace`.** Subscription renewals use keys like
`sub:msub_1:2026-01-01`. Two databases on one Stripe account, or a test database that was wiped,
repeat them.

Anything that changes what a `POST` sends (a new namespace, another API version of this package)
makes unanswered attempts answer `Unavailable` until resolved by hand.

## Charges

- Cards only (`credit_card`), sent as `allowed_payment_method_types[0]=card`. Pix and boleto need
  billing data and a QR code that `Payment` cannot hold.
- With `confirm: true` (the default) a `payment_method_id` is required: Stripe has no default card
  for a PaymentIntent. Without it: `NotConfigured`, nothing sent. For Stripe.js, set
  `confirm: false`; you get a `Pending` payment to confirm in the browser.

| PaymentIntent status | Payment | A managed subscription's charge |
|---|---|---|
| `succeeded` | `Paid`, or `Refunded` / `Disputed` when read later | `Paid` |
| `processing` | `Pending` | `Unavailable`; the next pass asks again |
| `requires_action`, `requires_confirmation`, `requires_capture` | `Pending`, `Pending`, `Authorized` | the intent is canceled, then `Failed` |
| `requires_payment_method` | `Failed` after an error, else `Pending` | `Failed` |
| `canceled` | `Canceled` | `Failed` |
| any other | `Unavailable` | `Unavailable` |

The last column is there because `artery.payments` counts any status but `Failed` as a paid cycle.
So **a managed subscription cannot go through 3-D Secure**, the first charge included: it is
declined. Use a Stripe subscription for that, or a card set up beforehand with Stripe.js.

`Payment` has no place for what the person has to do. The smallest change would be an
`action: Option<str>` field on `Payment` and a `BillingStatus.RequiresAction`; until then use
`client_secret`.

## Subscriptions

`create_subscription` makes a Stripe subscription. `plan_id` is a Stripe **product id**
(`prod_...`); the price is made from your amount and cycle (`WEEKLY`, `BIWEEKLY`, `MONTHLY`,
`QUARTERLY`, `SEMIANNUAL`, `YEARLY`). As in managed subscriptions, the amount is what one cycle
costs; `quantity` is kept as metadata and does not multiply it.

- `start_ms` is not supported (`CapabilityUnsupported`).
- A first charge that fails leaves it `Incomplete`.
- A new amount applies from the next cycle, without proration.
- `resume` of one not scheduled to cancel returns it unchanged, so it can be repeated.
- `unpaid` is `PastDue`; `incomplete_expired` is `Ended`.
- Cancel, resume and update keep no attempt in the store: repeat them after a crash.

## Amounts

Amounts are `artery.payments` minor units and are converted where Stripe differs: `isk` and `ugx`
are sent ×100, `mga` ÷100. `bhd`, `jod`, `kwd`, `omr`, `tnd` are thousandths and must end in 0.
Stripe's current currency page no longer states the three-decimal rule; try these in test mode
first. `iqd` and `lyd` are refused. At most 999999999999.

## Webhooks

`read_webhook` checks every `v1` signature against every secret in `webhook_secrets` (add both
while rolling one), in constant time, within 5 minutes. It refuses live-mode events without
`allow_live`. Events used: `payment_intent.*`, `charge.refunded`, `refund.*`, `charge.dispute.*`,
`invoice.*`, `customer.subscription.*`; the rest are `Ignored`. A managed subscription's charge
that is not final is `Ignored` too.

Deliveries repeat and arrive out of order. `apply_webhook` takes each id once. It refuses a refund
of a payment it does not have (`NotFound`), so Stripe retries it, for days if the payment was never
made through your database.

## API

| | |
|---|---|
| `Config.new(key)`, `with_webhook_secret`, `problem()`, `usable()` | fields: `base_url`, `allow_live`, `key_namespace`, `timeout_ms` (25 s for one operation, at most 55 s), `connect_timeout_ms`, `max_retries` (2), `max_response_bytes`, `max_pages` (10 pages of 100), `webhook_tolerance_seconds` (300) |
| `artery.payments.stripe.Stripe(config)` | every `Gateway` operation; other names go to the layer below |
| `read_webhook(config, raw_body, signature, now_ms)` | `Delivery { id, kind, occurred_at_ms, effect }`, `delivery.event()` |
| `verify_signature(raw_body, signature, secrets, tolerance_seconds, now_ms)` | `bool` |
| `find_charge`, `find_refund` | by your key |
| `client_secret(config, payment_id)` | `ClientSecret`, read with `reveal()`; only for a one-off payment that waits for the person |
| `stripe_idempotency_key(config, operation, key)` | what is sent |

A config with a `problem()` serves no provider: calls fail `UnknownDriver` before the SQL store
writes anything.

Not offered: Connect, Checkout, saving cards, tax ids (`tax_id` is not sent to Stripe), disputes
evidence, subscription schedules.

## Tests

```sh
blood test packages/artery-payments-stripe
python3 -I packages/artery-payments-stripe/testing/fake_stripe.py --spec spec3.json --port 18600
```

`testing/fake_stripe.py` is a stateful fake that checks every request and answer against
`spec3.json`, which you download from the repository above.
