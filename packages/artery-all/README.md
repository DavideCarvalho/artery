# artery.all

Every Artery module in one package, except the one that opens a port, `artery.server`, the one
that opens connections, `artery.mail.smtp`, and the ones that bring their own tables:
`artery.config.sql`, `artery.flags.sql`, `artery.authz.sql`, `artery.durable.sql`,
`artery.payments.sql`, `artery.login.sql` and `artery.queue.sql`. It adds no API of its own besides
`artery.all.VERSION`; use the modules by their own names, such as `artery.lock`.

Put this in your `package.blood` and run `blood pkg lock`:

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery.all"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.22.0", path: "packages/artery-all" }
            caps: [.Clock, .Random, .Stdio]
        }
    ]
    grants: [
        Grant { via: ["artery.all", "artery.authkit"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.chat"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.login"], caps: [.Clock, .Random] }
        Grant { via: ["artery.all", "artery.mail.terminal"], caps: [.Stdio] }
        Grant { via: ["artery.all", "artery.telescope.ui"], caps: [.Clock] }
        Grant { via: ["artery.all", "artery.crypto"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.encryption"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.hash"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.web"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.orm"], caps: [.Clock] }
        Grant { via: ["artery.all", "artery.orm", "sql"], caps: [.Clock] }
    ]
}
```

`package.blood` here lists a dependency per module. When you add a module, add it
there too, with `caps` if it uses a host service.
