"""A stateful fake of the part of Stripe that artery.payments.stripe uses.

Every request is checked against Stripe's OpenAPI description, and so is every object answered.
It is not Stripe: what it does on a given request follows the public documentation.

    python3 -I fake_stripe.py --spec spec3.json [--port 18600] [--seed 1] [--ignore-keys]

The spec is https://github.com/stripe/openapi, openapi/spec3.json. Python 3, no packages.

Cards: pm_card_chargeDeclined is declined, pm_card_authenticationRequired needs 3-D Secure,
pm_card_processing stays processing, any other pm_ id pays.

Control, not part of Stripe: GET /_admin/state, /_admin/stats, /_admin/events (signed with
whsec_fake); POST /_admin/faults {"faults": true, "declines": 0.2, "sticky": 0.01},
/_admin/dispute {"payment_intent", "status"}, /_admin/authenticate {"payment_intent"}.
"""
import argparse, copy, hashlib, hmac, json, random, re, socket, sys, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import parse_qsl, urlsplit

ap = argparse.ArgumentParser()
ap.add_argument('--spec', required=True)
ap.add_argument('--port', type=int, default=0)
ap.add_argument('--seed', type=int, default=1)
ap.add_argument('--key', default='sk_test_fake')
ap.add_argument('--ignore-keys', action='store_true', help='a broken gateway, for a control run')
args = ap.parse_args()

SPEC = json.load(open(args.spec))
SCHEMAS = SPEC['components']['schemas']
VERSION = SPEC['info']['version']
rng = random.Random(args.seed)
lock = threading.RLock()

customers, intents, charges, refunds, subs, invoices, disputes = {}, {}, {}, {}, {}, {}, {}
keys, events = {}, []
faults = dict(faults=False, declines=0.0, sticky=0.0)
stats = dict(requests=0, replays=0, conflicts=0, mismatches=0, over_refunds=0, delays=0, drop_before=0,
             drop_after=0, error_before=0, error_after=0, sticky=0, rate_limited=0, violations=[])
counter = [0]


def new_id(prefix):
    counter[0] += 1
    return '%s_%d' % (prefix, counter[0])


# ---------------------------------------------------------------- validation

class Invalid(Exception):
    pass


def resolve(schema):
    while '$ref' in schema:
        schema = SCHEMAS[schema['$ref'].rsplit('/', 1)[1]]
    return schema


def check_request(value, schema, where):
    """A form value (strings, dicts, lists) against a request schema."""
    schema = resolve(schema)
    if 'anyOf' in schema:
        errors = []
        for option in schema['anyOf']:
            try:
                return check_request(value, option, where)
            except Invalid as e:
                errors.append(str(e))
        raise Invalid('; '.join(errors))
    kind = schema.get('type')
    if 'enum' in schema and value not in schema['enum']:
        raise Invalid('%s: %r is not one of %s' % (where, value, schema['enum'][:8]))
    if kind == 'object' or (kind is None and 'properties' in schema):
        if not isinstance(value, dict):
            raise Invalid('%s: not an object' % where)
        props = schema.get('properties', {})
        for name in schema.get('required', []):
            if name not in value:
                raise Invalid('%s: %s is required' % (where, name))
        for name, item in value.items():
            if name in props:
                check_request(item, props[name], '%s[%s]' % (where, name))
            elif isinstance(schema.get('additionalProperties'), dict):
                check_request(item, schema['additionalProperties'], '%s[%s]' % (where, name))
            elif schema.get('additionalProperties') is not True:
                raise Invalid('%s: unknown parameter %s' % (where, name))
    elif kind == 'array':
        if isinstance(value, dict) and all(k.isdigit() for k in value):
            value = [value[k] for k in sorted(value, key=int)]
        if not isinstance(value, list):
            raise Invalid('%s: not an array' % where)
        for i, item in enumerate(value):
            check_request(item, schema.get('items', {}), '%s[%d]' % (where, i))
    elif kind == 'integer':
        if not isinstance(value, str) or not re.fullmatch(r'-?\d+', value):
            raise Invalid('%s: %r is not an integer' % (where, value))
    elif kind == 'boolean':
        if value not in ('true', 'false'):
            raise Invalid('%s: %r is not a boolean' % (where, value))
    elif kind == 'string':
        if not isinstance(value, str):
            raise Invalid('%s: not a string' % where)
        if len(value) > schema.get('maxLength', 10 ** 9):
            raise Invalid('%s: too long' % where)
    if where.startswith('body[metadata]') and isinstance(value, str) and len(value) > 500:
        raise Invalid('%s: metadata value over 500 characters' % where)


