What a notification is: one struct that says how it reads in the app and in an e-mail. They are
kept and sent by [`artery.notify.sql`](../artery-notify-sql/README.md), which also has the
routes. New in Artery: no source library.

```blood
struct CommentAdded { post_id: i64, comment_id: i64, author: str }

impl artery.notify.Notification for CommentAdded {
    fn name() -> str { "comment_added" }
    fn event(n: CommentAdded) -> str { "comment:${n.comment_id}" }
    fn group(n: CommentAdded) -> str { "post:${n.post_id}" }
    fn actor(n: CommentAdded) -> str { n.author.clone() }
    fn app(n: CommentAdded, tally: artery.notify.Tally) -> artery.notify.Item {
        let title: str = if tally.people == 1 { "${n.author} commented" } else { "${tally.people} people commented" }
        artery.notify.Item { title, link: "/posts/${n.post_id}" }
    }
}
```

| Function | Default | What it says |
|---|---|---|
| `name()` | required | stored with each notification and with each person's choice |
| `app(n, tally)` | required | `Item { title, body, link }`, plain text |
| `label()` | from the name | the line beside "send me this by e-mail" |
| `options()` | app and e-mail | see below |
| `event(n)` | `""` | the same event never notifies a person twice; empty: every call is new |
| `group(n)` | `""` | a burst: while unread, one notification stands for all with the same group |
| `actor(n)` | `""` | who did it; `tally.people` counts each once |
| `email(n, tally)` | title and body | `.Some(Email { subject, lines, button })` for other words |

`Options { app: true, email: true, required: false, group_ms: 3_600_000, email_delay_ms: 120_000 }`. `required` is for security: always e-mailed, at once, never joined with others, and the person
cannot turn it off.

`link` is a path of your app. A full address, `//host`, a backslash or a control character is
dropped, and the notification has no link. `artery.notify.own_path(text)` is that rule.

Also: `artery.notify.kind<T>()`, the entry of the list where people choose.

## Each reader's language

`notify(..)` is the same. What changes is what the notification returns: keys of `messages/`
where the words were.

```blood
fn app(n: CommentAdded, tally: artery.notify.Tally) -> artery.notify.Item {
    artery.notify.Item {
        title: artery.i18n.later("comments.added", [artery.i18n.text("who", n.author.clone())])
        link: "/posts/${n.post_id}"
    }
}
```

The list is read in the language of the request, and the e-mail is written in the language the
person has when it is sent: see `send_in` of
[`artery.notify.sql`](../artery-notify-sql/README.md). Changing language changes both. In an app
with `messages/`, `artery make:notification` writes it this way and adds the English words to
every file, for you to translate.

## Tests

`blood test packages/artery-notify`

## Module layout

Package `artery-notify` (implementation in `notify.blood`; tests in `notify_tests.blood`).
