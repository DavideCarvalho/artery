# artery.mail.smtp

An `artery.mail.Mailer` that hands each message to an SMTP server: your provider's, or your own.

Blood's TLS is early and has not been audited. It is what protects the password and the messages
here.

## Install

It is not part of the `artery` package, because it needs the network. `package.blood`, then run
`blood pkg lock`:

```blood
Package {
    name: "app"
    deps: [
        Dep { name: "artery.mail", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-mail" } }
        Dep { name: "artery.mail.smtp", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-mail-smtp" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    grants: [
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
```

## Use

```blood
namespace app

pub fn main() {
    // TLS once, for the whole program.
    provide { tls.Unaudited, std.sys.Host } {
        let password = std.sys.Env.var_non_empty("SMTP_PASSWORD") ?? ""
        let config = artery.mail.smtp.Config.new("smtp.example.com", "app@example.com")
            .with_login("app@example.com", password)
        // Finds a wrong host, certificate or password now rather than at the first message.
        if config.check_connection() is .Some(problem) {
            std.sys.Stdio.eprintln("mail: $problem")
        }

        provide { artery.mail.smtp.Smtp(config) } {
            let message = artery.mail.Message {
                to: [artery.mail.Address.new("ana@example.com")],
                subject: "Confirm your e-mail",
                text: "Open https://example.com/auth/confirm?token=abc",
            }
            match (try artery.mail.Mailer.send(message)) {
                .Ok(id) => std.sys.Stdio.eprintln("accepted $id")
                .Err(error) => std.sys.Stdio.eprintln("not sent: $error")
            }
        }
    }
}
```

Under `artery.server.serve_many`, provide `Smtp(config)` in the named function that provides each
thread's layers. That function has to declare what the layer uses, or Blood refuses the
`provide`:

```blood
fn attend(seat: artery.server.Seat, config: artery.mail.smtp.Config)
    needs { tls.Tls, std.sys.Net, std.sys.Poll, std.sys.Clock, std.sys.Dns, std.sys.Random, std.sys.TlsRoots, std.sys.Stdio }
```

Each message has its own connection, and `send` returns only when the server has answered: put
it in a queue if a request must not wait.

| How | Config | Port |
| --- | --- | --- |
| TLS from the start (the default) | `Config.new(host, from)` | 465 |
| STARTTLS | `.with_starttls()` | 587 |
| No TLS, this machine only | `.with_plain(1025)` | any |

For development without a server, `artery.mail.terminal.Terminal` prints each message.

## What `send` answers

| Answer | Meaning |
| --- | --- |
| `Ok(message_id)` | The server took the message. That is not delivery. |
| `Invalid { field }` | Nothing was sent, and sending the same again will not help. `config` means `Config.problem()` says why. |
| `Rejected { code }` | A 5xx, at whatever step: a wrong password (535) as much as an unknown recipient (550). The message did not go. |
| `Unavailable` | Anything else: 4xx, network, TLS, time. **The message may have been sent.** |

**Maybe sent.** When the server's answer to the message is lost (the connection ends or the time
runs out after the message left), nobody knows whether it was taken. `send` fails `Unavailable`
and sending again may deliver it twice. Each try has its own `Message-ID`.

**All or none.** If the server refuses one recipient, the message goes to nobody.

Each failure writes one line to stderr, without addresses, subject or anything the server wrote:

```text
artery.mail.smtp: failed message_id=<...> stage=answer reason=timeout code=0 maybe_sent=true
```

`maybe_sent=true` is the only place that tells a lost answer from a message that never left.
`log_failures: false` turns the line off. `artery.mail` publishes no events from here, because a
mailer that threads share cannot use `artery.diagnostics.Events`.

`stage` is `connect`, `tls`, `greeting`, `hello`, `starttls`, `auth`, `sender`, `recipient`,
`data`, `body` or `answer`. `reason` says what happened: `refused`, `timeout`, `closed`,
`network`, `protocol`, `certificate`, `tls`, `not_offered`, `host` or `no_trust_store`.

## Security

- TLS is never given up. With STARTTLS a server that does not offer it gets no login and no
  message, and anything it sends between its answer and the handshake ends the connection.
- The certificate has to be valid, for `host`, and signed by an authority the system trusts.
  `ca_pem` replaces those authorities with yours. There is no way to skip the check.
- `AUTH PLAIN` or `AUTH LOGIN`, under TLS or to this machine only. No OAuth, no CRAM-MD5.
- The password prints as `Password(***)`. It is not wiped from memory.
- `Plain` is for `localhost`, `127.x` and `::1`.

**Blood speaks TLS 1.3 only.** A server that offers TLS 1.2 or older cannot be used: expect that
of older installations of mail servers and old appliances. To find out before you choose:

```sh
openssl s_client -tls1_3 -starttls smtp -connect smtp.example.com:587   # or, for 465:
openssl s_client -tls1_3 -connect smtp.example.com:465
```

No certificate revocation is checked.

## Limits

Files of a message go as `multipart/mixed`, pictures the HTML shows as `related`, and the text
and HTML as `alternative`. A file name that is not short ASCII is written as RFC 2231 says.
`max_message_bytes` counts the message as sent, where a file is a third larger.

`Config` has `timeout_ms` (30 s for the whole message), `max_message_bytes` (10 MiB as sent) and
`max_recipients` (50). The time does not cover a slow DNS answer: the system's resolver has its
own limit. After the server took the message, `send` waits up to 2 s for its goodbye.

Addresses must be ASCII without quoting (no `SMTPUTF8`; an international domain goes in as
`xn--...`). Names and subjects can be anything. There are no attachments.

## Tests

```sh
blood test packages/artery-mail-smtp          # without a server
python3 -I packages/artery-mail-smtp/testing/run.py   # against a fake one (needs openssl)
```

The fake server is ours, on loopback. This package has not been tried against a real provider.