def check_response(value, schema, where, depth=0):
    """An object the fake answers against the response schema: types, enums, required fields."""
    schema = resolve(schema)
    if value is None:
        if schema.get('nullable'):
            return
        raise Invalid('%s: null' % where)
    if 'anyOf' in schema:
        errors = []
        for option in schema['anyOf']:
            try:
                return check_response(value, option, where, depth)
            except Invalid as e:
                errors.append(str(e))
        raise Invalid('; '.join(errors)[:300])
    kind = schema.get('type')
    if 'enum' in schema and value not in schema['enum']:
        raise Invalid('%s: %r is not in the enum' % (where, value))
    if kind == 'object' or 'properties' in schema:
        if not isinstance(value, dict):
            raise Invalid('%s: not an object' % where)
        props = schema.get('properties', {})
        for name in schema.get('required', []):
            if name not in value:
                raise Invalid('%s: %s is missing' % (where, name))
        for name, item in value.items():
            if name in props:
                check_response(item, props[name], '%s.%s' % (where, name), depth + 1)
            elif isinstance(schema.get('additionalProperties'), dict):
                check_response(item, schema['additionalProperties'], '%s.%s' % (where, name), depth + 1)
            elif props:
                raise Invalid('%s: %s is not a field' % (where, name))
    elif kind == 'array':
        for i, item in enumerate(value):
            check_response(item, schema.get('items', {}), '%s[%d]' % (where, i), depth + 1)
    elif kind == 'integer' and (not isinstance(value, int) or isinstance(value, bool)):
        raise Invalid('%s: not an integer' % where)
    elif kind == 'boolean' and not isinstance(value, bool):
        raise Invalid('%s: not a boolean' % where)
    elif kind == 'string' and not isinstance(value, str):
        raise Invalid('%s: not a string: %r' % (where, value))


def sample(schema, depth=0):
    """The least a schema accepts, to fill the required fields the fake does not care about."""
    schema = resolve(schema)
    if schema.get('nullable'):
        return None
    if 'anyOf' in schema:
        return sample(schema['anyOf'][0], depth)
    if 'enum' in schema:
        return schema['enum'][0]
    kind = schema.get('type')
    if kind == 'object' or 'properties' in schema:
        if depth > 8:
            return {}
        return {n: sample(schema['properties'][n], depth + 1) for n in schema.get('required', [])}
    return {'array': [], 'integer': 0, 'boolean': False, 'number': 0}.get(kind, '')


def build(schema_name, /, **fields):
    out = sample(SCHEMAS[schema_name])
    out.update(fields)
    try:
        check_response(out, SCHEMAS[schema_name], schema_name)
    except Invalid as e:
        stats['violations'].append('response %s' % e)
    return out


def nested(pairs):
    out = {}
    for name, value in pairs:
        parts = re.findall(r'[^\[\]]+', name)
        if name.endswith('[]'):
            holder = out
            for part in parts:
                holder = holder.setdefault(part, {})
            holder[str(len(holder))] = value
            continue
        at = out
        for part in parts[:-1]:
            at = at.setdefault(part, {})
        if parts[-1] in at:
            raise Invalid('%s is given twice' % name)
        at[parts[-1]] = value
    return out


def operation(method, path):
    for template, ops in SPEC['paths'].items():
        pattern = re.sub(r'\{[^}]+\}', '([^/]+)', template)
        m = re.fullmatch(pattern, path)
        if m and method in ops:
            return ops[method], template, m.groups()
    raise Invalid('no such operation: %s %s' % (method, path))


