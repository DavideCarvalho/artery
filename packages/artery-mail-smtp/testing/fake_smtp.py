"""A fake SMTP server for artery.mail.smtp, good and hostile.

    python3 -I fake_smtp.py DIR

DIR holds the certificates `run.py` makes. Every accepted message is written to DIR/messages and
every command line to DIR/commands.jsonl. Python 3, no packages. It listens on 127.0.0.1 only.

One port per behaviour of the greeting or the certificate (see PORTS). After the greeting, the
behaviour is the name the client gives in EHLO, such as `close.mail` or `reject.rcpt`.
"""
import base64, itertools, json, os, socket, ssl, sys, threading, time

USER, PASSWORD = 'app@example.test', 's3cret pass=word+/ é'
ROOT = sys.argv[1]
MESSAGES = os.path.join(ROOT, 'messages')
lock = threading.Lock()
numbers = itertools.count()

PORTS = {
    18700: dict(tls='implicit'),
    18701: dict(tls='starttls'),
    18702: dict(tls=None),
    18703: dict(tls='starttls', auth='LOGIN'),
    18704: dict(tls='starttls', inject=True),
    18705: dict(tls=None, greeting='plain'),
    18706: dict(greeting='silent'),
    18707: dict(greeting='endless-line'),
    18708: dict(greeting='garbage'),
    18709: dict(greeting='close'),
    18710: dict(greeting='endless-reply'),
    18711: dict(greeting='trickle'),
    18712: dict(tls='implicit', cert='wrongname'),
    18713: dict(tls='implicit', cert='expired'),
    18714: dict(tls='implicit', cert='rogue'),
    18715: dict(tls='implicit', old=True),
    18716: dict(greeting='554'),
}


def context(port):
    spec = PORTS[port]
    c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    c.load_cert_chain(os.path.join(ROOT, spec.get('cert', 'good') + '.pem'),
                      os.path.join(ROOT, spec.get('cert', 'good') + '.key'))
    if spec.get('old'):
        c.maximum_version = ssl.TLSVersion.TLSv1_2
    return c


class Closed(Exception):
    pass


