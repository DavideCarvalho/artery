# artery.mail.preview

The last 50 e-mails your app sent, as they look, at `/telescope/mail`. **For development only.**

## Use

The app `artery new` writes has it already. By hand: wrap your mailer, and ask `answer` before
the dashboard.

```blood
provide { artery.mail.terminal.Terminal(artery.mail.terminal.Config {}) } {
    provide { artery.mail.preview.Kept(".mail") } {
        // send from here
    }
}
```

```blood
if artery.mail.preview.answer(request, ".mail", dashboard) is .Some(page) { return page }
```

`package.blood` lists `Dep { name: "artery.mail.preview", caps: [.Clock, .Fs] }`.

## What to know

- **The copies hold the links of the messages**, and a confirmation or reset link signs somebody
  in. The folder is made readable by its owner only; keep it out of Git and images (`.mail` in
  `.gitignore` and `.dockerignore`). With `""` nothing is kept. The starter keeps them only while
  the dashboard is open to this machine alone.
- Who sees the page is who `artery.telescope.ui.Config.access` lets in.
- The HTML of an e-mail is shown in a frame with an empty `sandbox`: no script, no form, no
  window, and an origin of its own. The page loads nothing from outside, so **remote pictures
  stay empty here**; pictures sent with the message are shown.
- An e-mail appears once it is sent: with a queue, after a worker ran. A copy that cannot be
  written is dropped, and the e-mail is still sent.

## Tests

```sh
blood test packages/artery-mail-preview
```