def check_query(op, query):
    params = {p['name']: p for p in op.get('parameters', []) if p['in'] == 'query'}
    for name, value in query.items():
        if name not in params:
            raise Invalid('unknown query parameter %s' % name)
        check_request(value, params[name]['schema'], 'query[%s]' % name)


# ---------------------------------------------------------------- the API

class Api(Exception):
    def __init__(self, status, type='invalid_request_error', code=None, param=None, extra=None):
        self.status = status
        error = dict(type=type, message='The fake says no.')
        if code:
            error['code'] = code
        if param:
            error['param'] = param
        if extra:
            error.update(extra)
        self.body = dict(error=error)


def missing(param, status=404):
    return Api(status, code='resource_missing', param=param)


def now():
    return int(time.time())


def emit(kind, obj):
    events.append(build('event', id=new_id('evt'), object='event', type=kind, created=now(), livemode=False,
                        api_version=VERSION, pending_webhooks=1, data=dict(object=copy.deepcopy(obj))))


def view(intent, expand):
    out = copy.deepcopy(intent)
    if 'latest_charge' in expand and out.get('latest_charge'):
        out['latest_charge'] = copy.deepcopy(charges[out['latest_charge']])
    return out


def expands(params):
    given = params.get('expand', {})
    return list(given.values()) if isinstance(given, dict) else given


def listing(rows, q, template='/v1/x'):
    rows = list(reversed(rows))
    after = q.get('starting_after')
    if after:
        ids = [r['id'] for r in rows]
        if after not in ids:
            raise missing('starting_after', 400)
        rows = rows[ids.index(after) + 1:]
    limit = int(q.get('limit', 10))
    if not 1 <= limit <= 100:
        raise Api(400, param='limit')
    return dict(object='list', url=template, has_more=len(rows) > limit, data=rows[:limit])


def create_customer(p, ids, q):
    cid = new_id('cus')
    customers[cid] = build('customer', id=cid, object='customer', created=now(), livemode=False,
                           email=p.get('email'), name=p.get('name'), metadata=p.get('metadata', {}))
    return customers[cid]


def get_customer(p, ids, q):
    if ids[0] not in customers:
        raise missing('customer')
    return customers[ids[0]]


def succeed(intent):
    chid = new_id('ch')
    charges[chid] = build('charge', id=chid, object='charge', created=now(), amount=intent['amount'],
                          amount_captured=intent['amount'], amount_refunded=0, currency=intent['currency'],
                          captured=True, paid=True, refunded=False, disputed=False, status='succeeded',
                          livemode=False, metadata=dict(intent['metadata']), customer=intent['customer'],
                          payment_intent=intent['id'])
    intent.update(status='succeeded', amount_received=intent['amount'], latest_charge=chid,
                  last_payment_error=None, next_action=None)


def create_intent(p, ids, q):
    # Documented: the two cannot be combined, and the old list is refused by this version.
    if 'allowed_payment_method_types' in p and ('automatic_payment_methods' in p or 'payment_method_configuration' in p):
        raise Api(400, param='allowed_payment_method_types')
    amount, currency = int(p['amount']), p['currency']
    customer, method = p.get('customer'), p.get('payment_method')
    if customer is not None and customer not in customers:
        raise missing('customer', 400)
    if amount < 50 and currency in ('usd', 'brl', 'eur'):
        raise Api(400, code='amount_too_small', param='amount')
    if amount > 999999999999:
        raise Api(400, code='amount_too_large', param='amount')
    confirm = p.get('confirm') == 'true'
    off_session = p.get('off_session') == 'true'
    if off_session and not confirm:
        raise Api(400, param='off_session')
    if confirm and not method:
        raise Api(400, code='parameter_missing', param='payment_method')
    if off_session and p.get('setup_future_usage'):
        raise Api(400, param='setup_future_usage')
    iid = new_id('pi')
    intent = build('payment_intent', id=iid, object='payment_intent', amount=amount, amount_received=0,
                   currency=currency, created=now(), livemode=False, status='requires_confirmation' if method else 'requires_payment_method',
                   customer=customer, description=p.get('description'), metadata=p.get('metadata', {}),
                   latest_charge=None, last_payment_error=None, client_secret=iid + '_secret_fake',
                   capture_method='automatic', confirmation_method='automatic', payment_method_types=['card'])
    intents[iid] = intent
    if not confirm:
        return view(intent, expands(p))
    declined = method == 'pm_card_chargeDeclined' or (faults['faults'] and method != 'pm_card_authenticationRequired'
                                                      and rng.random() < faults['declines'])
    code = None
    if declined:
        code = 'card_declined'
    elif method == 'pm_card_authenticationRequired':
        if off_session:
            code = 'authentication_required'
        else:
            intent.update(status='requires_action')
            emit('payment_intent.requires_action', intent)
    elif method == 'pm_card_processing':
        intent.update(status='processing')
        emit('payment_intent.processing', intent)
    else:
        succeed(intent)
        emit('payment_intent.succeeded', intent)
    if code:
        intent.update(status='requires_payment_method',
                      last_payment_error=dict(type='card_error', code=code))
        emit('payment_intent.payment_failed', intent)
        raise Api(402, 'card_error', code, extra=dict(payment_intent=view(intent, expands(p))))
    return view(intent, expands(p))


