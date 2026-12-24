The `Mailer` service: a `Message` in, its `Message-ID` out.

| Layer | What it does |
| --- | --- |
| `Mailer.Memory` | Keeps messages for tests; read them with `Outbox.sent()`. |
| `artery.mail.terminal.Terminal(..)` | Prints them, with links whole, for development. A separate package. |
| `artery.mail.preview.Kept(folder)` | Keeps a copy of each for a page at `/telescope/mail`, for development. A separate package. |
| `artery.mail.smtp.Smtp(config)` | Sends them. A separate package. |

## An e-mail

A function in your app's `emails/`, with typed values. `artery make:email Welcome name:str` writes one.

```blood
pub fn welcome_email(to: str, name: str, url: str) -> artery.mail.Message {
    artery.mail.layout("Welcome, $name", [
        artery.mail.heading("Welcome, $name"),
        artery.mail.paragraph("Your account is ready."),
        artery.mail.button("Open the app", url),
        artery.mail.note("If you did not sign up, ignore this."),
    ]).sent_to(to)
}
```

```blood
let _ = artery.mail.Mailer.send(welcome_email("ana@example.com", "Ana", "https://app.example"))?
```

`layout` makes the HTML (tables, inline styles, at most 600 pixels wide, a dark version) and the
text from the same parts.

| Part | What it is |
| --- | --- |
| `heading(text)`, `paragraph(text)`, `note(text)` | Words. A line break stays one. `note` is small and grey. |
| `button(label, url)` | A link that looks like a button. `http:`, `https:` or `mailto:` only. |
| `code(text)` | A code to copy. |
| `image(url, alt, width)` | A picture on the web, `https:` only. |
| `inline_image(file, alt, width)` | A picture that travels with the message, from `Attachment.inline`. |
| `raw(html, text)` | Your own HTML, **not escaped**. Never put in it what a person typed. |

Everything else is escaped. A link or picture that is refused does not stop `layout`: the
message carries the reason, and `check`, and so every `send`, fails `Invalid { field: "link" }`
(or `"image"`). Nothing is sent.

Also: `from_text(subject, text)` for plain words, and `Message.addressed_like(other)` to send
other words in the place of a message somebody else made (its recipients, `kind` and `link`).

The parts were looked at in Chrome at 600 and 375 pixels, light and dark. **No real mail client
was tried.** Clients differ, and many ignore the dark version.

## A message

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

## Module layout

Package `artery-mail` (implementation in `attachment.blood`, `mail.blood`, `template.blood`; tests in `mail_tests.blood`, `template_tests.blood`).
