# artery.payments

A self-contained Blood 0.0.19 port of the core of `@adonis-agora/payments` (AdonisJS / TypeScript):
money arithmetic, billing domain records, an in-memory billing store, a provider-agnostic driver
contract with a deterministic fake gateway, managed subscription lifecycles, metered billing and
Standard Webhooks signature verification.

Package: `artery.payments` (`0.6.0`). Namespace: `artery.payments`. No external Blood dependencies
beyond `std` (time formatting, crypto HMAC-SHA256, hex/base64 encoding).

## Files

| File | Contents |
| --- | --- |
| `package.blood` | Package manifest (`name: "artery.payments"`, `version: "0.6.0"`). |
| `money.blood` | `Money`, `MoneyError`, ISO 4217 exponent table, decimal format/parse, arithmetic, comparisons, allocation. |
| `domain.blood` | Errors, statuses, payment methods, domain records, inputs, `SubscriptionsConfig`, `BillingStore`. |
| `period.blood` | `DAY_MS`, retry backoff table, UTC date formatting, cycle period arithmetic, cycle idempotency key. |
| `webhook.blood` | HMAC-SHA256 helpers, constant-time comparison, Standard Webhooks payload/key/signature verification. |
| `driver.blood` | `PaymentsDriver` trait, `DriverCapabilities`, deterministic `MemoryDriver` fake gateway. |
| `managed.blood` | Managed subscription create/renew/cancel/resume/update/extend/payment-method flow and metered billing. |
| `manager.blood` | Generic `PaymentsManager<D>` with driver registry, method routing, config, store mirroring and lifecycle facade. |
| `*_tests.blood` | Sibling tests: `money_tests.blood`, `webhook_tests.blood`, `lifecycle_tests.blood`, `manager_tests.blood`, `store_tests.blood`, `events_tests.blood` (70 tests total). |

## Quick start

```blood
let manager = PaymentsManager.new(MemoryDriver.new("memory"))
let customer = manager.create_customer(CreateCustomerInput {
    idempotency_key: .Some("signup:42")
    email: .Some("ana@example.com")
}, now_ms)?

let payment = manager.charge(
    customer.id.clone(),
    Money.parse("29.90", "BRL")?,
    ChargeOptions { idempotency_key: .Some("order:1001"), ..ChargeOptions.new() },
    now_ms,
)?

let refund = manager.refund(payment.id.clone(), .Some(Money.parse("10.00", "BRL")?), .None, now_ms + 1_000u64)?
```

Managed subscriptions:

```blood
let driver = MemoryDriver.new("memory")
let store = BillingStore.new()
let created = create_managed_subscription(
    mut driver,
    mut store,
    SubscriptionRequest.new("cus_1", "plan_pro", Money.new(2990i64, "brl")),
    now_ms,
)?
let outcomes = renew_due_managed_subscriptions(mut driver, mut store, created.current_period_end_ms, 100u64)
```

Through the manager, set `SubscriptionsConfig { mode: .Some(.Managed), ..SubscriptionsConfig.new() }`
(or pass `managed: .Some(true)` on a request) and use `manager.create_subscription`, `manager.cancel`,
`manager.resume`, `manager.update_subscription`, `manager.renew_due`.

## Money

- `Money { amount: i64, currency: str }`: minor units plus a lowercase 3-letter currency code.
- `currency_exponent(currency) -> u8` uses the full `MINOR_UNITS` table from `money.ts`: default `2`;
  zero-decimal currencies (`JPY`, `KRW`, etc.) `0`; three-decimal currencies (`KWD`, `BHD`, etc.) `3`.
- `Money.new`, `Money.zero`, `Money.same_currency`, `Money.add`, `Money.sub`, `Money.mul`,
  `Money.cmp -> Ordering`, `Money.is_zero/is_negative/is_positive`.
- Arithmetic and comparisons reject mismatched currencies (`CurrencyMismatch`) and overflow
  (`Overflow`) using checked integer ops. No floating point is used anywhere in `Money`.
- `format_decimal(amount, currency)` / `Money.format()` render plain decimals (`19.90`, `1990`,
  `1.990`); `parse_decimal(text, currency)` / `Money.parse()` parse sign, optional whitespace and at
  most `exponent` fractional digits; extra decimals or malformed text fail `InvalidDecimal`.