def get_intent(p, ids, q):
    if ids[0] not in intents:
        raise missing('intent')
    return view(intents[ids[0]], expands(q))


def list_intents(p, ids, q):
    rows = [i for i in intents.values() if 'customer' not in q or i['customer'] == q['customer']]
    out = listing(rows, q)
    wanted = [e[len('data.'):] for e in expands(q) if e.startswith('data.')]
    out['data'] = [view(i, wanted) for i in out['data']]
    return out


def cancel_intent(p, ids, q):
    intent = intents.get(ids[0])
    if intent is None:
        raise missing('intent')
    if intent['status'] not in ('requires_payment_method', 'requires_confirmation', 'requires_action', 'requires_capture'):
        raise Api(400, code='payment_intent_unexpected_state')
    intent.update(status='canceled', canceled_at=now(), next_action=None)
    emit('payment_intent.canceled', intent)
    return view(intent, expands(p))


def create_refund(p, ids, q):
    intent = intents.get(p.get('payment_intent'))
    if intent is None:
        raise missing('payment_intent', 400)
    if intent['status'] != 'succeeded':
        raise Api(400, code='payment_intent_unexpected_state', param='payment_intent')
    charge = charges[intent['latest_charge']]
    left = charge['amount'] - charge['amount_refunded']
    if left == 0:
        raise Api(400, code='charge_already_refunded')
    amount = int(p.get('amount', left))
    if amount <= 0 or amount > left:
        stats['over_refunds'] += 1
        raise Api(400, param='amount')
    rid = new_id('re')
    refunds[rid] = build('refund', id=rid, object='refund', amount=amount, currency=charge['currency'],
                         created=now(), payment_intent=intent['id'], charge=charge['id'], status='succeeded',
                         metadata=p.get('metadata', {}))
    charge['amount_refunded'] += amount
    charge['refunded'] = charge['amount_refunded'] == charge['amount']
    emit('refund.created', refunds[rid])
    emit('charge.refunded', charge)
    return refunds[rid]


def get_refund(p, ids, q):
    if ids[0] not in refunds:
        raise missing('refund')
    return refunds[ids[0]]


def list_refunds(p, ids, q):
    return listing([r for r in refunds.values() if 'payment_intent' not in q or r['payment_intent'] == q['payment_intent']], q)


def list_disputes(p, ids, q):
    return listing([d for d in disputes.values() if 'payment_intent' not in q or d['payment_intent'] == q['payment_intent']], q)


def price_of(data):
    if not data.get('product', '').startswith('prod_'):
        raise missing('items[0][price_data][product]', 400)
    recurring = dict(interval=data['recurring']['interval'],
                     interval_count=int(data['recurring'].get('interval_count', 1)))
    return build('price', id=new_id('price'), object='price', created=now(), currency=data['currency'],
                 product=data['product'], unit_amount=int(data['unit_amount']), type='recurring', active=True,
                 livemode=False, billing_scheme='per_unit', metadata={},
                 recurring=dict(sample(SCHEMAS['recurring']), **recurring))


