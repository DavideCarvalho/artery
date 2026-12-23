# artery.authz

Blood port of the `@adonis-agora/authz` core (`packages/core/src` in
`/home/dudousxd/personal/oss/adonis/adonis-authz`), the tenant-aware RBAC /
permission-gate library.

Source files ported:

- `permission_matcher.ts` — segment wildcard matcher + `CompiledPermissions`
- `subject_ref.ts` — `SubjectRef`, subject normalization, identity mapping
- `store.ts`, `stores/memory.ts` — `PermissionStore` contract and in-memory store
- `permission_cache.ts` — per-`(subject, tenant)` memoization
- `authz_service.ts` — the gate, tenant-aware checks, effective roles/permissions,
  `roleGrants`, `superAdminRoles`, decision reasons/sources, `role:` checks
- `decision_provider.ts` — external allow/deny/abstain seam (closure-free port)
- `authorize.ts` (`authorizeByRoles` role gate) and `tenancy.ts` semantics
  (global `""` sentinel, global rows visible in every tenant)

## In a SQL database

[`artery.authz.sql`](../artery-authz-sql/README.md) keeps roles, permissions and assignments in
SQLite or PostgreSQL, with the checks and management operations of `AuthzService`. The rules stay
here: a check reads one subject's rows into a `MemoryStore`, and this package decides.

## Ported API

### Types (`types.blood`)

```blood
pub const GLOBAL_TENANT: str = ""
pub const DEFAULT_ROLE_SOURCE: str = "manual"
pub const MAX_ROLE_SOURCE_LENGTH: u64 = 64

pub enum AuthzError { InvalidSource, SourceTooLong }
pub enum DecisionReason { SuperAdmin, DecisionProvider, Permission, Anonymous, NoGrant }
pub enum DecisionSource { SuperAdmin, DecisionProvider, Direct, Role, Wildcard, RoleWildcard, Denied }
pub struct Decision { allowed, reason, source, permission, tenant, matched, message }
pub struct Forbidden { permission, reason, source, tenant, message }
pub struct CheckOptions { claims: Vec<str>, tenant: str, resource: str, now_ms: u64 }
pub struct SubjectRef { kind: str, id: str }   // SubjectRef.new(kind, id), SubjectRef.user(id), .same(other)
pub enum SubjectInput { Id(str), Typed { kind, id } }
pub fn normalize_subject_ref(input: SubjectInput) -> SubjectRef
pub fn identity_subject_ref(user_id: Option<str>, id: Option<str>) -> Option<SubjectRef>
pub struct AssignmentScope { tenant: str, source: Option<str> }
pub struct RoleAssignment { role, source, tenant: Option<str> }
pub struct SubjectRoleAssignment { subject_kind, subject_id, role, source, tenant: Option<str> }
pub struct RoleAssignmentFilter { tenant: Option<str>, roles: Option<Vec<str>>, subject: Option<SubjectRef>, source: Option<str> }
pub struct SubjectPermissionGrant { subject_kind, subject_id, permission }
pub struct RolePermissionGrant { role, permissions: Vec<str> }
pub struct StoreSnapshot { roles, permissions, role_grants, assignments, direct_grants }
pub fn normalize_role_source(source: Option<str>) -> str fails { AuthzError }
pub fn compare_subject_role_assignments(a: SubjectRoleAssignment, b: SubjectRoleAssignment) -> Ordering
```

### Matcher (`matcher.blood`)

```blood
pub fn permission_matches(granted: str, required: str) -> bool
pub fn permission_satisfied(granted: Vec<str>, required: str) -> bool
pub struct CompiledPermissions
pub fn CompiledPermissions.new(granted: Vec<str>) -> CompiledPermissions
pub fn CompiledPermissions.len(c: CompiledPermissions) -> u64
pub fn CompiledPermissions.contains(c: CompiledPermissions, ability: str) -> bool
pub fn CompiledPermissions.satisfies(c: CompiledPermissions, required: str) -> bool
```

