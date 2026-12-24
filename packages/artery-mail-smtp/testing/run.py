"""Run the tests of artery.mail.smtp against the fake server and read what arrived with Python's
`email` package.

    python3 -I packages/artery-mail-smtp/testing/run.py     (from the workspace root)

Needs `blood` and `openssl`. Uses ports 18700-18716 and writes under .tmp/smtp. Without this
script the tests named `live:` do nothing.
"""
import email, email.policy, email.utils, glob, json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath('.tmp/smtp')


def openssl(*args):
    subprocess.run(['openssl', *args], cwd=ROOT, check=True, capture_output=True)


def authority(name):
    openssl('req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes',
            '-keyout', name + '.key', '-out', name + '.pem', '-days', '3', '-subj', '/CN=' + name,
            '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign')


def leaf(name, ca, names, dates):
    openssl('req', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes',
            '-keyout', name + '.key', '-out', name + '.csr', '-subj', '/CN=' + name)
    with open(os.path.join(ROOT, name + '.ext'), 'w') as f:
        f.write('basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n'
                'extendedKeyUsage=serverAuth\nsubjectAltName=%s\nauthorityKeyIdentifier=keyid\n' % names)
    openssl('x509', '-req', '-in', name + '.csr', '-CA', ca + '.pem', '-CAkey', ca + '.key',
            '-CAcreateserial', '-out', name + '.pem', '-extfile', name + '.ext', *dates)


def certificates():
    authority('ca')
    authority('otherca')
    here = 'DNS:localhost,IP:127.0.0.1'
    leaf('good', 'ca', here, ['-days', '2'])
    leaf('wrongname', 'ca', 'DNS:mail.example.test', ['-days', '2'])
    leaf('expired', 'ca', here, ['-not_before', '20200101000000Z', '-not_after', '20200102000000Z'])
    leaf('rogue', 'otherca', here, ['-days', '2'])


def lines_of(part):
    return part.get_content().replace('\r\n', '\n')


def check_messages():
    seen = {}
    for path in sorted(glob.glob(os.path.join(ROOT, 'messages', '*.eml'))):
        raw = open(path, 'rb').read()
        envelope = json.load(open(path[:-4] + '.json'))
        assert raw.isascii(), 'only ASCII goes on the wire: ' + path
        assert b'\n' not in raw.replace(b'\r\n', b''), 'a bare line feed: ' + path
        assert b'\r' not in raw.replace(b'\r\n', b''), 'a bare carriage return: ' + path
        assert max(len(line) for line in raw.split(b'\r\n')) <= 320, 'a long line: ' + path
        message = email.message_from_bytes(raw, policy=email.policy.default)
        for part in message.walk():
            assert not part.defects, (path, part.defects)
        for name in message.keys():
            assert not message[name].defects, (path, name, message[name].defects)
        assert message['bcc'] is None
        assert message['message-id'] and message['mime-version'] == '1.0'
        assert email.utils.parsedate_to_datetime(message['date']).tzinfo is not None
        seen.setdefault(str(message['subject']), []).append((message, envelope, raw))
    return seen


def one(seen, subject):
    assert subject in seen, (subject, sorted(seen))
    return seen[subject][0]