def seconds_in(recurring):
    return dict(day=86400, week=7 * 86400, month=30 * 86400, year=365 * 86400)[recurring['interval']] * recurring['interval_count']


def items_of(subscription, rows):
    return dict(object='list', url='/v1/subscription_items', has_more=False, data=rows)


def create_subscription(p, ids, q):
    customer = p.get('customer')
    if customer not in customers:
        raise missing('customer', 400)
    sid = new_id('sub')
    start = now()
    rows = []
    for _, item in sorted(p['items'].items()):
        price = price_of(item['price_data'])
        trial = int(p.get('trial_period_days', 0))
        end = start + (trial * 86400 if trial else seconds_in(price['recurring']))
        rows.append(build('subscription_item', id=new_id('si'), object='subscription_item', price=price,
                          quantity=int(item.get('quantity', 1)), subscription=sid, created=start,
                          current_period_start=start, current_period_end=end, metadata={}, discounts=[]))
    method = p.get('default_payment_method')
    trial = int(p.get('trial_period_days', 0))
    failing = method in ('pm_card_chargeDeclined', 'pm_card_authenticationRequired')
    status = 'trialing' if trial else ('incomplete' if failing else 'active')
    subs[sid] = build('subscription', id=sid, object='subscription', customer=customer, status=status,
                      created=start, start_date=start, billing_cycle_anchor=start, livemode=False,
                      currency=rows[0]['price']['currency'], cancel_at=None, canceled_at=None, ended_at=None,
                      cancel_at_period_end=False, description=p.get('description'), metadata=p.get('metadata', {}),
                      default_payment_method=method, trial_end=rows[0]['current_period_end'] if trial else None,
                      items=items_of(sid, rows), collection_method='charge_automatically', discounts=[])
    total = sum(r['price']['unit_amount'] * r['quantity'] for r in rows)
    iid = new_id('in')
    invoices[iid] = build('invoice', id=iid, object='invoice', customer=customer, total=0 if trial else total,
                          currency=rows[0]['price']['currency'], created=start, livemode=False,
                          status='open' if failing else 'paid', number='FAKE-%d' % len(invoices),
                          parent=dict(type='subscription_details', quote_details=None,
                                      subscription_details=dict(subscription=sid, metadata={})))
    emit('customer.subscription.created', subs[sid])
    emit('invoice.payment_failed' if failing else 'invoice.paid', invoices[iid])
    return subs[sid]


def get_subscription(p, ids, q):
    if ids[0] not in subs:
        raise missing('id')
    return subs[ids[0]]


def update_subscription(p, ids, q):
    sub = subs.get(ids[0])
    if sub is None:
        raise missing('id')
    if sub['status'] in ('canceled', 'incomplete_expired'):
        raise Api(400)
    if 'cancel_at_period_end' in p:
        flag = p['cancel_at_period_end'] == 'true'
        sub['cancel_at_period_end'] = flag
        sub['cancel_at'] = sub['items']['data'][0]['current_period_end'] if flag else None
    if p.get('cancel_at') == '':
        sub['cancel_at'] = None
    if 'description' in p:
        sub['description'] = p['description']
    sub['metadata'].update(p.get('metadata', {}))
    for _, item in sorted(p.get('items', {}).items()):
        row = next((r for r in sub['items']['data'] if r['id'] == item.get('id')), None)
        if row is None:
            raise missing('items[0][id]', 400)
        row['price'] = price_of(item['price_data'])
        row['quantity'] = int(item.get('quantity', 1))
    emit('customer.subscription.updated', sub)
    return sub


def delete_subscription(p, ids, q):
    sub = subs.get(ids[0])
    if sub is None:
        raise missing('id')
    if sub['status'] == 'canceled':
        raise missing('id')
    sub.update(status='canceled', canceled_at=now(), ended_at=now())
    emit('customer.subscription.deleted', sub)
    return sub


def list_invoices(p, ids, q):
    return listing([i for i in invoices.values() if 'customer' not in q or i['customer'] == q['customer']], q)