Segment semantics identical to the TS: only the granted side may contain `*`;
bare `*` matches everything; a trailing `*` matches one-or-more remaining
segments (`posts.*` matches `posts.edit` and `posts.edit.draft`, not `posts`);
an interior `*` consumes exactly one segment; otherwise segment counts must be
equal.

### Store (`store.blood`)

```blood
pub trait PermissionStore {
    fn ensure_schema(s: Self)
    fn create_role(mut s: Self, name: str) -> str
    fn create_permission(mut s: Self, name: str) -> str
    fn give_permission_to_role(mut s: Self, role: str, permission: str)
    fn revoke_permission_from_role(mut s: Self, role: str, permission: str)
    fn assign_role(mut s: Self, user: SubjectRef, role: str, scope: AssignmentScope) -> () fails { AuthzError }
    fn remove_role(mut s: Self, user: SubjectRef, role: str, scope: AssignmentScope) -> () fails { AuthzError }
    fn set_subject_roles(mut s: Self, user: SubjectRef, role_names: [str], options: AssignmentScope) -> () fails { AuthzError }
    fn get_role_assignments(s: Self, user: SubjectRef, tenant: str) -> Vec<RoleAssignment>
    fn delete_role(mut s: Self, name: str) -> bool
    fn sync_role_permissions(mut s: Self, role: str, permission_names: [str])
    fn list_role_assignments(s: Self, filter: RoleAssignmentFilter) -> Vec<SubjectRoleAssignment>
    fn remove_subject(mut s: Self, user: SubjectRef)
    fn give_subject_permission(mut s: Self, user: SubjectRef, permission: str)
    fn revoke_subject_permission(mut s: Self, user: SubjectRef, permission: str)
    fn get_roles_for_subject(s: Self, user: SubjectRef, tenant: str) -> Vec<str>
    fn get_subjects_for_role(s: Self, role: str, tenant: str) -> Vec<SubjectRef>
    fn count_subjects_for_role(s: Self, role: str, tenant: str) -> u64
    fn count_subjects_by_role(s: Self, tenant: str) -> Map<str, u64>
    fn get_permissions_for_subject(s: Self, user: SubjectRef, tenant: str) -> Vec<str>
    fn get_direct_permissions(s: Self, user: SubjectRef) -> Vec<str>
    fn subject_has_permission(s: Self, user: SubjectRef, permission: str, tenant: str) -> bool
    fn list_roles(s: Self) -> Vec<str>
    fn list_permissions(s: Self) -> Vec<str>
    fn get_role_permissions(s: Self, role: str) -> Vec<str>
    fn get_permissions_for_roles(s: Self, roles: [str]) -> Map<str, Vec<str>>
    fn snapshot(s: Self) -> StoreSnapshot
}

pub struct MemoryStore
pub fn MemoryStore.new() -> MemoryStore
// fill a copy from rows already known to be unique, in linear time
pub fn MemoryStore.restore_role(mut s, role: str, permissions: [str])
pub fn MemoryStore.restore_assignment(mut s, user: SubjectRef, role: str, tenant: str, source: str)
pub fn MemoryStore.restore_direct(mut s, user: SubjectRef, permission: str)
impl PermissionStore for MemoryStore
```

`MemoryStore` keeps the TS in-memory semantics: idempotent role/permission
creation, assignments keyed by `(subject, role, tenant, source)`,
tenant visibility (`tenant == ""` sees global rows only; a tenant sees global
rows plus its own), direct grants tenant-independent, role deletion keeps
permission rows, deterministic sorted listings and snapshots.

### Cache (`cache.blood`)

