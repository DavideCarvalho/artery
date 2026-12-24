[`artery.teams`](../artery-teams) in SQLite or PostgreSQL. `artery make:teams` wires it.

```blood
for more in artery.teams.sql.migrations(6, dialect) { library.push(more.clone()) }   // the next free number

provide { artery.teams.sql.SqlTeams } { ... }
```

It reads each member's address from `artery_users` (`artery.login.sql`) and writes the job
`TeamDeleted` with `artery.queue.sql`, so both tables must be in the same database, and somebody
must run the jobs. Any number of threads and processes may share it.

Tables: `artery_teams`, `artery_team_members`, `artery_team_invitations`,
`artery_team_counters`. Team ids are never given again.

On failure: a database that does not answer fails `TeamError.Unavailable`. A change that finds
another writer is tried again, up to 64 times, then fails `TeamError.Changed`.

## Tests

```sh
blood test packages/artery-teams-sql
PG_URL=postgres://user:password@127.0.0.1:5432/scratch blood test packages/artery-teams-sql
```

The second also runs on PostgreSQL, and drops the tables of these names there. Without `PG_URL`
that test passes without doing anything.

## Module layout

Package `artery-teams-sql` (implementation in `jobs.blood`, `schema.blood`, `store.blood`; tests in `contract_tests.blood`, `race_tests.blood`).