- `allocate_amount(amount, weights)` / `Money.allocate(weights)` split without losing or inventing a
  minor unit (largest-remainder allocation; handles negative amounts; empty weights yield `[]`; all-zero
  weights fail `ZeroWeight`; `i64.MIN` negation fails `Overflow`).

## Time and periods

Every operation that needs the clock takes an explicit `now_ms: u64` (Unix milliseconds). Nothing in
the package reads the wall clock.

- `format_date_ms(ms)` formats the UTC `YYYY-MM-DD` used in cycle keys.
- `advance_period_by(from_ms, cycle, count)` / `advance_period(from_ms, cycle)` support `WEEKLY`,
  `BIWEEKLY`, `MONTHLY`, `QUARTERLY`, `SEMIANNUAL(L)Y`, `YEARLY` (case-insensitive). Calendar math
  clamps month ends (Jan 31 + 1 month = Feb 28/29; leap-day + 1 year = Feb 28) and multi-cycle shifts
  anchor on the original date.
- `cycle_idempotency_key(subscription_id, period_start_ms)` is
  `sub:<subscription_id>:<YYYY-MM-DD>`, making each cycle's charge idempotent.
- `DEFAULT_RENEWAL_RETRY_DELAYS_HOURS = [1, 6, 24, 72]`; `next_retry_at(now, failure_count, delays)`
  repeats the last delay after the table ends.

## Drivers and manager

Blood has no trait objects, so the manager is generic over one concrete cloneable driver type
`PaymentsManager<D: PaymentsDriver + Clone>`. Each operation clones the selected registered driver,
runs it, and writes the mutated clone back, preserving gateway state (id counters, idempotency caches,
subscriptions, refunds).

`PaymentsDriver` trait methods:

```blood
fn provider(d: Self) -> str
fn supported_methods(d: Self) -> Vec<str>
fn capabilities(d: Self) -> DriverCapabilities
fn create_customer(mut d: Self, input: CreateCustomerInput, now_ms: u64) -> Customer fails { PaymentError }
fn find_customer(d: Self, customer_id: str) -> Option<Customer>
fn charge(mut d: Self, req: ChargeRequest, now_ms: u64) -> Payment fails { PaymentError }
fn find_payment(d: Self, gateway_id: str) -> Option<Payment>
fn refund(mut d: Self, payment_gateway_id: str, amount: Option<i64>, idempotency_key: Option<str>, now_ms: u64) -> Refund fails { PaymentError }
fn create_subscription(mut d: Self, req: SubscriptionRequest, now_ms: u64) -> Subscription fails { PaymentError }
fn cancel_subscription(mut d: Self, gateway_id: str, at_period_end: bool, now_ms: u64) -> Subscription fails { PaymentError }
fn resume_subscription(mut d: Self, gateway_id: str, now_ms: u64) -> Subscription fails { PaymentError }
fn update_subscription(mut d: Self, gateway_id: str, amount: Option<i64>, description: Option<str>, now_ms: u64) -> Subscription fails { PaymentError }
fn find_subscription(d: Self, gateway_id: str) -> Option<Subscription>
fn list_invoices(d: Self, customer_id: str) -> Vec<Invoice>
fn verify_webhook(d: Self, raw_body: str, headers: WebhookHeaders, now_ms: u64) -> bool
```

`MemoryDriver.new(provider)` is a deterministic fake gateway: sequential ids (`cus_N`, `pi_N`,
`re_N`, `gsub_N`), card/Pix/boleto support, idempotency caches for customers, successful charges,
refunds and subscriptions, configurable declines via `fail_next_charge` / `fail_charges`, and
`with_webhook(secret, encoding, tolerance_seconds)`, `with_methods([...])`,
`with_capabilities(...)` builders. A declined charge is returned as a `Failed` payment and is not
cached under its idempotency key, so a retry with the same key can succeed.

Manager API highlights:

