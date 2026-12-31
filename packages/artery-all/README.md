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
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.31.0", path: "packages/artery-all" }
            caps: [.Clock, .Random, .Stdio]
        }
    ]
    grants: [
        Grant { via: ["artery.all", "artery.authkit"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-authkit" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.chat"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-chat" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.login"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-login" }, caps: [.Clock, .Random] }
        Grant { via: ["artery.all", "artery.mail.terminal"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-mail-terminal" }, caps: [.Stdio] }
        Grant { via: ["artery.all", "artery.telescope.ui"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-telescope-ui" }, caps: [.Clock] }
        Grant { via: ["artery.all", "artery.crypto"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-crypto" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.encryption"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-encryption" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.hash"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-hash" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.web"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-web" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
        Grant { via: ["artery.all", "artery.orm", "sql"], source: .Blood, caps: [.Clock] }
    ]
}
```

`package.blood` here lists a dependency per module. When you add a module, add it
there too, with `caps` if it uses a host service.
