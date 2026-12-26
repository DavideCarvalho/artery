# Security

Artery handles sign in, passwords, payments and files, so a report about any of that is welcome,
however small.

## Tell us in private

Open a [private report](https://github.com/DavideCarvalho/artery/security/advisories/new) on
GitHub. Please do not open an issue or a pull request for it: those are public at once.

Say which package and version, what somebody could do with it, and how to see it happen. A test
that fails is the best report. A new app from `artery new` is a good place to try.

You get an answer in the report itself. When it is confirmed, the fix goes out in a new release
with an advisory that names you, unless you would rather not be named.

## Which versions

Only the latest release gets fixes. Artery is before 1.0.

## What to know before relying on it

- Blood, the language, is young, and its cryptography (`std.crypto`, `tls`) has not been audited.
  Nor has Artery. Nobody outside the project has reviewed it.
- The server speaks plain HTTP: put a proxy with TLS in front, as in
  [DEPLOY.md](packages/artery-cli/DEPLOY.md).
- Each package's README has its limits. A limit that is written there is known; one that is not is
  worth a report.