```blood
PaymentsManager.new(driver) -> PaymentsManager<D>
manager.register(name, driver)
manager.route(method, driver_name)
manager.set_subscriptions_config(config)
manager.names() -> Vec<str>
manager.default_name() -> Option<str>
manager.driver(name: Option<str>) -> D fails { PaymentError }
manager.use(name: Option<str>) -> D fails { PaymentError }
manager.set_default(name) -> () fails { PaymentError }
manager.create_customer(input, now_ms) -> Customer fails { PaymentError }
manager.charge(customer_id, money, options, now_ms) -> Payment fails { PaymentError }
manager.refund(payment_id, amount: Option<Money>, idempotency_key: Option<str>, now_ms) -> Refund fails { PaymentError }
manager.create_subscription(request, now_ms) -> SubscriptionResult fails { PaymentError }
manager.cancel(subscription_id, at_period_end, now_ms) -> Subscription fails { PaymentError }
manager.resume(subscription_id, now_ms) -> Subscription fails { PaymentError }
manager.update_subscription(subscription_id, update, now_ms) -> Subscription fails { PaymentError }
manager.renew_due(now_ms, limit) -> Vec<RenewalOutcome>
manager.sync_payment(payment_gateway_id, driver_name: Option<str>) -> Option<Payment>
```

`driver(name)` resolves a registered driver name first, then a provider name, then the method routing
table; `.None` selects the default (first registered unless changed with `use` / `set_default`).
`charge` stores declined attempts as `Failed` payments and refuses non-positive amounts, unknown
customers and unsupported methods (`CapabilityUnsupported`). `refund` validates currency/amount,
checks the driver's `refunds` capability, and does not double-apply a replayed idempotent refund to
the store.

### Driver capabilities and subscription mode

`DriverCapabilities` has `refunds`, `invoices`, `subscriptions`, `subscription_lifecycle:
Option<SubscriptionLifecycleOverride>` (per-operation `create/update/cancel` overrides) and
`disputes` / `card_tokenization` flags. `resolve_subscription_mode(config, provider, managed_on_call)`
uses the narrowest setting: per-call override, then provider override, then global `mode`, then
gateway. `gateway_performs(caps, operation)` combines coarse and fine capability flags.

## Billing store

`BillingStore` is an in-memory mirror of `InMemoryBillingStore` using vectors and linear scans:

- Customers keyed by gateway id, local ids `bcus_N`; absent optional fields on upsert preserve
  stored values.
- Payments keyed by gateway id, local ids `pay_N`; upsert preserves local id, `paid_at_ms`, and
  never decreases `refunded_amount`.
- `apply_refund` increments `refunded_amount` and moves the payment to `Refunded` at full amount;
  partial refunds keep `Paid`.
- Gateway subscriptions upserted by gateway id (`gsub_N` local ids if empty); managed subscriptions
  get local ids `msub_N` and never have a gateway id.
- Invoices (`inv_N`) and disputes (`dis_N`) upsert by gateway id.
- `list_*` methods filter by status/provider/external reference/customer and page with
  `clamp_size` (default 50, max 200, below 1 -> 50), `clamp_page` (1-based, below 1 -> 1), and
  `list_offset = (page - 1) * size`.
- `list_due_managed_subscriptions(provider, now_ms, limit)` returns managed `Active`, `PastDue` and
  `Trialing` rows due at or before `now_ms`, oldest first, optionally filtered by provider.

## Subscription lifecycle

`Subscription` carries period bounds, `next_charge_at_ms`, trial marker, `cancel_at_period_end`,
`ends_at_ms`, failure streak fields (`last_renewal_error`, `last_renewal_attempt_at_ms`,
`renewal_failure_count`) and `payment_method_id`.

Managed flow:

- **Create** (`create_managed_subscription`): positive amount required; without a trial the first
  cycle is charged immediately (`Paid` payment stored with `subscription_id`), failure stores the
  `Failed` attempt, cancels the row and fails `Declined`; a declined first charge never leaves an
  `Active` row. With `trial_days > 0` the row starts `Trialing`, no charge is made, and
  `period_end = trial_end = start + days * DAY_MS` with `next_charge_at = trial_end`.