```blood
pub struct CacheStats { hits, misses, invalidations, role_entries, permission_entries,
                       direct_entries, role_permission_entries, version }
pub struct CacheEntry { value: Vec<str>, stored_at: u64 }
pub struct PermissionCache
pub fn PermissionCache.new() -> PermissionCache
pub fn PermissionCache.with_ttl(ttl_ms: u64) -> PermissionCache
pub fn PermissionCache.ttl_ms(c: PermissionCache) -> u64
pub fn cache_key(user: SubjectRef, tenant: str) -> str
pub fn PermissionCache.clear(mut c: PermissionCache)
pub fn PermissionCache.invalidate(mut c: PermissionCache, user: SubjectRef, tenant: str)
pub fn PermissionCache.get_roles_at<S: PermissionStore>(mut c, store: S, user: SubjectRef, tenant: str, now_ms: u64) -> Vec<str>
pub fn PermissionCache.get_roles<S: PermissionStore>(mut c, store: S, user: SubjectRef, tenant: str) -> Vec<str>
pub fn PermissionCache.get_permissions_at<S: PermissionStore>(..., now_ms: u64) -> Vec<str>
pub fn PermissionCache.get_permissions<S: PermissionStore>(...) -> Vec<str>
pub fn PermissionCache.get_direct_permissions_at<S: PermissionStore>(..., now_ms: u64) -> Vec<str>
pub fn PermissionCache.get_direct_permissions<S: PermissionStore>(...) -> Vec<str>
pub fn PermissionCache.get_role_permissions_at<S: PermissionStore>(mut c, store: S, role: str, now_ms: u64) -> Vec<str>
pub fn PermissionCache.get_role_permissions<S: PermissionStore>(mut c, store: S, role: str) -> Vec<str>
pub fn PermissionCache.contains(c: PermissionCache, user: SubjectRef, tenant: str) -> bool
pub fn PermissionCache.stats(c: PermissionCache) -> CacheStats
```

`ttl_ms == 0` (the default and the TS behavior) means no expiry. With a TTL,
readers that take explicit `now_ms` treat entries as live while
`now_ms - stored_at < ttl_ms`; expired entries are dropped lazily and counted
as misses. `clear`/`invalidate` bump `version` and `invalidations`.

### Decision provider (`provider.blood`)

```blood
pub enum DecisionVerdict { Allow { message: str }, Deny { message: str }, Abstain }
pub enum RuleEffect { Allow, Deny }
pub struct DecisionRule {
    ability: str, effect: RuleEffect,
    subject_kind: Option<str>, subject_id: Option<str>,
    tenant: Option<str>, resource: Option<str>, message: str
}
pub fn DecisionRule.allow(ability: str) -> DecisionRule
pub fn DecisionRule.deny(ability: str) -> DecisionRule
pub fn DecisionRule.for_tenant(r: DecisionRule, tenant: str) -> DecisionRule
pub fn DecisionRule.for_subject(r: DecisionRule, kind: str, id: str) -> DecisionRule
pub fn DecisionRule.for_resource(r: DecisionRule, resource: str) -> DecisionRule
pub fn DecisionRule.with_message(r: DecisionRule, message: str) -> DecisionRule

pub trait DecisionProvider {
    fn decide(s: Self, user: Option<SubjectRef>, ability: str, tenant: str, resource: str) -> DecisionVerdict
    fn provider_id(s: Self) -> str
}
pub struct NoDecisionProvider   // always Abstain
pub struct RuleDecisionProvider { pub rules: Vec<DecisionRule> }
pub fn RuleDecisionProvider.new(rules: Vec<DecisionRule>) -> RuleDecisionProvider
pub fn RuleDecisionProvider.empty() -> RuleDecisionProvider
pub fn RuleDecisionProvider.allow(p: RuleDecisionProvider, ability: str) -> RuleDecisionProvider
pub fn RuleDecisionProvider.deny(p: RuleDecisionProvider, ability: str) -> RuleDecisionProvider
pub fn RuleDecisionProvider.push(p: RuleDecisionProvider, rule: DecisionRule) -> RuleDecisionProvider
```

`RuleDecisionProvider` is the closure-free, data-driven stand-in for an
external PDP (Cerbos/OPA-shaped): rules may match a permission/wildcard plus
optional subject-kind/id, tenant and exact resource conditions. All matching
rules are evaluated and **deny wins over allow**; no match abstains.

### Service / gate (`service.blood`)

`AuthzService<St: PermissionStore, P: DecisionProvider = NoDecisionProvider>`
is generic over the store and an optional provider.

