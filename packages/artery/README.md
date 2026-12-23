# artery

Every Artery module in one package. It adds no API of its own besides
`artery.VERSION`; use the modules by their own names, such as `artery.lock`.

Put this in your `package.blood` and run `blood pkg lock`:

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.2.0", path: "packages/artery" }
            caps: [.Random]
        }
    ]
    grants: [
        Grant { via: ["artery", "artery.authkit"], caps: [.Random] }
        Grant { via: ["artery", "artery.encryption"], caps: [.Random] }
        Grant { via: ["artery", "artery.hash"], caps: [.Random] }
    ]
}
```

`package.blood` here lists a dependency per module. When you add a module, add it
there too, with `caps` if it uses a host service.