- **Renewal pass** (`renew_due_managed_subscriptions` and `manager.renew_due`): due rows with
  `cancel_at_period_end` close as `Canceled` without charging (`ends_at = now_ms`). Otherwise the
  cycle is charged using the cycle idempotency key; a successful charge returns `Renewed`, advances
  the period, sets `Active`, clears the trial marker and failure fields. A declined charge returns
  `PastDue` with the error and incremented failure count, leaves the period unchanged, and schedules
  the next attempt with `[1, 6, 24, 72]` hour backoff (72h repeating). `RenewalResult.as_str()` is
  `"renewed"`, `"past_due"`, `"canceled"`.
- **Cancel** (`cancel_managed_subscription`, `manager.cancel`): `at_period_end = true` keeps the row
  active and sets `cancel_at_period_end`; `false` sets `Canceled`, clears `next_charge_at` and sets
  `ends_at = now_ms`.
- **Resume** (`resume_managed_subscription`, `manager.resume`): undoes cancel-at-period-end for an
  `Active` managed row; a finished row fails `NotActive`.
- **Update** (`update_managed_subscription`, `manager.update_subscription`): changes amount,
  description and/or cycle for the next renewal (current period is never re-charged).
- **Extend** (`extend_managed_subscription`): forward-only extension of period end and next charge
  for an `Active` row; moving backward or unchanged fails `InvalidPeriod`.
- **Payment method update** (`update_managed_payment_method`): allowed on `Active` or `PastDue`
  rows; a row with a failure streak becomes due immediately, a healthy row keeps its date.

Gateway-mode subscriptions delegate create/update/cancel/resume to the driver after capability
checks; changing `cycle` on a gateway subscription fails `CapabilityUnsupported`.

## Metered billing

`metered_bill(usage: [UsageQuantity], rates: [MeterRate]) -> MeteredBill` prices each usage line
whose meter has a matching rate; usage for unmatched meters is ignored.

- `MeterRate { meter, rate: i64, rate_scale: u64, included: u64, tiers: Vec<MeterTier> }`, built with
  `MeterRate.new(meter, rate)` plus `.with_included`, `.with_scale`, `.with_tiers`.
- Rates are integers in minor units; `rate_scale` (default 1) expresses fractional unit prices
  without floats: `amount = (billable * rate + scale/2) / scale` (round half up; scale 0 treated as 1).
- `included` units are subtracted first; the remaining `billable` quantity is priced.
- Progressive `MeterTier`s (`up_to: Option<u64>`, `rate`, `rate_scale`) price each cumulative band;
  `up_to = None` covers the remainder. If the tier list ends with a bound, the last tier's rate
  applies to units beyond it. An empty tier list uses the flat rate.
- `MeteredBill.total` sums all line amounts; each `MeteredBillLine` exposes `meter`, `quantity`,
  `billable`, `amount`.

## Webhook signature verification

`verify_standard_webhook(raw_body, headers, secret, key_encoding, tolerance_seconds, now_ms) -> bool`
mirrors `verifyStandardWebhookSignature` and the Standard Webhooks scheme:

- Headers: `WebhookHeaders { id, timestamp, signature: Option<str> }` (the `webhook-id`,
  `webhook-timestamp`, `webhook-signature` headers). Any missing/empty header fails closed.
- Signed payload: `${id}.${timestamp}.${raw_body}` (`standard_webhook_payload`).
- MAC: HMAC-SHA256 (`std.crypto.hmac_sha256`) encoded as standard base64. Verification compares
  decoded/encoded signatures in constant time (`safe_compare`).
- Key encoding (`WebhookKeyEncoding`): `.Base64` strips a `whsec_` prefix and base64-decodes the rest
  (Whop/Standard Webhooks style); `.Raw` uses the secret string's UTF-8 bytes as-is, including any
  `whsec_` prefix. `.Base64` is used by `MemoryDriver.with_webhook` unless `.Raw` is requested.
- Signature header: space-separated entries of the form `v1,<base64>`; every entry is checked and a
  match in any rotated key signature accepts. Entries without the `v1,` prefix do not match.
- Freshness: `timestamp` must parse as an unsigned integer of seconds. With
  `tolerance_seconds > 0`, `abs(now_ms / 1000 - timestamp) <= tolerance_seconds`; `0` disables the
  freshness check (headers are still required). Default tolerance in `MemoryDriver` is 300 seconds.