def check(seen):
    message, envelope, raw = one(seen, 'Plain')
    assert envelope['tls'] and envelope['port'] == 18700 and envelope['user'] == 'app@example.test'
    assert envelope['sender'] == 'app@example.test' and envelope['recipients'] == ['ana@example.test']
    assert str(message['from']) == 'app@example.test' and str(message['to']) == 'ana@example.test'
    assert message.get_content_type() == 'text/plain'
    assert lines_of(message) == ('.starts with a point\n..two\n.\nlink: https://app.test/reset?token=' + 'a' * 200
                                 + '&x=1\ntrailing space \ntab\t\n=3D is not decoded\nlast\n'), repr(lines_of(message))

    subject = 'Ação: confirme o seu e-mail 📬 — a subject long enough to be folded over several lines é é é é é é é é é é'
    message, envelope, raw = one(seen, subject)
    assert envelope['port'] == 18701 and envelope['tls']
    assert envelope['recipients'] == ['joao@example.test', 'b@example.test', 'c@example.test', 'hidden@example.test']
    assert b'hidden@' not in raw
    assert [(a.display_name, a.addr_spec) for a in message['from'].addresses] == [('Equipe São João', 'ola@example.test')]
    assert [(a.display_name, a.addr_spec) for a in message['to'].addresses] == [
        ('João "Jota" Silva, Jr. \\ <x>', 'joao@example.test'), ('', 'b@example.test')]
    assert [a.addr_spec for a in message['cc'].addresses] == ['c@example.test']
    assert message['reply-to'].addresses[0].addr_spec == 'reply@example.test'
    assert message.get_content_type() == 'multipart/alternative'
    text, html = message.iter_parts()
    assert text.get_content_type() == 'text/plain' and html.get_content_type() == 'text/html'
    assert lines_of(text).rstrip('\n') == 'Olá, João!\nUm\nDois\n--=_artery_ is not a boundary'
    assert lines_of(html).rstrip('\n') == '<p>Olá, <a href="https://app.test/?a=1&amp;b=2">João</a></p>\n.hidden'

    message, envelope, raw = one(seen, 'Japanese')
    assert b'Content-Transfer-Encoding: base64' in raw
    assert message.get_content_type() == 'text/html'
    assert lines_of(message) == '<p>' + 'こんにちは世界' * 200 + '</p>\n'

    message, envelope, raw = one(seen, 'Files')
    assert message.get_content_type() == 'multipart/mixed'
    kinds = [part.get_content_type() for part in message.walk()]
    assert kinds == ['multipart/mixed', 'multipart/alternative', 'text/plain', 'multipart/related', 'text/html',
                     'image/png', 'application/octet-stream', 'text/plain'], kinds
    attached = list(message.iter_attachments())
    assert [a.get_filename() for a in attached] == [
        'relatório de vendas 📈 ' + 'muito ' * 20 + 'longo.bin', 'a "quoted" name.txt'], attached
    assert attached[0].get_content() == bytes(i % 256 for i in range(100000))
    assert attached[1].get_payload(decode=True) == b'.\n..'
    picture = [p for p in message.walk() if p.get_content_type() == 'image/png'][0]
    assert picture['content-id'] == '<logo>' and picture.get_content_disposition() == 'inline'
    assert picture.get_content() == b'\x89PNG'

    message, envelope, raw = one(seen, 'Big')
    assert lines_of(message) == ('0123456789' * 10 + '\n') * 8000

    for i in range(24):
        message, envelope, raw = one(seen, 'Thread %d' % i)
        assert envelope['recipients'] == ['t%d@example.test' % i]
        assert lines_of(message) == 'body %d\n' % i
    ids = [str(m['message-id']) for found in seen.values() for m, _, _ in found]
    assert len(ids) == len(set(ids)), 'two messages with one identifier'

    for name in ('close.quit', 'hang.quit', 'close.dot', 'hang.dot', 'garbage.dot'):
        assert len(seen[name]) == 1, name
    assert one(seen, 'Login only')[1]['port'] == 18703
    assert one(seen, 'Loopback')[1]['tls'] is False
    for gone in ('never', 'injected'):
        assert gone not in seen, gone

    commands = [json.loads(line) for line in open(os.path.join(ROOT, 'commands.jsonl'))]
    for c in commands:
        if c['port'] in (18701, 18703, 18704, 18705) and not c['tls']:
            assert c['line'].split()[0] in ('EHLO', 'STARTTLS'), ('said in the clear', c)
        if c['port'] == 18704:
            assert c['line'].split()[0] in ('EHLO', 'STARTTLS'), ('went on after an injected reply', c)
        if c['port'] == 18705:
            assert c['line'].startswith('EHLO'), ('went on without STARTTLS', c)
    assert not [c for c in commands if c['line'] == 'A LINE WITHOUT CRLF']
    refused = [c['line'] for c in commands if c['act'] == 'all-or-none']
    assert 'DATA' not in refused, 'sent to some recipients'


def main():
    shutil.rmtree(ROOT, ignore_errors=True)
    os.makedirs(ROOT)
    certificates()
    server = subprocess.Popen([sys.executable, '-I', os.path.join(HERE, 'fake_smtp.py'), ROOT],
                              stdout=subprocess.PIPE, text=True)
    try:
        assert server.stdout.readline().strip() == 'ready', 'the fake server did not start'
        done = subprocess.run(['blood', 'test', 'packages/artery-mail-smtp', *sys.argv[1:]],
                              env=dict(os.environ, ARTERY_SMTP_FAKE=ROOT, BLOOD_NO_VERDICT_CACHE='1'))
        if done.returncode != 0:
            sys.exit(done.returncode)
        seen = check_messages()
        check(seen)
        print('%d messages read back with the email package: ok' % sum(map(len, seen.values())))
    finally:
        server.kill()


main()