class Session:
    def __init__(self, sock, port):
        self.sock, self.port, self.spec = sock, port, PORTS[port]
        self.buffer = b''
        self.tls = False
        self.act = ''

    def secure(self):
        self.sock = context(self.port).wrap_socket(self.sock, server_side=True)
        self.tls = True

    def send(self, data):
        self.sock.sendall(data)

    def say(self, text):
        self.send(text.encode() + b'\r\n')

    def line(self):
        while b'\n' not in self.buffer:
            got = self.sock.recv(65536)
            if not got:
                raise Closed
            self.buffer += got
        line, self.buffer = self.buffer.split(b'\n', 1)
        return line + b'\n'

    def log(self, command):
        with lock, open(os.path.join(ROOT, 'commands.jsonl'), 'a') as f:
            f.write(json.dumps(dict(port=self.port, tls=self.tls, act=self.act, line=command)) + '\n')

    def command(self):
        line = self.line()
        if line[:1] == b'\x16':
            raise Closed  # a TLS hello sent to a plain port, which one test does on purpose
        if not line.endswith(b'\r\n'):
            self.log('A LINE WITHOUT CRLF')
            raise Closed
        text = line[:-2].decode()
        self.log(text)
        return text

    def greet(self):
        kind = self.spec.get('greeting')
        if kind == 'silent':
            time.sleep(30)
            raise Closed
        if kind == 'endless-line':
            while True:
                self.send(b'2' * 4096)
        if kind == 'garbage':
            self.send(bytes(range(256)) * 4 + b'\n')
            time.sleep(5)
            raise Closed
        if kind == 'close':
            raise Closed
        if kind == 'endless-reply':
            while True:
                self.send(b'220-still here\r\n' * 100)
        if kind == 'trickle':
            for byte in b'220 ' + b'x' * 200 + b'\r\n':
                self.send(bytes([byte]))
                time.sleep(0.1)
        if kind == '554':
            self.say('554 no service for you')
            time.sleep(1)
            raise Closed
        self.say('220 fake ESMTP')

    def run(self):
        if self.spec.get('tls') == 'implicit':
            self.secure()
        self.greet()
        user, sender, recipients = None, None, []
        while True:
            text = self.command()
            verb = text.split(' ', 1)[0].upper()
            if verb == 'EHLO':
                self.act = text[5:]
                if self.act == 'close.ehlo':
                    raise Closed
                offers = ['fake', 'PIPELINING', '8BITMIME']
                if self.spec.get('tls') == 'starttls' and not self.tls:
                    offers.append('STARTTLS')
                if self.act != 'noauth':
                    offers.append('AUTH ' + self.spec.get('auth', 'PLAIN LOGIN'))
                self.send(''.join('250%s%s\r\n' % (' ' if i == len(offers) - 1 else '-', o)
                                  for i, o in enumerate(offers)).encode())
            elif verb == 'STARTTLS':
                if self.spec.get('inject'):
                    self.send(b'220 go ahead\r\n250 injected before TLS\r\n')
                else:
                    self.say('220 go ahead')
                assert not self.buffer, 'the client spoke before TLS'
                self.secure()
            elif verb == 'AUTH':
                if self.act == 'close.auth':
                    raise Closed
                words = text.split(' ')
                if words[1] == 'PLAIN':
                    _, user, password = base64.b64decode(words[2]).decode().split('\0')
                else:
                    self.say('334 VXNlcm5hbWU6')
                    user = base64.b64decode(self.command()).decode()
                    self.say('334 UGFzc3dvcmQ6')
                    password = base64.b64decode(self.command()).decode()
                ok = (user, password) == (USER, PASSWORD) and self.act != 'reject.auth'
                self.say('235 welcome' if ok else '535 5.7.8 bad credentials for ' + user)
            elif verb == 'MAIL':
                if self.act == 'close.mail':
                    raise Closed
                if self.act == 'reject.mail':
                    self.say('553 not you')
                    continue
                sender, recipients = text[len('MAIL FROM:<'):-1], []
                self.send(b'250 ok\r\n' + (b'250 and more\r\n' if self.act == 'noise' else b''))
            elif verb == 'RCPT':
                if self.act == 'close.rcpt':
                    raise Closed
                to = text[len('RCPT TO:<'):-1]
                if to.startswith('nobody@'):
                    self.say('550 5.1.1 %s unknown' % to)
                elif to.startswith('later@'):
                    self.say('450 4.2.0 %s busy' % to)
                else:
                    recipients.append(to)
                    self.say('250 ok')
            elif verb == 'DATA':
                if self.act == 'close.data':
                    raise Closed
                self.say('354 go on')
                if self.act == 'slow.read':
                    time.sleep(8)
                    raise Closed
                if self.act == 'close.body':
                    self.line()
                    raise Closed
                body = []
                while True:
                    line = self.line()
                    if line == b'.\r\n':
                        break
                    body.append(line[1:] if line.startswith(b'.') else line)
                if self.act == 'reject.dot':
                    self.say('554 rejected content')
                    continue
                if self.act == 'tempfail.dot':
                    self.say('451 try later')
                    continue
                self.keep(b''.join(body), dict(sender=sender, recipients=recipients, user=user,
                                                tls=self.tls, port=self.port, act=self.act))
                if self.act == 'close.dot':
                    raise Closed
                if self.act == 'hang.dot':
                    time.sleep(8)
                    raise Closed
                if self.act == 'garbage.dot':
                    self.say('what was that')
                    raise Closed
                self.say('250 kept')
            elif verb == 'QUIT':
                if self.act == 'hang.quit':
                    time.sleep(8)
                elif self.act != 'close.quit':
                    self.say('221 bye')
                raise Closed
            else:
                self.say('502 what')

    def keep(self, data, envelope):
        with lock:
            n = next(numbers)
        with open(os.path.join(MESSAGES, '%03d.eml' % n), 'wb') as f:
            f.write(data)
        with open(os.path.join(MESSAGES, '%03d.json' % n), 'w') as f:
            json.dump(envelope, f)


def serve(sock, port):
    session = Session(sock, port)
    try:
        session.run()
    except (Closed, OSError):
        pass
    finally:
        try:
            session.sock.close()
        except OSError:
            pass


def listen(port, server):
    while True:
        sock, _ = server.accept()
        threading.Thread(target=serve, args=(sock, port), daemon=True).start()


def main():
    os.makedirs(MESSAGES, exist_ok=True)
    for port in PORTS:
        server = socket.socket()
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server.bind(('127.0.0.1', port))
        server.listen(64)
        threading.Thread(target=listen, args=(port, server), daemon=True).start()
    print('ready', flush=True)
    threading.Event().wait()


main()
