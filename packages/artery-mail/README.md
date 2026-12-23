# artery.mail

The `Mailer` service: a `Message` in, its `Message-ID` out.

| Layer | What it does |
| --- | --- |
| `Mailer.Memory` | Keeps messages for tests; read them with `Outbox.sent()`. |
| `artery.mail.terminal.Terminal(..)` | Prints them, with links whole, for development. A separate package. |
| `artery.mail.smtp.Smtp(config)` | Sends them. A separate package. |

```blood
let message = artery.mail.Message {
    to: [artery.mail.Address.new("ana@example.com")],
    subject: "Welcome",
    text: "Good to have you.",
}
let id = artery.mail.Mailer.send(message)?
```

A message needs `to`, `subject`, and `text` or `html`. `send` fails `Invalid { field }` for one
that could forge a header, `Rejected { code }` when the server refuses it for good, and
`Unavailable` when trying later may work (the message may have been sent).