- Lower-level helpers are public: `hmac_sha256_hex`, `hmac_sha256_base64`,
  `hmac_sha256_base64_key`, `verify_hmac_sha256(payload, signature: Option<str>, secret, encoding)`,
  `verify_hmac_sha256_key`, `standard_webhook_payload`, `standard_webhook_signature`,
  `standard_webhook_key`, and `SigEncoding { Hex, Base64 }`.

Test vectors in `webhook_tests.blood` are independently derived (Python HMAC) for base64 and raw
keys, rotated signature lists, tampering, tolerance boundaries and malformed headers.

## When the gateway does not answer

A driver fails `Unavailable` when it cannot tell what happened: the charge may or
may not have gone through. That is different from a decline, which is a `Failed`
payment.

- `charge` and `refund` fail `Unavailable` and store nothing. Repeat them with the
  same idempotency key.
- `create_subscription` fails `Unavailable` and forgets the subscription, so
  repeating it the same day uses the same key.
- A renewal comes back as `RenewalResult.Unavailable`. The subscription stays
  active and due, no failure is counted, and the next pass repeats the charge.

`artery.app` can do the repeating for you. In tests, `MemoryDriver.outages` and
`lose_answers` simulate both cases.

## Tools for agents

`tools.blood` offers a `BillingStore` to [`artery.mcp`](../artery-mcp/README.md). Every tool is
read-only and needs the role `payments:read`; list tools take `page` and `limit` (default 20, at most
100) and return `{ items, next, total }`.

```blood
payments_tools() -> artery.mcp.Toolset
call_payments_tool(store: BillingStore, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
```

| Tool | Arguments |
| --- | --- |
| `payments_list_payments` | `status`, `provider`, `customerId`, `page`, `limit` |
| `payments_get_payment` | `id` |
| `payments_list_subscriptions` | `status`, `provider`, `customerId`, `page`, `limit` |
| `payments_get_subscription` | `id` (local or gateway) |
| `payments_list_customers` | `provider`, `page`, `limit` |

- A customer is its ids, provider, creation date and masked e-mail: no name, tax id or owner.
  Payment method ids are never returned, and e-mail addresses in free text are masked.
- `count_customers` and `count_subscriptions` were added to `BillingStore` for the totals.
- No `payments_list_webhook_events`: the store keeps no webhook events.

## Events

Published through `artery.diagnostics.Events` under the module name `payments`. Functions that emit
declare `needs { artery.diagnostics.Events }`; `Events.Silent` drops everything.

| Event | When it fires | Fields |
| --- | --- | --- |
| `charged` | The driver answered `Paid` in `charge`, a managed first charge or a renewal, or `sync_payment` found a stored payment newly paid. A replay of a payment the store already holds as paid is silent. | `payment_id`, `provider`, `amount`, `currency`, `status`, `customer_id?`, `subscription_id?` |
| `charge_failed` | The driver answered `Failed` in the same places, including a declined first charge that makes `create_subscription` fail `Declined`. | same as `charged` |
| `refunded` | `refund` got a refund the store did not have yet, unless its status is `failed`. | `refund_id`, `payment_id`, `provider`, `amount`, `currency`, `status` |
| `renewed` | `renew_due` opened a new period. | `subscription_id`, `provider`, `payment_id`, `amount`, `currency`, `period_end_ms` |
| `unavailable` | The gateway did not answer | `provider`, `operation` (`charge`, `refund`, `subscription` or `renewal`). A renewal also has `subscription_id`, `amount` and `currency` |
| `past_due` | Each declined renewal attempt in `renew_due`; `failure_count` is 1 on entering grace. | `subscription_id`, `provider`, `payment_id`, `amount`, `currency`, `next_attempt_at_ms`, `failure_count` |
| `canceled` | `cancel` was accepted, and again when `renew_due` closes a scheduled cancellation. `status` tells them apart (`active` while scheduled). Repeating a cancellation is silent. | `subscription_id`, `provider`, `status`, `at_period_end` |