ROUTES = {
    ('post', '/v1/customers'): (create_customer, 'customer'),
    ('get', '/v1/customers/{customer}'): (get_customer, 'customer'),
    ('post', '/v1/payment_intents'): (create_intent, 'payment_intent'),
    ('get', '/v1/payment_intents'): (list_intents, None),
    ('get', '/v1/payment_intents/{intent}'): (get_intent, 'payment_intent'),
    ('post', '/v1/payment_intents/{intent}/cancel'): (cancel_intent, 'payment_intent'),
    ('post', '/v1/refunds'): (create_refund, 'refund'),
    ('get', '/v1/refunds'): (list_refunds, None),
    ('get', '/v1/refunds/{refund}'): (get_refund, 'refund'),
    ('get', '/v1/disputes'): (list_disputes, None),
    ('post', '/v1/subscriptions'): (create_subscription, 'subscription'),
    ('get', '/v1/subscriptions/{subscription_exposed_id}'): (get_subscription, 'subscription'),
    ('post', '/v1/subscriptions/{subscription_exposed_id}'): (update_subscription, 'subscription'),
    ('delete', '/v1/subscriptions/{subscription_exposed_id}'): (delete_subscription, 'subscription'),
    ('get', '/v1/invoices'): (list_invoices, None),
}


