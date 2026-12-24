[`artery.teams`](../artery-teams) in SQLite, PostgreSQL, MySQL 8.4 or MariaDB 11.4. `artery make:teams`
wires it, in an app on any of them.

```blood
for more in artery.teams.sql.migrations(6, dialect) { library.push(more.clone()) }   // the next free number

provide { artery.teams.sql.SqlTeams } { ... }
```

It reads each member's address from `artery_users` (`artery.login.sql`) and writes the job
`TeamDeleted` with `artery.queue.sql`, so both tables must be in the same database, and somebody
must run the jobs. Any number of threads and processes may share it.

On MySQL or MariaDB:

- The tables are made with `artery.orm.migrate` (or `db:migrate`): `sql.migrate` refuses.
- Addresses, tokens and counter names are compared byte by byte. An address has 254 bytes at
  most, as everywhere; names and roles have any length.
- Two writers that deadlock: the change is tried again, as when another got there first. Inside a
  transaction of your own nothing can be tried again, and it fails `TeamError.Unavailable`: run
  your transaction again.
- A new team's id is the next of an `AUTO_INCREMENT`. It is not given again after the team is
  deleted.

Tables: `artery_teams`, `artery_team_members`, `artery_team_invitations`,
`artery_team_counters`. Team ids are never given again.

On failure: a database that does not answer fails `TeamError.Unavailable`. A change that finds
another writer is tried again, up to 64 times, then fails `TeamError.Changed`.

## Tests

```sh
blood test packages/artery-teams-sql
PG_URL=postgres://user:password@127.0.0.1:5432/scratch blood test packages/artery-teams-sql
```

The second also runs on PostgreSQL, and drops the tables of these names there. So do
`ARTERY_MYSQL_URL_TEAMS` and `ARTERY_MARIADB_URL_TEAMS` on MySQL and MariaDB, each a database of
this test's own:

```sh
ARTERY_MYSQL_URL_TEAMS='mysql://user:password@127.0.0.1:PORT/scratch?ssl-mode=disabled&allow-public-key-retrieval=true' \
ARTERY_MARIADB_URL_TEAMS='mariadb://user:password@127.0.0.1:PORT/scratch2?ssl-mode=disabled' \
    blood test packages/artery-teams-sql
```

Without an address the test for that server passes without doing anything.

Threads race for one team on all four databases. Six processes making, joining, leaving and
deleting teams were also killed with `kill -9` about a thousand times on MySQL 8.4 and MariaDB
11.4: no team was left without an owner, no row without its team, no invitation was used twice
and no deletion went untold. The servers themselves were not killed.

## Module layout

Package `artery-teams-sql` (implementation in `jobs.blood`, `schema.blood`, `store.blood`; tests in `contract_tests.blood`, `race_tests.blood`).
