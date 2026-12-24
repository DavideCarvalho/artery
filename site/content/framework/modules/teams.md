Teams: a person is in several, with a role in each, and joins by an invitation sent to their
e-mail. This package holds the rules; [`artery.teams.sql`](../artery-teams-sql) keeps them in
SQLite, PostgreSQL, MySQL or MariaDB. It uses `artery.login` for who is signed in.

```sh
artery make:teams
artery dev          # teams are at /teams
```

Teams are off until that command. It adds the tables, the routes
(`controllers/teams.blood`), `teams/setup.blood` (settings, the e-mail, the jobs), the words
in `messages/` in English and Portuguese, and, in an app made with `--inertia`, three pages and
a team switcher in the menu. An app without pages gets the routes and the page an invitation's
link opens (`public/invitation/`). The files are yours to change. It needs sign in, e-mail,
jobs and `messages/`, as `artery new` gives.

## Your rows, inside the team

The team is in the path of a route, `/api/teams/:team/posts`, and these two lines keep a query
inside it:

```blood
let team = artery.teams.current(ctx)?
Post.query().where(sql"team_id = ${team.id}").rows()?
```

The first answers 401 without a session and 404 for a team that is not theirs, the same 404 as
for one that does not exist. Take the number from `team.id`, never from the path or the body.
To write, `Post.create(Post { title, team_id: team.id })?`. For what only some may do:

```blood
team.needs("admin")?          // 403 for a member below that
```

The path needs its `params`: `struct TeamPath { team: str }`, as `controllers/teams.blood` has.

**Why the path.** A "current team" kept in the session is one for all tabs: switch in one, and a
form left open in another writes into the wrong team. A header is per request too, but a link, a
reload and the address bar cannot carry it.

When a team is deleted, `forget_team` in `teams/setup.blood` runs as a job. Delete your rows
there. The job is written in the transaction that deletes the team, and may run more than once.

## Roles

`owner`, `admin`, `member`. Add yours in `team_config`, highest first:

```blood
config.roles = ["owner", "admin", "editor", "member"]
```

and their names under `teams.roles` and `pages.teams.roles` in `messages/`. It is a ladder:
`needs("editor")` lets editors, admins and owners through. A role you remove counts as below all.

| Who | May |
| --- | --- |
| any member | see the team and who is in it, leave |
| admin | invite, revoke, rename, change roles and remove, for people and roles not above their own |
| owner | also make somebody else the owner, delete the team |

A team never loses its last owner: leaving, removing and demoting them are refused, also when
two try at once.

## What it defends, and how

| Threat | Answer |
| --- | --- |
| A link read from the database or a log | Only its SHA-256 is stored. The link carries it after `#`, which a browser sends to no server. 256 random bits, 7 days, one use. The e-mail job holds the message until it is sent. |
| A stolen or forwarded link | It joins only an account with the invited address. Sign in needs a confirmed address. |
| Finding out who has an account | Inviting never looks at the accounts. The answer is the same for any address outside the team. A link that does not work says one thing, whatever the reason. |
| Another site acting for you | Changes are `POST`s of JSON from your own origin. Opening a link accepts nothing. |
| Mail bombing | 20 invitations an hour from one person, 100 a day from one team, 100 waiting. 5 e-mails a day to one address, silently. 10 teams an hour from one person. |
| Words for a stranger's inbox | A team's name has 60 characters at most, no control or text-reversing characters, no `://`. |
| Learning which teams exist | Not a member, no such team and a bad number are one 404. 403 is only said to members. |
| Races | Every change to a team is written only if the team is as it was when the change was decided. An invitation is read again after that. |
| Somebody removed or demoted | Their next request is checked like any other. Invitations they could no longer send are dropped in the same step. |
| An open page | See below. |
| A deleted account | Its teams drop it, at the next look or at the hourly sweep. A team left without an owner gives it to the highest, then oldest, member; an empty team is deleted. |

## Open pages

A stream or socket is checked when it subscribes, not after. So do not publish to a topic of
the whole team. Publish to each member's own, chosen at the moment of publishing:

```blood
artery.teams.tell(team.id)?     // "changed", to teams/<team>/<user> of who is in it now
```

with `artery.teams.rules(rules)` in the rules of your live server. Somebody who was removed
gets nothing more, and the page's next request answers 404. The pages `make:teams` writes do not
listen: they show what there was when they were asked.

## API

The request: `current(ctx) -> Team`, `Team.needs(role)`, `Team.can(role) -> bool`,
`Team.id`, `.name`, `.role`.

Everything else takes who is asking, checks them, and fails `TeamError`:

`create(user, name) -> i64`, `find(user, team) -> Team`, `teams_of(user)`, `members(user, team)`,
`invitations(user, team)`, `invite(user, team, email, role) -> Option<Invite>`,
`revoke(user, team, email)`, `look(token) -> Preview`, `accept(user, token) -> i64`,
`decline(token)`, `set_role(user, team, member, role)`, `remove(user, team, member)`,
`leave(user, team)`, `hand_over(user, team, member)`, `rename(user, team, name)`,
`delete(user, team)`, `sweep()`, `tell(team)`, `topic`, `rules`, `refusal(error)`,
`letter(invite, app)`.

`invite` does not send: it answers what to put in the e-mail, and `.None` when nothing is to be
sent. `letter` makes a plain English one.

```blood
let user = artery.login.require(ctx)?
if artery.teams.invite(user, team.id, "bia@example.com", "member")? is .Some(invite) {
    let _ = artery.mail.Mailer.send(artery.teams.letter(invite, "Shop"))?
}
```

Provide a `TeamStore` (`artery.teams.sql.SqlTeams`, or `TeamStore.Memory(MemoryTeams.new())` in
tests) and `Teams.With(Config.new("https://app.example"))`.

## Not here

- A `make:crud --team`.
- A list of "invitations for me": an invitation is reached only by its link. Somebody who signs up
  to accept opens the link again afterwards, and the page says so.
- The e-mail is queued after the invitation is written, not in one transaction with it. A process
  killed between the two leaves an invitation with no e-mail: send it again.

## Tests

```sh
blood test packages/artery-teams
```

## Module layout

Package `artery-teams` (implementation in `memory.blood`, `rules.blood`, `store.blood`, `types.blood`, `web.blood`; tests in `teams_tests.blood`).
