# artery

Every Artery module in one package, except the one that opens a port, `artery.server`,
and the ones that bring their own tables: `artery.config.sql`, `artery.flags.sql`, `artery.login.sql`,
`artery.authz.sql`, `artery.durable.sql` and `artery.payments.sql`. It adds no API of its own besides
and the six that bring their own tables: `artery.config.sql`, `artery.flags.sql`,
`artery.authz.sql`, `artery.durable.sql`, `artery.payments.sql` and `artery.queue.sql`. It adds no API of its own besides
`artery.VERSION`; use the modules by their own names, such as `artery.lock`.

Put this in your `package.blood` and run `blood pkg lock`:

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.10.0", path: "packages/artery" }
            caps: [.Clock, .Random]
        }
    ]
    grants: [
        Grant { via: ["artery", "artery.authkit"], caps: [.Random] }
        Grant { via: ["artery", "artery.chat"], caps: [.Random] }
        Grant { via: ["artery", "artery.login"], caps: [.Random] }
        Grant { via: ["artery", "artery.encryption"], caps: [.Random] }
        Grant { via: ["artery", "artery.hash"], caps: [.Random] }
        Grant { via: ["artery", "artery.web"], caps: [.Random] }
        Grant { via: ["artery", "artery.orm"], caps: [.Clock] }
        Grant { via: ["artery", "artery.orm", "sql"], caps: [.Clock] }
    ]
}
```

`package.blood` here lists a dependency per module. When you add a module, add it
there too, with `caps` if it uses a host service.
