# starter

What `artery new` gives you: a controller with a model, accounts, API docs, a dashboard and
static files, already wired.

```sh
artery dev               # http://localhost:3333, again after each change
blood test
```

`artery dev` reads `.env` (copy `.env.example`). A server does not: give it its variables there.

| Where | What |
| --- | --- |
| `controllers/` | Routes and what they do |
| `models/` | Your tables, as structs |
| `migrations.blood` | The tables, in order |
| `routes.blood` | The list of controllers |
| `settings.blood` | Port, database, address, who sees the dashboard |
| `server.blood` | What the app uses, put together |
| `public/` | Files served as they are |
| `.env.example` | The variables `settings.blood` reads; copy to `.env` for `artery dev` |

`artery make:crud Post title:str body:str` adds a model, its table, a controller and a test.

To ask for a signed in person in a controller, add `ctx: artery.http.HttpContext` to the
operation, `artery.login.Login` to the controller's `needs`, and:

```blood
let user = artery.login.require(ctx)?
```

E-mails are printed in the terminal. To send them, put `artery.mail.smtp.Smtp` in place of
`artery.mail.terminal.Terminal` in `server.blood`.
