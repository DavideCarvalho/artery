# artery.mail.terminal

Prints each e-mail in the terminal instead of sending it, so that you can open a confirmation
link while you develop. It is a package of its own because it is the one that writes to the
terminal: list it with `caps: [.Stdio]`.

It prints reset and confirmation links, which are secrets: do not use it in production.

## Use

```blood
namespace app

fn main() needs { std.sys.Stdio } {
    provide { artery.mail.terminal.Terminal(artery.mail.terminal.Config {}) } {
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

`Config.from` is shown as the sender of a message that has none. Links in an HTML body are listed
whole, and files by name, type and size. Characters that drive a terminal are replaced, since a body often holds what a stranger
typed.

## Tests

```sh
blood test packages/artery-mail-terminal
```