```blood
pub struct AuthzOptions {
    pub super_admin_roles: Vec<str> = []
    pub role_grants: Vec<(str, Vec<str>)> = []
    pub cache: bool = false
    pub cache_ttl_ms: u64 = 0
}
pub struct ServiceInfo { super_admin_roles, role_grants, cache_enabled, cache_ttl_ms,
                         cache: CacheStats, provider: str, roles, permissions,
                         assignments, direct_grants }
pub enum RoleGateReason { Allowed, Unauthenticated, Forbidden }
pub enum RoleGate { Allowed, Denied { reason: RoleGateReason } }

// construction / configuration
pub fn AuthzService.new<St>(move store: St) -> AuthzService<St>
pub fn AuthzService.with_cache<St>(move store: St) -> AuthzService<St>
pub fn AuthzService.with_cache_ttl<St>(move store: St, ttl_ms: u64) -> AuthzService<St>
pub fn AuthzService.with_provider<St, P>(move store: St, move provider: P) -> AuthzService<St, P>
pub fn AuthzService.with_provider_options<St, P>(move store: St, options: AuthzOptions, move provider: P) -> AuthzService<St, P>
pub fn AuthzService.with_options<St>(move store: St, options: AuthzOptions) -> AuthzService<St>
pub fn AuthzService.provider_name(s) -> str
pub fn AuthzService.set_super_admin_roles(mut s, roles: [str])
pub fn AuthzService.set_role_grant(mut s, role: str, permissions: [str])
pub fn AuthzService.activate_cache(mut s)
pub fn AuthzService.clear_cache(mut s)
pub fn AuthzService.cache_stats(s) -> CacheStats
pub fn AuthzService.cache_enabled(s) -> bool
pub fn AuthzService.ensure_schema(s)
pub fn AuthzService.snapshot(s) -> StoreSnapshot
pub fn AuthzService.inspect(s) -> ServiceInfo

// decisions
pub fn AuthzService.check(mut s, user: Option<SubjectRef>, permission: str, options: CheckOptions) -> Decision
pub fn AuthzService.can(mut s, user: Option<SubjectRef>, permission: str, options: CheckOptions) -> bool
pub fn AuthzService.cannot(mut s, user: Option<SubjectRef>, permission: str, options: CheckOptions) -> bool
pub fn AuthzService.authorize(mut s, user: Option<SubjectRef>, permission: str, options: CheckOptions) -> Decision fails { Forbidden }
pub fn AuthzService.has_role(mut s, user: Option<SubjectRef>, role: str, options: CheckOptions) -> bool
pub fn AuthzService.has_any_role(mut s, user: Option<SubjectRef>, roles: [str], options: CheckOptions) -> bool
pub fn AuthzService.authorize_roles(mut s, user: Option<SubjectRef>, roles: [str], options: CheckOptions) -> RoleGate
pub fn AuthzService.effective_roles(mut s, user: SubjectRef, options: CheckOptions) -> Vec<str>
pub fn AuthzService.effective_permissions(mut s, user: SubjectRef, options: CheckOptions) -> Vec<str>
pub fn AuthzService.is_super_admin(s, claims: [str]) -> bool
pub fn AuthzService.subjects_with_role(s, role: str, tenant: str) -> Vec<SubjectRef>
pub fn AuthzService.subjects_with_role_from(s, role: str, tenant: str, extra: [SubjectRef]) -> Vec<SubjectRef>
pub fn AuthzService.count_subjects_for_role(s, role: str, tenant: str) -> u64
pub fn AuthzService.list_roles(s) -> Vec<str>
pub fn AuthzService.list_permissions(s) -> Vec<str>
pub fn AuthzService.get_role_permissions(s, role: str) -> Vec<str>
pub fn AuthzService.list_role_assignments(s, filter: RoleAssignmentFilter) -> Vec<SubjectRoleAssignment>

// mutations (delegate to the store and clear the built-in cache)
pub fn AuthzService.create_role(mut s, name: str) -> str
pub fn AuthzService.create_permission(mut s, name: str) -> str
pub fn AuthzService.give_permission_to_role(mut s, role: str, permission: str)
pub fn AuthzService.grant_permission_to_role(mut s, role: str, permission: str)   // alias
pub fn AuthzService.revoke_permission_from_role(mut s, role: str, permission: str)
pub fn AuthzService.assign_role(mut s, user: SubjectRef, role: str, scope: AssignmentScope) -> () fails { AuthzError }
pub fn AuthzService.remove_role(mut s, user: SubjectRef, role: str, scope: AssignmentScope) -> () fails { AuthzError }
pub fn AuthzService.revoke_role(mut s, user: SubjectRef, role: str, scope: AssignmentScope) -> () fails { AuthzError } // alias
pub fn AuthzService.set_subject_roles(mut s, user: SubjectRef, role_names: [str], options: AssignmentScope) -> () fails { AuthzError }
pub fn AuthzService.sync_role_permissions(mut s, role: str, permission_names: [str])
pub fn AuthzService.delete_role(mut s, name: str) -> bool
pub fn AuthzService.remove_subject(mut s, user: SubjectRef)
pub fn AuthzService.give_subject_permission(mut s, user: SubjectRef, permission: str)
pub fn AuthzService.grant_permission_to_subject(mut s, user: SubjectRef, permission: str) // alias
pub fn AuthzService.revoke_subject_permission(mut s, user: SubjectRef, permission: str)
pub fn AuthzService.revoke_permission_from_subject(mut s, user: SubjectRef, permission: str) // alias
```