`payment_id` is the gateway id and `amount` is in minor units. Emission happens in
`PaymentsManager`; calling the functions of `managed.blood` or a driver directly publishes nothing.
A payment that is still `Pending` or `Authorized` publishes nothing until it settles, and
`sync_payment` stays silent for a payment the store has never seen. A rejected webhook is not
published: verification is a driver (trait) method or a pure function, and neither can carry the
`Events` service.

## TypeScript -> Blood mapping

| TypeScript (`@adonis-agora/payments`) | Blood |
| --- | --- |
| `Money` / `money.ts` | `Money`, `MoneyError`, `format_decimal`, `parse_decimal`, `allocate_amount` (integer minor units). |
| `BillingStore` / `InMemoryBillingStore` | `BillingStore` (customers, payments, subscriptions, invoices, refunds, disputes). |
| Domain records & statuses | `Customer`, `Payment`, `Refund`, `Invoice`, `Dispute`, `Subscription`, `BillingStatus`, `SubscriptionStatus`, `RefundStatus`, `InvoiceStatus`, `DisputeStatus`, `PaymentMethod`. |
| `PaymentsDriver` / `FakePaymentsDriver` | `PaymentsDriver` trait / `MemoryDriver`. |
| `PaymentsManager` | Generic `PaymentsManager<D>` (drivers, routes, config, store mirror). |
| `createManagedSubscription`, `renewDueManagedSubscriptions`, cancel/resume/update/extend/payment-method | Functions in `managed.blood`, also exposed through the manager. |
| `resolveSubscriptionMode`, subscription lifecycle overrides | `resolve_subscription_mode`, `gateway_subscription_lifecycle`, `gateway_performs`, `SubscriptionsConfig`. |
| `meteredBill` | `metered_bill` with integer `rate` + `rate_scale` + `tiers`. |
| `verifyStandardWebhookSignature` / `webhook_security.ts` | `verify_standard_webhook`, HMAC/key helpers in `webhook.blood`. |
| `listPayments` / list clamping | `ListQuery`, `clamp_size`, `clamp_page`, `list_offset`, `BillingStore.list_*`, `count_payments`. |

Notable adaptations:

- **No trait objects**: `PaymentsManager<D>` is generic; `.driver(...)` / `.use(...)` return a clone
  of the selected driver, and mutations are written back into the registry. Driver traits are called
  as ordinary methods (`driver.provider()`, `driver.verify_webhook(...)`).
- **Explicit clocks**: no wall-clock access; callers pass `now_ms: u64` and compare epoch millis.
- **Renewal results**: renewal outcomes are `Renewed`, `PastDue`, `Canceled` (the TS `canceled` case
  for cancel-at-period-end and the failure outcome share the same status family).
- **Integer metering**: TS fractional rates are represented by integer `rate` plus `rate_scale`
  (and per-tier scale), with half-up rounding instead of floats.
- **Error model**: `PaymentError` unifies manager/driver/store failures; `MoneyError` is separate.
- **Memory driver idempotency**: successful charges are cached by idempotency key; declined charges
  are returned as `Failed` payments and are not cached so retries can succeed.

## Omitted from the port

- The 18 concrete gateway drivers from the TypeScript package; only the driver contract and
  deterministic `MemoryDriver` fake are included. **A driver for a real gateway cannot be
  written yet**: `PaymentsDriver` is a trait, and the functions of a trait cannot declare
  `needs` in Blood, so `charge` cannot reach the network. It will become a service.
- HTTP routes/controllers and webhook ingestion/processing pipeline (webhook signature verification
  itself is included); application event hooks.
- Dashboard/React UI, consoles and metrics views.
- Lucid/SQL billing stores and migrations; only the in-memory `BillingStore`.
- Telescope instrumentation.
- Adonis IoC provider/container wiring and configuration loader.
- Fractional `f64` decimal helpers (`toDecimal` / `fromDecimal` style conversions); use the integer
  `format_decimal` / `parse_decimal` functions instead.

## Verification

From the workspace root (with `export PATH="$HOME/.blood/bin:$PATH"`):

```sh
blood test packages/artery-payments
blood test --engine vm packages/artery-payments
blood lint packages/artery-payments
blood check
```

In this package: 70 tests across six test files, 0 lint findings, `blood check` ok
(see the package delivery notes for isolated-workspace verification when a sibling package blocks
workspace-wide commands).
