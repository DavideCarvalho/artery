Apps that call each other: who they are, what each may do, and how to reach one. It has no
network and no dependency. `artery.telescope.fleet` is built on it.

```blood
Dep { name: "artery.apps" }
```

## The apps that may call

```blood
namespace orders

pub fn who(authorization: str) -> str {
    let callers = artery.apps.Registry.new()
    let billing = artery.apps.Caller { app: "billing", token: "a-token-of-32-bytes-or-more-000000", capabilities: ["orders:read"] }
    if callers.add(billing) is .Some(problem) { return problem.describe() }
    let asked: Result<str, artery.apps.Refused> = try callers.admit(authorization, "orders:read")
    match asked {
        .Ok(app) => "hello ${app.clone()}"
        .Err(refused) => "answer ${refused.status()}"
    }
}
```

`admit` takes the `Authorization` header. The token alone says which app is calling, and every
token is compared in constant time.

| Result | When | Status |
| --- | --- | --- |
| the app's key | the token is that app's, and it has the capability | |
| `.Unknown` | no token, or one that is nobody's | 401 |
| `.Forbidden` | a known app without the capability | 403 |

A caller has a `previous` token too, taken while the app changes over.

## An app to call

```blood
let peer = artery.apps.Peer { app: "billing", url: "https://billing.example.com", token: token }
let ready = peer.checked()?
```

`checked` wants a good key, a good token, and an address that is `https`, or `http` to this
machine, or `http` with `private: true`. A user name, a query or a fragment is refused.

## From text

| Function | Reads |
| --- | --- |
| `parse_callers(text, capabilities)` | `billing=TOKEN,shop=TOKEN\|OLDTOKEN` |
| `parse_peers(text)` | `key\|Label\|https://address\|TOKEN`, several apart by `;` |

## Rules

| What | Rule |
| --- | --- |
| Key | 1 to 64 of `A-Z a-z 0-9 _ . -` |
| Token | 32 to 512 bytes, no spaces or control characters |
| Label | `name_of(key, label)` gives the label, or the key when it is empty |

## Limits

- No struct here has `Show`, and no `Problem` holds a token or an address. The structs hold
  tokens: do not print their fields.
- Tokens are shared secrets, sent as they are. Use `https`.
- The registry is not safe to change while other threads read it. Build it first.

## Tests

```bash
blood test packages/artery-apps
```

## Module layout

Package `artery-apps` (implementation in `apps.blood`, `peer.blood`, `registry.blood`; tests in `apps_tests.blood`).
