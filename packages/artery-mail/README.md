# artery.mail

The `Mailer` service: a `Message` in, its `Message-ID` out.

| Layer | What it does |
| --- | --- |
| `Mailer.Memory` | Keeps messages for tests; read them with `Outbox.sent()`. |
| `Mailer.Terminal(TerminalConfig {})` | Prints them, with links whole, for development. |
| `artery.mail.smtp.Smtp(config)` | Sends them. A separate package, `artery.mail.smtp`. |

`Mailer.Terminal` prints reset and confirmation links, which are secrets: do not use it in
production.

```blood
namespace app

fn main() needs { std.sys.Stdio } {
    provide { artery.mail.Mailer.Terminal(artery.mail.TerminalConfig {}) } {
        let message = artery.mail.Message {
            to: [artery.mail.Address.new("ana@example.com")],
            subject: "Confirm your e-mail",
            text: "Open http://localhost:3333/auth/confirm?token=abc",
        }
        match (try artery.mail.Mailer.send(message)) {
            .Ok(_) => ()
            .Err(error) => std.sys.Stdio.eprintln("not sent: $error")
        }
    }
}
```

A message needs `to`, `subject`, and `text` or `html`. `send` fails `Invalid { field }` for one
that could forge a header, `Rejected { code }` when the server refuses it for good, and
`Unavailable` when trying later may work (the message may have been sent).