def run(handler, name, params, ids, query):
    """Returns (status, body). Called with the lock held."""
    try:
        out = handler(params, ids, query)
    except Api as e:
        return e.status, copy.deepcopy(e.body)
    if name:
        try:
            check_response(out, SCHEMAS[name], name)
        except Invalid as e:
            stats['violations'].append('response %s' % e)
    return 200, copy.deepcopy(out)


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def reply(self, status, body, headers=()):
        data = json.dumps(body).encode()
        try:
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Connection', 'close')
            self.send_header('Request-Id', 'req_fake')
            for name, value in headers:
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(data)
        except OSError:
            pass
        self.close_connection = True

    def drop(self):
        self.close_connection = True
        try:
            self.connection.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    def fail(self, status, kind, code=None, headers=()):
        self.reply(status, dict(error=dict(type=kind, code=code, message='The fake says no.')), headers)

    def admin(self, path, raw):
        with lock:
            if path == '/_admin/state':
                return self.reply(200, dict(intents=list(intents.values()), charges=list(charges.values()),
                                            refunds=list(refunds.values()), subscriptions=list(subs.values()),
                                            customers=list(customers.values())))
            if path == '/_admin/stats':
                return self.reply(200, stats)
            if path == '/_admin/events':
                out = []
                for e in events:
                    body = json.dumps(e)
                    t = str(now())
                    sig = hmac.new(b'whsec_fake', (t + '.' + body).encode(), hashlib.sha256).hexdigest()
                    out.append(dict(body=body, signature='t=%s,v1=%s' % (t, sig)))
                return self.reply(200, out)
            body = json.loads(raw or '{}')
            if path == '/_admin/faults':
                faults.update(body)
            elif path == '/_admin/authenticate':
                succeed(intents[body['payment_intent']])
                emit('payment_intent.succeeded', intents[body['payment_intent']])
            elif path == '/_admin/dispute':
                intent = intents[body['payment_intent']]
                charges[intent['latest_charge']]['disputed'] = True
                did = next((d for d in disputes if disputes[d]['payment_intent'] == intent['id']), None) or new_id('dp')
                disputes[did] = build('dispute', id=did, object='dispute', amount=intent['amount'],
                                      currency=intent['currency'], charge=intent['latest_charge'],
                                      payment_intent=intent['id'], status=body['status'], created=now(),
                                      reason='fraudulent', livemode=False, metadata={},
                                      balance_transactions=[], enhanced_eligibility_types=[])
                emit('charge.dispute.updated', disputes[did])
            return self.reply(200, {})

    def handle_api(self, method):
        parts = urlsplit(self.path)
        length = int(self.headers.get('Content-Length', 0))
        raw = self.rfile.read(length).decode() if length else ''
        if parts.path.startswith('/_admin/'):
            return self.admin(parts.path, raw)
        if len(raw) != length:
            return self.drop()
        with lock:
            stats['requests'] += 1
        try:
            if self.headers.get('Authorization') != 'Bearer ' + args.key:
                return self.fail(401, 'invalid_request_error')
            if self.headers.get('Stripe-Version') != VERSION:
                raise Invalid('Stripe-Version is %r, the spec is %r' % (self.headers.get('Stripe-Version'), VERSION))
            op, template, ids = operation(method, parts.path)
            query = nested(parse_qsl(parts.query, keep_blank_values=True, strict_parsing=bool(parts.query)))
            check_query(op, query)
            params = {}
            if method == 'post':
                if raw and self.headers.get('Content-Type') != 'application/x-www-form-urlencoded':
                    raise Invalid('Content-Type is %r' % self.headers.get('Content-Type'))
                params = nested(parse_qsl(raw, keep_blank_values=True, strict_parsing=bool(raw)))
                content = op.get('requestBody', {}).get('content', {}).get('application/x-www-form-urlencoded', {})
                check_request(params, content.get('schema', {'type': 'object', 'properties': {}}), 'body')
                key = self.headers.get('Idempotency-Key')
                if not key or len(key) > 255:
                    raise Invalid('a POST without a usable Idempotency-Key')
            elif raw:
                raise Invalid('a %s with a body' % method)
            if (method, template) not in ROUTES:
                raise Invalid('the fake has no %s %s' % (method, template))
        except (Invalid, ValueError) as e:
            with lock:
                stats['violations'].append('%s %s: %s' % (method, parts.path, e))
            return self.fail(400, 'invalid_request_error', 'parameter_invalid')

        handler, name = ROUTES[(method, template)]
        with lock:
            on = faults['faults']
            draw = rng.random() if on else 1.0
            slow = rng.uniform(0, 2.8) if on and rng.random() < 0.08 else 0
            slow_after = rng.random() < 0.5
            if slow:
                stats['delays'] += 1
        if draw < 0.03:
            with lock:
                stats['drop_before'] += 1
            return self.drop()
        if draw < 0.06:
            with lock:
                stats['error_before'] += 1
            return self.fail(500, 'api_error')
        if draw < 0.08:
            with lock:
                stats['rate_limited'] += 1
            return self.fail(429, 'invalid_request_error', 'rate_limit')

        key = self.headers.get('Idempotency-Key') if method == 'post' and not args.ignore_keys else None
        fingerprint = (parts.path, sorted(parse_qsl(raw, keep_blank_values=True)))
        replayed = False
        with lock:
            entry = keys.get(key) if key else None
            if entry is not None:
                if entry['fingerprint'] != fingerprint:
                    stats['mismatches'] += 1
                    return self.fail(400, 'idempotency_error')
                if entry['state'] == 'working':
                    stats['conflicts'] += 1
                    return self.fail(409, 'invalid_request_error', 'idempotency_key_in_use')
                stats['replays'] += 1
                replayed = True
            else:
                entry = dict(fingerprint=fingerprint, state='working')
                if key:
                    keys[key] = entry
        if not replayed:
            if slow and not slow_after:
                time.sleep(slow)
            with lock:
                sticky = method == 'post' and name in ('payment_intent', 'refund') and on and rng.random() < faults['sticky']
                if sticky and rng.random() < 0.5:
                    status, out = 500, dict(error=dict(type='api_error', message='sticky'))
                else:
                    status, out = run(handler, name, params, ids, query)
                    if sticky:
                        status, out = 500, dict(error=dict(type='api_error', message='sticky'))
                if sticky:
                    stats['sticky'] += 1
                entry.update(state='done', status=status, out=out)
        if slow and slow_after:
            time.sleep(slow)
        if draw < 0.14:
            with lock:
                stats['drop_after'] += 1
            return self.drop()
        if draw < 0.18:
            with lock:
                stats['error_after'] += 1
            return self.fail(500, 'api_error')
        self.reply(entry['status'], entry['out'], [('Idempotent-Replayed', 'true')] if replayed else [])

    def do_GET(self):
        self.handle_api('get')

    def do_POST(self):
        self.handle_api('post')

    def do_DELETE(self):
        self.handle_api('delete')


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128


server = Server(('127.0.0.1', args.port), Handler)
print('http://127.0.0.1:%d' % server.server_address[1], flush=True)
server.serve_forever()
