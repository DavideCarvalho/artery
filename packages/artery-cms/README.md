# artery.cms

Synchronous Blood port of the core of `@adonis-agora/cms` — config-first collections and
globals, schema and document validation, drafts/publish, versions, localization, preview
tokens and an in-memory repository.

Source: `/home/dudousxd/personal/oss/adonis-cms/packages/adonis/src/` (schema, validation,
repository, versions and preview token modules).

## Ported API

| TypeScript | Blood |
| --- | --- |
| `defineConfig` / collection & global config | `CmsConfig`, `collection()`, `global()`, `Field`, `FieldKind`, `Localization`, `VersionsConfig`, `CollectionAdmin`, `Labels` |
| field builders | `text`, `textarea`, `email`, `password`, `number`, `checkbox`, `date`, `json_field`, `code`, `rich_text`, `markdown`, `slug`, `select_field`, `radio`, `relation`, `relation_many`, `upload`, `array`, `group`, `blocks`, `tabs`, `row`, `collapsible`, `join_field` |
| `CmsConfigError` | `ConfigError` / `ConfigErrorKind` + `validate_config` + `assert_valid_config` |
| `cms.collection(slug).create/update/delete/find/findById` | `MemoryRepository.{create,update,delete,find,find_by_id}` |
| draft workflow | `publish`, `unpublish`, `discard_draft`, `WriteOptions.as_draft` |
| `publish` / `unpublish` | `MemoryRepository.{publish,unpublish,publish_global}` |
| versions store | `list_versions`, `get_version`, `restore_version`, `diff_versions`, `diff_snapshots` |
| globals | `get_global`, `update_global`, `publish_global` |
| preview token | `PreviewClaims`, `sign_preview_token`, `verify_preview_token`, `preview_url` |
| document validation | `validate_document`, `assert_valid_document`, `ValidationOptions`, `slugify` |
| dynamic JSON values | `Value` (`Null/Bool/Int/Float/Str/List/Object`), `Value.parse`, `Value.encode`, `merge_values` |

Time is passed explicitly (`now_ms: u64`) so tests are deterministic. Errors are one
`CmsError` enum with stable `CmsError.code()` values (`CMS_NOT_FOUND`, `CMS_VALIDATION`,
`CMS_CONFLICT`, `CMS_FORBIDDEN`, `CMS_UNAUTHORIZED`, `CMS_CONFIG`, `CMS_SCHEMA`).

## Behaviour notes

- **Config validation** reports structured errors with paths: slugs and duplicates, field
  names, field options, localization/locale tags, relations, uploads/media, drafts on
  globals, nested groups/blocks/tabs/passwords, slug sources, `visibleWhen` and join targets.
- **Document validation** handles required/null/empty strings, types, min/max lengths,
  number bounds and integer checks, select/radio options, email, JSON parsing, markdown,
  rich text, uploads, relation normalization, arrays/groups/blocks, layout flattening and
  defaults. Localized fields accept either a plain value (replicated to every configured
  locale) or a `{ locale: value }` map; required localization can be `Default` or `All`.
- **Repository** stores documents in memory with status (`Draft` / `Published`), per-locale
  unique checks, relation existence checks, pagination and status filters. Documents are
  returned projected for the requested locale with fallback to the default locale, or as a
  complete locale map when no locale is requested.
- **Drafts**: on a drafts-enabled collection, updates on a published document with
  `as_draft: true` keep the live data and store the pending edit in `pending_data`; reads and
  lists overlay it only with `draft: true`; `publish` promotes it and `discard_draft` drops it.
- **Versions**: every create/update/publish/unpublish/restore records a snapshot
  `{ doc, schemaHash }`; version 1 is the first write, restore creates a new version, and
  `retention` keeps the newest N plus the latest published version. Deleting a document
  removes its versions.
- **Globals** are singletons keyed by their slug, created on first `update_global`, merged on
  later updates (`replace: true` resets), and versioned like documents.
- **Preview tokens** are `base64url(claimsJSON).base64url(HMAC-SHA256(payload, secret))`,
  with constant-time signature comparison and expiry checked against `now_ms`
  (`now_ms >= exp` is expired).

## Events

Published through `artery.diagnostics.Events` under the module name `cms`. Functions that emit
declare `needs { artery.diagnostics.Events }`; `Events.Silent` drops everything.

| Event | When it fires | Fields |
| --- | --- | --- |
| `created` | `create`, or the first `update_global`, stored a document. | `collection`, `document_id`, `status`, `version` |
| `updated` | `update` or a later `update_global` stored a change, pending drafts included. | same |
| `published` | `publish` / `publish_global` succeeded, or a create, update or restore moved the document to published. | same |
| `unpublished` | `unpublish`, an update or a restore moved a published document to draft. | same |
| `version_restored` | `restore_version` stored a snapshot as a new version. | same, plus `restored_version` |
| `validation_failed` | Schema or relation validation refused a write. | `collection`, `operation`, `errors` (count), `document_id?` |

Creating a document directly as published fires `created` then `published`. Globals use their slug
as both `collection` and `document_id`. Field values and error messages are never published. Unique
conflicts, `delete` and `discard_draft` have no event.

## Omitted

Lucid / SQL storage and migrations, the admin React UI, REST/HTTP routes, the preview server,
plugins, MCP, import/export, the AdonisJS provider, uploads/media storage, auth/access rules
and lifecycle hooks. The port only supplies the config, validation, in-memory repository,
version/draft logic and preview token primitives.

## Tests

```sh
blood test packages/artery-cms
blood test --engine vm packages/artery-cms
blood check
blood lint packages/artery-cms
```

The suite covers config validation, document validation, preview tokens and repository
CRUD/drafts/versions/globals/localization/relations, and published events (43 tests).