## Tools for agents

`tools.blood` offers an `AuthzService` to [`artery.mcp`](../artery-mcp/README.md). Every tool is
read-only and needs the role `authz:read`; list tools take `page` and `limit` (default 20, at most
100) and return `{ items, next, total }`.

```blood
authz_tools() -> artery.mcp.Toolset
call_authz_tool(mut service: AuthzService<St, P>, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
// for a store that pages the roles itself
roles_page_json(page: artery.mcp.Page, total: u64, rows: [RoleSummary]) -> str
requested_subject(request: artery.mcp.ToolRequest) -> Option<SubjectRef>
```

| Tool | Arguments |
| --- | --- |
| `authz_explain_check` | `permission`, `subject`, `subjectKind`, `tenant`, `claims`, `resource` |
| `authz_list_roles` | `tenant`, `page`, `limit` |
| `authz_list_effective_permissions` | `subject`, `subjectKind`, `tenant`, `claims`, `resource`, `page`, `limit` |

- They publish no `decided` event, read the store rather than the cache and leave the cache and
  its counters as they were, so an answer can differ from a check served from a stale cache.
- `authz_explain_check` still asks the decision provider, if there is one.
- Added to `AuthzService`: `explain_check`, `explain_grants`, `all_role_names`,
  `all_role_permissions`.

## Events

The checks, mutations and cache drops below need `artery.diagnostics.Events`.
Events are published under `authz`:

| Event | When it fires | Fields |
| --- | --- | --- |
| `decided` | `check` (so also `can`, `cannot`, `authorize`) or `authorize_roles` reached a verdict | `permission` or `roles`, `allowed`, `reason`, `source`, `tenant`, `subject_kind`, `subject_id` |
| `denied` | `authorize` failed with `Forbidden`, or `authorize_roles` returned `Denied`; follows `decided` | same as `decided` |
| `cache_hit` | One of those decisions read the built-in cache and never went to the store; precedes `decided` | `permission` or `roles`, `tenant`, `reads` |
| `cache_invalidated` | `PermissionCache.clear` or `invalidate` dropped at least one entry, directly or through a service mutation | `scope` (`all` or `subject`), `entries`; for `subject` also `subject_kind`, `subject_id`, `tenant` |

The subject fields are absent for anonymous callers. Claims, the `resource`
string and provider messages are never published. `has_role`, `has_any_role`
and the `effective_*` readers are queries and publish nothing.

## Behaviour notes

- Decision precedence mirrors the TS gate:
  1. `superAdminRoles` claim match → allow (`reason/source: SuperAdmin`)
  2. `DecisionProvider` verdict → allow/deny short-circuit
     (`reason/source: DecisionProvider`, `message` carried; consulted for
     anonymous callers too)
  3. anonymous (`user == None`) → deny (`Anonymous`, source `Denied`)
  4. RBAC: effective roles = token/global `claims` ∪ tenant-visible store roles;
     grants = store permissions (role-derived ∪ direct) ∪ `role_grants` over
     effective roles, matched with the wildcard matcher; otherwise deny (`NoGrant`).
