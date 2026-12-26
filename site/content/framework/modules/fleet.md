What `artery.durable.fleet` and `artery.media.fleet` are made of. An app uses those. Use this one
to share a library of your own between apps in the same three ways:

- **Standalone**: each app keeps its own things. It needs none of this.
- **Control plane**: a central app keeps things for the others, which ask it.
- **Federated**: each app keeps its own, and a dashboard in one of them looks into the others.

```blood
Dep { name: "artery.fleet", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

It calls other apps through `artery.client`, so each call has a time limit, stops for a while when
the other side keeps failing, and shows in Telescope and in the trace.

## Settings

`Config.from_env("DURABLE")` reads these. `artery.media.fleet` has the same, named `MEDIA_..`.

| Variable | Field | On which app | What it is |
| --- | --- | --- | --- |
| `DURABLE_CENTRAL_URL` | `central` | One that asks | The central app's address |
| `DURABLE_TOKEN` | `token` | One that asks | The token the central app knows it by |
| `DURABLE_APPS` | `apps` | Central | Who may ask: `billing=TOKEN,shop=TOKEN\|OLDTOKEN` |
| `DURABLE_READ_TOKEN` | `read_token` | One that is looked into | Lets another dashboard look |
| `DURABLE_ACT_TOKEN` | `act_token` | One that is looked into | Lets another dashboard change things too |
| `DURABLE_PEERS` | `peers` | The one with the dashboard | `key\|Label\|https://address\|TOKEN`, several apart by `;` |
| `DURABLE_ACTS` | `acts` | The one with the dashboard | The peers whose token is their `act_token`: `billing,shop` |
| `DURABLE_NAME` | `name` | Any | What this app is called |
| `DURABLE_PRIVATE` | `private` | Any that calls | `true` allows plain `http` to another machine |

A token is 32 to 512 bytes without spaces: `head -c 32 /dev/urandom | base64`. To change one, set
`new|old` on the central app, change the other app, then remove `old`. An address must be `https`
unless it is this machine or `private` is set.

A setting that cannot be used is left out. `Fleet.problems()` says which and why, without its token
or address: print it when the app starts.

## Who may do what

The token alone says who is asking. What the request says about it is ignored.

| Token | Opens |
| --- | --- |
| An app's, of `apps` | Everything, for what this app keeps of that app |
| `read_token` | Questions that only read, about this app's own things |
| `act_token` | Questions about this app's own things, those that change them too |

No token: 401. A token for something else: 403. A token for Durable opens nothing of Media. When no
token is set, the paths are not there.

## A library of your own

```blood
let fleet = artery.fleet.Fleet.new("notes", artery.fleet.Config.from_env("NOTES"))

// On the app that keeps things, before its own routes. The path is /_notes/v1/ask.
fleet.answer<Question, Answer>(request, "ask", { who, question =>
    match who {
        .App { key } => try answer_for(key, question)
        .Dashboard { acts } => if acts || question.reads() { try answer_for("", question) } else {
            .Err(artery.Failure.Forbidden { message: "that token only looks" })
        }
    }
})

// On an app that asks. `true`: asking twice is the same as once, so a lost answer is asked again.
let answered = fleet.ask<Question, Answer>("", question, true)?
```

Give `Fleet.apis()` to `artery.client.Apis.new`, with the app's own. A question and its answer are
any `std.Json`. A question is at most 1 MB and 64 levels deep, and is read only after the token was
taken. A failure crosses as its status and message; `Failure.Broken` crosses without its reason.

## Limits

- The apps must run the same Artery version. A question the other side does not know is refused
  with 422, and an answer it cannot read becomes 503.
- At most 64 apps and 32 peers.

## Tests

```bash
blood test packages/artery-fleet
```

## Module layout

Package `artery-fleet` (implementation in `config.blood`, `fleet.blood`; tests in `fleet_tests.blood`).
