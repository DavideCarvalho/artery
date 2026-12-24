## Safety

- Keys come from the library and are still checked: no `..`, no dot files, no odd bytes.
- No folder on the way may be a symbolic link. A link where a file would be is not read, and a
  write replaces the link, not what it points to. Someone who can change the folders while the
  app runs is not defended against.
- A file is written beside its place, flushed and renamed, so nobody reads half of one.
- Private files are `0600` under `private/`, public ones `0644` under `public/`.
- `check` refuses a folder inside `public/` (`served` says which folders are served as they are).

## Limits

One server: machines do not share a folder unless you mount one. A file is read whole into
memory for each request. Uploads straight from the browser do not exist here. `sweep` walks the
whole tree each time.

**Back the folder up together with the database.**

## Module layout

Package `artery-media-folder` (implementation in `folder.blood`, `serve.blood`; tests in `folder_tests.blood`).