- `role_grants` applies to effective roles (claims plus store roles); store role
  permissions only apply to roles actually assigned in the store (faithful to
  the TS service).
- Provenance in `Decision` (`source`, `matched`, `message`) is the explain
  output: exact grants are preferred over wildcards, direct before role-derived:
  direct exact → store role exact → `role_grants` exact → direct wildcard →
  store role wildcard → `role_grants` wildcard.
- Global role assignments and direct grants apply in every tenant; tenant
  assignments apply only inside that tenant. Global requests only see global
  rows.
- `has_role` / `has_any_role` check effective roles and are NOT routed through
  the decision provider (roles are data, decisions are policy), matching TS.
- `authorize_roles` mirrors the TS `authorizeByRoles` dashboard verdict:
  `Unauthenticated` vs `Forbidden` vs `Allowed` (super-admin bypass included).
- Cache invalidation is explicit: `AuthzService` mutations clear the built-in
  cache; a standalone `PermissionCache` snapshots reads until `invalidate` /
  `clear` (TS snapshot semantics). TTL is opt-in and driven solely by explicit
  `CheckOptions.now_ms` / cache `_at(..., now_ms)` parameters.

## Design choices / Blood adaptations

- Closures are second-class in Blood, so TS callback seams became explicit data
  or parameters:
  - `superAdmin` hook → `super_admin_roles` claims (plus `DecisionProvider` for
    authoritative allow/deny decisions);
  - `resolveSubjectRef` / `resolveRoles` / `resolveRoleMembers` /
    `resolveGlobalRoleMembers` → `SubjectRef` params, `claims`, and
    `subjects_with_role_from(..., extra)`;
  - `tenant` resolver → explicit `tenant` strings (`""` = global, matching TS);
  - `decisionProvider` closure/object → `DecisionProvider` trait +
    `NoDecisionProvider` / `RuleDecisionProvider`.
- `SubjectRef.type` is named `kind` because `type` is a Blood keyword.
- Multi-tenancy is always explicit on `CheckOptions`, store calls, and cache
  keys; no ambient context/AsyncLocalStorage slot.
- The store is a trait; `MemoryStore` is the only implementation of it. A trait cannot reach a
  database, so `artery.authz.sql` wraps the service instead.
- Timestamps are explicit (`now_ms`), never read from a hidden clock.

## Omitted (documented on purpose)

- HTTP middleware / guards / `requireRole` routes, `allTenants` / login-redirect
  integration, AdonisJS IoC provider (`defineConfig`, mixins, `request_scope`).
- Lucid store, Redis store, store factory. For SQL see `artery.authz.sql`.
- `Bouncer` abilities/policies and Lucid query scopes / `scope()` AST /
  `accessibleBy` / `planScope`.
- Cerbos adapter and remote PDP transport (only the allow/deny/abstain provider
  seam and the built-in data-driven rules provider are included).
- React UI, admin panels, provisioning bus, `agora/context` and `agora/tenancy`
  integration, diagnostics/doctor/dev tools/MCP helpers.
- `superAdmin` hook active-deny override (the hook is a closure in TS; use a
  `DecisionProvider` deny rule or the store/gate configuration instead).
- Batch APIs (`canMany` / `checkMany` / `decideMany`).

## Tests

62 tests across `events_tests.blood` (5), `matcher_tests.blood` (9), `store_tests.blood` (14),
`service_tests.blood` (27) and `provider_tests.blood` (7), covering the matcher
matrix and wildcards, store CRUD/tenant/source/isolation, direct vs role
grants, `role_grants`, super-admin, revoke, effective roles/permissions,
`subjects_with_role`, `authorize` / `Forbidden`, decision provenance and
explain messages, provider allow/deny/abstain + conditions + deny precedence,
cache hit/miss/invalidate/versioning and explicit-clock TTL expiry.

```sh
blood test packages/artery-authz
blood test --engine vm packages/artery-authz
blood lint packages/artery-authz
```
